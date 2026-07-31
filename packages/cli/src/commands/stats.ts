import { Command } from 'commander';
import { createClient } from '../client.js';
import { loadConfig, type CliConfig } from '../config.js';
import { printOutput, printError, exitCodeFromError } from '../output.js';
import { formatBytes } from '../format-bytes.js';

interface StorageStats {
  totalCapacity: number;
  usedSpace: number;
  freeSpace: number;
  assetCount: number;
  byUser: Array<{
    userId: string;
    username: string;
    totalSize: number;
    assetCount: number;
  }>;
  byAlbum: Array<{
    albumId: string;
    ownerId: string;
    relativePath: string;
    totalSize: number;
    assetCount: number;
  }>;
}

export function registerStatsCommand(program: Command): void {
  program
    .command('stats')
    .description('Show storage statistics')
    .action(async function (this: Command) {
      const opts = loadConfig(this.optsWithGlobals() as CliConfig);
      try {
        const { client } = await createClient(opts);
        const data = await client.request<StorageStats>('GET', '/api/stats/storage');
        printOutput(
          {
            totalCapacity: formatBytes(data.totalCapacity),
            usedSpace: formatBytes(data.usedSpace),
            freeSpace: formatBytes(data.freeSpace),
            assetCount: data.assetCount,
            byUser: data.byUser.map((u) => ({
              username: u.username,
              size: formatBytes(u.totalSize),
              assets: u.assetCount,
            })),
            albumCount: data.byAlbum.length,
          },
          opts
        );
      } catch (err) {
        printError(err);
        process.exit(exitCodeFromError(err));
      }
    });
}
