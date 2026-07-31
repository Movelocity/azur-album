import { Command } from 'commander';
import { createClient } from '../client.js';
import { loadConfig, type CliConfig } from '../config.js';
import { printOutput, printError, exitCodeFromError } from '../output.js';

interface User {
  id: string;
  username: string;
  email: string | null;
  role: 'admin' | 'user';
  status: 'pending' | 'active' | 'disabled';
}

export function registerUsersCommand(program: Command): void {
  const users = program.command('users').description('Manage users');

  users
    .command('list')
    .description('List all users and their statuses')
    .action(async function (this: Command) {
      const opts = loadConfig(this.optsWithGlobals<CliConfig>());
      try {
        const { client } = await createClient(opts);
        const data = await client.request<User[]>('GET', '/api/users');
        printOutput(
          data.map((u) => ({
            id: u.id,
            username: u.username,
            email: u.email ?? '',
            role: u.role,
            status: u.status,
          })),
          opts
        );
      } catch (err) {
        printError(err);
        process.exit(exitCodeFromError(err));
      }
    });

  users
    .command('create <username>')
    .description('Create a new user')
    .requiredOption('--password <password>', 'User password')
    .option('--admin', 'Grant administrator role')
    .option('--email <email>', 'User email')
    .action(async function (this: Command, username: string) {
      const createOpts = this.opts<{ password: string; admin?: boolean; email?: string }>();
      const opts = loadConfig(this.optsWithGlobals<CliConfig>());
      try {
        const { client } = await createClient(opts);
        const data = await client.request<User>('POST', '/api/users', {
          username,
          password: createOpts.password,
          email: createOpts.email,
          role: createOpts.admin ? 'admin' : 'user',
          status: 'active',
        });
        printOutput(
          {
            id: data.id,
            username: data.username,
            role: data.role,
            status: data.status,
          },
          opts
        );
      } catch (err) {
        printError(err);
        process.exit(exitCodeFromError(err));
      }
    });
}
