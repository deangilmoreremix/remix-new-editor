'use client'

import { Phone } from 'lucide-react'
import { saveBriefing, type PracticeBriefing } from '../../../../../lib/smartsales/briefing'
// @ts-ignore -- untyped JS module (the link contract is tested in src/test/smartsales-integration-links.test.js)
import { openBusinessPractice } from '../../../../../lib/smartsalesLinks.js'
import { secondaryButtonStyle } from './tokens'

/**
 * "Practice Sales Call" on a business card (Lead Finder result or saved lead, Scrapling website profile, Asset Finder result).
 * It renders nothing until the card has a briefing (a business name is the minimum), reads only data already in memory, and never starts
 * discovery. Click: the briefing is saved locally and SmartSales AI opens (the SmartSales page itself asks for the plan when it is missing).
 * Practice only: no email, call, SMS or outreach is sent to the business.
 */
export function PracticeCallAction({ briefing, compact = false }: {
  briefing: PracticeBriefing | null | undefined
  compact?: boolean
}): React.JSX.Element | null {
  if (!briefing?.businessName) return null
  const discovered = briefing.facts.filter((f) => f.provenance === 'discovered').length
  return (
    <button
      type="button"
      data-practice-call=""
      data-source={briefing.source}
      title={`Rehearse a sales call to ${briefing.businessName} in SmartSales AI${discovered ? ` using ${discovered} fact(s) already found` : ''}. Practice only: no one is contacted.`}
      onClick={() => {
        saveBriefing(briefing)
        openBusinessPractice({ source: briefing.source, businessId: briefing.businessId, businessName: briefing.businessName })
      }}
      style={{ ...secondaryButtonStyle, minHeight: compact ? 32 : 36, display: 'inline-flex', alignItems: 'center', gap: 6 }}
    >
      <Phone size={13} aria-hidden />
      Practice Sales Call
    </button>
  )
}
