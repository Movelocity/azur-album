import path from 'node:path';
import { Command } from 'commander';
import { createClient } from '../client.js';
import { loadConfig, type CliConfig } from '../config.js';
import { printOutput, printError, exitCodeFromError } from '../output.js';
import { findUserIdByUsername } from './utils.js';

export function registerImportCommand(program: Command): void {
  program
    .command('import <sourceDir>')
    .description('Import a directory of media into a user album')
    .requiredOption('--user <username>', 'Target user')
    .option('--album <albumPath>', 'Target album path (defaults to source directory name)')
    .action(async function (this: Command, sourceDir: string) {
      const cmdOpts = this.opts<{ user: string; album?: string }>();
      const opts = loadConfig(this.optsWithGlobals() as CliConfig);
      try {
        const { client } = await createClient(opts);
        const userId = await findUserIdByUsername(client, cmdOpts.user);
        const targetAlbum = cmdOpts.album ?? path.basename(path.resolve(sourceDir));
        const data = await client.request<{ imported: number }>('POST', '/api/admin/import', {
          userId,
          sourcePath: path.resolve(sourceDir),
          targetAlbumPath: targetAlbum,
          mode: 'copy',
        });
        printOutput({ imported: data.imported, user: cmdOpts.user, album: targetAlbum }, opts);
      } catch (err) {
        printError(err);
        process.exit(exitCodeFromError(err));
      }
    });
}
