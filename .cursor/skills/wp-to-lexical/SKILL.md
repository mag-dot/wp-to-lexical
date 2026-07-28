---
name: wp-to-lexical
description: >-
  Export WordPress posts/pages to Payload CMS Lexical JSON including inline
  images and featured media. Use when migrating WordPress to Payload, converting
  WP HTML to Lexical, exporting Elementor content, downloading inline images for
  CMS import, or running the wp-to-lexical CLI/HTTP service.
---

# WordPress → Payload Lexical

Use the **wp-to-lexical** service (public repo) to migrate WP content into Payload Lexical rich text with inline images.

Repo: https://github.com/mag-dot/wp-to-lexical

## When to use

- Migrating WordPress posts/pages into Payload CMS
- Converting Elementor or classic WP HTML to Lexical
- Exporting / downloading **inline images** (and featured images) with the content
- Pushing an export into a running Payload instance

## Preferred workflow

### 1. Export from WordPress

```bash
npx wp-to-lexical export \
  --origin https://EXAMPLE.com \
  --out ./wp-export \
  --types posts,pages
```

Produces:

```
wp-export/
  manifest.json
  documents/<slug>.json   # html + lexical + images metadata
  media/<slug>/…          # downloaded files
```

### 2. Push into Payload (optional)

```bash
npx wp-to-lexical push \
  --dir ./wp-export \
  --payload-url http://localhost:3000 \
  --api-key "$PAYLOAD_API_KEY"
```

Matches docs by `slug`, uploads media, rewrites Lexical `pending.src` → `{ relationTo: "media", value: id }`.

### 3. Or run as HTTP service

```bash
npx wp-to-lexical serve --port 8787
curl -X POST http://localhost:8787/export \
  -H 'content-type: application/json' \
  -d '{"origin":"https://EXAMPLE.com","types":["post"],"limit":5}'
```

Response includes Lexical JSON plus images as `base64`.

## Library usage

```ts
import {
  cleanWpHtml,
  htmlToLexical,
  exportWordpress,
  remapPendingUploadSrcs,
  resolvePendingUploads,
} from 'wp-to-lexical'

const html = cleanWpHtml(wpRenderedHtml, { origin: 'https://EXAMPLE.com' })
const lexical = await htmlToLexical(html) // <img> → pending upload nodes
```

## Critical rules

1. **Clean before convert** — always run `cleanWpHtml` on Elementor HTML so widgets become semantic blocks with interleaved images.
2. **Prefer full-size URLs** — strip WP `-1024x768` style suffixes before download (default).
3. **Convert while srcs are absolute** — `htmlToLexical` first, then remap `pending.src` to local/export paths or Payload IDs.
4. **Do not invent Lexical upload nodes by hand** unless necessary — use `htmlToLexical` / Payload `data-lexical-upload-*` attributes.
5. **On push**, upload media first, then PATCH content with resolved IDs.

## Inline image pipeline

```
WP HTML (Elementor/classic)
  → cleanWpHtml (semantic HTML + <img>)
  → download images → media/<slug>/
  → htmlToLexical → upload nodes with pending.src
  → remap pending.src → relative paths (export) or media IDs (push)
```

## Agent checklist

Copy and track:

```
- [ ] Confirm WP origin exposes /wp-json/wp/v2/
- [ ] Run export (or POST /export)
- [ ] Verify documents/*.json have lexical.root and images[]
- [ ] Verify media files exist for each images[].relativePath
- [ ] If targeting Payload: push with API key; confirm admin shows uploads in body
```

## Do not

- Paste raw Elementor markup into Payload fields
- Drop `<img>` tags before Lexical conversion (images will be lost)
- Mirror the same Lexical body across locales unless the source language is unknown — write the source locale only
