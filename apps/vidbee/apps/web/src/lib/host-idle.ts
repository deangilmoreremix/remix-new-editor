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

/**
 * Download states in which the server still works for the person on its own, so the page keeps polling. A paused
 * download is not one: it waits for the person, yet the API reports it as legacy `pending` (task-queue projection
 * `legacyDownloadStatusOf`), so the internal status / sub-status decide when present.
 */
const WORKING_STATUSES = new Set(["pending", "downloading", "processing"]);
const WORKING_INTERNAL_STATUSES = new Set(["queued", "running", "processing", "retry-scheduled"]);

interface DownloadState {
	status?: string;
	internalStatus?: string;
	subStatus?: string;
}

const isWorking = (record: DownloadState): boolean => {
	if (record.subStatus === "paused" || record.internalStatus === "paused") {
		return false;
	}
	if (typeof record.internalStatus === "string") {
		return WORKING_INTERNAL_STATUSES.has(record.internalStatus);
	}
	return typeof record.status === "string" && WORKING_STATUSES.has(record.status);
};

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

/** Whether any of these records is still being worked on by the server (paused ones are not). */
export const hasWorkingDownloads = (records: ReadonlyArray<DownloadState>): boolean => records.some(isWorking);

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
	// A tab opened or restored in the background fires no visibilitychange until it is shown: start asleep.
	if (doc.visibilityState === "hidden") {
		tracker.sleep();
	}
	const timer = setTimer(() => tracker.check(), 30_000);
	return () => {
		for (const type of ACTIVITY_EVENTS) {
			target.removeEventListener(type, touch);
		}
		doc.removeEventListener("visibilitychange", onVisibility);
		clearTimer(timer);
	};
};

/** The part of an EventSource that keepStreamAcrossIdle needs. */
export interface IdleAwareSource {
	close: () => void;
	addEventListener: (type: string, listener: () => void) => void;
}

/**
 * Keep a live stream that the gate may end for idleness: when `smartvid-idle` arrives the stream is closed and the page
 * sleeps; on the person's next activity `open` is called again for a fresh stream (which starts with a snapshot).
 * `onClosed` runs whenever the stream is closed for idleness. Returns a function that closes everything for good.
 */
export const keepStreamAcrossIdle = (
	tracker: IdleTracker,
	open: () => IdleAwareSource,
	onClosed: () => void = () => undefined,
): (() => void) => {
	let source: IdleAwareSource | null = null;
	let stopped = false;
	const connect = () => {
		const current = open();
		source = current;
		current.addEventListener(IDLE_STREAM_EVENT, () => {
			if (source !== current) {
				return;
			}
			current.close();
			source = null;
			onClosed();
			tracker.sleep();
		});
	};
	connect();
	const unsubscribe = tracker.subscribe((awake) => {
		if (awake && !source && !stopped) {
			connect();
		}
	});
	return () => {
		stopped = true;
		unsubscribe();
		source?.close();
		source = null;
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
