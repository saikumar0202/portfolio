// Serves dist/ with the vercel.json headers, cleanUrls and SPA rewrite, and compresses text
// responses like Vercel does (brotli if the client accepts it, else gzip; fonts and images as-is).
// Usage: node scripts/qa/serve-vercel.cjs dist 4180
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib')
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json', '.txt', '.xml', '.webmanifest'])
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
  const accept = String(req.headers['accept-encoding'] || '')
  const enc = !COMPRESSIBLE.has(path.extname(f)) ? null : /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null
  if (enc) {
    res.setHeader('Content-Encoding', enc)
    res.setHeader('Vary', 'Accept-Encoding')
    fs.createReadStream(f).pipe(enc === 'br' ? zlib.createBrotliCompress() : zlib.createGzip()).pipe(res)
  } else fs.createReadStream(f).pipe(res)
}).listen(port, () => console.log('serving', root, port))
