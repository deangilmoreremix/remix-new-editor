/**
 * React island for the Personalization + Lead Finder modal (ported from
 * OpenHiggsBolt).
 *
 * remix is a vanilla-JS shell, so there is no app-wide React tree to host
 * `DemoPersonalizeProvider`. This module lazily creates ONE root on
 * `document.body` the first time the modal is requested and keeps it for the
 * rest of the session. Every studio's Personalize button and the Lead Finder
 * page go through `openPersonalization()`, which opens the same modal.
 */
import { onRouteChange as watchRouteChange } from '../../lib/routeUrl.js'
import React, { useEffect, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { DemoPersonalizeProvider, useDemoPersonalize } from './shared/personalization/DemoPersonalizeProvider'
import { buildStudioPersonalizeSource } from './shared/personalization/studioEntry'
import {
  buildDemoPersonalizeSource,
  buildFreeDiscoverySource,
  buildViralPersonalizeSource,
} from './shared/personalization/demoSources'
import { installPersonalizationApiAuth } from './lib/apiAuth'
import { SocialPublishProvider } from './components/SocialPublishProvider'
import { useAuthConfig } from './lib/authConfig.ts'
import { registerCaptionStudio } from './shared/personalization/captions/captionStudioBridge'
import { openCaptionStudioForPersonalization } from './captionStudioHost.js'

/**
 * Captions: the personalization editor has no caption editor of its own. It opens the one Caption Studio and draws whatever comes back
 * (pages + full style) itself, so colours, font and height carry over to the preview and every export.
 */
registerCaptionStudio(openCaptionStudioForPersonalization)

/**
 * OpenHiggsBolt's shell listens for `muapi:auth-required` (dispatched by the
 * ported muapi client on a 401/403) and opens Settings with the error. The
 * remix equivalent is the API-keys Settings modal (AuthModal).
 */
function openSettings() {
  import('../../components/AuthModal.js')
    .then(({ AuthModal }) => AuthModal())
    .catch((err) => console.error('[personalization] could not open Settings:', err))
}

/** Feeds the publisher the Settings MuAPI key and keeps it current when the key changes. */
function SocialPublishRoot({ children }) {
  // useAuthConfig subscribes to the key manager, so a key added, replaced or cleared in Settings (same tab) updates this at once.
  const { apiKey } = useAuthConfig()
  return (
    <SocialPublishProvider apiKey={apiKey || null} onRequestApiKey={openSettings}>
      {children}
    </SocialPublishProvider>
  )
}

let authListenerInstalled = false
function installAuthRequiredListener() {
  if (authListenerInstalled || typeof window === 'undefined') return
  authListenerInstalled = true
  let lastOpenAt = 0
  window.addEventListener('muapi:auth-required', async (event) => {
    const now = Date.now()
    if (now - lastOpenAt < 1000) return
    lastOpenAt = now
    let message = 'Your API key is missing or invalid. Please enter a valid key.'
    const raw = event?.detail?.message
    if (raw) {
      try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
        message = parsed?.detail || parsed?.message || message
      } catch {
        if (typeof raw === 'string') message = raw
      }
    }
    try {
      const { showToast } = await import('../../lib/loading.js')
      showToast(message, 'error')
    } catch { /* toast is best-effort */ }
    try {
      const { AuthModal } = await import('../../components/AuthModal.js')
      AuthModal()
    } catch (err) {
      console.error('[personalization] could not open Settings:', err)
    }
  })
}

/** remix studio ids → OpenHiggsBolt `originStudio` values. */
const ORIGIN_STUDIO = {
  image: 'image',
  video: 'video',
  cinema: 'cinema',
  'cinema-template': 'cinema',
  template: 'apps',
  character: 'recast',
  influencer: 'ai-influencer',
  avatar: 'ai-influencer',
  effects: 'vfx-studio',
  storyboard: 'storyboard',
  lipsync: 'lipsync',
  audio: 'apps',
  videotools: 'clipping',
  templates: 'apps',
  animate: 'vibe-motion',
  'brand-studio': 'brand-studio',
  'photo-studio': 'photo-studio',
  personalizer: 'demo-personalization',
  leadfinder: 'demo-personalization',
}

/**
 * Triggers that only pass the legacy `appId` (Audio, Avatar, Character,
 * Effects, Influencer, LipSync, Storyboard, Video Tools) are mapped to their
 * studio id and display name, so the modal gets the same origin and title an
 * OpenHiggsBolt studio entry would.
 */
const APP_ID_STUDIO = {
  'audio-studio': ['audio', 'Audio Studio'],
  'avatar-studio': ['avatar', 'Avatar Studio'],
  'character-studio': ['character', 'Character Studio'],
  'cinema-studio': ['cinema', 'Cinema Studio'],
  'cinema-template': ['cinema-template', 'Cinema Template Studio'],
  'effects-studio': ['effects', 'Effects Studio'],
  'influencer-studio': ['influencer', 'AI Influencer Studio'],
  'lip-sync': ['lipsync', 'Lip Sync Studio'],
  storyboard: ['storyboard', 'Storyboard Studio'],
  'video-tools': ['videotools', 'Video Tools'],
  'ai-image-studio': ['image', 'Image Studio'],
  'ai-video-agency': ['video', 'Video Studio'],
  'template-studio': ['template', 'Template Studio'],
  personalizer: ['personalizer', 'Personalizer'],
}

export function resolveStudioIdentity({ studioId, studioName, appId } = {}) {
  const mapped = appId ? APP_ID_STUDIO[appId] : null
  return {
    studioId: studioId || mapped?.[0] || undefined,
    studioName: studioName || mapped?.[1] || undefined,
  }
}

let root = null
let host = null
let openRef = null
const pending = []

function Bridge() {
  const { openPersonalize, closePersonalize, isOpen } = useDemoPersonalize()
  useEffect(() => {
    openRef = openPersonalize
    while (pending.length) openPersonalize(pending.shift())
    return () => { if (openRef === openPersonalize) openRef = null }
  }, [openPersonalize])

  // The provider outlives page changes (it is mounted once on <body>), so
  // close the modal when the hash route changes, as a page-level modal would.
  useEffect(() => {
    if (!isOpen || typeof closePersonalize !== 'function') return undefined
    const onRouteChange = () => closePersonalize()
    return watchRouteChange(onRouteChange)
  }, [isOpen, closePersonalize])
  return null
}

/**
 * Pages that render inside this same React tree (through portals) share the
 * personalization state with the modal. Motion Director uses it: its chat's
 * "Use My Brand" opens this modal and reads the chosen client and assets.
 */
const slots = new Map()
const slotListeners = new Set()
let nextSlotKey = 0
let slotVersion = 0

// An external store: a slot registered at any moment (even before the shared
// root has committed) is picked up on the next render, with no effect timing.
function publishSlots() {
  slotVersion += 1
  slotListeners.forEach((listener) => listener())
}
function subscribeSlots(listener) {
  slotListeners.add(listener)
  return () => slotListeners.delete(listener)
}
const getSlotVersion = () => slotVersion

function Slots() {
  useSyncExternalStore(subscribeSlots, getSlotVersion, getSlotVersion)
  return [...slots.entries()].map(([container, { key, element }]) => createPortal(element, container, key))
}

/**
 * Render `element` into `container` (an Element) inside the personalization
 * tree. Returns an unmount function.
 */
export function renderInPersonalizationTree(container, element) {
  if (typeof Element === 'undefined' || !(container instanceof Element)) {
    console.warn('[personalization] renderInPersonalizationTree needs a DOM element')
    return () => {}
  }
  ensureMounted()
  slots.set(container, { key: `slot-${nextSlotKey++}`, element })
  publishSlots()
  return () => {
    if (slots.delete(container)) publishSlots()
  }
}

/** Motion Director (chat at #/motion-director, Workbench at #/motion-director/workbench). */
export async function mountMotionDirector(container) {
  const { default: MotionStudio } = await import('./apps/motion-director/MotionStudio')
  return renderInPersonalizationTree(container, <MotionStudio />)
}

function ensureMounted() {
  if (root) return
  installPersonalizationApiAuth()
  installAuthRequiredListener()
  host = document.createElement('div')
  host.id = 'remix-personalization-root'
  document.body.appendChild(host)
  root = createRoot(host)
  root.render(
    // The same provider OpenHiggsBolt wraps the modal in: "Publish" opens its multi-step publisher (write, destinations,
    // thumbnail, review) for YouTube, Instagram, TikTok, Facebook, LinkedIn, Pinterest, Threads and X.
    <SocialPublishRoot>
      <DemoPersonalizeProvider>
        <Bridge />
        <Slots />
      </DemoPersonalizeProvider>
    </SocialPublishRoot>,
  )
}

const VIDEO_EXT = /\.(mp4|webm|mov|m4v|m3u8)(\?|#|$)/i
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|avif|bmp|svg)(\?|#|$)/i

/**
 * The URL's own extension wins over the studio's hint: a studio can report
 * `type: 'video'` while previewing a reference image (Cinema Studio shows
 * its reference/thumbnail before a video exists).
 */
export function inferMediaType(url, hint) {
  const value = String(url || '')
  if (/^data:image\//i.test(value) || IMAGE_EXT.test(value)) return 'image'
  if (/^data:video\//i.test(value) || VIDEO_EXT.test(value)) return 'video'
  if (hint === 'video' || hint === 'image') return hint
  return 'image'
}

/**
 * Build an OpenHiggsBolt `PersonalizationSource` from what a remix studio has
 * on screen. With media it uses the shared studio entry mapping; without
 * media (nothing generated yet) it opens prompt-only, which starts the guided
 * wizard at "Find business" → "Choose video".
 */
export function buildRemixSource({ studioId, studioName, mediaUrl, mediaType, prompt, model, aspectRatio, title } = {}) {
  const originStudio = ORIGIN_STUDIO[studioId] || 'apps'
  const url = typeof mediaUrl === 'string' ? mediaUrl.trim() : ''
  const text = typeof prompt === 'string' ? prompt.trim() : ''
  if (url) {
    return buildStudioPersonalizeSource({
      originStudio,
      media: { mediaType: inferMediaType(url, mediaType), url, aspectRatio: aspectRatio || undefined },
      prompt: text ? { text, model: model || undefined } : undefined,
      title: title || studioName || 'Studio project',
    })
  }
  const label = title || (studioName ? `${studioName} project` : 'Personalized video')
  return {
    sourceType: 'studio-project',
    id: `remix-${studioId || 'app'}`,
    title: label,
    mediaType: 'prompt-only',
    sourceMedia: null,
    poster: null,
    shortPrompt: text || 'Find a local business, pick a video and personalize it with their brand.',
    fullPrompt: text,
    originalPrompt: text,
    model: model || undefined,
    aspectRatio: aspectRatio || undefined,
    sourceMetadata: { originStudio, remixStudioId: studioId || null },
  }
}

/**
 * Open the personalization modal. Accepts either OpenHiggsBolt
 * `OpenPersonalizeOptions` (`{ source, ... }`) or remix studio context
 * (`{ studioId, mediaUrl, prompt, ... }`).
 */
export function openPersonalization(options = {}) {
  if (typeof document === 'undefined') return
  let opts = options
  if (!options.source) {
    const identity = resolveStudioIdentity(options)
    const context = { ...options, ...identity }
    opts = {
      source: buildRemixSource(context),
      trigger: options.trigger || null,
      access: options.access === 'anonymous' ? 'anonymous' : 'authenticated',
      originStudio: ORIGIN_STUDIO[identity.studioId] || undefined,
      onComplete: options.onComplete,
    }
  }
  pausePageVideos()
  ensureMounted()
  if (openRef) openRef(opts)
  else pending.push(opts)
}

// The modal opens over the page: stop hover previews and demo players so they do not keep playing (and downloading) behind it.
function pausePageVideos() {
  if (typeof document === 'undefined') return
  document.querySelectorAll('video').forEach((v) => {
    if (!v.paused && !v.closest('[aria-modal="true"]')) v.pause()
  })
}

if (typeof window !== 'undefined') {
  window.remixPersonalize = { open: openPersonalization }
  window.addEventListener('remix:open-personalize', (event) => {
    openPersonalization(event?.detail || {})
  })
}

/**
 * "Personalize This Demo" from a demo card (OpenHiggsBolt DemoMediaCard /
 * DemoTemplateActions). `access` is 'anonymous' on the signed-out landing
 * page (OpenHiggsBolt's `?demo=1`) and 'authenticated' inside the app.
 */
export function openDemoPersonalization(demo, { access = 'authenticated', trigger = null, initialGuidedStep, initialClient, initialAssets, initialPreviewSettings } = {}) {
  openPersonalization({ source: buildDemoPersonalizeSource(demo), access, trigger, initialGuidedStep, initialClient, initialAssets, initialPreviewSettings })
}

/** GO AI Viral feed card → personalization (OpenHiggsBolt GoAiViralStudio). */
/**
 * remix's Smart Video Viral records keep their id as `imglumeId`. The source
 * id keys saved previews and project restore, so it must be the record's own
 * id, never "undefined".
 */
export function buildRemixViralSource(record) {
  const id = record?.id ?? record?.imglumeId
  return buildViralPersonalizeSource({ ...record, id })
}

export function openViralPersonalization(record, { access = 'authenticated', trigger = null } = {}) {
  openPersonalization({ source: buildRemixViralSource(record), access, trigger })
}

/** Free, signed-out "Find My Brand" (OpenHiggsBolt /demo, FreeDiscoveryDemo). */
export function openFreeDiscovery({ trigger = null } = {}) {
  openPersonalization({ source: buildFreeDiscoverySource(), access: 'anonymous', trigger })
}

/**
 * "Use My Brand" (OpenHiggsBolt Motion Studio / Motion Director): opens the
 * modal on the prompt-only brand source, where the user connects a business
 * name, colors, logos and reference frames.
 */
const MOTION_STUDIO_BRAND_SOURCE = {
  id: 'motion-studio-brand',
  title: 'Motion Studio Brand',
  mediaType: 'prompt-only',
  sourceMedia: null,
  poster: null,
  shortPrompt: 'Connect your brand — business name, colors, logos and reference frames.',
  fullPrompt: 'Connect your brand — business name, colors, logos and reference frames.',
  originalPrompt: 'Connect your brand — business name, colors, logos and reference frames.',
  sourceType: 'landing-demo',
  sourceMetadata: { motionStudioEntry: true },
}

export function openMotionBrandPersonalization({ trigger = null } = {}) {
  openPersonalization({ source: { ...MOTION_STUDIO_BRAND_SOURCE }, trigger })
}

export default openPersonalization
