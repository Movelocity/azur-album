import fs from 'node:fs';
import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WORKER_SHUTDOWN_MS = 10_000;

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const isUnix = process.platform !== 'win32';

export interface WorkerLaunchSpec {
  command: string;
  args: string[];
}

/**
 * Resolve how to start the worker child process.
 * Production uses compiled `dist/workers/run.js`; dev uses `tsx watch` on `run.ts`.
 */
export function resolveWorkerLaunch(serverRoot = serverDir): WorkerLaunchSpec {
  const workerJs = path.join(serverRoot, 'workers', 'run.js');
  if (fs.existsSync(workerJs)) {
    return { command: process.execPath, args: [workerJs] };
  }

  const workerTs = path.join(serverRoot, 'workers', 'run.ts');
  const tsxCandidates = [
    path.resolve(serverRoot, '../node_modules/.bin/tsx'),
    path.resolve(serverRoot, '../../node_modules/.bin/tsx'),
  ];
  const tsx = tsxCandidates.find((candidate) => fs.existsSync(candidate));

  if (tsx && fs.existsSync(workerTs)) {
    return { command: tsx, args: ['watch', workerTs] };
  }

  throw new Error(
    `Worker entry not found. Expected ${workerJs} or ${workerTs} with tsx available.`
  );
}

/** Kill a process and its children (tsx watch → node worker tree). */
export function killProcessTree(
  pid: number,
  signal: NodeJS.Signals,
  useProcessGroup: boolean
): void {
  if (isUnix && useProcessGroup) {
    try {
      process.kill(-pid, signal);
      return;
    } catch {
      // Fall through to direct pid kill.
    }
  }

  if (isUnix) {
    try {
      process.kill(pid, signal);
      return;
    } catch {
      return;
    }
  }

  try {
    const args =
      signal === 'SIGKILL'
        ? ['/T', '/F', '/PID', String(pid)]
        : ['/T', '/PID', String(pid)];
    spawn('taskkill', args, { stdio: 'ignore' });
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      // Process already gone.
    }
  }
}

export class WorkerProcessManager {
  private child: ChildProcess | null = null;
  private activePid: number | null = null;
  private useProcessGroup = false;
  private stopping = false;
  private lifecycleBound = false;

  start(onUnexpectedExit: (code: number | null, signal: NodeJS.Signals | null) => void): void {
    if (this.child) {
      return;
    }

    this.bindProcessLifecycle(onUnexpectedExit);

    const launch = resolveWorkerLaunch();
    const options: SpawnOptions = {
      stdio: 'inherit',
      env: process.env,
      // Own process group on Unix so tsx watch + node worker are killed together.
      detached: isUnix,
    };

    this.child = spawn(launch.command, launch.args, options);
    this.activePid = this.child.pid ?? null;
    this.useProcessGroup = isUnix && this.activePid !== null;

    this.child.on('exit', (code, signal) => {
      this.child = null;
      this.activePid = null;
      this.useProcessGroup = false;

      if (this.stopping) {
        return;
      }

      onUnexpectedExit(code, signal);
    });
  }

  /**
   * Last-resort synchronous kill when the parent is exiting.
   * The `exit` hook only allows sync operations.
   */
  killSync(): void {
    if (this.activePid === null) {
      return;
    }

    killProcessTree(this.activePid, 'SIGKILL', this.useProcessGroup);
    this.activePid = null;
    this.child = null;
    this.useProcessGroup = false;
  }

  async stop(): Promise<void> {
    if (this.activePid === null && !this.child) {
      return;
    }

    this.stopping = true;
    const pid = this.activePid;
    const useProcessGroup = this.useProcessGroup;
    const child = this.child;

    await new Promise<void>((resolve) => {
      if (pid === null) {
        resolve();
        return;
      }

      const timer = setTimeout(() => {
        killProcessTree(pid, 'SIGKILL', useProcessGroup);
        resolve();
      }, WORKER_SHUTDOWN_MS);

      child?.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });

      killProcessTree(pid, 'SIGTERM', useProcessGroup);
    });

    this.child = null;
    this.activePid = null;
    this.useProcessGroup = false;
    this.stopping = false;
  }

  private bindProcessLifecycle(
    _onUnexpectedExit: (code: number | null, signal: NodeJS.Signals | null) => void
  ): void {
    if (this.lifecycleBound) {
      return;
    }
    this.lifecycleBound = true;

    // Covers normal exit, tsx watch restarts, and any path that reaches process.exit().
    process.on('exit', () => {
      this.killSync();
    });

    // Terminal closed / parent session ended.
    process.on('SIGHUP', () => {
      this.killSync();
      process.exit(1);
    });

    process.on('uncaughtException', (err) => {
      console.error(err);
      this.killSync();
      process.exit(1);
    });

    process.on('unhandledRejection', (reason) => {
      console.error('Unhandled rejection:', reason);
      this.killSync();
      process.exit(1);
    });
  }
}
