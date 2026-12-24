/**
 * What a collection is, spelled once — the tables it lives in, the addresses it takes on
 * the website, the list's search and a shelf's tag filter as a URL carries them, and what
 * counts as a name, a mark and a tag.
 *
 * A collection is a named set of images, and since the boards were dropped (0012) it is
 * what the site is made of. Each image belongs to exactly one shelf, takes that shelf's
 * rating, and carries whichever of that shelf's own tags (0013) have been put on it.
 *
 * It imports `@common/search`'s rating vocabulary and `@common/tags`'s `parseTagInput`,
 * neither of which imports anything, so it can sit under `@common/storage` without a
 * cycle.
 */

import { asRating, isRestricted, RATING_NAME, type Rating } from '@common/search'
import { markColor, parseTagInput } from '@common/tags'

/**
 * The two tables, spelled here and interpolated as identifiers by
 * `@common/data/collections` — invariant 10. A table name written into a query is a table
 * name that can be typed wrong.
 */
export const COLLECTION_TABLES = {
  collections: 'collections',
  posts: 'collection_posts',
  /** A shelf's own words (0013), which are not the board-wide `tags` vocabulary — see the
   *  migration for why those two are different tables and not one. */
  tags: 'collection_tags',
  postTags: 'collection_post_tags',
} as const

/**
 * Object prefixes, under the one bucket. A collection's images are not
 * filed per collection — `collections/posts/<md5>.<ext>` and not
 * `collections/<id>/posts/…` — because `collection_posts.file_name` is unique across the
 * whole table: an image is in exactly one collection, so its name already identifies it,
 * and a per-collection folder would mean that moving a row between shelves moved two
 * stored objects with it.
 */
export const COLLECTION_POST_PREFIX = 'collections/posts'
export const COLLECTION_THUMB_PREFIX = 'collections/thumbs'

/** Where the shelf list lives on the website. The only place this path is spelled. */
export const COLLECTIONS_PATH = '/collections'

/**
 * The shelf list's search, as its URL carries it: `?q=` a piece of the name, `?rating=`
 * a tier by its query name (`general`, `r18`), `?ai=1` or `?ai=0`. Spelled here and read
 * back by `readCollectionFilter`, so the form that writes them and the page that reads them
 * cannot disagree.
 */
export const COLLECTION_FILTER_PARAMS = { name: 'q', rating: 'rating', ai: 'ai' } as const

export type CollectionListFilter = { name?: string; rating?: Rating; isAi?: boolean }

/** The shelf list, narrowed by `filter` — every field optional, an empty one left out. */
export function collectionsHref(filter: CollectionListFilter = {}): string {
  const params = new URLSearchParams()
  const name = filter.name?.trim()
  if (name) params.set(COLLECTION_FILTER_PARAMS.name, name)
  if (filter.rating) params.set(COLLECTION_FILTER_PARAMS.rating, RATING_NAME[filter.rating])
  if (filter.isAi !== undefined) params.set(COLLECTION_FILTER_PARAMS.ai, filter.isAi ? '1' : '0')
  const query = params.toString()
  return query ? `${COLLECTIONS_PATH}?${query}` : COLLECTIONS_PATH
}

/**
 * The filter a page's `searchParams` carry. Loose on the way in, as `asRating` is: a
 * value it does not recognise is dropped rather than refused, so a hand-edited URL costs
 * that one filter and never the page.
 */
export function readCollectionFilter(
  params: Record<string, string | string[] | undefined>
): CollectionListFilter {
  const one = (key: string) => {
    const raw = params[key]
    return typeof raw === 'string' ? raw.trim() : ''
  }
  const name = one(COLLECTION_FILTER_PARAMS.name).slice(0, COLLECTION_NAME_MAX)
  const rating = asRating(`rating:${one(COLLECTION_FILTER_PARAMS.rating)}`) ?? undefined
  const ai = one(COLLECTION_FILTER_PARAMS.ai)
  return {
    ...(name ? { name } : {}),
    ...(rating ? { rating } : {}),
    ...(ai === '1' || ai === '0' ? { isAi: ai === '1' } : {}),
  }
}

/**
 * The parameter a shelf's own page takes, and the only one it takes: the tags an image
 * must carry to be drawn. Space-separated, which `URLSearchParams` writes as `+` —
 * `?tags=blue_hair+landscape`.
 */
export const COLLECTION_TAG_PARAM = 'tags'

/**
 * One collection's contents, narrowed to the images carrying **every** one of `tags` and
 * **none** of `not`.
 *
 * AND rather than OR, which is what a pill bar is for: each pill you add is a further
 * question about the same image, and a set that grows as you narrow it would be the one
 * thing a filter must not do. Names are written as typed — they are already normalized by
 * `readCollectionTagName` on the way into the table, so the URL and the row agree.
 */
export function collectionHref(id: number, filter: Partial<CollectionTagFilter> = {}): string {
  const params = new URLSearchParams()
  if (filter.tags?.length) params.set(COLLECTION_TAG_PARAM, filter.tags.join(' '))
  if (filter.not?.length) params.set(COLLECTION_EXCLUDE_PARAM, filter.not.join(' '))
  const search = params.toString()
  return search ? `${COLLECTIONS_PATH}/${id}?${search}` : `${COLLECTIONS_PATH}/${id}`
}

/** The tags an image must *not* carry — `?not=sketch`. Its own parameter rather than a `-`
 *  prefix inside `tags`, so the pill bar can say "excluded" with a look instead of a sign. */
export const COLLECTION_EXCLUDE_PARAM = 'not'

/**
 * A shelf's tag filter: every one of `tags` and none of `not`. A name is in one list or
 * neither — `cycleCollectionTag` keeps it that way, and `readCollectionTags` settles a URL
 * naming one in both in favour of `tags`.
 */
export type CollectionTagFilter = { tags: readonly string[]; not: readonly string[] }

/** Where a pill stands in a filter: off, included or excluded. */
export type CollectionTagState = 'off' | 'in' | 'out'

/** As many tags as a shelf's URL may name, both lists together. A bound rather than a
 *  belief: the parameters arrive from the open web and become a condition per name. */
export const COLLECTION_TAG_FILTER_MAX = 16

function names(raw: string | string[] | undefined): string[] {
  const value = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.join(' ') : ''
  return parseTagInput(value).tags
}

/**
 * The filter a shelf page's `searchParams` carry, as names. Loose the way
 * `readCollectionFilter` is: a token that could not be a tag name is dropped rather than
 * refusing the page, since the only thing on the other side of a hand-edited URL is an
 * image grid.
 */
export function readCollectionTags(
  params: Record<string, string | string[] | undefined>
): { tags: string[]; not: string[] } {
  const tags = names(params[COLLECTION_TAG_PARAM]).slice(0, COLLECTION_TAG_FILTER_MAX)
  const not = names(params[COLLECTION_EXCLUDE_PARAM])
    .filter((name) => !tags.includes(name))
    .slice(0, COLLECTION_TAG_FILTER_MAX - tags.length)
  return { tags, not }
}

export function collectionTagState(filter: CollectionTagFilter, name: string): CollectionTagState {
  return filter.tags.includes(name) ? 'in' : filter.not.includes(name) ? 'out' : 'off'
}

/**
 * What one press on a pill means: off → included → excluded → off. A cycle on the one pill
 * rather than a second control or a `-` typed in front of the name, so the bar stays a row of
 * words and the state is the pill's look.
 *
 * Here rather than in the component drawing the pills so that the website and the desktop
 * app agree about what a pill does, and so the address a pill points at is still spelled in
 * the one module that spells a collection's addresses (invariant 8).
 */
export function cycleCollectionTag(
  filter: CollectionTagFilter,
  name: string
): { tags: string[]; not: string[] } {
  const tags = filter.tags.filter((tag) => tag !== name)
  const not = filter.not.filter((tag) => tag !== name)
  const state = collectionTagState(filter, name)
  if (state === 'off') tags.push(name)
  if (state === 'in') not.push(name)
  return { tags, not }
}

/**
 * One image in it. Nested under the collection rather than addressed on its own, because a
 * collection post has no existence outside its shelf — the page's way back, its heading
 * and its prev/next walk are all that collection's, and a flat `/collection-posts/<id>`
 * would have to read the row before it could say where "back" went.
 */
export function collectionPostHref(collectionId: number, postId: number): string {
  return `${COLLECTIONS_PATH}/${collectionId}/${postId}`
}

type RatedShelf = { rating: Rating; parent_rating?: Rating | null }

/** The tier a shelf is actually shown at — its own, or for a sub collection its parent's
 *  when that one is restricted (0017): a sub collection's rating narrows and never lifts. */
export function shelfRating(shelf: RatedShelf): Rating {
  return shelf.parent_rating != null && isRestricted(shelf.parent_rating)
    ? shelf.parent_rating
    : shelf.rating
}

/** Whether a shelf is behind the NSFW setting, its parent's rating included. */
export function shelfRestricted(shelf: RatedShelf): boolean {
  return isRestricted(shelfRating(shelf))
}

/** As long a name as the shelf card can draw without wrapping to three lines. */
export const COLLECTION_NAME_MAX = 64

/** The one control character above the space, which a regex range would have to spell
 *  as an escape — every other one is simply anything below `' '`. */
const DEL = '\u007f'

/**
 * A collection's name, as it will be stored, or why it cannot be.
 *
 * Prose, not a tag: a person names a shelf `Ukiyo-e studies`, with the capital and the
 * hyphen and the space. So the rules are only the ones a stored name genuinely needs —
 * trimmed, inner whitespace collapsed to single spaces (so two names cannot differ by an
 * invisible run of them), no control characters, and a length. Case is kept as typed and
 * ignored for uniqueness, which the unique index on `lower(name)` does: `Sketches` and
 * `sketches` are one shelf spelled two ways, and refusing the second is the useful answer.
 *
 * Shaped like `readTagName` (`@common/data/tags`) — a value or a sentence — because both
 * are read by an IPC handler whose job is to show that sentence to whoever typed it.
 */
export function readCollectionName(raw: string): { name: string } | { error: string } {
  const cleaned = [...raw]
    .map((ch) => (ch < ' ' || ch === DEL ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return { error: 'Type a name for the collection.' }
  if (cleaned.length > COLLECTION_NAME_MAX) {
    return { error: `That name is too long (max ${COLLECTION_NAME_MAX} characters).` }
  }
  return { name: cleaned }
}

/** Graphemes, not characters: a mark is usually an emoji, and 🧑‍🎨 is five UTF-16 units. */
export const COLLECTION_MARK_MAX = 12

/**
 * The prefix drawn in front of a collection's name, as it will be stored — null for none.
 *
 * Anything a person would type there, unlike `readTagMark`: a shelf's mark is not a colour
 * and not bound to emoji, since `[WIP]` or a year says something a glyph cannot. Only what
 * the name gets — control characters out, whitespace collapsed — and a length, refused
 * rather than truncated for the reason a tag's mark is.
 */
export function readCollectionMark(raw: string): { mark: string | null } | { error: string } {
  const cleaned = [...raw]
    .map((ch) => (ch < ' ' || ch === DEL ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return { mark: null }
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const graphemes = [...segmenter.segment(cleaned)]
  if (graphemes.length > COLLECTION_MARK_MAX) {
    return { error: `A mark is ${COLLECTION_MARK_MAX} characters at most.` }
  }
  return { mark: cleaned }
}

/** As long a tag as the pill bar can draw, and the same cap `readTagName` puts on the
 *  board-wide vocabulary. */
export const COLLECTION_TAG_MAX = 64

/**
 * A shelf's tag name, as it will be stored, or why it cannot be.
 *
 * A token and not prose, which is the one place a tag differs from the shelf it is on: a
 * name is read as a title, where a tag is typed, filtered on and carried in a URL. So it
 * goes through `parseTagInput` — the same lowercasing and the same character rule the
 * board-wide vocabulary uses.
 *
 * **A space inside the name becomes `_`**, and a run of them one `_`; spaces at either end
 * are trimmed. `after sex` is one tag somebody typed the natural way, and refusing it for
 * the separator the grammar happens to spell differently was an error with an obvious fix
 * the field could make itself.
 *
 * Shaped like `readCollectionName` and `readTagName`: a value, or a sentence for whoever
 * typed it.
 */
export function readCollectionTagName(raw: string): { name: string } | { error: string } {
  if (raw.length > COLLECTION_TAG_MAX) {
    return { error: `That tag is too long — ${COLLECTION_TAG_MAX} characters at most.` }
  }

  const { tags, invalid } = parseTagInput(raw.trim().replace(/\s+/g, '_'))
  if (invalid.length > 0) {
    return { error: `“${invalid[0]}” can only use lowercase letters, digits and _ ( ) . -` }
  }
  if (tags.length === 0) return { error: 'Type a tag.' }
  return { name: tags[0] }
}

/**
 * What is drawn in front of a shelf tag's name, as it will be stored — null for none.
 *
 * Both of the marks this project already has, in one box. **A colour is taken first**,
 * lowercased, and painted as a dot — `markColor` is the test the pill will apply, so what is
 * accepted as a colour here is exactly what will paint as one. Anything else is text, held
 * to the rules a shelf's own mark is (`readCollectionMark`): an emoji, `[WIP]`, `2024`.
 * Not `readTagMark`'s emoji-only rule, since a prefix of words is half of what this is for.
 */
export function readCollectionTagMark(raw: string): { mark: string | null } | { error: string } {
  const color = markColor(raw)
  if (color) return { mark: color }
  return readCollectionMark(raw)
}

/** As long a group heading as a shelf tag may sit under. */
export const COLLECTION_TAG_GROUP_MAX = 32

/**
 * A shelf tag's group, as it will be stored — null for none.
 *
 * Prose rather than a token: it is a heading a person reads (`color`, `Outfit`), never typed
 * into a URL or filtered on, so it is cleaned the way a shelf's mark is — control characters
 * out, runs of space one space, trimmed — and kept as typed. Two tags are in one group when
 * they spell it the same, case aside (`groupCollectionTags`).
 */
export function readCollectionTagGroup(raw: string): { group: string | null } | { error: string } {
  const cleaned = [...raw]
    .map((ch) => (ch < ' ' || ch === DEL ? ' ' : ch))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return { group: null }
  if (cleaned.length > COLLECTION_TAG_GROUP_MAX) {
    return { error: `A group is ${COLLECTION_TAG_GROUP_MAX} characters at most.` }
  }
  return { group: cleaned }
}

/**
 * A shelf's tags as the desktop draws them: the ungrouped first, under no heading, then one
 * run per group, A–Z, each keeping the order it was given (by name, from the read).
 *
 * Groups are matched case-insensitively and headed by the first spelling met, so `Color` and
 * `color` typed on two days are one heading rather than two that look like a mistake.
 */
export function groupCollectionTags<T extends { group_name: string | null }>(
  tags: readonly T[]
): { group: string | null; tags: T[] }[] {
  const loose: T[] = []
  const groups = new Map<string, { group: string; tags: T[] }>()
  for (const tag of tags) {
    if (!tag.group_name) {
      loose.push(tag)
      continue
    }
    const key = tag.group_name.toLowerCase()
    const entry = groups.get(key) ?? { group: tag.group_name, tags: [] }
    entry.tags.push(tag)
    groups.set(key, entry)
  }
  const named = [...groups.values()].sort((a, b) =>
    a.group.localeCompare(b.group, undefined, { sensitivity: 'base' })
  )
  return [...(loose.length > 0 ? [{ group: null, tags: loose }] : []), ...named]
}
