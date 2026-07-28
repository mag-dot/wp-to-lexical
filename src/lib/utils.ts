export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#8211;/g, '–')
    .replace(/&#8216;/g, '‘')
    .replace(/&#8217;/g, '’')
    .replace(/&#8220;/g, '“')
    .replace(/&#8221;/g, '”')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

export function absUrl(src: string, origin: string): string {
  if (src.startsWith('http://') || src.startsWith('https://')) return src
  return new URL(src, origin).href
}

/** Prefer original over -1024x768 / -590x370 sized variants when possible. */
export function preferFullSizeWpUrl(url: string): string {
  try {
    const u = new URL(url)
    u.pathname = u.pathname.replace(/-\d+x\d+(?=\.(jpe?g|png|webp|gif)$)/i, '')
    return u.href
  } catch {
    return url
  }
}

export function decodeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug)
  } catch {
    return slug
  }
}

export function sanitizeFilename(input: string): string {
  return (
    input
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}._-]+/gu, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 120) || 'image'
  )
}

export function extFromMimeOrUrl(mimeType: string, url: string): string {
  const fromUrl = (() => {
    try {
      return new URL(url).pathname.match(/\.(jpe?g|png|webp|gif|svg)$/i)?.[0] || ''
    } catch {
      return ''
    }
  })()
  if (fromUrl) return fromUrl.toLowerCase()
  if (mimeType === 'image/png') return '.png'
  if (mimeType === 'image/webp') return '.webp'
  if (mimeType === 'image/gif') return '.gif'
  if (mimeType === 'image/svg+xml') return '.svg'
  return '.jpg'
}
