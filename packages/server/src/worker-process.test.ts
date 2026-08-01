import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { killProcessTree, resolveWorkerLaunch } from '@/worker-process.js';

describe('resolveWorkerLaunch', () => {
  it('uses compiled run.js when present', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'azur-worker-launch-'));
    const workersDir = path.join(root, 'workers');
    fs.mkdirSync(workersDir);
    fs.writeFileSync(path.join(workersDir, 'run.js'), '');

    const launch = resolveWorkerLaunch(root);

    expect(launch.command).toBe(process.execPath);
    expect(launch.args).toEqual([path.join(workersDir, 'run.js')]);

    fs.rmSync(root, { recursive: true, force: true });
  });

  it('falls back to tsx watch on run.ts in dev layout', () => {
    const launch = resolveWorkerLaunch(
      path.dirname(fileURLToPath(import.meta.url))
    );

    expect(launch.args.at(-1)).toMatch(/workers[/\\]run\.ts$/);
    expect(launch.args).toContain('watch');
  });
});

describe('killProcessTree', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('kills the process group on Unix when requested', () => {
    if (process.platform === 'win32') {
      return;
    }

    const kill = vi.spyOn(process, 'kill').mockImplementation(() => true);

    killProcessTree(4242, 'SIGTERM', true);

    expect(kill).toHaveBeenCalledWith(-4242, 'SIGTERM');
  });
});
