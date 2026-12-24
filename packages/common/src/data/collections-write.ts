import { COLLECTION_TABLES, readCollectionMark, readCollectionName } from '@common/collections'
import { isUniqueViolation, type Db, type DbPool } from '@common/db'
import type { Rating } from '@common/search'

/**
 * The handful of writes that change what a shelf is or what is on it.
 *
 * Apart from the reads because of what every one of them has to remember and no read does:
 * **`updated_at` is maintained here, in TypeScript.** No trigger does it, for the reason no
 * trigger does `tags.post_count` — a plpgsql body needs a migration to edit and reports an
 * opaque error from inside a statement that was about something else. So every write that
 * changes what a shelf holds calls `touchCollection`, inside the same transaction as the
 * change, because the ordering of the list is a fact about the row and not derived data
 * that can be repaired afterwards. A move touches **two**: one shelf lost an image and one
 * gained one.
 */

const { collections, posts, tags, postTags } = COLLECTION_TABLES

export type CollectionOutcome<T = unknown> = ({ ok: true } & T) | { ok: false; error: string }

/** What a shelf is, as typed into the desktop app's form — settled by `readCollectionFields`. */
export type CollectionInput = { name: string; mark: string; rating: Rating; is_ai: boolean }

type CollectionFields = { name: string; mark: string | null; rating: Rating; is_ai: boolean }

/** The name and the mark settled together, so a form with both wrong says the first. The
 *  rating is the caller's to check, arriving as it does from a `<select>`. */
function readCollectionFields(input: CollectionInput): CollectionFields | { error: string } {
  const name = readCollectionName(input.name)
  if ('error' in name) return name
  const mark = readCollectionMark(input.mark)
  if ('error' in mark) return mark
  return { name: name.name, mark: mark.mark, rating: input.rating, is_ai: input.is_ai }
}

/**
 * Names a new shelf, with its mark, its rating and whether it is an AI one — on the shelf
 * list, or inside `parentId` as a sub collection. There is no cover to pick.
 *
 * A duplicate is the one failure worth wording, and it is caught rather than asked about
 * first: the unique index on `lower(name)` is what actually decides, so a check-then-insert
 * would be both a second round trip and a race.
 */
export async function createCollection(
  db: Db,
  input: CollectionInput,
  parentId: number | null = null
): Promise<CollectionOutcome<{ id: number } & CollectionFields>> {
  const read = readCollectionFields(input)
  if ('error' in read) return { ok: false, error: read.error }

  // One level (0017): a sub collection holds images, never more sub collections. Asked
  // first rather than enforced by the schema, so the refusal can be worded.
  if (parentId !== null) {
    const [parent] = await db<{ parent_id: number | null }[]>`
      select parent_id from ${db(collections)} where id = ${parentId}`
    if (!parent) return { ok: false, error: 'No such collection.' }
    if (parent.parent_id !== null) {
      return { ok: false, error: 'A sub collection cannot hold sub collections of its own.' }
    }
  }

  try {
    const [row] = await db<{ id: number }[]>`
      insert into ${db(collections)} ${db({ ...read, parent_id: parentId })} returning id`
    // A new sub collection is something that happened to its parent.
    if (parentId !== null) await touchCollection(db, parentId)
    return { ok: true, id: row.id, ...read }
  } catch (error) {
    if (isUniqueViolation(error)) {
      return {
        ok: false,
        error: `There is already a collection called ${read.name}${parentId === null ? '' : ' here'}.`,
      }
    }
    throw error
  }
}

/**
 * Rewrites a shelf's name, mark, rating and AI flag in one statement, and touches it —
 * each is a change to the shelf itself, so it belongs at the top of the list the way an
 * image added does. The rating is every image's on it, since an image has none of its own.
 */
export async function updateCollection(
  db: Db,
  id: number,
  input: CollectionInput
): Promise<CollectionOutcome<CollectionFields>> {
  const read = readCollectionFields(input)
  if ('error' in read) return { ok: false, error: read.error }

  try {
    const updated = await db<{ id: number }[]>`
      update ${db(collections)}
         set name = ${read.name}, mark = ${read.mark}, rating = ${read.rating},
             is_ai = ${read.is_ai}, updated_at = now()
       where id = ${id}
      returning id`
    if (updated.length === 0) return { ok: false, error: 'No such collection.' }
    return { ok: true, ...read }
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, error: `There is already a collection called ${read.name}.` }
    }
    throw error
  }
}

/**
 * Deletes an **empty** shelf, and refuses a full one.
 *
 * The refusal is the feature: a collection is the only thing this project stores that is a
 * container, and deleting one by accident would take a set of images that exist nowhere
 * else. `collection_posts.collection_id` has no `on delete cascade`, so the foreign key is
 * the real enforcement and would refuse this anyway — the count below exists to say *why*
 * in words somebody can act on, rather than handing back a constraint name.
 */
export async function deleteCollection(db: Db, id: number): Promise<CollectionOutcome> {
  const [row] = await db<{ count: number; subs: number }[]>`
    select (select count(*)::int from ${db(posts)} where collection_id = ${id}) as count,
           (select count(*)::int from ${db(collections)} where parent_id = ${id}) as subs`
  const held = row?.count ?? 0
  if (held > 0) {
    return {
      ok: false,
      error: `That collection still holds ${held} image${held === 1 ? '' : 's'}. Delete them first.`,
    }
  }
  // The same rule for a parent (0017): `parent_id` has no cascade either.
  const subs = row?.subs ?? 0
  if (subs > 0) {
    return {
      ok: false,
      error: `That collection still holds ${subs} sub collection${subs === 1 ? '' : 's'}. Delete them first.`,
    }
  }

  const gone = await db<{ parent_id: number | null }[]>`
    delete from ${db(collections)} where id = ${id} returning parent_id`
  if (gone.length === 0) return { ok: false, error: 'No such collection.' }
  // A sub collection gone is something that happened to its parent.
  if (gone[0].parent_id !== null) await touchCollection(db, gone[0].parent_id)
  return { ok: true }
}

/**
 * Moves a shelf inside another, or out to the shelf list with `parentId` null (0017).
 *
 * The one-level rule is checked here, in the transaction that writes it: a shelf cannot sit
 * inside itself, inside a sub collection, or become one while it holds sub collections of
 * its own. The row is locked first, so a sub collection made under it at the same moment
 * waits rather than slipping in two levels deep.
 *
 * **Both parents are touched**, the one it left and the one it arrived in — the reason a
 * move of images touches both shelves. Nothing about its images or tags changes: those
 * belong to the shelf, wherever it is listed.
 */
export async function setCollectionParent(
  db: DbPool,
  id: number,
  parentId: number | null
): Promise<CollectionOutcome> {
  if (parentId === id) return { ok: false, error: 'A collection cannot sit inside itself.' }

  try {
    return await db.begin(async (tx) => {
      const [row] = await tx<{ name: string; parent_id: number | null; subs: number }[]>`
        select c.name, c.parent_id,
               (select count(*)::int from ${tx(collections)} k where k.parent_id = c.id) as subs
          from ${tx(collections)} c
         where c.id = ${id}
           for update of c`
      if (!row) return { ok: false as const, error: 'No such collection.' }
      if (row.parent_id === parentId) return { ok: true as const }

      if (parentId !== null) {
        if (row.subs > 0) {
          return {
            ok: false as const,
            error: `${row.name} holds sub collections of its own, so it cannot become one.`,
          }
        }
        const [parent] = await tx<{ parent_id: number | null }[]>`
          select parent_id from ${tx(collections)} where id = ${parentId} for share`
        if (!parent) return { ok: false as const, error: 'No such collection.' }
        if (parent.parent_id !== null) {
          return {
            ok: false as const,
            error: 'A sub collection cannot hold sub collections of its own.',
          }
        }
      }

      await tx`update ${tx(collections)} set parent_id = ${parentId} where id = ${id}`
      // This shelf and its new parent, then the one it left.
      await touchCollection(tx, id)
      if (row.parent_id !== null) await touchCollection(tx, row.parent_id)
      return { ok: true as const }
    })
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, error: 'There is already a collection with that name there.' }
    }
    throw error
  }
}

export type CollectionPostFields = {
  collection_id: number
  file_name: string
  file_ext: string
  file_size: number
  width: number
  height: number
  /** Empty string means "no source" — stored as null. */
  source_url: string
}

/**
 * Adds one image to a shelf, with the tags it arrives carrying, and moves that shelf to the
 * top of the list.
 *
 * A transaction, and it takes the pool for the reason `createPostWithTags` does: the row
 * and the shelf's `updated_at` are one change. A post that landed while the touch failed
 * would be an image at the bottom of a list that claims nothing has happened to it — which
 * is exactly the sort of quietly-wrong ordering the shelf list is entirely made of.
 *
 * **The tags are ids, joined through the shelf** the way `setCollectionPostsTag` joins them:
 * one deleted or from another shelf while the batch was staged is skipped rather than
 * refusing an image that has already been encoded and stored. Inside the transaction, so an
 * image never lands half-tagged.
 */
export async function createCollectionPost(
  db: DbPool,
  fields: CollectionPostFields,
  tagIds: readonly number[] = []
): Promise<number> {
  return db.begin(async (tx) => {
    const [row] = await tx<{ id: number }[]>`
      insert into ${tx(posts)} ${tx({
        collection_id: fields.collection_id,
        file_name: fields.file_name,
        file_ext: fields.file_ext,
        file_size: fields.file_size,
        width: fields.width,
        height: fields.height,
        source_url: fields.source_url || null,
      })} returning id`

    if (tagIds.length > 0) {
      await tx`
        insert into ${tx(postTags)} (post_id, tag_id)
        select ${row.id}, t.id
          from ${tx(tags)} t
         where t.collection_id = ${fields.collection_id} and t.id = any(${[...tagIds]}::int[])
        on conflict do nothing`
    }

    await touchCollection(tx, fields.collection_id)
    return row.id
  })
}

/**
 * Rewrites what there is to change about a collection post, which is its source. Not its
 * rating — that is its shelf's — and not its collection, which is `moveCollectionPosts`
 * below, because it is a change to two shelves rather than to one image.
 *
 * The shelf is **not** touched. The list is ordered by what has happened to the shelf, and
 * correcting a source is a fact about one image.
 */
export async function updateCollectionPost(
  db: Db,
  id: number,
  fields: { source_url: string }
): Promise<CollectionOutcome> {
  const updated = await db<{ id: number }[]>`
    update ${db(posts)}
       set source_url = ${fields.source_url || null}
     where id = ${id}
    returning id`
  return updated.length > 0 ? { ok: true } : { ok: false, error: `Image ${id} not found.` }
}

/**
 * Removes one image from a shelf, answering with the shelf it was on so the caller can go
 * and delete the two stored objects — the row is the only thing that knows where they are.
 * The shelf is touched in the same transaction, for the reason adding one is.
 */
export async function deleteCollectionPostRow(
  db: DbPool,
  id: number
): Promise<{ collectionId: number } | null> {
  return db.begin(async (tx) => {
    const [row] = await tx<{ collection_id: number }[]>`
      delete from ${tx(posts)} where id = ${id} returning collection_id`
    if (!row) return null

    await touchCollection(tx, row.collection_id)
    return { collectionId: row.collection_id }
  })
}

/**
 * Moves a set of images onto one shelf, answering with how many actually moved.
 *
 * **Nothing is copied and no object moves.** A collection's images are filed under one flat
 * prefix — `collections/posts/<md5>`, not `collections/<id>/posts/<md5>` — precisely so
 * that this is one column per row: the name is the md5 and the md5 is the image, so where
 * it is shelved was never part of where its bytes live.
 *
 * A set rather than one image, because it is driven by the desktop's manage selection, and
 * forty images as forty transactions would touch the same two shelves forty times each.
 * One statement moves them all, `returning` the shelf each one left; an image already on
 * the destination is skipped rather than written, which would bump a shelf to the top of
 * the list for no change.
 *
 * **Every shelf involved is touched**, in the same transaction: each one an image left and
 * the one they arrived on. Touching only the destination would leave the shelves you took
 * them from claiming nothing had happened to them.
 *
 * **A moved image leaves its tags behind.** A tag is a word belonging to one shelf (0013),
 * so the ones it carried mean nothing where it is going, and a link to them would be a word
 * the destination's pill bar does not have and cannot take off. Cleared in the same
 * transaction, so an image never sits on a shelf carrying another shelf's tags.
 *
 * **`tagIds` are the destination's words, put on as the images arrive** — the image panel's
 * move, which picks them before pressing. In the same transaction, so a moved image is never
 * seen bare on its new shelf. An id that is not a tag *of the destination* is dropped by the
 * join rather than refused: it can only be a pill drawn from a list read a moment ago.
 */
export async function moveCollectionPosts(
  db: DbPool,
  ids: number[],
  collectionId: number,
  tagIds: number[] = []
): Promise<CollectionOutcome<{ moved: number }>> {
  if (ids.length === 0) return { ok: true, moved: 0 }

  return db.begin(async (tx) => {
    // The shelf each row is leaving comes back from the update itself, through a self-join
    // on the row as it was — afterwards nothing else remembers it. A destination that is not
    // a collection is refused by the foreign key; the id arrives from a menu the window drew
    // out of the shelf list.
    const rows = await tx<{ id: number; was: number }[]>`
      update ${tx(posts)} p
         set collection_id = ${collectionId}
        from ${tx(posts)} old
       where old.id = p.id
         and p.id = any(${ids}::int[])
         and p.collection_id <> ${collectionId}
      returning p.id, old.collection_id as was`
    if (rows.length === 0) return { ok: true as const, moved: 0 }

    await tx`
      delete from ${tx(postTags)} where post_id = any(${rows.map((row) => row.id)}::int[])`

    if (tagIds.length > 0) {
      await tx`
        insert into ${tx(postTags)} (post_id, tag_id)
        select p.id, t.id
          from ${tx(posts)} p
          join ${tx(tags)} t on t.collection_id = ${collectionId}
         where p.id = any(${rows.map((row) => row.id)}::int[]) and t.id = any(${tagIds}::int[])`
    }

    for (const shelf of new Set([...rows.map((row) => row.was), collectionId])) {
      await touchCollection(tx, shelf)
    }
    return { ok: true as const, moved: rows.length }
  })
}

/**
 * Moves a shelf to the top of the list. Called by every write above that changes what the
 * shelf holds or what it is called, and by nothing else — a view is not a change to a
 * collection, and neither is correcting one image's source.
 */
export async function touchCollection(db: Db, id: number): Promise<void> {
  // A sub collection's parent too (0017): its card's count and cover can follow from what
  // happened inside, and it is the one on the list whose place should say so.
  await db`
    update ${db(collections)} set updated_at = now()
     where id = ${id}
        or id = (select parent_id from ${db(collections)} where id = ${id})`
}
