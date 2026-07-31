import { Command } from 'commander';
import { createClient } from '../client.js';
import { loadConfig, type CliConfig } from '../config.js';
import { printOutput, printError, exitCodeFromError } from '../output.js';
import { findUserIdByUsername } from './utils.js';

interface ScanJob {
  jobId: string | number;
  state: string;
  progress: number;
  result?: unknown;
  failedReason?: string;
}

const POLL_INTERVAL_MS = 1000;
const MAX_POLL_MS = 120000;

export function registerScanCommand(program: Command): void {
  program
    .command('scan')
    .description('Trigger a scan job and wait for the result')
    .requiredOption('--user <username>', 'Target user')
    .action(async function (this: Command) {
      const cmdOpts = this.opts<{ user: string }>();
      const opts = loadConfig(this.optsWithGlobals() as CliConfig);
      try {
        const { client } = await createClient(opts);
        const userId = await findUserIdByUsername(client, cmdOpts.user);
        const { jobId } = await client.request<{ jobId: string | number }>('POST', '/api/admin/scan', {
          userId,
        });

        const start = Date.now();
        let job: ScanJob | undefined;
        while (Date.now() - start < MAX_POLL_MS) {
          job = await client.request<ScanJob>('GET', `/api/admin/scan/${jobId}`);
          if (job.state === 'completed' || job.state === 'failed') {
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
        }

        printOutput(
          {
            jobId,
            state: job?.state ?? 'unknown',
            progress: job?.progress ?? 0,
            result: job?.result,
            failedReason: job?.failedReason,
          },
          opts
        );

        if (job?.state === 'failed') {
          process.exit(1);
        }
      } catch (err) {
        printError(err);
        process.exit(exitCodeFromError(err));
      }
    });
}
