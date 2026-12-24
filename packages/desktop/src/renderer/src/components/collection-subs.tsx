import type { Collection } from '../../../shared/api'
import { CollectionForm } from './collection-form'
import { ShelfCard } from './collection-shelves'
import { Modal } from './modal'

/**
 * A shelf's sub collections (0017), drawn above its own images — the way further in comes
 * before what is left on the shelf itself, as on the website. The same cards as the shelf
 * list, since a sub collection is a shelf in every way but where it is listed.
 *
 * The ➕ New sub collection modal lives here too, opened by the heading's button. One level
 * only: a sub collection's page has no such button, and `createCollection` refuses it anyway.
 */
export function SubCollections({
  subs,
  naming,
  onCloseNaming,
  parent,
  onOpen,
  onCreated,
}: {
  subs: Collection[]
  naming: boolean
  onCloseNaming: () => void
  /** The shelf they sit inside; a new one takes its rating and AI flag as a starting point. */
  parent: Collection | undefined
  onOpen: (id: number) => void
  onCreated: (id: number) => void
}) {
  return (
    <>
      {naming && parent && (
        <Modal title={`New sub collection in ${parent.name}`} onClose={onCloseNaming}>
          <CollectionForm
            // Seeded from the parent: a sub collection of an R-18 shelf is behind the
            // setting whatever it says, and starting it as General would only mislead.
            initial={{ name: '', mark: '', rating: parent.rating, is_ai: parent.is_ai }}
            submitLabel="Create"
            onSubmit={async (input) => {
              const result = await window.api.createCollection(input, parent.id)
              if (!result.ok) return result.error
              onCloseNaming()
              onCreated(result.id)
              return null
            }}
          />
        </Modal>
      )}
      {subs.length > 0 && (
        <section aria-label="Sub collections" className="flex flex-col gap-1">
          <h2 className="text-xs text-muted">
            🗂️ {subs.length} sub collection{subs.length === 1 ? '' : 's'}
          </h2>
          <ul className="grid grid-cols-[repeat(auto-fill,200px)] gap-0.5">
            {subs.map((sub) => (
              <li key={sub.id}>
                <ShelfCard collection={sub} onOpen={() => onOpen(sub.id)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
