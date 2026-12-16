'use client'

import { Megaphone } from 'lucide-react'
import { saveBriefing, type PracticeBriefing } from '../../../../../lib/smartsales/briefing'
// @ts-ignore -- untyped JS module (the SmartSales link contract is tested in src/test/smartsales-integration-links.test.js)
import { openVideoPractice } from '../../../../../lib/smartsalesLinks.js'
import { C, hintStyle, secondaryButtonStyle, softPanelStyle } from './tokens'

export interface VideoPracticeProfile {
  /** The saved business/profile id, when the surface knows it. */
  id?: string | null
  /** The saved business/profile id, when it is sent apart from the project id. */
  businessId?: string | null
  /** The saved project row the video belongs to. */
  videoId?: string | null
  businessName?: string | null
}

/**
 * "Practice selling this video" — the action on a personalized video that hands the video's own business and
 * project ids to SmartSales AI. It only navigates: it does not duplicate the video, upload anything, change the
 * project, send email, or contact the prospect.
 *
 * It is disabled only when the surface has neither an id nor a business name to carry. A name alone is still a
 * real target, so the studio can practise the pitch without an invented id.
 */
export function VideoPracticeAction({ profile, briefing }: { profile?: VideoPracticeProfile | null; briefing?: PracticeBriefing | null }): React.JSX.Element {
  const businessName = typeof profile?.businessName === 'string' ? profile.businessName.trim() : ''
  const hasId = Boolean(profile?.id || profile?.businessId || profile?.videoId)
  const disabled = !hasId && !businessName

  return (
    <div
      data-testid="video-practice-action"
      style={{ ...softPanelStyle, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
    >
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: C.text }}>Practice selling this video</div>
        <p style={{ ...hintStyle, margin: '2px 0 0' }}>
          {businessName
            ? `Rehearse the pitch for ${businessName} in SmartSales AI. Nothing is sent to the business.`
            : 'Rehearse the pitch for this video in SmartSales AI. Nothing is sent to the business.'}
        </p>
      </div>
      <button
        type="button"
        data-practice-video=""
        disabled={disabled}
        title={disabled
          ? 'Add the business this video was made for before practising its pitch.'
          : 'Rehearse pitching this video in SmartSales AI'}
        onClick={() => {
          // What the modal already knows about the business and the video's title, kept locally for the studio (no new discovery request).
          if (briefing) saveBriefing(briefing)
          openVideoPractice(profile ?? {})
        }}
        style={{
          ...secondaryButtonStyle,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          opacity: disabled ? 0.5 : 1,
        }}
      >
        <Megaphone size={14} />
        Practice selling this video
      </button>
    </div>
  )
}
