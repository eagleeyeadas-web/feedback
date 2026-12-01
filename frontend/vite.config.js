import net from 'node:net'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const LOCAL_BACKEND = 'http://localhost:3001'
const REMOTE_BACKEND = 'https://backend-api-juvh.onrender.com'

function isLocalPortOpen(port = 3001, host = '127.0.0.1', timeoutMs = 150) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host })
    const done = (open) => {
      socket.removeAllListeners()
      socket.destroy()
      resolve(open)
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

/**
 * Dev-only API proxy: forwards `/api/*` to the local backend (localhost:3001)
 * when running, and automatically falls back to the Render backend otherwise.
 */
function smartApiProxyPlugin() {
  return {
    name: 'smart-api-proxy',
    configureServer(server) {
      server.middlewares.use('/api', async (req, res) => {
        try {
          const localUp = await isLocalPortOpen(3001)
          const targetBase = localUp ? LOCAL_BACKEND : REMOTE_BACKEND
          const targetUrl = `${targetBase}${req.originalUrl}`

          const headers = {}
          for (const [k, v] of Object.entries(req.headers)) {
            const lower = k.toLowerCase()
            if (lower === 'host' || lower === 'connection' || lower === 'content-length') continue
            if (v !== undefined) headers[k] = Array.isArray(v) ? v.join(', ') : v
          }
          if (!localUp) {
            headers['origin'] = 'https://frontend-bgao.onrender.com'
          }

          const hasBody = req.method !== 'GET' && req.method !== 'HEAD'
          const body = hasBody ? await readRequestBody(req) : undefined

          const upstream = await fetch(targetUrl, {
            method: req.method,
            headers,
            body: body && body.length > 0 ? body : undefined,
          })

          res.statusCode = upstream.status
          upstream.headers.forEach((val, key) => {
            const lower = key.toLowerCase()
            if (lower === 'content-encoding' || lower === 'content-length' || lower === 'transfer-encoding' || lower === 'connection') {
              return
            }
            res.setHeader(key, val)
          })

          const buf = Buffer.from(await upstream.arrayBuffer())
          res.end(buf)
        } catch (err) {
          console.error('[Vite API Proxy] Upstream request failed:', err.message)
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: `Backend unreachable from dev proxy: ${err.message}` }))
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), smartApiProxyPlugin()],
})
