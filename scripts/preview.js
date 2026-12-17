'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..'), port = Number(process.env.CHIMERA_PREVIEW_PORT || 4173);
const allowed = new Set(['/','/index.html','/ui/style.css','/ui/words.css','/ui/app.js','/ui/updates.js','/ui/motion.js','/src/core.js','/src/fm.js','/src/runtime.js']);
http.createServer((req, res) => {
  const route = new URL(req.url, 'http://127.0.0.1').pathname;
  if (req.method !== 'GET' || !allowed.has(route)) { res.writeHead(404); return res.end('Not found'); }
  const file = path.join(root, route === '/' ? 'index.html' : route);
  res.setHeader('Content-Type', file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'text/html');
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Cache-Control', 'no-store'); fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log('Local preview: http://127.0.0.1:' + port));
