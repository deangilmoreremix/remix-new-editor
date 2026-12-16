-- content_library.source defaulted to 'pexels' (see 20260806000000), so any row
-- inserted without an explicit source, i.e. every plain upload, was labelled as
-- Pexels stock media. Make the default neutral. The app now also sends
-- source = 'upload' explicitly; Pexels picks still send 'pexels'.

ALTER TABLE public.content_library ALTER COLUMN source SET DEFAULT 'upload';

-- Rows that carry no Pexels id were never stock media; correct any mislabelled.
UPDATE public.content_library SET source = 'upload'
WHERE source = 'pexels' AND (pexels_id IS NULL OR pexels_id = '');
