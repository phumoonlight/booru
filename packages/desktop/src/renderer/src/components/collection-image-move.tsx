import { useEffect, useState } from 'react'
import type { Collection, CollectionTag } from '../../../shared/api'
import { BUTTON_ON_SURFACE, BUTTON_SUBMIT_ON_SURFACE, tagPill } from './buttons'
import { ShelfPicker } from './shelf-picker'
import { TagMark } from './tag-mark'
import { TagGroups } from './collection-tag-groups'
import { tagLabel } from '@common/search'

/**
 * One image onto another shelf, from its own panel — the manage selection is the way to move
 * forty, and this the way to move the one you are looking at without ticking it first.
 *
 * **The destination's tags are picked before the move**, because the image's own are left
 * behind (`moveCollectionPosts`) and an image that lands bare is one more trip: open the
 * other shelf, find it, tag it. The pills are read from the picked shelf and written in the
 * move's transaction. Nothing is written until ➡️ Move.
 */
export function ImageMove({
  postId,
  collectionId,
  collections,
  onCancel,
  onMoved,
}: {
  postId: number
  collectionId: number
  collections: Collection[]
  onCancel: () => void
  onMoved: () => void
}) {
  const others = collections.filter((collection) => collection.id !== collectionId)
  const [target, setTarget] = useState<number | ''>('')
  // Null while the picked shelf's tags are being read, so an empty row is not mistaken for a
  // shelf that has none.
  const [tags, setTags] = useState<CollectionTag[] | null>(null)
  const [picked, setPicked] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setPicked([])
    setTags(null)
    if (target === '') return
    let alive = true
    void window.api.listCollectionTags(target).then((rows) => {
      if (alive) setTags(rows)
    })
    return () => {
      alive = false
    }
  }, [target])

  async function move() {
    if (busy || target === '') return
    setBusy(true)
    setError(null)
    const result = await window.api.moveCollectionPosts([postId], target, picked)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onMoved()
  }

  return (
    <div className="col-span-2 flex flex-col gap-2 border-t border-border pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <span>Move to</span>
        <ShelfPicker collections={others} value={target} onChange={setTarget} up />
      </div>

      {target !== '' &&
        (tags === null ? (
          <span>…</span>
        ) : tags.length === 0 ? (
          <span>That collection has no tags yet.</span>
        ) : (
          <TagGroups
            tags={tags}
            pill={(tag) => {
              const on = picked.includes(tag.id)
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() =>
                    setPicked((was) => (on ? was.filter((id) => id !== tag.id) : [...was, tag.id]))
                  }
                  aria-pressed={on}
                  className={tagPill(on)}
                >
                  <TagMark mark={tag.mark} />
                  {tagLabel(tag.name)}
                </button>
              )
            }}
          />
        ))}

      {error && <p className="text-[#ff5d5f]">{error}</p>}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={BUTTON_ON_SURFACE}>
          <span aria-hidden>✕</span> Cancel
        </button>
        <button
          type="button"
          onClick={() => void move()}
          disabled={busy || target === ''}
          className={BUTTON_SUBMIT_ON_SURFACE}
        >
          <span aria-hidden>➡️</span> {busy ? 'Moving…' : 'Move'}
        </button>
      </div>
    </div>
  )
}
