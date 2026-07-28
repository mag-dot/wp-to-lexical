import { readFile } from 'fs/promises'
import path from 'path'
import { resolvePendingUploads } from './lexical.js'
import type { ExportedDocument, PushToPayloadOptions } from './types.js'

type PayloadDoc = { id: number | string; [key: string]: unknown }

async function payloadFetch(
  options: PushToPayloadOptions,
  pathname: string,
  init: RequestInit = {},
): Promise<Response> {
  const base = options.payloadUrl.replace(/\/+$/, '')
  const headers = new Headers(init.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  if (options.apiKey) headers.set('Authorization', `users API-Key ${options.apiKey}`)
  if (options.authorization) headers.set('Authorization', options.authorization)

  return fetch(`${base}${pathname}`, { ...init, headers })
}

async function findByMatchField(
  options: PushToPayloadOptions,
  collection: string,
  value: string,
): Promise<PayloadDoc | null> {
  const matchField = options.matchField || 'slug'
  const qs = new URLSearchParams({
    limit: '1',
    depth: '0',
    [`where[${matchField}][equals]`]: value,
  })
  const res = await payloadFetch(options, `/api/${collection}?${qs}`)
  if (!res.ok) {
    throw new Error(`Payload find failed ${res.status} ${collection}/${value}`)
  }
  const json = (await res.json()) as { docs?: PayloadDoc[] }
  return json.docs?.[0] || null
}

async function uploadMedia(
  options: PushToPayloadOptions,
  args: {
    filePath: string
    alt: string
    filename: string
  },
): Promise<number | string> {
  const collection = options.mediaCollection || 'media'
  const buffer = await readFile(args.filePath)
  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(buffer)]), args.filename)
  form.append('_payload', JSON.stringify({ alt: args.alt }))

  if (options.dryRun) {
    return `dry-run-${args.filename}`
  }

  const res = await payloadFetch(options, `/api/${collection}`, {
    method: 'POST',
    body: form,
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Media upload failed ${res.status}: ${text.slice(0, 300)}`)
  }
  const json = (await res.json()) as { doc?: PayloadDoc; id?: number | string }
  const id = json.doc?.id ?? json.id
  if (id == null) throw new Error('Media upload response missing id')
  return id
}

/**
 * Push a previously written export directory into a running Payload CMS.
 * Uploads media first, then patches matching posts/pages with resolved Lexical content.
 */
export async function pushExportToPayload(
  exportDir: string,
  documents: ExportedDocument[],
  options: PushToPayloadOptions,
): Promise<{ updated: number; mediaUploaded: number; missing: string[] }> {
  const log = options.onProgress || (() => undefined)
  const contentField = options.contentField || 'content'
  const titleField = options.titleField || 'title'
  const featuredField = options.featuredImageField || 'featuredImage'
  const postsCollection = options.postsCollection || 'posts'
  const pagesCollection = options.pagesCollection || 'pages'

  let updated = 0
  let mediaUploaded = 0
  const missing: string[] = []
  const mediaCache = new Map<string, number | string>()

  for (const doc of documents) {
    const collection = doc.type === 'page' ? pagesCollection : postsCollection
    const existing = await findByMatchField(options, collection, doc.slug)
    if (!existing) {
      log(`- ${doc.slug}: no matching ${collection} doc`)
      missing.push(doc.slug)
      continue
    }

    const relativePathToMediaId = new Map<string, number | string>()

    for (const image of doc.images) {
      const cached = mediaCache.get(image.sourceUrl)
      if (cached != null) {
        relativePathToMediaId.set(image.relativePath, cached)
        continue
      }

      const filePath = path.join(exportDir, ...image.relativePath.split('/'))
      const filename = path.basename(image.relativePath)
      const mediaId = await uploadMedia(options, {
        filePath,
        alt: image.alt || doc.title,
        filename,
      })
      mediaCache.set(image.sourceUrl, mediaId)
      relativePathToMediaId.set(image.relativePath, mediaId)
      mediaUploaded += 1
      log(`  ↑ media ${filename} → ${mediaId}`)
    }

    const { state, resolved, unresolved } = resolvePendingUploads(
      structuredClone(doc.lexical),
      relativePathToMediaId,
      options.mediaCollection || 'media',
    )

    if (unresolved.length) {
      log(`  ! ${doc.slug}: ${unresolved.length} unresolved images`)
    }

    const data: Record<string, unknown> = {
      [contentField]: state,
    }
    if (titleField && doc.title) data[titleField] = doc.title
    if (doc.featuredImage) {
      const featuredId = relativePathToMediaId.get(doc.featuredImage.relativePath)
      if (featuredId != null) data[featuredField] = featuredId
    }

    if (!options.dryRun) {
      const res = await payloadFetch(options, `/api/${collection}/${existing.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!res.ok) {
        const text = await res.text()
        throw new Error(`Update failed ${collection}/${doc.slug}: ${res.status} ${text.slice(0, 300)}`)
      }
    }

    log(`✓ ${doc.slug}: content updated (${resolved} uploads)`)
    updated += 1
  }

  return { updated, mediaUploaded, missing }
}
