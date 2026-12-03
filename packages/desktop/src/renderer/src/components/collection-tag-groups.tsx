import type { ReactNode } from 'react'
import { groupCollectionTags } from '@common/collections'

/**
 * A shelf's tags laid out by group: the ungrouped ones on the first row, then each group as
 * a heading of its own with its pills under it (`groupCollectionTags`).
 *
 * Every pill list on the desktop goes through this — the bar, the upload box, an image's
 * panel, a move's destination — so a tag sits under the same heading wherever it is picked.
 * What a pill *is* stays with the caller, which is the part that differs between them.
 *
 * `before` and `after` go on the first row whether or not it has pills of its own: a label
 * in front, or the bar's buttons pushed to the right.
 */
export function TagGroups<T extends { id: number; group_name: string | null }>({
  tags,
  pill,
  before,
  after,
}: {
  tags: readonly T[]
  pill: (tag: T) => ReactNode
  before?: ReactNode
  after?: ReactNode
}) {
  const groups = groupCollectionTags(tags)
  const loose = groups[0]?.group === null ? groups[0].tags : []
  const named = groups.filter((entry) => entry.group !== null)

  return (
    <div className="flex flex-col gap-2">
      {(loose.length > 0 || before || after) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {before}
          {loose.map(pill)}
          {after}
        </div>
      )}
      {named.map((entry) => (
        <div key={entry.group} className="flex flex-col gap-1">
          <span className="text-xs text-muted">{entry.group}:</span>
          <div className="flex flex-wrap items-center gap-1.5">{entry.tags.map(pill)}</div>
        </div>
      ))}
    </div>
  )
}

/** The shelf's groups so far, offered under every Group box — one spelling per heading is
 *  what keeps `Color` and `colour` from becoming two. */
export function GroupOptions({ tags }: { tags: readonly { group_name: string | null }[] }) {
  const groups = [...new Set(tags.map((tag) => tag.group_name).filter((group) => group !== null))]
  return (
    <datalist id="collection-tag-groups">
      {groups.map((group) => (
        <option key={group} value={group} />
      ))}
    </datalist>
  )
}
