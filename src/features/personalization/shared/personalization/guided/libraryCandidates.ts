import { DEMO_LIBRARY_REGISTRY, toVideoDemo } from '@ohb/data/demoLibraryRegistry'
import type { TemplateCandidate } from './templateMatch'

let cached: readonly TemplateCandidate[] | null = null

/** The existing demo library as candidates for the template matcher: the same list the Your Video step recommends from. Built once. */
export const libraryTemplateCandidates = (): readonly TemplateCandidate[] =>
  (cached ??= DEMO_LIBRARY_REGISTRY.map((entry) => ({ id: entry.id, demo: toVideoDemo(entry) })))
