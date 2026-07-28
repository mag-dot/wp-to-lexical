import { mkdir, writeFile } from 'fs/promises'
import path from 'path'
import { cleanWpHtml, extractImageUrls, rewriteImageSrcs } from './cleanHtml.js'
import { downloadImage } from './images.js'
import { htmlToLexical, remapPendingUploadSrcs } from './lexical.js'
import type {
  ExportManifest,
  ExportOptions,
  ExportedDocument,
  ExportedImage,
} from './types.js'
import { stripHtml } from './utils.js'
import { featuredFromEmbed, fetchAllWpDocuments } from './wpClient.js'

function docType(raw: string | undefined): 'post' | 'page' {
  return raw === 'page' ? 'page' : 'post'
}

export async function exportWordpress(options: ExportOptions): Promise<{
  manifest: ExportManifest
  documents: ExportedDocument[]
}> {
  const origin = options.origin.replace(/\/+$/, '')
  const outDir = path.resolve(options.outDir)
  const log = options.onProgress || (() => undefined)
  const preferFullSize = options.preferFullSize !== false
  const includeFeatured = options.includeFeatured !== false
  const types = options.types?.length ? options.types : (['post', 'page'] as Array<'post' | 'page'>)

  await mkdir(outDir, { recursive: true })
  await mkdir(path.join(outDir, 'documents'), { recursive: true })
  await mkdir(path.join(outDir, 'media'), { recursive: true })

  const wpDocs = await fetchAllWpDocuments({
    origin,
    types,
    limit: options.limit,
    includeFeatured,
    userAgent: options.userAgent,
    onProgress: log,
  })

  log(`Fetched ${wpDocs.length} WordPress documents`)

  const imageCache = new Map<string, ExportedImage>()
  const documents: ExportedDocument[] = []

  for (const wp of wpDocs) {
    const type = docType(wp.type)
    const slug = wp.slug || String(wp.id)
    const title = stripHtml(wp.title.rendered)
    const excerpt = stripHtml(wp.excerpt?.rendered || '')
    const cleaned = cleanWpHtml(wp.content.rendered, { origin, preferFullSize })

    if (!cleaned.trim()) {
      log(`Skip empty content: ${slug}`)
      continue
    }

    const relativeDir = path.posix.join('media', sanitizeSlug(slug))
    const urlToRelative = new Map<string, string>()
    const images: ExportedImage[] = []

    const inlineUrls = extractImageUrls(cleaned)
    let imgIndex = 0
    for (const url of inlineUrls) {
      imgIndex += 1
      try {
        const image = await downloadImage({
          url,
          outDir,
          relativeDir,
          basename: `inline-${String(imgIndex).padStart(2, '0')}`,
          alt: title,
          role: 'inline',
          preferFullSize,
          userAgent: options.userAgent,
          cache: imageCache,
        })
        urlToRelative.set(url, image.relativePath)
        // Also map preferred full-size variant if download rewrote it
        urlToRelative.set(image.sourceUrl, image.relativePath)
        images.push(image)
        log(`  ↓ ${slug}: ${image.relativePath}`)
      } catch (err) {
        log(`  ✗ ${slug}: failed inline image ${url}: ${String(err)}`)
      }
    }

    let featuredImage: ExportedImage | undefined
    if (includeFeatured) {
      const featured = featuredFromEmbed(wp)
      if (featured) {
        try {
          featuredImage = await downloadImage({
            url: featured.url,
            outDir,
            relativeDir,
            basename: 'featured',
            alt: featured.alt,
            role: 'featured',
            preferFullSize,
            userAgent: options.userAgent,
            cache: imageCache,
          })
          if (!images.some((img) => img.sourceUrl === featuredImage!.sourceUrl)) {
            images.push(featuredImage)
          }
          log(`  ★ ${slug}: ${featuredImage.relativePath}`)
        } catch (err) {
          log(`  ✗ ${slug}: featured image failed: ${String(err)}`)
        }
      }
    }

    // Convert while srcs are still absolute so Lexical pending.upload.src matches the download map.
    let lexical = await htmlToLexical(cleaned)
    lexical = remapPendingUploadSrcs(lexical, urlToRelative)
    const html = rewriteImageSrcs(cleaned, urlToRelative)

    const exported: ExportedDocument = {
      wpId: wp.id,
      slug,
      link: wp.link,
      date: wp.date,
      modified: wp.modified,
      type,
      title,
      excerpt,
      html,
      lexical,
      images,
      featuredImage,
    }

    const docPath = path.join('documents', `${sanitizeSlug(slug)}.json`)
    await writeFile(path.join(outDir, docPath), JSON.stringify(exported, null, 2), 'utf8')
    documents.push(exported)
    log(`✓ ${type} ${slug} (${images.length} images)`)
  }

  const manifest: ExportManifest = {
    generatedAt: new Date().toISOString(),
    origin,
    types,
    documentCount: documents.length,
    imageCount: documents.reduce((n, d) => n + d.images.length, 0),
    documents: documents.map((d) => ({
      slug: d.slug,
      type: d.type,
      path: path.posix.join('documents', `${sanitizeSlug(d.slug)}.json`),
      imageCount: d.images.length,
    })),
  }

  await writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8')
  log(`Wrote ${documents.length} documents → ${outDir}`)

  return { manifest, documents }
}

function sanitizeSlug(slug: string): string {
  let decoded = slug
  try {
    decoded = decodeURIComponent(slug)
  } catch {
    /* keep raw */
  }
  // Keep unicode letters/numbers; collapse other punctuation to '-'
  const cleaned = decoded
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 160)
  return cleaned || 'untitled'
}
