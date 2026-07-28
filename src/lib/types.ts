export type WpRendered = { rendered: string }

export type WpPost = {
  id: number
  slug: string
  link: string
  date?: string
  modified?: string
  type?: string
  title: WpRendered
  content: WpRendered
  excerpt: WpRendered
  featured_media?: number
  _embedded?: {
    'wp:featuredmedia'?: Array<{
      source_url?: string
      alt_text?: string
      media_details?: { file?: string; width?: number; height?: number }
    }>
  }
}

export type ExportedImage = {
  /** Absolute source URL on WordPress */
  sourceUrl: string
  /** Relative path inside the export directory, e.g. media/post-slug/01.jpg */
  relativePath: string
  alt: string
  mimeType: string
  bytes: number
  role: 'inline' | 'featured'
}

export type LexicalNode = {
  type?: string
  children?: LexicalNode[]
  pending?: { src?: string; formID?: string }
  relationTo?: string
  value?: number | string | Record<string, unknown>
  id?: string
  fields?: Record<string, unknown>
  format?: string | number
  version?: number
  [key: string]: unknown
}

export type LexicalState = {
  root?: {
    children?: LexicalNode[]
    direction?: string | null
    format?: string | number
    indent?: number
    type?: string
    version?: number
    [key: string]: unknown
  }
}

export type ExportedDocument = {
  wpId: number
  slug: string
  link: string
  date?: string
  modified?: string
  type: 'post' | 'page'
  title: string
  excerpt: string
  /** Cleaned semantic HTML (images rewritten to relative export paths) */
  html: string
  /** Payload Lexical editor state; upload nodes use pending.src → relative media paths */
  lexical: LexicalState
  images: ExportedImage[]
  featuredImage?: ExportedImage
}

export type ExportManifest = {
  generatedAt: string
  origin: string
  types: Array<'post' | 'page'>
  documentCount: number
  imageCount: number
  documents: Array<{
    slug: string
    type: 'post' | 'page'
    path: string
    imageCount: number
  }>
}

export type ExportOptions = {
  origin: string
  outDir: string
  types?: Array<'post' | 'page'>
  /** Limit posts/pages per type (useful for testing). */
  limit?: number
  userAgent?: string
  /** Prefer original WP uploads over resized variants like -1024x768. Default true. */
  preferFullSize?: boolean
  /** Include featured images from `_embed`. Default true. */
  includeFeatured?: boolean
  onProgress?: (message: string) => void
}

export type PushToPayloadOptions = {
  payloadUrl: string
  apiKey?: string
  /** Cookie / JWT Authorization header value if not using API key */
  authorization?: string
  mediaCollection?: string
  postsCollection?: string
  pagesCollection?: string
  contentField?: string
  titleField?: string
  featuredImageField?: string
  /** Match existing docs by this field (default: slug) */
  matchField?: string
  dryRun?: boolean
  onProgress?: (message: string) => void
}
