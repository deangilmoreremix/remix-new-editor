/**
 * Bring your own key: the visitor's OpenAI key lives in this browser only (localStorage), is sent with each AI
 * request in a header, and is never stored on the server.
 */
const KEY = "vidbee-openai";

interface Stored {
	apiKey?: string;
	model?: string;
}

const read = (): Stored => {
	if (typeof window === "undefined") {
		return {};
	}
	try {
		const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Stored;
		return {
			apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : undefined,
			model: typeof parsed.model === "string" ? parsed.model : undefined,
		};
	} catch {
		return {};
	}
};

export const saveOpenAiKey = (next: Stored): void => {
	try {
		window.localStorage.setItem(KEY, JSON.stringify({ ...read(), ...next }));
	} catch {
		throw new Error("This browser blocks saving the key (private window or blocked site data).");
	}
};

export const clearOpenAiKey = (): void => {
	try {
		const { model } = read();
		window.localStorage.setItem(KEY, JSON.stringify({ model }));
	} catch {
		// nothing stored
	}
};

// [host patch] SmartVid has ONE place to enter the OpenAI key (Settings → API keys in the embedding app). The embedding page
// sends it into this frame with postMessage; it is kept in memory only (never written to localStorage here) and wins over a
// key typed into this app's own AI settings. Only the page named in ?parent= is believed.
export const PARENT_KEY_MESSAGE = "smartviddownloader:openai-key";
export const READY_MESSAGE = "smartviddownloader:ready";
export const PARENT_KEY_EVENT = "vidbee-openai-key";
const PARENT_ORIGIN_STORE = "vidbee-parent-origin";
const SHARED_KEY_PATTERN = /^[A-Za-z0-9_\-.:]{8,400}$/;

const httpOrigin = (value: string | null | undefined): string => {
	try {
		const url = new URL(value ?? "");
		return url.protocol === "https:" || url.protocol === "http:" ? url.origin : "";
	} catch {
		return "";
	}
};

/** The embedding page's origin: ?parent= on the first load, remembered for the rest of the tab's session. */
export const parentOrigin = (): string => {
	if (typeof window === "undefined" || window.parent === window) {
		return "";
	}
	const fromUrl = httpOrigin(new URLSearchParams(window.location.search).get("parent"));
	try {
		if (fromUrl) {
			window.sessionStorage.setItem(PARENT_ORIGIN_STORE, fromUrl);
			return fromUrl;
		}
		return httpOrigin(window.sessionStorage.getItem(PARENT_ORIGIN_STORE));
	} catch {
		return fromUrl;
	}
};

/** True inside the SmartVid frame, where the key is entered once in the embedding app (Settings → API keys), not here. */
export const keyManagedByParent = (): boolean => parentOrigin() !== "";

let sharedKey = "";

/**
 * The key carried by a message, or null when the message is not the embedding page's key message. Believes only a message
 * that came from the parent window AND the origin named in ?parent=. A malformed or empty key clears the shared key.
 */
export const keyFromParentMessage = (
	event: { source: unknown; origin: string; data: unknown },
	parent: unknown,
	allowedOrigin: string,
): string | null => {
	if (!allowedOrigin || event.source !== parent || event.origin !== allowedOrigin) {
		return null;
	}
	const data = event.data as { type?: unknown; key?: unknown } | null;
	if (!data || data.type !== PARENT_KEY_MESSAGE) {
		return null;
	}
	const key = typeof data.key === "string" ? data.key.trim() : "";
	return SHARED_KEY_PATTERN.test(key) ? key : "";
};

if (typeof window !== "undefined" && window.parent !== window) {
	const allowed = parentOrigin();
	if (allowed) {
		window.addEventListener("message", (event) => {
			const key = keyFromParentMessage(event, window.parent, allowed);
			if (key === null || key === sharedKey) {
				return;
			}
			sharedKey = key;
			window.dispatchEvent(new Event(PARENT_KEY_EVENT));
		});
		// Ask for the key now: the page may have sent it before this script was listening.
		window.parent.postMessage({ type: READY_MESSAGE }, allowed);
	}
}

export const openAiHeaders = (): Record<string, string> => {
	const stored = read();
	const apiKey = sharedKey || stored.apiKey;
	const { model } = stored;
	const headers: Record<string, string> = {};
	if (apiKey) {
		headers["x-vidbee-openai-key"] = apiKey;
	}
	if (model) {
		headers["x-vidbee-openai-model"] = model;
	}
	return headers;
};
