'use client'

import { OsmAttribution } from '../OsmAttribution'
import { useEffect, useMemo, useRef, useState } from 'react'
import { rolesOfPreview } from '../roleSuggestions'
import { discoveryJobNote } from '../discoveryJobNotes'
import { cutoutAssetIds } from '../backgroundRemoval/useAutoCutout'
import { Building2, Globe, Search, Star } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { BUSINESS_NICHES } from '../businessNiches'
import { ownershipBadgeStyle, ownershipLabel } from '../ownershipBadge'
import { isOwnedWebsite, nonOwnedWebsiteMessage } from '../websiteClassification'
import type { BusinessOwnership, DiscoveredAsset } from '../types'
import { DiscoveredAssetGrid, discoveredAssetDisplayUrl, type DiscoveredAssetDropZone } from '../DiscoveredAssetGrid'
import { DiscoveryDepthControl } from '../DiscoveryDepthControl'
import { BulkDiscoveryPanel } from '../BulkDiscoveryPanel'
import { DiscoveryIntelPanel } from '../../../../../components/bizintel/discovery/DiscoveryIntelPanel'
import { BusinessPreview } from './BusinessPreview'
import { FoundBusinessCard, type ReadyItem } from './FoundBusinessCard'
import { FoundBusinessRow } from './FoundBusinessRow'
import { isExpired } from '../beamProfileContent'
import { PhotoCheck } from './PhotoCheck'
import { FoundContentTabs } from './FoundContentTabs'
import { requestFullscreenOnce } from '../modalFullscreen'
import { SuggestedReplacementsPanel } from '../SuggestedReplacementsPanel'
import { diffProfiles, isProfileStale } from '../savedProfile'
import { ResumeProjectBanner } from '../ResumeProjectBanner'
import { foundSocialLinks } from './foundSocialLinks'
import { foundAssetCounts } from './foundAssetCounts'
import { verifyBusinessIdentity } from '../businessIdentity'
import { BusinessDetailsCard, BusinessEnrichmentDetail, CsvImportButton, EnhancingNote } from '../FinderEnhancements'

// Simple mode has no client-asset section cards on screen, so the grid shows
// its own drop zones; dropping an asset imports it into that section.
const SIMPLE_MODE_DROP_ZONES: DiscoveredAssetDropZone[] = [
  { section: 'person', label: 'Person' },
  { section: 'logo', label: 'Logo' },
  { section: 'products', label: 'Products' },
  { section: 'brand', label: 'Brand' },
]
import { C, badgeStyle, hintStyle, inputStyle, labelStyle, panelStyle, primaryButtonStyle, secondaryButtonStyle, softPanelStyle } from './tokens'
import { AssetIntelligencePanel } from './SmartTools'
import { PracticeCallAction } from './PracticeCallAction'
import { briefingFromLead, briefingFromProfile } from '../../../../../lib/smartsales/briefing'
import { SiteAuditPanel } from '../../../../../components/bizintel/audit/SiteAuditPanel'

const RADIUS_OPTIONS = [5, 15, 50]

function businessLabel(business: {
  name?: string
  category?: string
  city?: string
  region?: string
  phone?: string
  website?: string
}): string {
  return business.name || 'Selected business'
}

/**
 * Simple Mode step 1 — find the customer's business.
 *
 * Three entry paths over the SAME provider functions the full modal uses:
 * search local businesses, enter a website (the single website input in the
 * whole guided flow), or pick a saved business profile.
 */
export function StepFindBusiness({
  onEditAsset,
}: {
  /** Opens the AI image editor on a discovered asset; omitted for anonymous sessions. */
  onEditAsset?: (asset: DiscoveredAsset) => void
} = {}): React.JSX.Element {
  const ctx = useDemoPersonalize()
  // The chosen video's roles, so each business in a bulk run gets a plan for this video.
  const bulkRoles = useMemo(() => rolesOfPreview(ctx.previewSettings, ctx.previewVideo), [ctx.previewSettings, ctx.previewVideo])
  const {
    clientForm = {},
    updateClientForm,
    clients = [],
    updateClient,
    refreshClients,
    selectedClientId,
    selectClient,
    saveClient,
    assets,
    businessSearchMode,
    businessSearchResults = [],
    businessSearchQuery,
    businessEnhancing = false,
    importBusinessRecords,
    businessSearchError,
    selectedBusiness,
    editProfileFact,
    businessResearch,
    contactSources,
    findBusinesses,
    selectBusiness,
    researchBusiness,
    runDiscoveryWorkflow,
    discoveryStatus,
    discoveryError,
    discoveredAssets = [],
    toggleDiscoveredAssetSelection,
    rejectDiscoveredAsset,
    updateDiscoveredAssetCategory,
    revertDiscoveredAssetEdit,
    cropDiscoveredAsset,
    autoCutout,
    removeDiscoveredAssetFromSection,
    moveDiscoveredAssetToSection,
    setDiscoveredAssets,
    importDiscoveredAssets,
    importConfirmation,
    discoveryDepth = 'quick',
    setDiscoveryDepth,
    discoveryCategories = [],
    setDiscoveryCategories,
    discoveryPagesCrawled = 0,
    discoveryJobFlags,
    discoveredProfile = null,
    applyProfileFact,
    savedProfile = null,
    cancelDiscovery,
    access,
    setViewMode,
    websiteLookup,
  } = ctx

  const [searchNiche, setSearchNiche] = useState('')
  const [searchLocation, setSearchLocation] = useState('')
  const [searchRadius, setSearchRadius] = useState(15)
  const [searchFormOpen, setSearchFormOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [showAllResults, setShowAllResults] = useState(false)
  const searchPanelRef = useRef<HTMLDivElement>(null)

  const searchReady = Boolean(searchNiche && searchLocation.trim())
  const isAnonymous = access !== 'authenticated'

  const businessName = clientForm.businessName || clientForm.name || ''
  const website = clientForm.website || ''
  // A pasted Facebook/Instagram/Yelp URL is not the business's own website.
  const websiteHint = website.trim() ? nonOwnedWebsiteMessage(website.trim()) : null
  const lookupForSelected = websiteLookup && selectedBusiness && websiteLookup.businessId === selectedBusiness.id
    ? websiteLookup
    : null
  const research = businessResearch
  const foundSocial = foundSocialLinks({ research: research?.status === 'done' ? research.result : null, clientForm, contactSources })
  const hasFoundSocial = Object.keys(foundSocial.links).length > 0
  const discoveredCount = discoveredAssets.filter((asset) => !asset.rejected).length
  // "Logo found" must reflect the DISCOVERED assets: a discovery run that
  // found logos reports them here, and this step is exactly where the
  // customer is told about them. Reading the asset library instead made the
  // line say "Not yet" right after a discovery that had found a logo.
  const discoveredLogos = discoveredAssets.filter(
    (asset) => !asset.rejected && asset.category === 'logo'
  )
  // Discovered logos still in the review list, plus the ones a finished discovery has already placed in the library (auto-import takes them out of the list).
  const foundCounts = foundAssetCounts({ discovered: discoveredAssets, library: assets, researchLogoUrl: businessResearch?.status === 'done' ? businessResearch.result?.logoUrl || '' : '' })
  const logoCount = foundCounts.logos
  const cutoutIds = cutoutAssetIds(discoveredAssets)
  const selectedDiscoveredCount = discoveredAssets.filter(
    (asset) => asset.selected && !asset.rejected
  ).length

  // A visitor who is not signed in can still use the photos in this video; only saving them to the library needs an account.
  const signInNeeded = Boolean(discoveryError && /authentication required|please sign in/i.test(discoveryError))
  const showFoundTabs = discoveredCount > 0 || discoveredAssets.some((a) => a.rejected) || discoveryStatus === 'discovering' || (!isAnonymous && Boolean(discoveredProfile))
  // With results on screen the website form folds into one line; Change brings it back (same fields, same handlers).
  const nonLogoCount = foundCounts.photos
  const ready: ReadyItem[] = [
    { label: 'Logos', count: logoCount, none: 'No logo found on the website', action: { label: 'Add a logo in Advanced Editing', onClick: () => setViewMode('advanced') } },
    { label: 'Photos', count: nonLogoCount, none: 'No photos found on the website' },
    ...(!isAnonymous && discoveredProfile
      ? [
          { label: 'Services & products', count: (discoveredProfile.services ?? []).length + (discoveredProfile.products ?? []).length, none: 'No services published' },
          { label: 'Offers', count: (discoveredProfile.offers ?? []).filter((o) => !isExpired(o.valid_until)).length, none: 'No current offers published' },
        ]
      : []),
  ]
  // A search that comes back is brought into view, wherever the page was scrolled.
  useEffect(() => {
    if (businessSearchResults.length === 0) return
    const el = searchPanelRef.current
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [businessSearchResults.length])
  // Going full screen once, the first time results arrive: there is a lot to look at. Never repeated after the person leaves it.
  useEffect(() => {
    if (discoveryStatus === 'reviewing' && discoveredCount > 0) requestFullscreenOnce()
  }, [discoveryStatus, discoveredCount])

  const researchSummary = useMemo(() => {
    if (!research || research.status !== 'done' || !research.result) return null
    const result = research.result
    return {
      title: result.title || '',
      description: result.description || '',
      logoUrl: result.logoUrl || '',
    }
  }, [research])

  const runSearch = async () => {
    if (!searchReady || busy) return
    setBusy(true)
    try {
      await findBusinesses(searchNiche, searchLocation.trim(), searchRadius)
    } finally {
      setBusy(false)
    }
  }

  const handleWebsiteDiscovery = async () => {
    if (!website.trim() || busy) return
    setBusy(true)
    try {
      await runDiscoveryWorkflow(website.trim())
    } catch {
      /* errors surface through discoveryError / businessResearch state */
    } finally {
      setBusy(false)
    }
  }

  const handleFindAssets = async () => {
    if (!website.trim() || busy) return
    setBusy(true)
    try {
      // The full workflow (as in Advanced Editing's Find My Brand): fills the
      // business name and details, then finds and places the logo and photos.
      await runDiscoveryWorkflow(website.trim())
    } catch {
      /* errors surface through discoveryError */
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ order: -3 }}><ResumeProjectBanner /></div>
      <div style={{ order: -2 }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: C.text }}>Find your business</h2>
        <p style={{ margin: '4px 0 0', color: C.muted, fontSize: 12, lineHeight: 1.55 }}>
          Search for your business, enter its website, or pick a saved profile. SmartVid AI uses what your
          business already has — logo, photos and details — to brand your video.
        </p>
      </div>

      {/* ── (a) Search local businesses ─────────────────────────────────── */}
      {/* With a business already found it sits at the bottom, as before; once a search is open or has results it moves up
          next to the found card so the results are never off-screen. */}
      <div ref={searchPanelRef} style={{ ...panelStyle, ...(showFoundTabs && (searchFormOpen || businessSearchResults.length > 0) ? { order: -1 } : null) }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Search size={15} color={C.cyan} />
          <h3 style={{ margin: 0, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: C.text }}>
            Search for a business
          </h3>
        </div>
        {!searchFormOpen ? (
          <button type="button" onClick={() => setSearchFormOpen(true)} style={{ ...secondaryButtonStyle, width: '100%' }}>
            Search by name and location
          </button>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 10 }}>
              <div>
                <label style={labelStyle} htmlFor="guided-business-niche">Business type</label>
                <select
                  id="guided-business-niche"
                  value={searchNiche}
                  onChange={(event) => setSearchNiche(event.target.value)}
                  style={inputStyle}
                >
                  <option value="">Choose a type…</option>
                  {BUSINESS_NICHES.map((niche) => (
                    <option key={niche.key} value={niche.key}>{niche.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle} htmlFor="guided-business-location">Location</label>
                <input
                  id="guided-business-location"
                  value={searchLocation}
                  onChange={(event) => setSearchLocation(event.target.value)}
                  placeholder="City or area"
                  style={inputStyle}
                />
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ ...labelStyle, marginBottom: 0 }}>Search radius</span>
              {RADIUS_OPTIONS.map((radius) => (
                <button
                  key={radius}
                  type="button"
                  onClick={() => setSearchRadius(radius)}
                  aria-pressed={searchRadius === radius}
                  style={{
                    minHeight: 30,
                    padding: '0 12px',
                    borderRadius: 999,
                    border: `1px solid ${searchRadius === radius ? C.cyanBorder : C.border}`,
                    background: searchRadius === radius ? 'transparent' : 'transparent',
                    color: searchRadius === radius ? C.cyan : C.muted,
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {radius} mi
                </button>
              ))}
              <button data-help="search for businesses"
                type="button"
                onClick={runSearch}
                disabled={!searchReady || busy}
                style={{ ...primaryButtonStyle, marginLeft: 'auto', opacity: !searchReady || busy ? 0.5 : 1 }}
              >
                {busy && businessSearchMode === 'searching' ? 'Searching…' : 'Search'}
              </button>
            </div>
          </div>
        )}

        {businessSearchError && (
          <p style={{ margin: '10px 0 0', color: C.danger, fontSize: 11 }}>{businessSearchError}</p>
        )}

        <EnhancingNote enhancing={businessEnhancing} />
        {importBusinessRecords && businessSearchResults.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <CsvImportButton onImport={importBusinessRecords} category={businessSearchQuery?.niche} />
          </div>
        )}

        {businessSearchResults.length > 0 && (
          <div data-testid="pz-guided-results">
            <ul data-testid="business-results" style={{ listStyle: 'none', margin: '12px 0 0', padding: 0 }}>
              {businessSearchResults.slice(0, showAllResults ? undefined : 8).map((business) => (
                <FoundBusinessRow
                  key={business.id}
                  name={businessLabel(business)}
                  category={business.category}
                  place={[business.city, business.region].filter(Boolean).join(', ')}
                  phone={business.phone}
                  website={isOwnedWebsite(business.website) ? business.website : undefined}
                  address={business.address}
                  email={business.email}
                  openingHours={business.openingHours}
                  socialLinks={{ facebook: business.facebook, instagram: business.instagram, linkedin: business.linkedin, youtube: business.youtube, tiktok: business.tiktok }}
                  socialOnly={!isOwnedWebsite(business.website) && Boolean(business.facebook || business.instagram || business.website)}
                  ownership={business.ownership}
                  active={selectedBusiness?.id === business.id}
                  onUse={() => selectBusiness(business)}
                  extra={<><PracticeCallAction briefing={briefingFromLead(business, 'leadfinder')} compact /><BusinessEnrichmentDetail business={business} /></>}
                />
              ))}
            </ul>
            {businessSearchResults.length > 8 && (
              <button type="button" data-testid="results-more" onClick={() => setShowAllResults((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 32, marginTop: 10 }}>
                {showAllResults ? 'Show fewer' : `Show ${businessSearchResults.length - 8} more`}
              </button>
            )}
          </div>
        )}
        {businessSearchResults.length > 0 && <OsmAttribution color={C.muted2} />}
        {businessSearchResults.length > 1 && <DiscoveryIntelPanel businesses={businessSearchResults} radiusMiles={searchRadius} location={searchLocation} niche={searchNiche} accent="#d9ff00" />}
        {!isAnonymous && businessSearchResults.length > 1 && (
          <BulkDiscoveryPanel renderPreview={(a) => <BusinessPreview name={a.name} plan={a.plan} prep={a.prep} />} roles={bulkRoles} video={ctx.previewVideo} results={businessSearchResults} clients={clients} saveClient={updateClient} onCampaignProgress={() => void refreshClients?.()} onOpenBusiness={(id, opts) => selectClient?.(id, { withPhotos: true, preferred: opts.preferred })} colors={{ cyan: C.cyan, muted: C.muted2, border: C.border }} />
        )}
      </div>

      {/* ── (b) Website — the ONLY website input in the guided flow ─────── */}
      <div style={panelStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Globe size={15} color={C.cyan} />
          <h3 style={{ margin: 0, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: C.text }}>
            Enter your business website
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto]" style={{ gap: 10, alignItems: 'end' }}>
          <div>
            <label style={labelStyle} htmlFor="guided-business-name-step1">Business name</label>
            <input
              id="guided-business-name-step1"
              value={clientForm.businessName || ''}
              onChange={(event) => updateClientForm({ ...clientForm, businessName: event.target.value })}
              placeholder="Your business name"
              style={{ ...inputStyle, marginBottom: 10 }}
            />
            <label style={labelStyle} htmlFor="guided-business-website">Website</label>
            <input
              id="guided-business-website"
              value={website}
              onChange={(event) => updateClientForm({ ...clientForm, website: event.target.value })}
              placeholder="https://yourbusiness.com"
              style={inputStyle}
            />
          </div>
          {isAnonymous ? (
            <button data-help="find my brand"
              type="button"
              onClick={handleWebsiteDiscovery}
              disabled={!website.trim() || busy}
              title={!website.trim() ? 'Enter your website first' : undefined}
              style={{ ...primaryButtonStyle, opacity: !website.trim() || busy ? 0.5 : 1 }}
            >
              {busy && discoveryStatus === 'discovering' ? 'Finding…' : ctx.source?.sourceMetadata?.freeDiscovery === true ? 'Find my brand' : 'Find business assets'}
            </button>
          ) : (
            <button data-help="find business assets"
              type="button"
              onClick={handleFindAssets}
              disabled={!website.trim() || busy}
              title={!website.trim() ? 'Enter your website first' : undefined}
              style={{ ...primaryButtonStyle, opacity: !website.trim() || busy ? 0.5 : 1 }}
            >
              {busy && discoveryStatus === 'discovering' ? 'Finding…' : 'Find business assets'}
            </button>
          )}
        </div>
        {!isAnonymous && setDiscoveryDepth && (
          <>
            <DiscoveryDepthControl value={discoveryDepth} onChange={setDiscoveryDepth} categories={discoveryCategories} onCategoriesChange={setDiscoveryCategories} disabled={busy || discoveryStatus === 'discovering'} colors={{ cyan: C.cyan, muted: C.muted, border: C.border }} />
            {discoveryStatus === 'discovering' && discoveryDepth !== 'quick' && cancelDiscovery && (
              <button type="button" onClick={cancelDiscovery} style={{ ...secondaryButtonStyle, marginTop: 8 }}>
                Cancel{discoveryPagesCrawled > 0 ? ` (${discoveryPagesCrawled} pages scanned)` : ''}
              </button>
            )}
            {discoveryStatus === 'discovering' && discoveryDepth !== 'quick' && discoveryJobNote(discoveryJobFlags) && (
              <p data-testid="discovery-job-note" style={hintStyle}>{discoveryJobNote(discoveryJobFlags)}</p>
            )}
          </>
        )}
        <p style={hintStyle}>
          We read the public page for your logo, photos and business details. Nothing is generated and nothing is charged.
        </p>
        {!isAnonymous && website.trim() && <SiteAuditPanel website={website} accent={C.cyan} />}
        {websiteHint && (
          <p style={{ ...hintStyle, color: C.danger }}>{websiteHint}</p>
        )}
        {lookupForSelected?.status === 'searching' && (
          <p style={{ ...hintStyle, color: C.cyan }}>Looking for {lookupForSelected.businessName}'s website…</p>
        )}
        {lookupForSelected?.status === 'found' && lookupForSelected.website && (
          <p style={{ ...hintStyle, color: C.cyan }}>Found {lookupForSelected.businessName}'s website: {lookupForSelected.website}</p>
        )}
        {(lookupForSelected?.status === 'not_found' || lookupForSelected?.status === 'error') && !website.trim() && (
          <p style={hintStyle}>
            We couldn't find {lookupForSelected.businessName}'s own website{selectedBusiness?.facebook || selectedBusiness?.instagram ? ' — only a social media page is listed' : ''}. Enter it above to find its brand assets.
          </p>
        )}
        {research && research.status === 'researching' && (
          <p style={{ ...hintStyle, color: C.cyan }}>Reading your website…</p>
        )}
        {research && research.status === 'error' && (
          <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ color: C.danger, fontSize: 11 }}>{research.error || 'We could not read that website.'}</span>
            <button type="button" onClick={() => researchBusiness()} style={{ ...secondaryButtonStyle, minHeight: 30 }}>
              Try again
            </button>
          </div>
        )}
      </div>

      {/* ── (c) Saved business profiles ─────────────────────────────────── */}
      {clients.length > 0 && (
        <div style={panelStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Star size={15} color={C.cyan} />
            <h3 style={{ margin: 0, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: C.text }}>
              Saved business profiles
            </h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {clients.slice(0, 6).map((client) => {
              const active = selectedClientId === client.id
              return (
                <div key={client.id} style={{ ...softPanelStyle, display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div style={{ color: C.text, fontSize: 13, fontWeight: 700 }}>{client.businessName || client.name || 'Saved business'}</div>
                    {(client.industry || client.location) && (
                      <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>
                        {[client.industry, client.location].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                  <button data-help="saved client"
                    type="button"
                    onClick={() => selectClient(client.id)}
                    style={{
                      ...secondaryButtonStyle,
                      minHeight: 34,
                      border: `1px solid ${active ? C.cyanBorder : C.border}`,
                      color: active ? C.cyan : C.text,
                    }}
                  >
                    {active ? 'Using' : 'Use'}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── What we found ───────────────────────────────────────────────── */}
      {/* Shown whenever there is something to report. "Find business assets"
          runs discovery from a typed website alone, with no business name, so
          gating this panel on the name hid the found assets, the progress
          badge and any error: the visitor saw nothing at all.
          Two calm columns: who the business is (left) and what was found
          (right, as tabs). The modal goes full screen the first time results
          arrive, because there is a lot to look at. */}
      {(businessName || discoveredAssets.length > 0 || discoveryStatus === 'discovering' || discoveryError) && (
        <div data-testid="what-we-found" role="region" aria-label="What we found" style={{ order: showFoundTabs ? -1 : 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <Building2 size={15} color={C.cyan} />
            <h3 style={{ margin: 0, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em', color: C.text }}>
              What we found
            </h3>
          </div>
          {discoveryError && discoveredCount === 0 && !signInNeeded && (
            <p role="alert" style={{ margin: '0 0 10px', color: C.danger, fontSize: 12 }}>{discoveryError}</p>
          )}
          {selectedBusiness && <BusinessDetailsCard business={selectedBusiness} client={clientForm} />}
          <div
            className={showFoundTabs ? 'grid grid-cols-1 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]' : 'grid grid-cols-1'}
            style={{ gap: 16, alignItems: 'start' }}
          >
            <div className="lg:sticky lg:top-2" style={{ minWidth: 0 }}>
              <FoundBusinessCard
                name={businessName}
                industry={clientForm.industry}
                location={clientForm.location}
                logoUrl={discoveredLogos[0] ? discoveredAssetDisplayUrl(discoveredLogos[0]) : (assets?.primaryLogo?.uploadedUrl || assets?.primaryLogo?.url || assets?.logos?.[0]?.uploadedUrl || assets?.logos?.[0]?.url) || researchSummary?.logoUrl || undefined}
                phone={clientForm.phone}
                website={website}
                title={researchSummary?.title}
                description={researchSummary?.description}
                socialLinks={foundSocial.links}
                socialTitles={foundSocial.titles}
                found={discoveredCount > 0 || Boolean(discoveredProfile)}
                discovering={discoveryStatus === 'discovering'}
                ready={ready}
                onSave={() => saveClient()}
                onRefresh={!isAnonymous && website.trim() ? () => { void runDiscoveryWorkflow(website.trim()) } : undefined}
                onCancel={discoveryStatus === 'discovering' && discoveryDepth !== 'quick' ? cancelDiscovery : undefined}
                pagesScanned={discoveryPagesCrawled}
              />
              {/* Scrapling profile / Asset Finder results already in memory -> SmartSales AI. No new discovery request. */}
              {!isAnonymous && (discoveredProfile || discoveredCount > 0) && businessName.trim() && (
                <div style={{ marginTop: 10 }}>
                  <PracticeCallAction
                    briefing={briefingFromProfile(discoveredProfile, {
                      source: discoveredProfile ? 'scrapling' : 'assetfinder',
                      name: businessName,
                      businessId: selectedBusiness?.id ?? null,
                      category: clientForm.industry,
                      website,
                      assetCount: discoveredCount,
                    })}
                  />
                </div>
              )}
            </div>

            {showFoundTabs && (
              <div style={{ ...panelStyle, border: `1px solid ${C.cyanBorder}`, minWidth: 0 }}>
                <FoundContentTabs
                  onEdit={isAnonymous ? undefined : editProfileFact}
                  identity={!isAnonymous && selectedBusiness && discoveredProfile ? verifyBusinessIdentity({ name: selectedBusiness.name, phone: selectedBusiness.phone, address: selectedBusiness.address, city: selectedBusiness.city }, discoveredProfile) : null}
                  profile={isAnonymous ? null : discoveredProfile}
                  photoCount={discoveredCount}
                  photosTabAlways={discoveredAssets.length > 0}
                  assets={discoveryStatus === 'reviewing' ? discoveredAssets : undefined}
                  saved={savedProfile && !isAnonymous ? { savedAt: savedProfile.savedAt, stale: isProfileStale(savedProfile), changes: diffProfiles(savedProfile.profile, discoveredProfile) } : null}
                  discovering={discoveryStatus === 'discovering'}
                  onApply={!isAnonymous ? applyProfileFact : undefined}
                  client={clientForm}
                  onApplyClient={(patch) => updateClientForm({ ...clientForm, ...patch })}
                  onApplyColors={!isAnonymous ? (colors) => ctx.updatePreviewBrandColors(colors) : undefined}
                  onUseVideo={!isAnonymous ? async (url) => {
                    const { fetchWebsiteVideo } = await import('../websiteVideo')
                    const { blob, title } = await fetchWebsiteVideo(url)
                    const objectUrl = URL.createObjectURL(blob)
                    ctx.setPreviewVideo({ url: objectUrl, poster: null, title, kind: 'uploaded' })
                    ctx.fitPreviewToVideo?.(objectUrl)
                  } : undefined}
                  photos={
                    <div data-testid="discovered-assets">
                      {/* The same grid and handlers as Advanced Editing, in its calmer presentation. */}
                      <DiscoveredAssetGrid
                        variant="simple"
                        assets={discoveredAssets}
                        onToggle={toggleDiscoveredAssetSelection}
                        onRemove={rejectDiscoveredAsset}
                        onCategoryChange={updateDiscoveredAssetCategory}
                        onEdit={onEditAsset}
                        onRevert={revertDiscoveredAssetEdit}
                        onCrop={isAnonymous ? undefined : cropDiscoveredAsset}
                        cropLabel={`Crop to ${ctx.previewSettings?.aspectRatio ?? "the video shape"}`}
                        cutout={autoCutout}
                        onSaveToAssets={isAnonymous ? undefined : (id) => importDiscoveredAssets({ ids: [id] })}
                        onRemoveFromSection={removeDiscoveredAssetFromSection}
                        onRestoreAll={() => setDiscoveredAssets(discoveredAssets.map((a) => ({ ...a, rejected: false })))}
                        dropZones={SIMPLE_MODE_DROP_ZONES}
                        onDropToSection={(id, section) => {
                          moveDiscoveredAssetToSection(id, section)
                          void importDiscoveredAssets({ ids: [id], section })
                        }}
                      />
                      {!isAnonymous && <PhotoCheck assets={discoveredAssets} onCategoryChange={updateDiscoveredAssetCategory} />}
                      <AssetIntelligencePanel />
                      {signInNeeded && (
                        <p data-testid="sign-in-note" style={{ margin: '12px 0 0', color: C.muted, fontSize: 12, lineHeight: 1.55 }}>
                          Sign in to keep these photos in your library. You can still use them in this video.
                        </p>
                      )}
                    </div>
                  }
                />
              </div>
            )}
          </div>

          {!isAnonymous && discoveryStatus === 'reviewing' && (
            <SuggestedReplacementsPanel
              assets={discoveredAssets}
              profile={discoveredProfile}
              client={clientForm}
              onUseAsset={(id, section) => { void importDiscoveredAssets({ ids: [id], section }) }}
              onUseText={(field, text) => updateClientForm({ ...clientForm, [field]: text })}
              colors={{ cyan: C.cyan, muted: C.muted2, border: C.border }}
            />
          )}

          {(discoveredCount > 0 || discoveredAssets.some((a) => a.rejected)) && (
            <div
              data-testid="found-action-dock"
              style={{ position: 'sticky', bottom: 0, zIndex: 5, marginTop: 16, padding: '12px 16px', borderRadius: 14, border: `1px solid ${C.borderStrong}`, background: C.modal, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'space-between' }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ color: C.muted, fontSize: 12 }}>Nothing changes in your video until you press Use.</div>
                {discoveryStatus === 'importing' && <div style={{ color: C.cyan, fontSize: 12 }}>Importing assets…</div>}
                {discoveryError && !signInNeeded && (
                  <div style={{ color: C.danger, fontSize: 12, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span>{discoveryError}</span>
                    <button type="button" onClick={() => importDiscoveredAssets()} style={{ ...secondaryButtonStyle, minHeight: 28 }}>Retry</button>
                  </div>
                )}
                {discoveryError && /failed to upload/i.test(discoveryError) && (
                  <div style={{ color: C.muted, fontSize: 11, lineHeight: 1.5 }}>
                    The selected assets are in this session and can still be used to personalize the video. Retry to save them to your library.
                  </div>
                )}
                {importConfirmation && (
                  <div style={{ color: importConfirmation.count > 0 ? C.green : C.danger, fontSize: 12 }}>
                    {importConfirmation.count > 0
                      ? `${importConfirmation.count} asset${importConfirmation.count === 1 ? '' : 's'} added${importConfirmation.clientName ? ` to ${importConfirmation.clientName}` : ''}.`
                      : 'The selected assets could not be added.'}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={badgeStyle('cyan')}>{selectedDiscoveredCount} of {discoveredCount} selected</span>
                {!isAnonymous && (
                  <button data-help="add all cutouts to assets"
                    type="button"
                    onClick={() => {
                      const idSet = new Set(cutoutIds)
                      setDiscoveredAssets((prev) => prev.map((a) => (idSet.has(a.id) ? { ...a, selected: true } : a)))
                      void importDiscoveredAssets({ ids: cutoutIds })
                    }}
                    disabled={cutoutIds.length === 0 || discoveryStatus === 'importing'}
                    title={cutoutIds.length === 0 ? 'No cutouts are ready yet' : 'Adds every cutout to your assets. The video uses your logo and first 2 products.'}
                    style={{ ...secondaryButtonStyle, minHeight: 36, opacity: cutoutIds.length === 0 || discoveryStatus === 'importing' ? 0.5 : 1 }}
                  >
                    {`Add all cutouts to assets (${cutoutIds.length})`}
                  </button>
                )}
                <button type="button" onClick={() => setViewMode('advanced')} style={{ ...secondaryButtonStyle, minHeight: 36 }}>
                  Review in Advanced Editing
                </button>
                <button data-help="use selected assets"
                  type="button"
                  onClick={() => importDiscoveredAssets()}
                  disabled={selectedDiscoveredCount === 0 || discoveryStatus === 'importing'}
                  style={{ ...primaryButtonStyle, minHeight: 36, opacity: selectedDiscoveredCount === 0 || discoveryStatus === 'importing' ? 0.5 : 1 }}
                >
                  {discoveryStatus === 'importing' ? 'Importing…' : `Use ${selectedDiscoveredCount || 'selected'} asset${selectedDiscoveredCount === 1 ? '' : 's'}`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
