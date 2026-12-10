import {createServer} from 'node:http';
import {readFile, realpath} from 'node:fs/promises';
import {watch} from 'node:fs';
import {extname, resolve, sep} from 'node:path';

const liveReload = `
const events = new EventSource('/__events');
let disconnected = false;
events.onmessage = () => location.reload();
events.onerror = () => {
  disconnected = true;
  document.body.textContent = 'Development server disconnected. Run npm start.';
};
events.onopen = () => {
  if (disconnected) location.reload();
};
`;

export async function startServer(directory) {
  const root = await realpath(directory);
  const clients = new Set();
  const types = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.png': 'image/png',
  };
  const server = createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (pathname === '/__events') {
        response.writeHead(200, {'Content-Type': 'text/event-stream'});
        response.write(': connected\n\n');
        clients.add(response);
        request.on('close', () => clients.delete(response));
        return;
      }
      if (pathname === '/__reload.js') {
        response.writeHead(200, {'Content-Type': 'text/javascript'});
        response.end(liveReload);
        return;
      }
      const file = await realpath(resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname)));
      if (!file.startsWith(root + sep)) {
        response.writeHead(403).end();
        return;
      }
      let content = await readFile(file);
      if (extname(file) === '.html') {
        content = content.toString()
          .replace("connect-src 'none'", "connect-src 'self'")
          .replace('</head>', '<script src="/__reload.js" defer></script></head>');
      }
      response.writeHead(200, {'Content-Type': types[extname(file)] || 'application/octet-stream'});
      response.end(content);
    } catch {
      response.writeHead(404).end('Not found');
    }
  });
  await new Promise((accept, reject) => {
    server.once('error', reject);
    server.listen(8081, '127.0.0.1', accept);
  });
  let timer;
  const watcher = watch(root, {recursive: true}, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      for (const client of clients) client.write('data: reload\n\n');
      process.stdout.write('Reloaded source changes.\n');
    }, 150);
  });
  server.on('close', () => {
    watcher.close();
    clearTimeout(timer);
  });
  process.stdout.write('Rivo development server listening on http://127.0.0.1:8081\n');
  return server;
}
