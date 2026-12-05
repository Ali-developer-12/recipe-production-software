import 'dotenv/config';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

export async function startServer({
  port = process.env.PORT || 4000,
  host,
  dbPath = process.env.DB_PATH,
  staticDir
} = {}) {
  const dist = staticDir || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../client/dist');
  const app = createApp({
    dbPath,
    staticDir: staticDir || (process.env.NODE_ENV === 'production' ? dist : undefined)
  });
  const server = host ? app.listen(port, host) : app.listen(port);
  try {
    await once(server, 'listening');
  } catch (error) {
    app.locals.db.close();
    throw error;
  }

  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    app.locals.db.close();
    throw new Error('GSN Paint server did not bind to a TCP port');
  }
  console.log(`GSN Paint server listening on ${address.port}`);

  let closePromise;
  return {
    server,
    port: address.port,
    close() {
      if (!closePromise) {
        closePromise = new Promise((resolve, reject) => {
          server.close(error => {
            try {
              app.locals.db.close();
            } catch (closeError) {
              reject(closeError);
              return;
            }
            if (error) reject(error);
            else resolve();
          });
        });
      }
      return closePromise;
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().catch(error => {
    console.error('GSN Paint server failed to start:', error);
    process.exitCode = 1;
  });
}
