// Beam: send photos and videos between your phone and laptop over your own Wi-Fi.
// No dependencies. Run:  node server.js   then open the address it prints on both devices.
const http = require('http')
const fs = require('fs')
const path = require('path')
const os = require('os')
const crypto = require('crypto')

const PORT = Number(process.env.PORT) || 3000
const DIR = path.resolve(process.env.SHARE_DIR || path.join(__dirname, 'shared-files'))
const PIN = (process.env.PIN || '').trim()             // optional: PIN=1234 asks for a code on every device
const MAX = Number(process.env.MAX_MB || 0) * 1024 * 1024 // optional size limit per file (0 = no limit)
fs.mkdirSync(DIR, { recursive: true })

// Only these types are shown inline. Everything else (html, svg, js...) downloads instead of running.
const MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  heic: 'image/heic', heif: 'image/heif', bmp: 'image/bmp',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo', '3gp': 'video/3gpp',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg',
  pdf: 'application/pdf', txt: 'text/plain; charset=utf-8', zip: 'application/zip'
}
const mime = (name) => MIME[path.extname(name).slice(1).toLowerCase()] || 'application/octet-stream'

const clean = (n) => {
  n = path.basename(String(n || '').replace(/\\/g, '/')).replace(/[\x00-\x1f<>:"/\\|?*]/g, '_').trim().replace(/^\.+/, '')
  return n.slice(0, 180) || 'file'
}
function unique(name) {
  const ext = path.extname(name), base = path.basename(name, ext)
  let n = name, i = 1
  while (fs.existsSync(path.join(DIR, n))) n = `${base} (${i++})${ext}`
  return n
}
function list() {
  return fs.readdirSync(DIR, { withFileTypes: true })
    .filter((d) => d.isFile() && !d.name.endsWith('.part') && !d.name.startsWith('.'))
    .map((d) => { const s = fs.statSync(path.join(DIR, d.name)); return { name: d.name, size: s.size, mtime: s.mtimeMs, type: mime(d.name) } })
    .sort((a, b) => b.mtime - a.mtime)
}
function lanUrls() {
  const out = []
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push(`http://${i.address}:${PORT}`)
  return out
}
const send = (res, code, data) => {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  res.end(JSON.stringify(data))
}
const authed = (req, u) => {
  if (!PIN) return true
  const p = String(req.headers['x-pin'] || u.searchParams.get('pin') || '')
  try { return crypto.timingSafeEqual(Buffer.from(p), Buffer.from(PIN)) } catch { return false }
}

function serve(req, res, name, download) {
  const file = path.join(DIR, clean(name))
  fs.stat(file, (e, s) => {
    if (e || !s.isFile()) return send(res, 404, { error: 'File not found' })
    const head = {
      'Content-Type': mime(name), 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(path.basename(file))}`
    }
    let start = 0, end = s.size - 1, code = 200
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
    if (m && (m[1] || m[2])) {
      if (m[1] === '') { start = Math.max(0, s.size - Number(m[2])) }
      else { start = Number(m[1]); if (m[2]) end = Math.min(Number(m[2]), s.size - 1) }
      if (start > end || start >= s.size) { res.writeHead(416, { 'Content-Range': `bytes */${s.size}` }); return res.end() }
      code = 206; head['Content-Range'] = `bytes ${start}-${end}/${s.size}`
    }
    head['Content-Length'] = s.size === 0 ? 0 : end - start + 1
    res.writeHead(code, head)
    if (req.method === 'HEAD' || s.size === 0) return res.end()
    fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res)
  })
}

const PAGE = path.join(__dirname, 'public', 'index.html')
const server = http.createServer((req, res) => {
  let u
  try { u = new URL(req.url, 'http://x') } catch { return send(res, 400, { error: 'Bad request' }) }
  const p = u.pathname

  if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
    return fs.readFile(PAGE, (e, html) => {
      if (e) return send(res, 500, { error: 'public/index.html is missing' })
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(html)
    })
  }
  if (p === '/api/info') return send(res, 200, { urls: lanUrls(), pinRequired: Boolean(PIN), maxMb: MAX / 1048576 || 0 })

  if (!authed(req, u)) return send(res, 401, { error: 'Wrong or missing PIN' })

  try {
    if (req.method === 'GET' && p === '/api/files') return send(res, 200, list())

    if (req.method === 'PUT' && p === '/api/upload') {
      const name = unique(clean(u.searchParams.get('name')))
      const tmp = path.join(DIR, `${name}.${crypto.randomBytes(4).toString('hex')}.part`)
      if (MAX && Number(req.headers['content-length'] || 0) > MAX) return send(res, 413, { error: `File is larger than ${MAX / 1048576} MB` })
      const out = fs.createWriteStream(tmp)
      let finished = false, bytes = 0
      const fail = () => { if (finished) return; finished = true; out.destroy(); fs.unlink(tmp, () => {}) }
      req.on('aborted', fail)
      req.on('error', fail)
      req.on('data', (c) => { bytes += c.length; if (MAX && bytes > MAX && !finished) { fail(); send(res, 413, { error: 'File is too large' }); req.destroy() } })
      out.on('error', () => { fail(); if (!res.headersSent) send(res, 500, { error: 'Could not save the file. Is the disk full?' }) })
      out.on('finish', () => {
        if (finished) return
        finished = true
        fs.rename(tmp, path.join(DIR, name), (err) => err ? send(res, 500, { error: 'Could not save the file' }) : send(res, 200, { ok: true, name }))
      })
      return void req.pipe(out)
    }

    const f = p.match(/^\/(?:files|api\/files)\/(.+)$/)
    if (f) {
      const name = decodeURIComponent(f[1])
      if ((req.method === 'GET' || req.method === 'HEAD') && p.startsWith('/files/')) return serve(req, res, name, u.searchParams.has('download'))
      if (req.method === 'DELETE' && p.startsWith('/api/files/')) {
        return fs.unlink(path.join(DIR, clean(name)), (e) => (e ? send(res, 404, { error: 'File not found' }) : send(res, 200, { ok: true })))
      }
    }
    send(res, 404, { error: 'Not found' })
  } catch (e) {
    send(res, 400, { error: 'Bad request' })
  }
})
// Big videos take minutes: never time out an upload that is still progressing.
server.requestTimeout = 0
server.timeout = 0
server.headersTimeout = 60_000
server.keepAliveTimeout = 30_000

server.listen(PORT, '0.0.0.0', () => {
  const urls = lanUrls()
  console.log('\n  Beam is running.\n')
  console.log(`  On this laptop:  http://localhost:${PORT}`)
  if (urls.length) urls.forEach((x) => console.log(`  On your phone:   ${x}   (same Wi-Fi)`))
  else console.log('  No Wi-Fi/network address found. Connect to Wi-Fi or turn on your phone hotspot and restart.')
  console.log(`\n  Files are saved in: ${DIR}`)
  if (PIN) console.log('  PIN protection is on.')
  console.log('  Press Ctrl+C to stop.\n')
})
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `\n  Port ${PORT} is already in use. Close the other Beam window, or run:  set PORT=3001 && node server.js\n` : e)
  process.exit(1)
})
