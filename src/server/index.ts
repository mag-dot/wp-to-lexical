import { createServer, type IncomingMessage, type ServerResponse } from 'http'
import { mkdtemp, readFile, rm } from 'fs/promises'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'
import { exportWordpress } from '../lib/export.js'
import type { ExportOptions } from '../lib/types.js'

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  if (!chunks.length) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  const payload = JSON.stringify(body, null, 2)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  })
  res.end(payload)
}

export async function startServer(port = 8787) {
  const server = createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        })
        res.end()
        return
      }

      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)

      if (req.method === 'GET' && url.pathname === '/health') {
        sendJson(res, 200, { ok: true, service: 'wp-to-lexical' })
        return
      }

      if (req.method === 'GET' && url.pathname === '/') {
        sendJson(res, 200, {
          service: 'wp-to-lexical',
          endpoints: {
            'GET /health': 'liveness',
            'POST /export': {
              body: {
                origin: 'https://example.com',
                types: ['post', 'page'],
                limit: 10,
                includeFeatured: true,
                preferFullSize: true,
              },
            },
          },
        })
        return
      }

      if (req.method === 'POST' && url.pathname === '/export') {
        const body = await readJsonBody(req)
        const origin = String(body.origin || '')
        if (!origin) {
          sendJson(res, 400, { error: 'origin is required' })
          return
        }

        const tmp = await mkdtemp(path.join(os.tmpdir(), 'wp-to-lexical-'))
        try {
          const options: ExportOptions = {
            origin,
            outDir: tmp,
            types: Array.isArray(body.types)
              ? (body.types as Array<'post' | 'page'>)
              : undefined,
            limit: body.limit != null ? Number(body.limit) : undefined,
            includeFeatured: body.includeFeatured !== false,
            preferFullSize: body.preferFullSize !== false,
            onProgress: (msg) => console.log(msg),
          }

          const { manifest, documents } = await exportWordpress(options)

          // Inline media as base64 so the HTTP response is self-contained
          const withMedia = []
          for (const doc of documents) {
            const images = []
            for (const image of doc.images) {
              const buf = await readFile(path.join(tmp, ...image.relativePath.split('/')))
              images.push({
                ...image,
                base64: buf.toString('base64'),
              })
            }
            withMedia.push({ ...doc, images })
          }

          sendJson(res, 200, { manifest, documents: withMedia })
        } finally {
          await rm(tmp, { recursive: true, force: true })
        }
        return
      }

      sendJson(res, 404, { error: 'not found' })
    } catch (err) {
      console.error(err)
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) })
    }
  })

  await new Promise<void>((resolve) => {
    server.listen(port, () => resolve())
  })

  console.log(`wp-to-lexical listening on http://localhost:${port}`)
  return server
}

const isDirect =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1])

if (isDirect) {
  const port = Number(process.env.PORT || 8787)
  startServer(port).catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
