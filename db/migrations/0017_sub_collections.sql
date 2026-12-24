-- A shelf may sit inside another: a sub collection, drawn on its parent's page above the
-- parent's own images and nowhere on the shelf list.
--
-- **One level, said by the writes rather than the schema.** `createCollection` refuses a
-- parent that is itself a sub collection. A recursive tree would make every rating check
-- a walk up an unknown number of rows, and a shelf is a set somebody opens, not a filing
-- system.
--
-- **No `on delete cascade`**, for invariant 14's reason: a parent still holding a sub
-- collection is refused by the foreign key, and `deleteCollection` counts first so the
-- refusal can say how many are in the way.
--
-- **A sub collection is hidden whenever its parent is.** Its own rating narrows further
-- and never lifts the parent's — a General shelf inside an R-18 one is still behind the
-- setting. That is in the reads (`shelfVisible`), not here.

alter table collections add column parent_id integer references collections (id);

-- Names are unique among siblings now, not across the board: `Part 1` under two different
-- shelves is two shelves. `coalesce(…, 0)` because a unique index treats nulls as
-- distinct, which would let two top-level shelves share a name again.
drop index collections_name_key;
create unique index collections_name_key on collections (coalesce(parent_id, 0), lower(name));

-- A parent page reads its children; the shelf list reads the rows with none.
create index collections_parent_idx on collections (parent_id);
