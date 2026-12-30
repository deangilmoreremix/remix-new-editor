// Text model for Brand Studio's language steps (analysis, concepts, copy).
// gpt-5-4 answers the concepts prompt in ~16 s; the library default gpt-6-luna took ~99 s and then failed with a
// provider "temporary internal error" on the same prompt (measured against the live API).
export const BRAND_TEXT_MODEL = 'gpt-5-4';
