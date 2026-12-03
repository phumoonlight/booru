import { useCallback, useEffect, useState } from 'react'
import type { CollectionTag } from '../../../shared/api'
import { BUTTON_SUBMIT_ON_SURFACE, buttonToggle, tagPill } from './buttons'
import { FIELD } from './panel'
import { Modal } from './modal'
import { TagMark } from './tag-mark'
import { TagEditor } from './collection-tags-editor'
import { GroupOptions, TagGroups } from './collection-tag-groups'
import { tagLabel } from '@common/search'
import {
  collectionTagState,
  type CollectionTagFilter,
  type CollectionTagState,
} from '@common/collections'

/** What the next press does, for the tooltip — the cycle is not something to guess at. */
const NEXT: Record<CollectionTagState, string> = {
  off: 'Show only images with this tag',
  in: 'Hide images with this tag instead',
  out: 'Stop filtering by this tag',
}

/** No pill lit. */
const NO_FILTER: CollectionTagFilter = { tags: [], not: [] }

/**
 * A shelf's own tags, above its images: a pill each, lit while it narrows the grid, and the
 * two ways the set of them changes — ➕ New tag and ✏️ Edit tags, both modals, the second a
 * list of every tag to rename, re-mark or delete (`TagEditor`).
 *
 * **A click on a pill always means one thing**: move it one step through off → included →
 * excluded → off, the website's cycle (`cycleCollectionTag`). Lit pills combine — every
 * included tag and none of the excluded. It used to mean "pick this for editing" while ✏️
 * Edit tags was on, which is a mode to remember and a click that answers two questions.
 *
 * A tag is made here and nowhere else. The image panel and the manage bar put a tag that
 * already exists on images; neither can coin one.
 */
export function TagBar({
  collectionId,
  tags,
  filter,
  onCycle,
  onClear,
  onChanged,
  onRenamed,
  onDeleted,
}: {
  collectionId: number
  tags: CollectionTag[]
  filter: CollectionTagFilter
  /** One press on a pill: off → included → excluded → off (`cycleCollectionTag`). */
  onCycle: (name: string) => void
  onClear: () => void
  /** Anything that changes the set of tags — a new one, a delete. */
  onChanged: () => void
  /** A rename, so a lit pill stays lit under its new name. */
  onRenamed: (from: string, to: string) => void
  /** A delete, so a lit pill does not go on filtering by a name the shelf no longer has. */
  onDeleted: (name: string) => void
}) {
  const [creating, setCreating] = useState(false)
  const closeCreating = useCallback(() => setCreating(false), [])
  const [editing, setEditing] = useState(false)
  const closeEditing = useCallback(() => setEditing(false), [])
  const [draft, setDraft] = useState('')
  const [mark, setMark] = useState('')
  const [group, setGroup] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function create() {
    const result = await window.api.createCollectionTag(collectionId, { name: draft, mark, group })
    if (!result.ok) {
      setError(result.error)
      return
    }
    // The mark and group are kept: tags made together are usually one kind of thing,
    // wearing one mark under one heading.
    setDraft('')
    setError(null)
    onChanged()
  }

  return (
    <section className="flex flex-col gap-2">
      <TagGroups
        tags={tags}
        before={
          tags.length === 0 && (
            <span className="px-1 text-xs text-muted">No tags on this collection.</span>
          )
        }
        pill={(tag) => {
          const state = collectionTagState(filter, tag.name)
          return (
            <button
              key={tag.id}
              type="button"
              onClick={() => onCycle(tag.name)}
              aria-pressed={state === 'off' ? false : state === 'in' ? true : 'mixed'}
              title={NEXT[state]}
              className={tagPill(state === 'out' ? 'excluded' : state === 'in')}
            >
              <TagMark mark={tag.mark} />
              {tagLabel(tag.name)}
              <span className="text-xs opacity-70">{tag.post_count}</span>
            </button>
          )
        }}
        after={
          <>
            {filter.tags.length + filter.not.length > 0 && (
              <button type="button" onClick={onClear} className={buttonToggle(false)}>
                <span aria-hidden>✕</span> Clear
              </button>
            )}
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setCreating((was) => !was)
                  setDraft('')
                  setMark('')
                  setGroup('')
                  setError(null)
                }}
                aria-pressed={creating}
                className={buttonToggle(creating)}
              >
                <span aria-hidden>➕</span> New tag
              </button>
              {tags.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(true)
                    setCreating(false)
                  }}
                  className={buttonToggle(false)}
                >
                  <span aria-hidden>✏️</span> Edit tags
                </button>
              )}
            </div>
          </>
        }
      />

      {creating && (
        // A form, so the return key finishes it — a tag is typed, and reaching for the mouse
        // after every one is the slow part of making several.
        // A modal like Edit tags and New collection. It stays open after Create — tags are
        // usually made several at once — with the name cleared and the mark kept.
        <Modal title="New tag" onClose={closeCreating}>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void create()
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex gap-2">
              <label className="flex w-20 shrink-0 flex-col gap-1 text-xs text-muted">
                Mark
                <input
                  value={mark}
                  onChange={(event) => setMark(event.target.value)}
                  placeholder="🎀"
                  spellCheck={false}
                  title="An emoji, a #hex or CSS colour for a dot, or a short prefix"
                  className={`${FIELD} w-full text-foreground`}
                />
              </label>
              <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs text-muted">
                Name
                <input
                  autoFocus
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="blue hair"
                  spellCheck={false}
                  className={`${FIELD} w-full text-foreground`}
                />
              </label>
            </div>
            <label className="flex flex-col gap-1 text-xs text-muted">
              Group
              <input
                value={group}
                onChange={(event) => setGroup(event.target.value)}
                placeholder="color"
                list="collection-tag-groups"
                spellCheck={false}
                title="Optional — tags sharing a group are drawn together under it"
                className={`${FIELD} w-full text-foreground`}
              />
              <GroupOptions tags={tags} />
            </label>
            <div className="flex items-center gap-2 border-t border-border pt-3">
              {error && <p className="text-xs text-[#ff5d5f]">{error}</p>}
              <button
                type="submit"
                disabled={!draft.trim()}
                className={`${BUTTON_SUBMIT_ON_SURFACE} ml-auto`}
              >
                <span aria-hidden>✅</span> Create
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editing && (
        <TagEditor
          tags={tags}
          onClose={closeEditing}
          onRenamed={(from, to) => {
            onRenamed(from, to)
            onChanged()
          }}
          onDeleted={(name) => {
            onDeleted(name)
            onChanged()
          }}
        />
      )}
    </section>
  )
}

/**
 * The shelf's tags as the screen holds them: the list with its counts, which pills are lit,
 * and a way to read the list again.
 *
 * Read apart from the images, since a tag put on an image changes a count and not the page,
 * and a lit pill changes the page and not the counts. Nothing empties the lit pills when the
 * shelf changes because nothing has to: `Collections` keys the screen on the open shelf, so
 * another shelf is a fresh mount.
 */
export function useShelfTags(collectionId: number) {
  const [tags, setTags] = useState<CollectionTag[]>([])
  const [nonce, setNonce] = useState(0)
  const [filter, setFilter] = useState<CollectionTagFilter>(NO_FILTER)

  useEffect(() => {
    let alive = true
    void window.api.listCollectionTags(collectionId).then((rows) => {
      if (alive) setTags(rows)
    })
    return () => {
      alive = false
    }
  }, [collectionId, nonce])

  const reload = useCallback(() => setNonce((n) => n + 1), [])
  return { tags, filter, setFilter, reload }
}
