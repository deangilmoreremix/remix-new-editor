'use client'

/**
 * "Recommended for this business": a short ranked list of existing demo videos, with the reason each is there,
 * what it can carry for this business, and what is still missing. It only suggests. The customer's chosen video
 * stays chosen until they press "Use this video", and the whole library stays browsable below.
 */

import { Check } from 'lucide-react'
import { C, badgeStyle, hintStyle, secondaryButtonStyle, softPanelStyle } from './tokens'
import type { TemplateMatch } from './templateMatch'

export function RecommendedForBusiness({
  matches,
  businessName,
  hasSignal = true,
  selectedUrl,
  videoSrcFor,
  posterFor,
  onPick,
  shape = '',
  onShape,
}: {
  matches: readonly TemplateMatch[]
  businessName: string
  /** The business told us what it is, so an empty list means "no close match", not "nothing known". */
  hasSignal?: boolean
  selectedUrl: string | null
  videoSrcFor: (id: string) => string
  posterFor: (id: string) => string
  onPick: (id: string) => void
  /** The video shape the person asked for ('' = any). Never inferred; only they set it. */
  shape?: string
  onShape?: (shape: string) => void
}): React.JSX.Element | null {
  if (matches.length === 0) {
    if (!hasSignal) return null
    return (
      <p data-testid="recommended-none" style={{ ...hintStyle, marginTop: 0, marginBottom: 12 }}>
        No video in the library is a close match for this kind of business. Browse all of them below.
      </p>
    )
  }
  return (
    <section
      data-testid="recommended-templates"
      aria-label="Recommended for this business"
      style={{ ...softPanelStyle, marginBottom: 12 }}
    >
      <h4 style={{ margin: 0, fontSize: 12, fontWeight: 800, color: C.text }}>
        Recommended for {businessName || 'this business'}
      </h4>
      <p style={{ ...hintStyle, margin: '4px 0 10px' }}>
        Ranked from what we found about the business, with no AI and no credits. This only suggests: your chosen
        video stays selected until you pick another. The clip’s footage is not changed; your logo, photos and text
        are placed over it.
      </p>
      {onShape && (
        <label style={{ ...hintStyle, display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 10px' }}>
          Video shape
          <select data-testid="recommended-shape" aria-label="Video shape" value={shape} onChange={(e) => onShape(e.target.value)}>
            <option value="">Any</option>
            {['16:9', '9:16', '1:1', '4:5'].map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2" style={{ gap: 10 }}>
        {matches.map((match) => {
          const active = selectedUrl === videoSrcFor(match.id)
          const poster = posterFor(match.id)
          return (
            <div
              key={match.id}
              data-testid={`recommended-template-${match.id}`}
              style={{ display: 'flex', gap: 10, border: `1px solid ${C.border}`, borderRadius: 10, padding: 8 }}
            >
              {poster && (
                <img
                  src={poster}
                  alt=""
                  loading="lazy"
                  style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 8, background: '#000', flex: '0 0 auto' }}
                />
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ color: C.text, fontSize: 12, fontWeight: 700, lineHeight: 1.35 }}>{match.demo.title}</div>
                <ul style={{ margin: '4px 0 0', paddingLeft: 16, color: C.muted, fontSize: 11, lineHeight: 1.5 }}>
                  {match.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
                <div data-testid={`recommended-supports-${match.id}`} style={{ color: C.muted, fontSize: 10, marginTop: 4 }}>
                  Can carry: {match.supports.join('; ')}
                </div>
                {match.missing.length > 0 && (
                  <div data-testid={`recommended-missing-${match.id}`} style={{ color: '#fbbf24', fontSize: 10, marginTop: 2 }}>
                    Still missing: {match.missing.join('; ')}
                  </div>
                )}
                {match.limitations.length > 0 && (
                  <div data-testid={`recommended-limits-${match.id}`} style={{ color: C.muted2, fontSize: 10, marginTop: 2 }}>
                    Note: {match.limitations.join('; ')}
                  </div>
                )}
                <div style={{ marginTop: 6 }}>
                  {active ? (
                    <span style={badgeStyle('green')}>
                      <Check size={10} /> Selected
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onPick(match.id)}
                      data-testid={`recommended-use-${match.id}`}
                      style={secondaryButtonStyle}
                    >
                      Use this video
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
