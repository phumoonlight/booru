import { useState } from 'react'
import type { Collection } from '../../../shared/api'
import { BUTTON_ON_SURFACE } from './buttons'
import { ShelfPicker } from './shelf-picker'

/**
 * Where a shelf is listed (0017): inside another shelf, or on the shelf list. Below the
 * Edit form rather than in it, because it is a separate write and a separate decision — the
 * name and flags are about the shelf, this is about where it is filed.
 *
 * The picker offers only what could be written: top-level shelves other than this one. A
 * shelf holding sub collections of its own cannot become one, so it gets the reason instead
 * of a picker. `setCollectionParent` refuses the same things regardless.
 */
export function ParentPicker({
  shelf,
  collections,
  onMoved,
}: {
  shelf: Collection
  collections: Collection[]
  /** The list has to be read again: this shelf's row and both parents' counts moved. */
  onMoved: () => void
}) {
  const [picked, setPicked] = useState<number | ''>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const holdsSubs = collections.some((row) => row.parent_id === shelf.id)
  const parents = collections.filter(
    (row) => row.parent_id === null && row.id !== shelf.id && row.id !== shelf.parent_id
  )

  async function move(parentId: number | null) {
    if (busy) return
    setBusy(true)
    const result = await window.api.setCollectionParent(shelf.id, parentId)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setError(null)
    setPicked('')
    onMoved()
  }

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      <span className="text-xs text-muted">
        Inside{' '}
        <span className="text-foreground">{shelf.parent_name ?? 'nothing — on the shelf list'}</span>
      </span>
      {holdsSubs ? (
        <p className="text-xs text-muted">
          It holds sub collections of its own, so it cannot go inside another.
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <ShelfPicker collections={parents} value={picked} onChange={setPicked} />
          <button
            type="button"
            disabled={busy || picked === ''}
            onClick={() => picked !== '' && void move(picked)}
            className={BUTTON_ON_SURFACE}
          >
            <span aria-hidden>📥</span> Move inside
          </button>
          {shelf.parent_id !== null && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void move(null)}
              className={BUTTON_ON_SURFACE}
            >
              <span aria-hidden>⬆️</span> Move to the shelf list
            </button>
          )}
        </div>
      )}
      {error && <p className="text-xs text-[#ff5d5f]">{error}</p>}
    </div>
  )
}
