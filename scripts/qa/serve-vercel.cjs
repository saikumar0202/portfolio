// Serves dist/ with the vercel.json headers, cleanUrls and SPA rewrite (no compression).
// Usage: node scripts/qa/serve-vercel.cjs dist 4180
// Static server for dist/ that applies vercel.json headers, cleanUrls and the SPA rewrite.
const http = require('http'), fs = require('fs'), path = require('path')
const root = path.resolve(process.argv[2]), port = +process.argv[3]
const cfg = JSON.parse(fs.readFileSync(path.join(root, '..', 'vercel.json'), 'utf8'))
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.json': 'application/json', '.png': 'image/png', '.txt': 'text/plain', '.xml': 'application/xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' }
const toRe = (src) => new RegExp('^' + src.replace(/\(\.\*\)/g, '(.*)') + '$')
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  let f = path.join(root, decodeURIComponent(url.pathname))
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    if (fs.existsSync(f + '.html')) f += '.html'
    else if (fs.existsSync(path.join(f, 'index.html'))) f = path.join(f, 'index.html')
    else f = path.join(root, 'index.html') // rewrite /(.*) -> /
  }
  for (const h of cfg.headers) if (toRe(h.source).test(url.pathname)) for (const { key, value } of h.headers) res.setHeader(key, value)
  res.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream')
  fs.createReadStream(f).pipe(res)
}).listen(port, () => console.log('serving', root, port))
