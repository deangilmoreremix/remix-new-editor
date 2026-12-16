'use client'

/**
 * Side-by-side Before/After: the full player (After) publishes the person's viewing-only picture filter and zoom here, and the
 * follower (Before) shows the same, so the two panes stay comparable. Nothing is saved or exported; outside a provider
 * (toggle mode, the overlay editor) there is no mirroring at all.
 */
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react'
import type { ViewState } from './ViewerAdjustPanel'

export interface ViewerMirrorValue {
  pictureCss?: string
  view?: ViewState
}

interface MirrorContext {
  value: ViewerMirrorValue
  publish: (next: ViewerMirrorValue) => void
}

const Ctx = createContext<MirrorContext | null>(null)

const same = (a: ViewerMirrorValue, b: ViewerMirrorValue) => a.pictureCss === b.pictureCss && JSON.stringify(a.view ?? null) === JSON.stringify(b.view ?? null)

export function ViewerMirrorProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [value, setValue] = useState<ViewerMirrorValue>({})
  const publish = useCallback((next: ViewerMirrorValue) => setValue((prev) => (same(prev, next) ? prev : next)), [])
  const ctx = useMemo(() => ({ value, publish }), [value, publish])
  return <Ctx.Provider value={ctx}>{children}</Ctx.Provider>
}

export function useViewerMirror(): MirrorContext | null {
  return useContext(Ctx)
}
