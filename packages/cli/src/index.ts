#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import { Command, CommanderError } from 'commander';
import { registerUsersCommand } from './commands/users.js';
import { registerImportCommand } from './commands/import.js';
import { registerScanCommand } from './commands/scan.js';
import { registerKeyframesCommand } from './commands/keyframes.js';
import { registerStatsCommand } from './commands/stats.js';
import { printError, exitCodeFromError } from './output.js';

export async function run(args: string[] = process.argv.slice(2)): Promise<void> {
  const program = new Command();

  program
    .name('azur')
    .description('Azur Album command-line interface')
    .version('0.1.0')
    .option('--url <url>', 'API base URL', 'http://localhost:3000')
    .option('--api-key <key>', 'Service API key')
    .option('--username <username>', 'Admin username')
    .option('--password <password>', 'Admin password')
    .option('--json', 'Output raw JSON');

  registerUsersCommand(program);
  registerImportCommand(program);
  registerScanCommand(program);
  registerKeyframesCommand(program);
  registerStatsCommand(program);

  function exitOverrideAll(cmd: Command): void {
    cmd.exitOverride();
    cmd.commands.forEach(exitOverrideAll);
  }
  exitOverrideAll(program);

  try {
    await program.parseAsync(args, { from: 'user' });
  } catch (err) {
    const isCommanderError =
      err instanceof CommanderError ||
      (err instanceof Error && 'code' in err && typeof (err as { code?: unknown }).code === 'string');
    if (isCommanderError) {
      const code = (err as { code: string }).code;
      if (
        code === 'commander.help' ||
        code === 'commander.helpDisplayed' ||
        code === 'commander.version'
      ) {
        // Help/version text has already been printed by Commander.
        return;
      }
      throw new Error((err as Error).message);
    }
    throw err;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((err: unknown) => {
    printError(err);
    process.exit(exitCodeFromError(err));
  });
}
