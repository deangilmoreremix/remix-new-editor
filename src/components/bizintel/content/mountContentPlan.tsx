import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ContentPlanPanel, type ContentPlanPanelProps } from './ContentPlanPanel'

/** Mounts the content plan into a plain DOM element (for the vanilla-DOM studios). Returns a function that unmounts it. */
export function mountContentPlan(host: HTMLElement, props: ContentPlanPanelProps): () => void {
  const root: Root = createRoot(host)
  root.render(createElement(ContentPlanPanel, props))
  return () => root.unmount()
}
