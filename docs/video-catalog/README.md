# Video catalog

A one-time audit (2026-12-28). `catalog.csv` and `catalog.json` hold the 279 walkthrough, short and deep dive videos, one row each, with duplicates counted once. Demo videos, personalization videos, customer uploads and test recordings are not listed.

## Columns

- `status`: `ready`, `needs review`, `duplicate` (see `duplicate_of`) or `do not use`.
- `third-party-example`: the clip was collected from an outside prompt gallery on GitHub. This covers every template demo clip and prompt gallery file.
- `may-contain-third-party`: a design preview or personalized sample. Those checked by eye and by data were often built on an outside clip; check each before use.
- `flags`: `test`, `claim` (states a statistic), `visible-branding`, `watermark`, `third-party-example`, `third-party-brand`, `third-party-ip`, `third-party-style`, `political`, `real-person`, `unreadable`.
- `feature`, `feature_route`: the feature the video shows and its page. Blank where none could be told.
- `tags`: `deep dive` (3 minutes or longer), `walkthrough` (screen recording), `short` (video-shotcraft, under 60 seconds). A video can have two.
- `made_with`: how it was produced. `(assumed)` means no record was found.
- `has_voice`: `yes`, `possible` or `no`; `voice_checked_by` says how. `possible` comes mostly from a voice detector that also fires on some music. It does not tell narration from dialogue.

- `landing_section`: a suggestion by video type, not a placement.
- `used`: a text search of `src/` for the file's path or name. It misses paths built at run time.
- `labelled_from`: `viewed frame` (one frame was looked at), `project data: …` (title taken from that file) or `filename`.

Labels were not checked by playing each video, and no audio was listened to by a person.
