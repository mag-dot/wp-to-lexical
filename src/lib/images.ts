import { createHash } from 'crypto'
import { mkdir, writeFile } from 'fs/promises'
import path from 'path'
import type { ExportedImage } from './types.js'
import { extFromMimeOrUrl, preferFullSizeWpUrl, sanitizeFilename } from './utils.js'

export type DownloadImageOptions = {
  url: string
  outDir: string
  relativeDir: string
  basename: string
  alt?: string
  role: 'inline' | 'featured'
  preferFullSize?: boolean
  userAgent?: string
  cache?: Map<string, ExportedImage>
}

export async function downloadImage(options: DownloadImageOptions): Promise<ExportedImage> {
  const preferFullSize = options.preferFullSize !== false
  const sourceUrl = preferFullSize ? preferFullSizeWpUrl(options.url) : options.url
  const cached = options.cache?.get(sourceUrl)
  if (cached) {
    return { ...cached, role: options.role, alt: options.alt || cached.alt }
  }

  const res = await fetch(sourceUrl, {
    headers: { 'User-Agent': options.userAgent || 'wp-to-lexical/1.0' },
  })
  if (!res.ok) {
    throw new Error(`Image download failed ${res.status}: ${sourceUrl}`)
  }

  const mimeType = res.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg'
  const buffer = Buffer.from(await res.arrayBuffer())
  const hash = createHash('sha1').update(buffer).digest('hex').slice(0, 8)
  const ext = extFromMimeOrUrl(mimeType, sourceUrl)
  const filename = `${sanitizeFilename(options.basename)}-${hash}${ext}`
  const relativePath = path.posix.join(options.relativeDir.replace(/\\/g, '/'), filename)
  const absolutePath = path.join(options.outDir, ...relativePath.split('/'))

  await mkdir(path.dirname(absolutePath), { recursive: true })
  await writeFile(absolutePath, buffer)

  const image: ExportedImage = {
    sourceUrl,
    relativePath,
    alt: options.alt || '',
    mimeType,
    bytes: buffer.length,
    role: options.role,
  }

  options.cache?.set(sourceUrl, image)
  return image
}
