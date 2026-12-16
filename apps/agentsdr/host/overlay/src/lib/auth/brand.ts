/** Which SmartVideo site opened the app. Cosmetic only (colours): it grants nothing, so it is not part of the signed token. */
export const BRANDS = ["remix", "ohb"] as const;
export type Brand = (typeof BRANDS)[number];
export const BRAND_COOKIE = "agentsdr-brand";

export const brandFrom = (value: unknown): Brand | null => (BRANDS as readonly string[]).includes(value as string) ? (value as Brand) : null;
