import { JSDOM } from 'jsdom'
import { absUrl, preferFullSizeWpUrl, stripHtml } from './utils.js'

function imgSrc(img: Element, origin: string, preferFullSize: boolean): string | null {
  const raw =
    img.getAttribute('src') ||
    img.getAttribute('data-src') ||
    img.getAttribute('data-lazy-src') ||
    img.getAttribute('data-full-url') ||
    ''
  if (!raw || raw.startsWith('data:')) return null
  const absolute = absUrl(raw, origin)
  return preferFullSize ? preferFullSizeWpUrl(absolute) : absolute
}

export type CleanWpHtmlOptions = {
  origin: string
  preferFullSize?: boolean
}

/**
 * Turn Elementor (or classic) WP HTML into clean semantic HTML for Lexical.
 * Images are preserved as interleaved `<img src="absolute-url" alt="...">`.
 */
export function cleanWpHtml(raw: string, options: CleanWpHtmlOptions): string {
  const preferFullSize = options.preferFullSize !== false
  const dom = new JSDOM(`<div id="root">${raw}</div>`)
  const doc = dom.window.document
  const root = doc.getElementById('root')
  if (!root) return ''

  for (const el of root.querySelectorAll('script, style, noscript, iframe, svg, form')) {
    el.remove()
  }

  const parts: string[] = []
  const seenText = new Set<string>()
  const seenImg = new Set<string>()

  const pushText = (html: string) => {
    const trimmed = html.replace(/\s+/g, ' ').trim()
    if (!trimmed) return
    const key = stripHtml(trimmed)
    if (!key || key.length < 2) return
    if (seenText.has(key)) return
    seenText.add(key)
    parts.push(trimmed)
  }

  const pushImg = (img: Element) => {
    const src = imgSrc(img, options.origin, preferFullSize)
    if (!src || seenImg.has(src)) return
    seenImg.add(src)
    const alt = (img.getAttribute('alt') || '').trim()
    const safeAlt = alt.replace(/"/g, '&quot;')
    parts.push(`<img src="${src}" alt="${safeAlt}">`)
  }

  // Walk Elementor widgets in document order so images stay interleaved with text
  const widgets = root.querySelectorAll(
    '.elementor-widget-text-editor, .elementor-widget-heading, .elementor-widget-image, .entry-content, .post-content',
  )

  if (widgets.length) {
    for (const widget of widgets) {
      const container =
        widget.querySelector('.elementor-widget-container') || (widget as Element)
      const clone = container.cloneNode(true) as Element

      if (widget.classList.contains('elementor-widget-image')) {
        for (const img of clone.querySelectorAll('img')) pushImg(img)
        continue
      }

      const walk = (node: Element) => {
        for (const child of Array.from(node.children)) {
          const tag = child.tagName.toLowerCase()
          if (tag === 'img') {
            pushImg(child)
            continue
          }
          if (
            /^h[1-6]$/.test(tag) ||
            tag === 'p' ||
            tag === 'ul' ||
            tag === 'ol' ||
            tag === 'blockquote'
          ) {
            for (const img of child.querySelectorAll('img')) pushImg(img)
            const copy = child.cloneNode(true) as Element
            for (const img of copy.querySelectorAll('img')) img.remove()
            const inner = copy.innerHTML
              .replace(/<\/?span[^>]*>/gi, '')
              .replace(/\s+/g, ' ')
              .trim()
            if (stripHtml(inner)) pushText(`<${tag}>${inner}</${tag}>`)
            continue
          }
          if (tag === 'div' || tag === 'figure' || tag === 'a') {
            walk(child)
          }
        }
      }
      walk(clone)
    }
  } else {
    for (const block of root.querySelectorAll(
      'h1,h2,h3,h4,h5,h6,p,ul,ol,blockquote,img,figure',
    )) {
      if (block.tagName === 'IMG') {
        pushImg(block)
      } else if (block.tagName === 'FIGURE') {
        for (const img of block.querySelectorAll('img')) pushImg(img)
      } else {
        const tag = block.tagName.toLowerCase()
        const copy = block.cloneNode(true) as Element
        for (const img of copy.querySelectorAll('img')) img.remove()
        const inner = copy.innerHTML.replace(/<\/?span[^>]*>/gi, '').trim()
        if (stripHtml(inner)) pushText(`<${tag}>${inner}</${tag}>`)
      }
    }
  }

  if (!parts.length) {
    const text = stripHtml(root.innerHTML)
    if (text) parts.push(`<p>${text}</p>`)
  }

  return parts.join('\n')
}

/** Collect absolute image URLs from cleaned HTML in document order. */
export function extractImageUrls(html: string): string[] {
  const dom = new JSDOM(`<div id="root">${html}</div>`)
  const root = dom.window.document.getElementById('root')
  if (!root) return []
  const urls: string[] = []
  const seen = new Set<string>()
  for (const img of root.querySelectorAll('img')) {
    const src = img.getAttribute('src')
    if (!src || seen.has(src)) continue
    seen.add(src)
    urls.push(src)
  }
  return urls
}

/** Rewrite absolute image URLs to relative export paths. */
export function rewriteImageSrcs(
  html: string,
  urlToRelative: Map<string, string>,
): string {
  const dom = new JSDOM(`<div id="root">${html}</div>`)
  const root = dom.window.document.getElementById('root')
  if (!root) return html
  for (const img of root.querySelectorAll('img')) {
    const src = img.getAttribute('src')
    if (!src) continue
    const relative = urlToRelative.get(src)
    if (relative) img.setAttribute('src', relative)
  }
  return root.innerHTML
}
