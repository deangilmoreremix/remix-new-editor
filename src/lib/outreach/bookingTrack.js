// src/lib/outreach/bookingTrack.js
//
// Calendar booking tracking where the calendar supports it (checklist section 19). The Calendly embed tells the page it sits on when a
// time was booked by posting a message with the event name "calendly.event_scheduled". We act only on that name, from calendly.com,
// from the calendar frame on this page, and only once per viewing session. The message also carries the invitee's details: they are
// never read, stored or sent. The booking is counted as a button click labelled "Booked a time", next to the other button clicks.
// Other calendars (Cal.com, Google, Microsoft) do not send a message a page can rely on, so for them a booking is not detected.

export const BOOKED_LABEL = 'Booked a time';
const ORIGINS = new Set(['https://calendly.com']);

/**
 * @param {{ addEventListener:Function, removeEventListener:Function }} win
 * @param {{ track:(type:string, o?:object)=>void }} analytics
 * @param {() => ({ contentWindow?: object }|null)} getFrame  the calendar iframe (looked up when the message arrives)
 * @returns {() => void} stop listening
 */
export function watchCalendarBooking(win, analytics, getFrame) {
  let done = false;
  const onMessage = (e) => {
    if (done || !ORIGINS.has(e.origin) || e.data?.event !== 'calendly.event_scheduled') return;
    const frame = getFrame?.();
    if (frame && e.source !== frame.contentWindow) return; // some other frame cannot claim a booking
    done = true;
    analytics.track('cta_click', { props: { label: BOOKED_LABEL } });
  };
  win.addEventListener('message', onMessage);
  return () => win.removeEventListener('message', onMessage);
}
