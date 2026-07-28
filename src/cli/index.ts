#!/usr/bin/env node
import { mkdir, readFile, readdir } from 'fs/promises'
import path from 'path'
import { exportWordpress } from '../lib/export.js'
import { pushExportToPayload } from '../lib/pushToPayload.js'
import type { ExportedDocument } from '../lib/types.js'

function usage(): never {
  console.log(`wp-to-lexical — WordPress → Payload Lexical exporter (with inline images)

Usage:
  wp-to-lexical export --origin <url> --out <dir> [options]
  wp-to-lexical push --dir <export-dir> --payload-url <url> [options]
  wp-to-lexical serve [--port 8787]

Export options:
  --origin <url>          WordPress site origin (required)
  --out <dir>             Output directory (required)
  --types posts,pages     Document types (default: posts,pages)
  --limit <n>             Max docs per type
  --no-featured           Skip featured images
  --no-full-size          Keep WP resized image URLs

Push options:
  --dir <path>            Export directory from \`export\`
  --payload-url <url>     Payload CMS base URL
  --api-key <key>         Payload API key (users API-Key …)
  --media <slug>          Media collection (default: media)
  --posts <slug>          Posts collection (default: posts)
  --pages <slug>          Pages collection (default: pages)
  --content-field <name>  Rich text field (default: content)
  --dry-run               Upload nothing; log actions only

Serve options:
  --port <n>              HTTP port (default: 8787)
`)
  process.exit(1)
}

function argValue(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name)
  if (idx === -1) return undefined
  return args[idx + 1]
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name)
}

async function loadDocuments(exportDir: string): Promise<ExportedDocument[]> {
  const docsDir = path.join(exportDir, 'documents')
  const files = (await readdir(docsDir)).filter((f) => f.endsWith('.json'))
  const docs: ExportedDocument[] = []
  for (const file of files) {
    const raw = await readFile(path.join(docsDir, file), 'utf8')
    docs.push(JSON.parse(raw) as ExportedDocument)
  }
  return docs
}

async function cmdExport(args: string[]) {
  const origin = argValue(args, '--origin')
  const out = argValue(args, '--out')
  if (!origin || !out) usage()

  const typesRaw = argValue(args, '--types') || 'posts,pages'
  const types = typesRaw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t === 'pages' || t === 'page' ? 'page' : 'post')) as Array<'post' | 'page'>

  const limitRaw = argValue(args, '--limit')
  await mkdir(out, { recursive: true })

  const { manifest } = await exportWordpress({
    origin,
    outDir: out,
    types,
    limit: limitRaw ? Number(limitRaw) : undefined,
    includeFeatured: !hasFlag(args, '--no-featured'),
    preferFullSize: !hasFlag(args, '--no-full-size'),
    onProgress: (msg) => console.log(msg),
  })

  console.log(
    `\nDone. ${manifest.documentCount} documents, ${manifest.imageCount} images → ${path.resolve(out)}`,
  )
}

async function cmdPush(args: string[]) {
  const dir = argValue(args, '--dir')
  const payloadUrl = argValue(args, '--payload-url') || process.env.PAYLOAD_URL
  if (!dir || !payloadUrl) usage()

  const documents = await loadDocuments(dir)
  const result = await pushExportToPayload(dir, documents, {
    payloadUrl,
    apiKey: argValue(args, '--api-key') || process.env.PAYLOAD_API_KEY,
    mediaCollection: argValue(args, '--media') || process.env.PAYLOAD_MEDIA_COLLECTION || 'media',
    postsCollection: argValue(args, '--posts') || process.env.PAYLOAD_POSTS_COLLECTION || 'posts',
    pagesCollection: argValue(args, '--pages') || process.env.PAYLOAD_PAGES_COLLECTION || 'pages',
    contentField: argValue(args, '--content-field') || process.env.PAYLOAD_CONTENT_FIELD || 'content',
    dryRun: hasFlag(args, '--dry-run'),
    onProgress: (msg) => console.log(msg),
  })

  console.log(
    `\nDone. updated=${result.updated} media=${result.mediaUploaded} missing=${result.missing.length}`,
  )
}

async function cmdServe(args: string[]) {
  const { startServer } = await import('../server/index.js')
  const port = Number(argValue(args, '--port') || process.env.PORT || 8787)
  await startServer(port)
}

async function main() {
  const [, , command, ...rest] = process.argv
  if (!command || command === '--help' || command === '-h') usage()

  if (command === 'export') return cmdExport(rest)
  if (command === 'push') return cmdPush(rest)
  if (command === 'serve') return cmdServe(rest)
  usage()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
