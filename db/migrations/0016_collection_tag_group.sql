-- A shelf tag may sit in a group: any short text — `color`, `outfit`, `who` — under which the
-- desktop draws its pills together, the ungrouped ones first.
--
-- **A column, not a table.** A group has no id, no order and nothing of its own to rename
-- apart from its tags; it is a heading shared by the tags that spell it the same way, the
-- way a category is free text on `tags`. A table would be a row to create before a tag could
-- be filed and one to delete when its last tag went, for a word.
--
-- Null for none, never `''` — `readCollectionTagGroup` in `@common/collections` settles it.
alter table collection_tags add column group_name text;
