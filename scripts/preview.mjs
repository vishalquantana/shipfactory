#!/usr/bin/env node
// Live-reload static preview server for /shipfactory:preview. No dependencies (Node 18+).
// usage: node preview.mjs [dir] [--port 4500] [--no-open] [--stop]
// Reuses a running server for the same folder (state in $TMPDIR), injects a tiny reload script into HTML pages and
// pushes a reload over Server-Sent Events whenever a file under the folder changes.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt }
const dirArg = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--port')
const root = path.resolve(dirArg || guessRoot())
const stateFile = path.join(os.tmpdir(), `shipfactory-preview-${crypto.createHash('md5').update(root).digest('hex').slice(0, 10)}.json`)

function guessRoot() {
  for (const d of ['public', 'dist', 'site', 'docs', 'build']) if (fs.existsSync(path.join(d, 'index.html'))) return d
  return '.'
}
function alive(pid) { try { process.kill(pid, 0); return true } catch { return false } }
function openBrowser(url) {
  if (flag('--no-open')) return
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open'
  const a = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
  spawn(cmd, a, { stdio: 'ignore', detached: true }).unref()
}

// Reuse or stop an existing server for this folder.
let prev = null
try { prev = JSON.parse(fs.readFileSync(stateFile, 'utf8')) } catch {}
if (prev && alive(prev.pid)) {
  if (flag('--stop')) { process.kill(prev.pid); fs.rmSync(stateFile, { force: true }); console.log(`Stopped preview of ${root}`); process.exit(0) }
  console.log(`Preview already running: ${prev.url}  (folder ${root})`)
  openBrowser(prev.url)
  process.exit(0)
}
if (flag('--stop')) { console.log('No preview running for this folder.'); process.exit(0) }
if (!fs.existsSync(root)) { console.error(`Folder not found: ${root}`); process.exit(1) }

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain', '.pdf': 'application/pdf' }
const SNIPPET = '<script>(()=>{const e=new EventSource("/__preview/events");e.onmessage=()=>location.reload()})()</script>'
const clients = new Set()

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/__preview/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
    res.write(': ok\n\n'); clients.add(res); req.on('close', () => clients.delete(res)); return
  }
  let p = path.join(root, decodeURIComponent(url.pathname))
  if (!p.startsWith(root)) { res.writeHead(403).end(); return }
  try { if (fs.statSync(p).isDirectory()) p = path.join(p, 'index.html') } catch {}
  if (!fs.existsSync(p) && fs.existsSync(p + '.html')) p += '.html'
  if (!fs.existsSync(p)) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return }
  const type = TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream'
  if (type.startsWith('text/html')) {
    let html = fs.readFileSync(p, 'utf8')
    html = html.includes('</body>') ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, SNIPPET + '</body>') : html + SNIPPET
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(html); return
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  fs.createReadStream(p).pipe(res)
})

let timer = null
fs.watch(root, { recursive: true }, (_ev, file) => {
  if (file && /(^|[\\/])(\.git|node_modules)([\\/]|$)/.test(file)) return
  clearTimeout(timer)
  timer = setTimeout(() => { for (const c of clients) c.write('data: reload\n\n') }, 120)
})

function listen(port, tries = 20) {
  server.once('error', (e) => { if (e.code === 'EADDRINUSE' && tries > 0) listen(port + 1, tries - 1); else { console.error(e.message); process.exit(1) } })
  server.listen(port, '127.0.0.1', () => {
    const url = `http://localhost:${port}/`
    fs.writeFileSync(stateFile, JSON.stringify({ pid: process.pid, url, root }))
    console.log(`Preview of ${root} at ${url} (live reload on). Stop: node ${process.argv[1]} ${root} --stop`)
    openBrowser(url)
  })
}
const cleanup = () => { try { const s = JSON.parse(fs.readFileSync(stateFile, 'utf8')); if (s.pid === process.pid) fs.rmSync(stateFile) } catch {} process.exit(0) }
process.on('SIGINT', cleanup); process.on('SIGTERM', cleanup)
listen(Number(opt('--port', 4500)))
