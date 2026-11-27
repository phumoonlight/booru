-- An index on `collection_posts.source_url`, for the desktop staging box's warning: while a
-- batch's source is typed, it asks which images already carry that exact address
-- (`findCollectionPostsBySource`), and without this every pause in typing was a scan of the
-- whole table.
--
-- A hash index rather than a btree. The question is only ever equality, and a btree entry
-- has a size limit (about 2.7kB) that a long URL with a tracking query can reach — at which
-- point the *insert* fails, so an upload would be refused over an index that exists for a
-- warning. A hash index stores the hash, whatever the length.
--
-- Partial on `is not null`: most of the board may have no source, and the lookup never asks
-- for a null.

create index collection_posts_source_idx on collection_posts using hash (source_url)
  where source_url is not null;
