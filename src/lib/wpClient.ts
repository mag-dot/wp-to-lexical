import type { WpPost } from './types.js'
import { decodeSlug } from './utils.js'

export type WpClientOptions = {
  origin: string
  userAgent?: string
  includeFeatured?: boolean
}

async function fetchJson<T>(url: string, userAgent: string): Promise<{ data: T; headers: Headers }> {
  const res = await fetch(url, {
    headers: { 'User-Agent': userAgent, Accept: 'application/json' },
  })
  if (!res.ok) {
    throw new Error(`WP fetch failed ${res.status}: ${url}`)
  }
  return { data: (await res.json()) as T, headers: res.headers }
}

export async function fetchWpCollection(
  options: WpClientOptions & {
    type: 'posts' | 'pages'
    limit?: number
    onProgress?: (message: string) => void
  },
): Promise<WpPost[]> {
  const origin = options.origin.replace(/\/+$/, '')
  const userAgent = options.userAgent || 'wp-to-lexical/1.0'
  const embed = options.includeFeatured !== false ? '&_embed=1' : ''
  const fields =
    '_fields=id,slug,link,date,modified,type,title,content,excerpt,featured_media,_links,_embedded'
  const out: WpPost[] = []
  let page = 1

  while (page <= 50) {
    const perPage = Math.min(100, options.limit ? options.limit - out.length : 100)
    if (perPage <= 0) break

    const url = `${origin}/wp-json/wp/v2/${options.type}?per_page=${perPage}&page=${page}&${fields}${embed}`
    options.onProgress?.(`Fetching ${options.type} page ${page}…`)

    let data: WpPost[]
    let headers: Headers
    try {
      ;({ data, headers } = await fetchJson<WpPost[]>(url, userAgent))
    } catch (err) {
      if (page === 1) throw err
      break
    }

    if (!data.length) break
    out.push(...data)

    if (options.limit && out.length >= options.limit) {
      return out.slice(0, options.limit)
    }

    const totalPages = Number(headers.get('X-WP-TotalPages') || 1)
    if (page >= totalPages) break
    page += 1
  }

  return out
}

export async function fetchAllWpDocuments(
  options: WpClientOptions & {
    types?: Array<'post' | 'page'>
    limit?: number
    onProgress?: (message: string) => void
  },
): Promise<WpPost[]> {
  const types = options.types?.length ? options.types : (['post', 'page'] as const)
  const docs: WpPost[] = []

  for (const type of types) {
    const collection = type === 'post' ? 'posts' : 'pages'
    const batch = await fetchWpCollection({
      ...options,
      type: collection,
      limit: options.limit,
    })
    for (const doc of batch) {
      docs.push({ ...doc, type: doc.type || type })
    }
  }

  return docs
}

export function buildWpIndex(posts: WpPost[]): Map<string, WpPost> {
  const map = new Map<string, WpPost>()
  for (const post of posts) {
    const raw = post.slug
    const decoded = decodeSlug(raw)
    for (const key of [raw, decoded, raw.toLowerCase(), decoded.toLowerCase()]) {
      if (key) map.set(key, post)
    }
    try {
      const seg = decodeSlug(
        new URL(post.link).pathname.replace(/\/+$/, '').split('/').pop() || '',
      )
      if (seg) map.set(seg, post)
    } catch {
      /* ignore */
    }
  }
  return map
}

export function featuredFromEmbed(post: WpPost): { url: string; alt: string } | null {
  const media = post._embedded?.['wp:featuredmedia']?.[0]
  const url = media?.source_url
  if (!url) return null
  return {
    url,
    alt: media?.alt_text?.trim() || stripTitle(post.title.rendered) || post.slug,
  }
}

function stripTitle(html: string): string {
  return html.replace(/<[^>]+>/g, '').trim()
}
