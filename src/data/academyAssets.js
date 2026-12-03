// Re-exports the Academy catalog (the auto-generated catalog.js plus the hand-written Studio Tours
// track, merged in catalogExtended.js) as the public Academy asset manifest. catalog.js is produced by
// scripts/gen-academy-catalog.mjs from the cloned upstream repo and covers the imported tracks. Keep this thin wrapper so existing imports stay stable.
export {
  ACADEMY_ASSETS,
  getAssetById,
  getAssetsForLesson,
  getAssetsForTemplate,
} from './academy/catalogExtended.js';
