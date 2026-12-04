// [host patch] SmartVid hosts every user's downloader on pods that scale to zero when nothing reaches them. An open tab that
// nobody looks at must stop polling and close its live streams, or it keeps the pods (and their cost) awake for hours. The
// gate also closes a stream after 10 minutes without a real event and sends `smartvid-idle`; this module decides when the
// page may reach the server again: only after the person does something (or while a download is still running).
// Plain TypeScript, no React: tested by tests/host-idle.nodetest.mjs.

/** No pointer, key, scroll or focus for this long and the page counts as idle. */
export const IDLE_AFTER_MS = 10 * 60 * 1000;

/** The event the gate sends just before it closes an idle stream. */
export const IDLE_STREAM_EVENT = "smartvid-idle";

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart", "focus"] as const;

/** Download states in which the server still works for the person, so the page keeps polling. */
const WORKING_STATUSES = new Set(["pending", "downloading", "processing"]);

export interface IdleTracker {
	/** The person did something: the page is awake again (wakes listeners if it was idle). */
	touch: () => void;
	/** The server ended a stream for idleness, or the tab was hidden: idle until the next touch. */
	sleep: () => void;
	/** Whether the page may reach the server for its own sake (polls, live streams). */
	isAwake: () => boolean;
	/** Called with the new state whenever it changes; returns an unsubscribe function. */
	subscribe: (listener: (awake: boolean) => void) => () => void;
	/** Re-check the clock (call on a timer); goes idle once IDLE_AFTER_MS passed since the last touch. */
	check: () => void;
}

export const createIdleTracker = (
	now: () => number = Date.now,
	idleAfterMs: number = IDLE_AFTER_MS,
): IdleTracker => {
	let lastActivity = now();
	let awake = true;
	const listeners = new Set<(awake: boolean) => void>();
	const set = (next: boolean) => {
		if (next === awake) {
			return;
		}
		awake = next;
		for (const listener of [...listeners]) {
			listener(awake);
		}
	};
	return {
		touch: () => {
			lastActivity = now();
			set(true);
		},
		sleep: () => set(false),
		isAwake: () => awake,
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		check: () => {
			if (awake && now() - lastActivity >= idleAfterMs) {
				set(false);
			}
		},
	};
};

/** Whether a background refresh should reach the server now. */
export const shouldRefresh = (awake: boolean, hasWorkingDownloads: boolean): boolean =>
	awake || hasWorkingDownloads;

/** Whether any of these records is still being worked on by the server. */
export const hasWorkingDownloads = (records: ReadonlyArray<{ status?: string }>): boolean =>
	records.some((record) => typeof record.status === "string" && WORKING_STATUSES.has(record.status));

interface ActivityTarget {
	addEventListener: (type: string, listener: () => void, options?: { passive?: boolean }) => void;
	removeEventListener: (type: string, listener: () => void) => void;
}

/**
 * Wire a tracker to the page: activity touches it, a hidden tab sleeps it, and a timer checks the clock.
 * Returns a function that removes everything.
 */
export const watchActivity = (
	tracker: IdleTracker,
	target: ActivityTarget,
	doc: ActivityTarget & { visibilityState?: string },
	setTimer: (fn: () => void, ms: number) => unknown,
	clearTimer: (id: unknown) => void,
): (() => void) => {
	const touch = () => tracker.touch();
	const onVisibility = () => {
		if (doc.visibilityState === "hidden") {
			tracker.sleep();
		} else {
			tracker.touch();
		}
	};
	for (const type of ACTIVITY_EVENTS) {
		target.addEventListener(type, touch, { passive: true });
	}
	doc.addEventListener("visibilitychange", onVisibility);
	const timer = setTimer(() => tracker.check(), 30_000);
	return () => {
		for (const type of ACTIVITY_EVENTS) {
			target.removeEventListener(type, touch);
		}
		doc.removeEventListener("visibilitychange", onVisibility);
		clearTimer(timer);
	};
};

let pageTracker: IdleTracker | null = null;

/** The one tracker for this page, wired to window/document on first use (browser only). */
export const pageIdleTracker = (): IdleTracker => {
	if (!pageTracker) {
		pageTracker = createIdleTracker();
		if (typeof window !== "undefined" && typeof document !== "undefined") {
			watchActivity(
				pageTracker,
				window,
				document,
				(fn, ms) => window.setInterval(fn, ms),
				(id) => window.clearInterval(id as number),
			);
		}
	}
	return pageTracker;
};
