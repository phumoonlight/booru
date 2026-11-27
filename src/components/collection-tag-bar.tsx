import Link from 'next/link'
import { NavProgress } from '@/components/nav-progress'
import { TagMark } from '@/components/tag-mark'
import type { CollectionTag } from '@/lib/data/collection-tags'
import {
  collectionHref,
  collectionTagState,
  cycleCollectionTag,
  type CollectionTagFilter,
  type CollectionTagState,
} from '@common/collections'
import { tagLabel } from '@common/search'

const PILL =
  'flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors sm:min-h-9'

const LOOK: Record<CollectionTagState, string> = {
  off: 'border-border text-muted hover:border-muted hover:text-foreground',
  in: 'border-accent bg-accent text-background',
  // Struck through in the board's red rather than prefixed with a `-`: the pill keeps its
  // word and its place, and "not this" is read off the look.
  out: 'border-[#ff5d5f] text-[#ff5d5f] hover:bg-[#ff5d5f]/10',
}

/** What the next press does, for the tooltip — the cycle is not something to guess at. */
const NEXT: Record<CollectionTagState, string> = {
  off: 'Show only images with this tag',
  in: 'Hide images with this tag instead',
  out: 'Stop filtering by this tag',
}

/**
 * A shelf's own tags, above its images, each one a pill that narrows the shelf. A press
 * cycles it — off, included, excluded, off — and lit pills combine: every included tag and
 * none of the excluded ones.
 *
 * **Links, not buttons.** A press is a navigation to `collectionHref(id, filter)`, and the
 * page reads the same filter back out of its URL — so a filtered shelf is an address that can
 * be shared, bookmarked and gone back from, and the bar works without JavaScript, the way the
 * shelf list's search does. `cycleCollectionTag` is what a press means, spelled beside the
 * href it builds.
 *
 * A name in the URL that this shelf has no tag for is still drawn, lit and counted at
 * nothing, so a hand-edited or out-of-date link can be undone from the bar instead of
 * leaving an empty grid with no visible reason.
 */
export function CollectionTagBar({
  collectionId,
  tags,
  filter,
}: {
  collectionId: number
  tags: CollectionTag[]
  filter: CollectionTagFilter
}) {
  const known = new Set(tags.map((tag) => tag.name))
  const pills = [
    ...tags,
    ...[...filter.tags, ...filter.not]
      .filter((name) => !known.has(name))
      .map((name) => ({ id: -1, name, mark: null, post_count: 0 })),
  ]
  if (pills.length === 0) return null

  return (
    <nav aria-label="Filter by tag" className="flex flex-wrap items-center gap-1.5">
      {pills.map((tag) => {
        const state = collectionTagState(filter, tag.name)
        return (
          <Link
            key={tag.name}
            href={collectionHref(collectionId, cycleCollectionTag(filter, tag.name))}
            aria-current={state === 'off' ? undefined : 'true'}
            title={NEXT[state]}
            className={`${PILL} ${LOOK[state]}`}
          >
            <TagMark mark={tag.mark} />
            <span className={state === 'out' ? 'line-through' : undefined}>
              {tagLabel(tag.name)}
            </span>
            {state !== 'off' && (
              <span className="sr-only">{state === 'in' ? '(included)' : '(excluded)'}</span>
            )}
            <span
              className={
                state === 'in' ? 'text-background/70' : state === 'out' ? 'opacity-70' : 'text-muted/70'
              }
            >
              {tag.post_count}
            </span>
            <NavProgress />
          </Link>
        )
      })}
      {filter.tags.length + filter.not.length > 0 && (
        <Link
          href={collectionHref(collectionId)}
          className="flex min-h-11 items-center px-2 text-sm text-muted hover:text-foreground hover:underline sm:min-h-9"
        >
          <span aria-hidden>✕</span>&nbsp;Clear
          <NavProgress />
        </Link>
      )}
    </nav>
  )
}
