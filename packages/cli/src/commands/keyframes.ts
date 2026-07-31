import { Command } from 'commander';
import { createClient } from '../client.js';
import { loadConfig, type CliConfig } from '../config.js';
import { printOutput, printError, exitCodeFromError } from '../output.js';
import { findUserIdByUsername } from './utils.js';

export function registerKeyframesCommand(program: Command): void {
  program
    .command('keyframes')
    .description('Enqueue keyframe generation for all videos owned by a user')
    .requiredOption('--user <username>', 'Target user')
    .action(async function (this: Command) {
      const cmdOpts = this.opts<{ user: string }>();
      const opts = loadConfig(this.optsWithGlobals() as CliConfig);
      try {
        const { client } = await createClient(opts);
        const userId = await findUserIdByUsername(client, cmdOpts.user);
        const data = await client.request<{ enqueued: number; userId: string; username: string }>(
          'POST',
          '/api/admin/keyframes/generate-for-user',
          { userId }
        );
        printOutput(
          {
            user: data.username,
            enqueued: data.enqueued,
          },
          opts
        );
      } catch (err) {
        printError(err);
        process.exit(exitCodeFromError(err));
      }
    });
}
