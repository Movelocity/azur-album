import { buildApp } from './app.js';
import { config } from './config.js';
import { createShutdownHandler } from './shutdown.js';
import { WorkerProcessManager } from './worker-process.js';

async function start(): Promise<void> {
  const workerManager = new WorkerProcessManager();
  const app = await buildApp();

  workerManager.start((code, signal) => {
    app.log.error({ code, signal }, 'worker child process exited unexpectedly');
    process.exit(code ?? 1);
  });

  const shutdown = createShutdownHandler(app, {
    stopWorker: () => workerManager.stop(),
  });

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  try {
    await app.listen({ port: config.PORT, host: '0.0.0.0' });
    app.log.info('Azur Album server started (API + worker child process)');
  } catch (err) {
    app.log.error(err);
    await workerManager.stop();
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== 'test') {
  void start();
}
