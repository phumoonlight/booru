import { useCallback, useMemo, useState } from 'react'
import { RATING_COLOR, RATING_LABEL } from '@common/search'
import { shelfRating, shelfRestricted } from '@common/collections'
import type { Collection } from '../../../shared/api'
import { BUTTON, buttonToggle } from './buttons'
import { FIELD } from './panel'
import { Modal } from './modal'
import { CollectionForm, shelfTitle } from './collection-form'
import { fullImageUrl } from './collection-thumbs'
import { useDrawnBox } from './drawn-box'

/** Cards drawn at first, and what Load more adds. */
const PAGE = 20

/** The last search and toggles. This screen unmounts whenever a shelf is opened, and coming
 *  back to a cleared box undid the search that found the shelf. Module-level like the open
 *  shelf in `collections.tsx`: a fact about the session, not written to disk. */
const kept = { query: '', onlyR18: false, onlyAi: false }

/**
 * Every shelf, as cards. The cover is the newest image on it, decided by the query.
 *
 * **The search is over the list already here, not a read.** The website's is a GET form
 * because a search there is a URL somebody shares; this one is a box narrowing a list the
 * window is holding in full — it has to be, since an image's panel offers moving it to any
 * other shelf. Run on Enter against the whole list, it answers at once and never leaves the
 * board wondering what happened to the read it was halfway through.
 */
export function ShelfList({
  collections,
  loading,
  onRefresh,
  onOpen,
  onCreated,
}: {
  collections: Collection[]
  loading: boolean
  onRefresh: () => void
  onOpen: (id: number) => void
  onCreated: (id: number) => void
}) {
  const [naming, setNaming] = useState(false)
  const closeNaming = useCallback(() => setNaming(false), [])
  // What is typed, and what the list is narrowed by — apart, because a search runs on Enter
  // or 🔍 Search rather than per keystroke: every narrowing re-cuts a screenful of covers, and
  // a half-typed name flickering the grid through every prefix of itself is noise.
  const [draft, setDraft] = useState(kept.query)
  const [query, setQuery] = useState(kept.query)
  // How many cards are drawn. The list is held whole (see above), so this pages the drawing,
  // not the read: each card is a full-size image to cut, and forty of them on open is a lot
  // of work for the few at the top somebody is looking for. A new search starts over.
  const [limit, setLimit] = useState(PAGE)
  const search = (value: string) => {
    setDraft(value)
    setQuery(value)
    kept.query = value
    setLimit(PAGE)
  }
  // Two toggles beside the box, applied on the press rather than on Enter — a press is
  // already deliberate, unlike a keystroke. Lit together they narrow as AND, the way a
  // shelf's tag pills do.
  const [onlyR18, setOnlyR18] = useState(kept.onlyR18)
  const [onlyAi, setOnlyAi] = useState(kept.onlyAi)
  kept.onlyR18 = onlyR18
  kept.onlyAi = onlyAi
  const toggle = (set: (fn: (was: boolean) => boolean) => void) => {
    set((was) => !was)
    setLimit(PAGE)
  }

  // The mark and the id are searched with the name, because both are how a shelf gets
  // referred to — `#5` is what the heading above it says, and 🎴 is part of what it is
  // called. Case-insensitive, and anywhere in the name, as the website's is.
  const needle = query.trim().toLowerCase()
  const filtered = needle !== '' || onlyR18 || onlyAi
  // The list is the top-level shelves; a sub collection is on its parent's page (0017).
  // A search reaches into the sub collections too — one is otherwise only found by
  // remembering which shelf it is inside — and its card names the parent.
  const top = useMemo(() => collections.filter((row) => row.parent_id === null), [collections])
  const searched = needle !== '' ? collections : top
  const shown = useMemo(
    () =>
      searched.filter(
        (collection) =>
          (!onlyR18 || shelfRestricted(collection)) &&
          (!onlyAi || collection.is_ai) &&
          (needle === '' ||
            shelfTitle(collection).toLowerCase().includes(needle) ||
            `#${collection.id}` === needle)
      ),
    [searched, needle, onlyR18, onlyAi]
  )

  return (
    <div className="mx-auto flex w-full max-w-[1800px] flex-col gap-4 px-4 pt-4 pb-25">
      {/* Three columns, the outer two equal, so the search sits at the true centre of the
          row whatever the title and the buttons measure. */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="flex items-baseline gap-2">
          <h1 className="text-lg font-bold tracking-tight">🗂️ Collections</h1>
          <span className="text-xs text-muted">
            {loading
              ? 'reading…'
              : !filtered
                ? `${top.length} collection${top.length === 1 ? '' : 's'}`
                : `${shown.length} of ${searched.length}`}
          </span>
        </div>
        {/* A form, so Enter is the submit. The ✕ sits inside the box rather than beside it,
            so the box does not slide off centre the moment something is typed. */}
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            search(draft)
          }}
          className="flex items-center gap-1"
        >
          <div className="relative">
            {/* A description rather than the usual example: in a box this short, sitting
                among buttons, "Ukiyo-e" read as a search already typed in. */}
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              aria-label="Search collections"
              placeholder="Search collections…"
              spellCheck={false}
              className={`${FIELD} w-48 pr-8 sm:w-72`}
            />
            {(draft !== '' || query !== '') && (
              <button
                type="button"
                onClick={() => search('')}
                title="Clear the search"
                aria-label="Clear the search"
                className="absolute inset-y-0 right-0 px-2 text-xs text-muted hover:text-foreground"
              >
                <span aria-hidden>✕</span>
              </button>
            )}
          </div>
          <button type="submit" className={BUTTON}>
            <span aria-hidden>🔍</span> Search
          </button>
          <button
            type="button"
            onClick={() => toggle(setOnlyR18)}
            aria-pressed={onlyR18}
            title="Only R-18 collections"
            className={buttonToggle(onlyR18)}
          >
            <span aria-hidden>🔞</span> R-18
          </button>
          <button
            type="button"
            onClick={() => toggle(setOnlyAi)}
            aria-pressed={onlyAi}
            title="Only AI collections"
            className={buttonToggle(onlyAi)}
          >
            <span aria-hidden>🤖</span> AI
          </button>
        </form>
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => setNaming((was) => !was)}
            aria-pressed={naming}
            className={buttonToggle(naming)}
          >
            <span aria-hidden>➕</span> New collection
          </button>
          <button type="button" onClick={onRefresh} disabled={loading} className={BUTTON}>
            <span aria-hidden className={`transition-opacity ${loading ? 'opacity-30' : ''}`}>
              🔄
            </span>
            Refresh
          </button>
        </div>
      </div>

      {naming && (
        <Modal title="New collection" onClose={closeNaming}>
          {/* A name, a mark, a rating and the AI flag. There is no cover to choose — it is
              the newest image on the shelf — and nothing to file the shelf under. */}
          <CollectionForm
            initial={{ name: '', mark: '', rating: 'g', is_ai: false }}
            submitLabel="Create"
            onSubmit={async (input) => {
              const result = await window.api.createCollection(input)
              if (!result.ok) return result.error
              setNaming(false)
              onCreated(result.id)
              return null
            }}
          />
        </Modal>
      )}

      {shown.length === 0 ? (
        <p className="border border-border bg-surface px-4 py-10 text-center text-sm text-muted">
          {loading
            ? 'Loading…'
            : needle !== ''
              ? `Nothing here is called “${query.trim()}”.`
              : filtered
                ? 'No collection matches these filters.'
              : 'No collections yet. ➕ New collection names one.'}
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-[repeat(auto-fill,322px)] justify-center gap-0.5">
            {shown.slice(0, limit).map((collection) => (
              <li key={collection.id}>
                <ShelfCard
                  collection={collection}
                  withParent
                  onOpen={() => onOpen(collection.id)}
                />
              </li>
            ))}
          </ul>
          {shown.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((was) => was + PAGE)}
              className={`${BUTTON} mx-auto`}
            >
              <span aria-hidden>⬇️</span> Load {Math.min(PAGE, shown.length - limit)} more
            </button>
          )}
        </>
      )}
    </div>
  )
}

export function ShelfCard({
  collection,
  withParent = false,
  onOpen,
}: {
  collection: Collection
  /** Name the parent above a sub collection's title — on the list, where a search found it;
   *  not on the parent's own page, which already says. */
  withParent?: boolean
  onOpen: () => void
}) {
  const rating = shelfRating(collection)
  const { cover_file_name: cover, cover_file_ext: coverExt } = collection
  const images = `${collection.post_count} image${collection.post_count === 1 ? '' : 's'}`
  const [box, drawn] = useDrawnBox<HTMLDivElement>()
  // Cut from the top (`-top`, `main/grid-image.ts`): most covers are portraits, and a
  // square from the middle of one is a torso where the top is a face.
  const src = cover && coverExt && drawn ? fullImageUrl(cover, coverExt, `${drawn}-top`) : ''

  return (
    <button
      type="button"
      onClick={onOpen}
      title={`Open ${shelfTitle(collection)}`}
      className="group flex w-full flex-col overflow-hidden border border-border bg-surface text-left transition-colors hover:border-hover"
    >
      {/* Square, and the one place in this app a picture is cropped square. The picture here
          is a label on a box rather than the thing being looked at, and even tiles are what
          make the names read as one column you can run your eye down. */}
      <div
        ref={box}
        className="grid aspect-square place-items-center overflow-hidden bg-background"
      >
        {src ? (
          <img
            src={src}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover object-top"
          />
        ) : cover ? null : (
          <span aria-hidden className="text-2xl opacity-40">
            🗂️
          </span>
        )}
      </div>
      <span className="flex flex-col gap-0.5 px-1.5 py-1">
        {withParent && collection.parent_name && (
          <span className="truncate text-[11px] text-muted">
            {shelfTitle({ name: collection.parent_name, mark: collection.parent_mark })} ›
          </span>
        )}
        <span className="line-clamp-2 text-xs font-semibold">{shelfTitle(collection)}</span>
        <span className="flex items-center justify-between gap-1 text-[11px]">
          <span className="text-muted">
            #{collection.id} · {images}
            {collection.sub_count > 0 && ` · ${collection.sub_count} sub`}
            {collection.is_ai && (
              <span aria-label="AI" title="Generated images">
                {' '}
                🤖
              </span>
            )}
          </span>
          <span
            className={RATING_COLOR[rating]}
            title={rating !== collection.rating ? 'From the collection it is inside' : undefined}
          >
            {RATING_LABEL[rating]}
          </span>
        </span>
      </span>
    </button>
  )
}
