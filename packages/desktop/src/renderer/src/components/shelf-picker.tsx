import { useMemo, useRef, useState } from 'react'
import type { Collection } from '../../../shared/api'
import { FIELD } from './panel'
import { shelfTitle } from './collection-form'

/** A sub collection named with its parent in front, so two `Part 1`s are told apart. */
const shelfPath = (collection: Collection) =>
  collection.parent_name
    ? `${shelfTitle({ name: collection.parent_name, mark: collection.parent_mark })} › ${shelfTitle(collection)}`
    : shelfTitle(collection)

/**
 * A box that finds a shelf by typing, where a `<select>` made you scroll fifty names. It
 * matches the way the shelf list's search does — the mark and name anywhere, or `#id` — and
 * the picked shelf's title stays in the box, so what will be written is always on screen.
 *
 * Arrow keys walk the list, Enter picks, Escape puts back what was picked.
 */
export function ShelfPicker({
  collections,
  value,
  onChange,
  up = false,
}: {
  collections: Collection[]
  value: number | ''
  onChange: (id: number | '') => void
  /** Open the list above the box — for a picker in a panel pinned to the window's foot, where
   *  a list opening downward is cut off by the scroller's edge. */
  up?: boolean
}) {
  const picked = collections.find((collection) => collection.id === value)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const list = useRef<HTMLUListElement>(null)

  const needle = text.trim().toLowerCase()
  const found = useMemo(
    () =>
      needle === ''
        ? collections
        : collections.filter(
            (collection) =>
              shelfPath(collection).toLowerCase().includes(needle) ||
              `#${collection.id}` === needle
          ),
    [collections, needle]
  )

  const choose = (collection: Collection) => {
    onChange(collection.id)
    setText('')
    setOpen(false)
  }

  const walk = (to: number) => {
    setActive(to)
    list.current?.children[to]?.scrollIntoView({ block: 'nearest' })
  }

  return (
    <div className="relative">
      <input
        role="combobox"
        aria-expanded={open}
        aria-label="Move to collection"
        value={open ? text : picked ? shelfPath(picked) : ''}
        placeholder="Move to…"
        spellCheck={false}
        onFocus={() => {
          setText('')
          setActive(0)
          setOpen(true)
        }}
        // Closed on blur after the click on an option has landed (mousedown is prevented
        // there, so this only fires for a click elsewhere or a Tab away).
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          setText(event.target.value)
          setActive(0)
          setOpen(true)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setOpen(true)
            walk(Math.min(active + 1, found.length - 1))
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            walk(Math.max(active - 1, 0))
          } else if (event.key === 'Enter') {
            event.preventDefault()
            const hit = found[active]
            if (open && hit) choose(hit)
          } else if (event.key === 'Escape') {
            setText('')
            setOpen(false)
          }
        }}
        className={`${FIELD} w-64 bg-background`}
      />
      {open && (
        <ul
          ref={list}
          role="listbox"
          className={`absolute left-0 z-20 max-h-72 ${up ? 'bottom-full mb-1' : 'top-full mt-1'} w-80 overflow-y-auto border border-border bg-background py-1 shadow-lg`}
        >
          {found.length === 0 ? (
            <li className="px-3 py-1.5 text-xs text-muted">Nothing here is called that.</li>
          ) : (
            found.map((collection, index) => (
              <li
                key={collection.id}
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(collection)}
                className={`flex cursor-pointer items-baseline justify-between gap-2 px-3 py-1.5 text-sm ${
                  index === active ? 'bg-surface text-foreground' : 'text-muted'
                }`}
              >
                <span className="truncate">{shelfPath(collection)}</span>
                <span className="shrink-0 text-[11px] text-muted">#{collection.id}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}
