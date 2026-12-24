import { useCallback, useEffect, useState } from 'react'
import { collectionHref, cycleCollectionTag, shelfRating } from '@common/collections'
import { RATING_COLOR, RATING_LABEL, tagLabel } from '@common/search'
import type { Collection, CollectionPost } from '../../../shared/api'
import { BUTTON, BUTTON_SM, buttonToggle } from './buttons'
import { Modal } from './modal'
import { imageUrlsFrom } from './image-urls'
import { itemStyle } from './ratio-layout'
import { CollectionForm, shelfTitle } from './collection-form'
import { ImageCard, ImagePanel } from './collection-image'
import { StagingBox, useStaging } from './collection-staging'
import { ManageBar } from './collection-manage'
import { TagBar, useShelfTags } from './collection-tags'
import { SubCollections } from './collection-subs'
import { ParentPicker } from './collection-parent'

/** A screenful, and what Load more adds. The window is wider than a phone and these are
 *  small tiles, so it is larger than the website's. */
const CHUNK = 40

/**
 * One shelf, open: its name, what is on it, and the box that puts more there.
 *
 * The whole screen is the drop target rather than the box at the top of it, which is why
 * the staging batch is a hook here (`useStaging`) and a box below — the files land on this
 * element and have to reach the batch being assembled further down the page. The handlers
 * are on a wrapper that fills the scroller rather than on the column of content: the column
 * is width-capped and stops at its last row, so on a wide window most of what looks like this
 * shelf was not a drop target at all, and a drag let go there did nothing.
 *
 * **A drag opens the upload box and leaves it open.** Dragging an image onto a shelf is the
 * whole of the gesture that puts one there, so the box the files are going into should be
 * on screen from the moment they are over the window — and still there afterwards, holding
 * the batch and the source it is waiting for.
 */
export function CollectionView({
  collectionId,
  collection,
  collections,
  siteUrl,
  onOpen,
  onCreated,
  onRefresh,
  onBack,
}: {
  collectionId: number
  collection: Collection | undefined
  collections: Collection[]
  siteUrl: string
  /** Open another shelf — a sub collection of this one. */
  onOpen: (id: number) => void
  /** A sub collection was just named here; the list has to be read again to hold it. */
  onCreated: (id: number) => void
  /** Read the shelf list again — after this shelf moved in or out of another. */
  onRefresh: () => void
  onBack: () => void
}) {
  // What an edit here stored, over the row the list was holding — which is not re-read
  // until the way out, and can still be on its way in when this screen mounts.
  const [edited, setEdited] = useState<Pick<
    Collection,
    'name' | 'mark' | 'rating' | 'is_ai'
  > | null>(null)
  const shelf = edited ?? collection
  // The tier the website shows it at: a sub collection of an R-18 shelf is R-18 whatever its
  // own rating says (0017), and drawing General here would mislead.
  const rating =
    shelf && shelfRating({ rating: shelf.rating, parent_rating: collection?.parent_rating })
  const name = shelf?.name ?? 'Collection'
  const [posts, setPosts] = useState<CollectionPost[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [nonce, setNonce] = useState(0)
  const { tags, filter, setFilter, reload: reloadTags } = useShelfTags(collectionId)
  const filtered = filter.tags.length + filter.not.length > 0

  const [renaming, setRenaming] = useState(false)
  const closeRenaming = useCallback(() => setRenaming(false), [])
  const subs = collections.filter((row) => row.parent_id === collectionId)
  // Only a top-level shelf can hold sub collections (0017).
  const canNest = collection !== undefined && collection.parent_id === null
  const [nesting, setNesting] = useState(false)
  const closeNesting = useCallback(() => setNesting(false), [])
  // The upload box is shut until asked for: most visits to a shelf are to look at it, and a
  // drop zone the width of the screen is the first thing on it otherwise.
  const [uploading, setUploading] = useState(false)
  // Manage is a mode of the grid: a click on a tile selects it rather than opening its
  // panel. The selection is emptied on the way in, on the way out and after a move, so it
  // never holds an id the reload took off this shelf.
  const [managing, setManaging] = useState(false)
  const [selected, setSelected] = useState<number[]>([])
  const [notice, setNotice] = useState<string | null>(null)

  const [dragging, setDragging] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)

  // The read is a request to the main process, not a state sync, so the answer sets state
  // from the callback rather than the effect body — and `reload()` below is what turns the
  // spinner on, since that is a thing a press does and not a thing an effect should.
  useEffect(() => {
    let alive = true
    void window.api
      .listCollectionPosts({
        collectionId,
        perPage: CHUNK,
        tags: [...filter.tags],
        not: [...filter.not],
      })
      .then((page) => {
        if (!alive) return
        setPosts(page.posts)
        setHasMore(page.hasMore)
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [collectionId, nonce, filter])

  /** Read this shelf again — what every write here owes the grid it just changed. */
  const reload = useCallback(() => {
    setLoading(true)
    setNonce((n) => n + 1)
  }, [])

  async function loadMore() {
    const last = posts[posts.length - 1]
    if (!last) return
    setLoading(true)
    const page = await window.api.listCollectionPosts({
      collectionId,
      after: last.id,
      perPage: CHUNK,
      tags: [...filter.tags],
      not: [...filter.not],
    })
    // Appended, never replaced: a chunk landing must not reflow rows already scrolled past.
    setPosts((current) => [...current, ...page.posts])
    setHasMore(page.hasMore)
    setLoading(false)
  }

  const staging = useStaging(collectionId, () => {
    reload()
    reloadTags()
  })

  async function destroy() {
    const result = await window.api.deleteCollection(collectionId)
    if (!result.ok) {
      // Which is the ordinary answer while anything is still on the shelf, and the
      // message says how many — see `deleteCollection`.
      setNotice(result.error)
      return
    }
    onBack()
  }

  const editingPost = posts.find((post) => post.id === editing) ?? null
  // Held here rather than in the panel, which is keyed by image and remounts on every step.
  const [viewing, setViewing] = useState(false)
  // Stops at either end of what is loaded; Load more is still the way past the last one.
  const step = (delta: -1 | 1) => {
    const next = posts[posts.findIndex((post) => post.id === editing) + delta]
    if (next) setEditing(next.id)
  }

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault()
        // Without an explicit copy effect some sources treat the drop as refused
        event.dataTransfer.dropEffect = 'copy'
        setDragging(true)
        // Opened here rather than on the drop, so the box the files are heading for is
        // already on screen while they are still over it.
        setUploading(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
        // Everything is read out of dataTransfer *now*: it is emptied the moment this
        // handler returns, so nothing here may be deferred behind an await.
        const paths = Array.from(event.dataTransfer.files)
          .map((file) => window.api.pathForFile(file))
          .filter(Boolean)
        if (paths.length > 0) {
          void staging.stage(paths)
          return
        }
        void staging.stageUrls(imageUrlsFrom(event.dataTransfer))
      }}
      className="min-h-full w-full"
    >
      <div className="mx-auto flex w-full max-w-[1800px] flex-col gap-4 px-4 pt-4 pb-25">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <button type="button" onClick={onBack} className={BUTTON_SM}>
            <span aria-hidden>⬅️</span>{' '}
            {collection?.parent_name
              ? shelfTitle({ name: collection.parent_name, mark: collection.parent_mark })
              : 'Collections'}
          </button>
          <h1 className="text-lg font-bold tracking-tight">
            {shelf ? shelfTitle(shelf) : name}
          </h1>
          <span className="text-xs text-muted">#{collectionId}</span>
          {shelf?.is_ai && (
            <span className="text-xs text-muted" aria-label="AI" title="Generated images">
              🤖
            </span>
          )}
          {shelf && (
            <span
              className={`text-xs ${RATING_COLOR[rating ?? shelf.rating]}`}
              title={
                rating !== shelf.rating
                  ? `${RATING_LABEL[shelf.rating]} itself — ${RATING_LABEL[rating ?? shelf.rating]} from the collection it is inside`
                  : undefined
              }
            >
              {RATING_LABEL[rating ?? shelf.rating]}
            </span>
          )}
          <span className="text-xs text-muted">
            {loading ? 'reading…' : `${posts.length} image${posts.length === 1 ? '' : 's'}`}
          </span>
          <div className="ml-auto flex items-center">
            <button
              type="button"
              onClick={() => {
                setManaging((was) => !was)
                setSelected([])
                setEditing(null)
              }}
              aria-pressed={managing}
              className={buttonToggle(managing)}
            >
              <span aria-hidden>🗂️</span> Manage
            </button>
            {canNest && (
              <button
                type="button"
                onClick={() => setNesting((was) => !was)}
                aria-pressed={nesting}
                className={buttonToggle(nesting)}
              >
                <span aria-hidden>➕</span> Sub collection
              </button>
            )}
            <button
              type="button"
              onClick={() => setUploading((was) => !was)}
              aria-pressed={uploading}
              className={buttonToggle(uploading)}
            >
              <span aria-hidden>📤</span> Upload
            </button>
            <button
              type="button"
              onClick={() => {
                setRenaming((was) => !was)
                setNotice(null)
              }}
              aria-pressed={renaming}
              className={buttonToggle(renaming)}
            >
              <span aria-hidden>✏️</span> Edit
            </button>
            {siteUrl && (
              <button
                type="button"
                onClick={() =>
                  void window.api.openExternal(`${siteUrl}${collectionHref(collectionId)}`)
                }
                title="Open this collection in your browser"
                className={BUTTON}
              >
                <span aria-hidden>🌐</span> Open
              </button>
            )}
            {/* Drawn whatever the shelf holds, and refused with a count while it holds
                anything. A button that disappears when it cannot be used leaves somebody
                wondering where deleting a collection went; one that says why is the answer. */}
            <button type="button" onClick={() => void destroy()} className={BUTTON}>
              <span aria-hidden>🗑️</span> Delete
            </button>
          </div>
        </div>

        {renaming && (
          <Modal title="Edit collection" onClose={closeRenaming}>
            <CollectionForm
              initial={{
                name,
                mark: shelf?.mark ?? '',
                rating: shelf?.rating ?? 'g',
                is_ai: shelf?.is_ai ?? false,
              }}
              submitLabel="Save"
              onSubmit={async (input) => {
                const result = await window.api.editCollection(collectionId, input)
                if (!result.ok) return result.error
                setEdited({
                  name: result.name,
                  mark: result.mark,
                  rating: result.rating,
                  is_ai: result.is_ai,
                })
                setRenaming(false)
                return null
              }}
            />
            {collection && (
              <ParentPicker
                shelf={collection}
                collections={collections}
                onMoved={() => {
                  setRenaming(false)
                  onRefresh()
                }}
              />
            )}
          </Modal>
        )}

        <SubCollections
          subs={subs}
          naming={nesting}
          onCloseNaming={closeNesting}
          parent={collection}
          onOpen={onOpen}
          onCreated={onCreated}
        />

        <TagBar
          collectionId={collectionId}
          tags={tags}
          filter={filter}
          onCycle={(tag) => {
            setLoading(true)
            setSelected([])
            setFilter((was) => cycleCollectionTag(was, tag))
          }}
          onClear={() => {
            setLoading(true)
            setSelected([])
            setFilter({ tags: [], not: [] })
          }}
          onChanged={() => {
            reloadTags()
            reload()
          }}
          onRenamed={(from, to) => {
            const rename = (name: string) => (name === from ? to : name)
            setFilter((was) =>
              was.tags.includes(from) || was.not.includes(from)
                ? { tags: was.tags.map(rename), not: was.not.map(rename) }
                : was
            )
          }}
          onDeleted={(gone) => {
            const keep = (name: string) => name !== gone
            setFilter((was) =>
              was.tags.includes(gone) || was.not.includes(gone)
                ? { tags: was.tags.filter(keep), not: was.not.filter(keep) }
                : was
            )
          }}
        />

        {notice && (
          <p className="border border-border bg-surface px-3 py-2 text-sm text-[#ff5d5f]">
            {notice}
          </p>
        )}

        {/* Open while asked for, and forced open by anything the box is holding or doing — a
            drag over the screen still lands here, and closing it must not hide a staged batch
            or an upload in progress. */}
        {(uploading || dragging || staging.staged.length > 0 || staging.working !== null) && (
          <StagingBox staging={staging} name={name} tags={tags} dragging={dragging} />
        )}

        {managing && (
          <ManageBar
            collectionId={collectionId}
            collections={collections}
            tags={tags}
            selected={selected}
            loaded={posts.length}
            onSelectAll={() => setSelected(posts.map((post) => post.id))}
            onClear={() => setSelected([])}
            onMoved={(moved) => {
              setSelected([])
              setNotice(moved === 0 ? 'Those images were already there.' : null)
              reloadTags()
              reload()
            }}
            onTagged={(changed, on, tag) => {
              setNotice(
                changed === 0
                  ? on
                    ? `Every one of those already carries ${tag}.`
                    : `None of those carries ${tag}.`
                  : null
              )
              reloadTags()
              if (filtered) {
                setSelected([])
                reload()
              }
            }}
          />
        )}

        {posts.length === 0 ? (
          <p className="border border-border bg-surface px-4 py-10 text-center text-sm text-muted">
            {loading
              ? 'Loading…'
              : filtered
                ? `No image here matches ${[
                    ...filter.tags.map(tagLabel),
                    ...filter.not.map((name) => `not ${tagLabel(name)}`),
                  ].join(', ')}.`
                : 'Nothing in this collection yet.'}
          </p>
        ) : (
          <>
            {/* One height, each tile as wide as its own shape (`ratio-layout.ts`). A shelf is
                looked at for the pictures, and a square crop would only cut them off. */}
            <ul className="flex flex-wrap justify-center gap-0.5 [--row-h:9rem] sm:[--row-h:11rem] lg:[--row-h:22.5rem]">
              {posts.map((post) => (
                <li key={post.id} className="shrink-0" style={itemStyle(post.width, post.height)}>
                  <ImageCard
                    post={post}
                    selected={managing ? selected.includes(post.id) : undefined}
                    current={!managing && post.id === editing}
                    // Not in manage, where a double click is two ticks of the selection.
                    onView={
                      managing
                        ? undefined
                        : () => {
                            setEditing(post.id)
                            setViewing(true)
                          }
                    }
                    onOpen={() =>
                      managing
                        ? setSelected((was) =>
                            was.includes(post.id)
                              ? was.filter((id) => id !== post.id)
                              : [...was, post.id]
                          )
                        : setEditing(post.id)
                    }
                  />
                </li>
              ))}
            </ul>
            {hasMore && (
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loading}
                className={`${BUTTON} mx-auto`}
              >
                {loading ? (
                  <>
                    <span aria-hidden>⏳</span> Loading…
                  </>
                ) : (
                  <>
                    <span aria-hidden>⬇️</span> Load {CHUNK} more
                  </>
                )}
              </button>
            )}
          </>
        )}

        {/* After the grid, pinned to the foot of the window (`Panel`'s `pinned="bottom"`):
            sticky-bottom holds only an element whose place is further down. */}
        {editingPost && (
          <ImagePanel
            // Keyed, so clicking another tile mounts a fresh panel. Its two boxes are seeded
            // from the row once, which is what lets them be typed in — without this, picking
            // a second image left the first one's source on screen, over a
            // heading naming the second, and the next write would have saved them onto it.
            key={editingPost.id}
            post={editingPost}
            tags={tags}
            collections={collections}
            siteUrl={siteUrl}
            viewing={viewing}
            onViewing={setViewing}
            onStep={step}
            onClose={() => {
              setViewing(false)
              setEditing(null)
            }}
            onChanged={reload}
            onTagged={() => {
              reloadTags()
              // Only a filtered grid can have lost or gained this image; an unfiltered one
              // is exactly as it was, and re-reading it would close nothing and flash.
              if (filtered) reload()
            }}
            onDeleted={() => {
              setViewing(false)
              setEditing(null)
              reload()
            }}
            onMoved={() => {
              setViewing(false)
              setEditing(null)
              reloadTags()
              reload()
            }}
          />
        )}
      </div>
    </div>
  )
}
