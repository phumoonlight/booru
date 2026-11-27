-- The artist list is gone from the desktop app, and its tables with it.
--
-- Nothing else referenced them: an artist touched no tag and no collection, and the website
-- never had a grant on any of the three. Every row goes — names, links and the example
-- images' rows — and there is no copy elsewhere, so a list worth keeping is exported from a
-- console before this runs.
--
-- The stored objects under `artists/images/` and `artists/thumbs/` are not touched by this
-- file and cannot be: a migration reaches the database, not the bucket. They are orphans
-- after this runs.
--
-- Children first, since both reference `artists`; their indexes go with them.

drop table artist_images;
drop table artist_urls;
drop table artists;
