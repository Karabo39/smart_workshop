import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = {
  '/': ['index.html', 'text/html'],
  '/workshop.js': ['workshop.js', 'text/javascript'],
  '/operations.js': ['operations.js', 'text/javascript'],
  '/operations-ui.js': ['operations-ui.js', 'text/javascript'],
  '/workshop.css': ['workshop.css', 'text/css'],
};

createServer(async (request, response) => {
  const file = files[new URL(request.url, 'http://localhost').pathname];
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  try {
    const content = await readFile(new URL('./public/' + file[0], import.meta.url));
    response.writeHead(200, {'Content-Type': file[1] + '; charset=utf-8'}).end(content);
  } catch {
    response.writeHead(500).end('Could not load the workshop.');
  }
}).listen(3000, '127.0.0.1', () => console.log('Smart Workshop is ready at http://127.0.0.1:3000'));

