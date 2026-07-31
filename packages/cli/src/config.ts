import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import fs from 'node:fs';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env'),
});

const CONFIG_DIR = path.join(os.homedir(), '.config', 'azur-album');
const CONFIG_FILE = path.join(CONFIG_DIR, 'config.json');

export interface CliConfig {
  url: string;
  apiKey?: string;
  username?: string;
  password?: string;
  json?: boolean;
}

function readConfigFile(): Partial<CliConfig> {
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf-8');
    return JSON.parse(raw) as Partial<CliConfig>;
  } catch {
    return {};
  }
}

export function loadConfig(options: Partial<CliConfig> = {}): CliConfig {
  const fileConfig = readConfigFile();

  const url = options.url ?? process.env.AZUR_API_URL ?? fileConfig.url ?? 'http://localhost:3000';
  const apiKey = options.apiKey ?? process.env.AZUR_API_KEY ?? fileConfig.apiKey;
  const username = options.username ?? process.env.AZUR_USERNAME ?? fileConfig.username;
  const password = options.password ?? process.env.AZUR_PASSWORD ?? fileConfig.password;

  return {
    url: url.replace(/\/$/, ''),
    apiKey,
    username,
    password,
    json: options.json ?? fileConfig.json ?? false,
  };
}

export function requireAuth(config: CliConfig): { apiKey?: string; username?: string; password?: string } {
  if (config.apiKey) {
    return { apiKey: config.apiKey };
  }
  if (!config.username || !config.password) {
    throw new Error(
      'Authentication required: provide --api-key / AZUR_API_KEY, or --username + --password / AZUR_USERNAME + AZUR_PASSWORD'
    );
  }
  return { username: config.username, password: config.password };
}
