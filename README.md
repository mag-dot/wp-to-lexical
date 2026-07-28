# wp-to-lexical

Export WordPress posts and pages to **Payload CMS Lexical** JSON — including **inline images** and featured media.

Built from the LexGo Academy WP → Payload migration. Works as:

- **CLI** — write an export directory (`manifest.json`, `documents/*.json`, `media/**`)
- **HTTP service** — `POST /export` returns Lexical + base64 media
- **Library** — `cleanWpHtml`, `htmlToLexical`, `exportWordpress`, `pushExportToPayload`

## Install

```bash
npm install -g wp-to-lexical
# or
npx wp-to-lexical export --origin https://example.com --out ./export
```

Requires Node.js ≥ 20.9.

## CLI

### Export

```bash
wp-to-lexical export \
  --origin https://lexgoacademy.com \
  --out ./export \
  --types posts,pages
```

Options:

| Flag | Meaning |
|------|---------|
| `--origin` | WordPress site origin (required) |
| `--out` | Output directory (required) |
| `--types posts,pages` | WP REST collections |
| `--limit N` | Cap docs per type |
| `--no-featured` | Skip featured images |
| `--no-full-size` | Keep resized URLs (`-1024x768`) |

### Push into Payload

```bash
wp-to-lexical push \
  --dir ./export \
  --payload-url http://localhost:3000 \
  --api-key "$PAYLOAD_API_KEY"
```

Uploads `media/**` to the Payload media collection, rewrites Lexical upload nodes from `pending.src` → media IDs, then PATCHes matching docs by `slug`.

### HTTP service

```bash
wp-to-lexical serve --port 8787
# or: npm start
```

```bash
curl -s http://localhost:8787/health
curl -s -X POST http://localhost:8787/export \
  -H 'content-type: application/json' \
  -d '{"origin":"https://example.com","types":["post"],"limit":2}'
```

## Export layout

```
export/
  manifest.json
  documents/
    my-post.json      # title, html, lexical, images[]
  media/
    my-post/
      featured-….jpg
      inline-01-….jpg
```

Each document’s Lexical state uses Payload upload nodes with `pending.src` pointing at relative media paths. After `push`, those become `{ relationTo: "media", value: <id> }`.

## Library

```ts
import {
  cleanWpHtml,
  htmlToLexical,
  exportWordpress,
  pushExportToPayload,
} from 'wp-to-lexical'

const html = cleanWpHtml(wpHtml, { origin: 'https://example.com' })
const lexical = await htmlToLexical(html)

await exportWordpress({
  origin: 'https://example.com',
  outDir: './export',
  types: ['post'],
})
```

## How inline images work

1. Strip Elementor chrome → semantic HTML with interleaved `<img>` tags
2. Prefer full-size WP upload URLs (drop `-WxH` suffixes)
3. Download images into `media/<slug>/`
4. `convertHTMLToLexical` turns `<img>` into Lexical **pending upload** nodes
5. Remap `pending.src` to export-relative paths (or Payload media IDs on push)

## Cursor skill

This repo ships a Cursor Agent skill at [`.cursor/skills/wp-to-lexical/SKILL.md`](.cursor/skills/wp-to-lexical/SKILL.md). Copy it to `~/.cursor/skills/wp-to-lexical/` to use across projects.

## License

MIT
