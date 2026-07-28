import { describe, expect, it } from 'vitest'
import { cleanWpHtml, extractImageUrls } from '../src/lib/cleanHtml.js'
import { preferFullSizeWpUrl, stripHtml } from '../src/lib/utils.js'
import { htmlToLexical, countPendingUploads, remapPendingUploadSrcs } from '../src/lib/lexical.js'

const ORIGIN = 'https://example.com'

describe('preferFullSizeWpUrl', () => {
  it('strips WP size suffixes', () => {
    expect(
      preferFullSizeWpUrl('https://example.com/wp-content/uploads/2024/01/photo-1024x768.jpg'),
    ).toBe('https://example.com/wp-content/uploads/2024/01/photo.jpg')
  })
})

describe('cleanWpHtml', () => {
  it('keeps interleaved Elementor text and images', () => {
    const raw = `
      <div class="elementor-widget-text-editor">
        <div class="elementor-widget-container"><p>Hello <strong>world</strong></p></div>
      </div>
      <div class="elementor-widget-image">
        <div class="elementor-widget-container">
          <img src="/wp-content/uploads/a-300x200.jpg" alt="A" data-full-url="https://example.com/wp-content/uploads/a.jpg">
        </div>
      </div>
      <div class="elementor-widget-text-editor">
        <div class="elementor-widget-container"><p>More text</p></div>
      </div>
    `
    const cleaned = cleanWpHtml(raw, { origin: ORIGIN })
    expect(cleaned).toContain('<p>Hello <strong>world</strong></p>')
    expect(cleaned).toContain('<p>More text</p>')
    expect(cleaned).toContain('src="https://example.com/wp-content/uploads/a.jpg"')
    expect(extractImageUrls(cleaned)).toHaveLength(1)
  })

  it('handles classic post content', () => {
    const raw = `
      <div class="entry-content">
        <h2>Title</h2>
        <p>Body</p>
        <figure><img src="https://example.com/wp-content/uploads/pic.png" alt="Pic"></figure>
      </div>
    `
    const cleaned = cleanWpHtml(raw, { origin: ORIGIN })
    expect(stripHtml(cleaned)).toContain('Title')
    expect(stripHtml(cleaned)).toContain('Body')
    expect(extractImageUrls(cleaned)[0]).toContain('pic.png')
  })
})

describe('htmlToLexical', () => {
  it('converts paragraphs and pending upload images', async () => {
    const html = `
      <p>Hello</p>
      <img src="https://example.com/media/photo.jpg" alt="Photo">
      <p>World</p>
    `
    const lexical = await htmlToLexical(html)
    expect(lexical.root?.children?.length).toBeGreaterThan(0)
    expect(countPendingUploads(lexical)).toBe(1)

    const remapped = remapPendingUploadSrcs(
      lexical,
      new Map([['https://example.com/media/photo.jpg', 'media/demo/photo.jpg']]),
    )
    expect(countPendingUploads(remapped)).toBe(1)
    const json = JSON.stringify(remapped)
    expect(json).toContain('media/demo/photo.jpg')
    expect(json).not.toContain('https://example.com/media/photo.jpg')
  }, 30_000)
})
