// Development harness: the real VideoAnalyzerView (same component the modal mounts), the real worker, the real IndexedDB cache, real
// models, on a bare page, so it can be driven by a browser without the whole app. Not shipped.
//   ?src=<video url>&business=Acme+Dental&cta=Book+now&website=acme.example&template=1
import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { VideoAnalyzerView } from '../../../src/features/personalization/shared/personalization/guided/VideoAnalyzerView'

const q = new URLSearchParams(location.search)
declare global { interface Window { __spoken: string[] } }
window.__spoken = []

function Harness() {
  const [spoken, setSpoken] = useState<string | null>(null)
  const template = q.get('template') ? { id: 'demo-template', name: 'Crash zoom', summary: 'Fast punch-in', durationSec: 6, layers: [{ kind: 'headline', text: 'Spring sale', startSec: 0, endSec: 3 }, { kind: 'cta', text: 'Visit us', startSec: 3, endSec: 6 }] } : null
  return <VideoAnalyzerView url={q.get('src')} name="harness video" template={template}
    facts={{ businessName: q.get('business') ?? undefined, location: q.get('location') ?? undefined, cta: q.get('cta') ?? undefined, website: q.get('website') ?? undefined, phone: q.get('phone') ?? undefined }}
    speak={(t) => { window.__spoken.push(t); setSpoken(t) }} speakStatus={spoken ? 'Smart Speech would open with this line.' : null} />
}
createRoot(document.getElementById('root')!).render(<Harness />)
