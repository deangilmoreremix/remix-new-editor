import { describe, it, expect, vi } from 'vitest';
import { watchCalendarBooking, BOOKED_LABEL } from '../bookingTrack.js';

function setup(frame = { contentWindow: { id: 'cal' } }) {
  let handler;
  const win = { addEventListener: (t, h) => { handler = h; }, removeEventListener: vi.fn() };
  const analytics = { track: vi.fn() };
  const stop = watchCalendarBooking(win, analytics, () => frame);
  return { fire: (e) => handler(e), analytics, win, stop, frame };
}
const good = (frame) => ({ origin: 'https://calendly.com', source: frame.contentWindow, data: { event: 'calendly.event_scheduled', payload: { invitee: { uri: 'x' } } } });

describe('calendar booking tracking', () => {
  it('counts a booking from the calendar frame once, as a labelled button click, without the payload', () => {
    const { fire, analytics, frame } = setup();
    fire(good(frame)); fire(good(frame));
    expect(analytics.track).toHaveBeenCalledTimes(1);
    expect(analytics.track).toHaveBeenCalledWith('cta_click', { props: { label: BOOKED_LABEL } });
    expect(JSON.stringify(analytics.track.mock.calls)).not.toMatch(/invitee/);
  });
  it('ignores other origins, other events and other frames', () => {
    const { fire, analytics, frame } = setup();
    fire({ ...good(frame), origin: 'https://evil.test' });
    fire({ ...good(frame), data: { event: 'calendly.date_and_time_selected' } });
    fire({ ...good(frame), source: { id: 'other' } });
    fire({ origin: 'https://calendly.com', data: null });
    expect(analytics.track).not.toHaveBeenCalled();
  });
  it('can be stopped', () => {
    const { stop, win } = setup();
    stop();
    expect(win.removeEventListener).toHaveBeenCalledWith('message', expect.any(Function));
  });
});
