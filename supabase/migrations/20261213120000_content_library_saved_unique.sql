-- content_library: one saved row per account and link.
--
-- "Save to Content" stores a saved item as a row with source 'saved' (src/lib/contentLibrary.js). Before inserting,
-- the app checks which links the account already has, but two browsers or tabs saving the same link at the same
-- moment can both pass that check and both insert, so the item showed twice. This index makes the second insert fail
-- with unique_violation (23505), which the app counts as "already saved".
--
-- Partial (source = 'saved'), so uploads are unaffected. If duplicate saved rows ever existed, creating the index
-- fails and nothing changes; there were none when this was written.

create unique index if not exists content_library_saved_owner_url
  on public.content_library (uploaded_by, url)
  where source = 'saved';
