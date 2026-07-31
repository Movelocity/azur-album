import { ApiError, SystemError } from './client.js';
import { type CliConfig } from './config.js';

export function printOutput(data: unknown, config: Pick<CliConfig, 'json'>): void {
  if (config.json) {
    console.log(JSON.stringify(data, null, 2));
  } else if (Array.isArray(data)) {
    console.table(data);
  } else if (typeof data === 'object' && data !== null) {
    console.table(data);
  } else {
    console.log(data);
  }
}

export function printError(err: unknown): void {
  if (err instanceof ApiError) {
    console.error(`Error [${err.code}]: ${err.message}`);
  } else if (err instanceof SystemError) {
    console.error(`System error: ${err.message}`);
  } else if (err instanceof Error) {
    console.error(`Error: ${err.message}`);
  } else {
    console.error('Unknown error:', err);
  }
}

export function exitCodeFromError(err: unknown): number {
  if (err instanceof ApiError) {
    return 1;
  }
  if (err instanceof SystemError) {
    return 2;
  }
  if (err instanceof Error) {
    return 2;
  }
  return 2;
}
