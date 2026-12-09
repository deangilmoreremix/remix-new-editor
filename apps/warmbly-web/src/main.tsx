import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './global.css'
import "@fontsource-variable/inter/opsz.css";

import { QueryClientProvider } from "@tanstack/react-query"
import { ReactQueryDevtools } from "@tanstack/react-query-devtools"
import { RouterProvider } from "@tanstack/react-router";

import { Toaster } from '@/components/ui/toaster';
import { initErrorReporting, reportsErrors } from "@/lib/observability";
import { initProductAnalytics } from "@/lib/productAnalytics";
import { installDomMutationGuard } from "@/lib/domGuard";
import { queryClient } from "@/lib/queryClient";
import { dashboardPages, router } from "./router";
import { DEMO, HOST_SESSION } from "@/lib/information";
import { bootHostSession, consentInHostUrl, isHostSessionExempt, showHostSessionFailure } from "@/lib/hostSession";
import { installDemo } from "@/lib/demo/install";

// Before anything requests data, so demo mode answers every call.
if (DEMO) installDemo();
// An AI tool's approval page opened on its own goes to the host app's page for it, with its request.
const hostConsent = HOST_SESSION ? consentInHostUrl(window.location, window.top !== window) : null;
if (hostConsent) {
  window.location.replace(hostConsent)
  await new Promise<never>(() => {}) // the host app's page takes over; nothing here should start
}
// One login: the host app's session replaces Warmbly's own sign-in.
if (HOST_SESSION && !isHostSessionExempt(window.location.pathname)) {
  try {
    await bootHostSession()
  } catch (err) {
    showHostSessionFailure(err)
    throw err
  }
};

// Before the first render, so a translated page never commits unguarded.
installDomMutationGuard();

// Before the first render, so a boot failure is reported too.
initErrorReporting();
// Off unless the deployment configured a key; a self-host never loads it.
initProductAnalytics();

// A caught error is reported by the boundary that caught it; React's console copy would report it twice.
const logCaught = (error: unknown, info: { componentStack?: string }) => {
  if (import.meta.env.DEV || !reportsErrors()) console.error(error, info.componentStack)
}

const rootEl = document.getElementById('root')!
createRoot(rootEl, { onCaughtError: logCaught }).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster />
      {import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} styleNonce={document.querySelector<HTMLMetaElement>('meta[property="csp-nonce"]')?.nonce} />}
    </QueryClientProvider>
  </StrictMode>,
)

// Reveal once styles and the interface font apply, so text never repaints; the timeouts cap a slow font.
const revealApp = () => rootEl.classList.add('app-ready')
Promise.race([
  document.fonts?.ready ?? Promise.resolve(),
  new Promise((resolve) => setTimeout(resolve, 700)),
]).then(() => requestAnimationFrame(revealApp))
setTimeout(revealApp, 1500)

// Once the dashboard is idle, fetch every page's code, so no navigation ever
// waits on a chunk.
const warmPages = () => {
  for (const load of Object.values(dashboardPages)) void load().catch(() => {})
}
const idle = (cb: () => void) =>
  typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(cb) : setTimeout(cb, 1200)
let warmed = false
const stopWarming = router.subscribe('onResolved', ({ toLocation }) => {
  if (warmed || !toLocation.pathname.startsWith('/app')) return
  warmed = true
  idle(warmPages)
  stopWarming()
})
