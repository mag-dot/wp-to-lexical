import {
  AlignFeature,
  BlockquoteFeature,
  BoldFeature,
  ChecklistFeature,
  convertHTMLToLexical,
  editorConfigFactory,
  HeadingFeature,
  HorizontalRuleFeature,
  IndentFeature,
  InlineCodeFeature,
  ItalicFeature,
  LinkFeature,
  OrderedListFeature,
  ParagraphFeature,
  StrikethroughFeature,
  UnderlineFeature,
  UnorderedListFeature,
  UploadFeature,
} from '@payloadcms/richtext-lexical'
import { JSDOM } from 'jsdom'
import type { SanitizedConfig } from 'payload'
import type { LexicalNode, LexicalState } from './types.js'

let cachedEditorConfig: Awaited<ReturnType<typeof editorConfigFactory.fromFeatures>> | null =
  null

/**
 * Minimal Payload-shaped config so Lexical feature sanitation can resolve
 * upload/link collections without a live CMS.
 */
export function createStubPayloadConfig(): SanitizedConfig {
  return {
    collections: [
      {
        slug: 'media',
        admin: {
          enableRichTextLink: false,
          enableRichTextRelationship: true,
          hidden: false,
        },
        fields: [{ name: 'alt', type: 'text' }],
        upload: true,
      },
      {
        slug: 'posts',
        admin: {
          enableRichTextLink: true,
          enableRichTextRelationship: true,
          hidden: false,
        },
        fields: [{ name: 'title', type: 'text' }],
      },
    ],
    globals: [],
    admin: {
      enableRichTextLink: true,
      enableRichTextRelationship: true,
    },
  } as unknown as SanitizedConfig
}

export async function getStandaloneEditorConfig() {
  if (cachedEditorConfig) return cachedEditorConfig

  cachedEditorConfig = await editorConfigFactory.fromFeatures({
    config: createStubPayloadConfig(),
    features: [
      ParagraphFeature(),
      HeadingFeature({ enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] }),
      BoldFeature(),
      ItalicFeature(),
      UnderlineFeature(),
      StrikethroughFeature(),
      InlineCodeFeature(),
      UnorderedListFeature(),
      OrderedListFeature(),
      ChecklistFeature(),
      BlockquoteFeature(),
      IndentFeature(),
      AlignFeature(),
      LinkFeature(),
      HorizontalRuleFeature(),
      UploadFeature(),
    ],
  })

  return cachedEditorConfig
}

/** Convert cleaned HTML to Payload Lexical JSON (img → pending upload nodes). */
export async function htmlToLexical(html: string): Promise<LexicalState> {
  const editorConfig = await getStandaloneEditorConfig()
  return convertHTMLToLexical({
    editorConfig,
    html,
    JSDOM,
  }) as LexicalState
}

/** Rewrite pending upload src values using a URL → relative-path map. */
export function remapPendingUploadSrcs(
  lexical: LexicalState,
  urlToRelative: Map<string, string>,
): LexicalState {
  const walk = (node: LexicalNode): LexicalNode => {
    let next: LexicalNode = { ...node }

    if (next.type === 'upload' && next.pending?.src) {
      const mapped = urlToRelative.get(next.pending.src)
      if (mapped) {
        next = {
          ...next,
          pending: { ...next.pending, src: mapped },
        }
      }
    }

    if (Array.isArray(next.children)) {
      next = {
        ...next,
        children: next.children.map(walk),
      }
    }

    return next
  }

  if (!lexical.root) return lexical
  return {
    ...lexical,
    root: walk(lexical.root as LexicalNode) as LexicalState['root'],
  }
}

export function countPendingUploads(lexical: LexicalState): number {
  let n = 0
  const walk = (node: LexicalNode | undefined) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'upload' && node.pending?.src) n += 1
    for (const child of node.children || []) walk(child)
  }
  walk(lexical.root as LexicalNode)
  return n
}

/**
 * Replace pending upload nodes with resolved Payload media IDs.
 * Used after media has been uploaded to a target CMS.
 */
export function resolvePendingUploads(
  lexical: LexicalState,
  relativePathToMediaId: Map<string, number | string>,
  relationTo = 'media',
): { state: LexicalState; resolved: number; unresolved: string[] } {
  let resolved = 0
  const unresolved: string[] = []

  const walk = (node: LexicalNode): LexicalNode => {
    if (node.type === 'upload' && node.pending?.src) {
      const src = node.pending.src
      const mediaId = relativePathToMediaId.get(src)
      if (mediaId == null) {
        unresolved.push(src)
        return {
          type: 'paragraph',
          version: 1,
          children: [],
          format: '',
          indent: 0,
          direction: null,
        }
      }
      resolved += 1
      return {
        type: 'upload',
        version: 3,
        format: node.format || '',
        id: node.id,
        relationTo,
        value: mediaId,
        fields: node.fields || {},
      }
    }

    if (Array.isArray(node.children)) {
      return { ...node, children: node.children.map(walk) }
    }
    return node
  }

  if (!lexical.root) return { state: lexical, resolved, unresolved }
  return {
    state: { ...lexical, root: walk(lexical.root as LexicalNode) as LexicalState['root'] },
    resolved,
    unresolved,
  }
}
