#!/usr/bin/env node
/**
 * 最小验证：通过 macOS 自带 dns-sd 广播一个 _azur-album._tcp 服务。
 * 用法: node scripts/mdns-advertise.mjs [port] [name]
 * Ctrl+C 停止广播。
 */
import { spawn } from 'node:child_process';
import os from 'node:os';

const port = process.argv[2] ?? process.env.PORT ?? '9130';
const name = process.argv[3] ?? `Azur Album @ ${os.hostname().replace(/\.local$/, '')}`;

const child = spawn(
  'dns-sd',
  ['-R', name, '_azur-album._tcp', 'local', String(port), 'version=0.1.0', 'path=/'],
  { stdio: 'inherit' }
);

console.log(`[mdns] advertising "${name}" _azur-album._tcp on port ${port}`);
console.log('[mdns] verify from another terminal: dns-sd -B _azur-album._tcp local');

const stop = () => {
  child.kill('SIGTERM');
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
