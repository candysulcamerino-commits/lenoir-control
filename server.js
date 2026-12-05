// Servidor local sencillo (sin instalar nada): sirve la app en http://localhost:5173
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = process.env.PORT || 5173, ROOT = __dirname;
const TIPOS = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json',
  '.webmanifest':'application/manifest+json', '.png':'image/png', '.svg':'image/svg+xml', '.ico':'image/x-icon'};
http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, path.normalize(p).replace(/^(\.\.[\/\\])+/, ''));
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end('No encontrado'); }
    res.writeHead(200, {'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store'}); res.end(data);
  });
}).listen(PORT, () => console.log('\n  LENOIR corriendo en  http://localhost:' + PORT + '\n  (Ctrl + C para detener)\n'));
