/**
 * The single switch for every Freesound API call made on behalf of a customer
 * by this app (stock search plugin, key probe). Default OFF.
 *
 * Freesound's API terms allow the free API for non-commercial use only; commercial use needs a
 * written agreement with Freesound (UPF). See docs/freesound-terms-finding.md.
 * Set FREESOUND_COMMERCIAL_ENABLED=1 only once that agreement exists. The same variable
 * gates tools/audio/freesound_music.py. It is read from the process environment on purpose,
 * not from the key store, so a customer's settings page cannot flip it.
 */
export const FREESOUND_COMMERCIAL_ENV = 'FREESOUND_COMMERCIAL_ENABLED';

export const FREESOUND_DISABLED_MESSAGE =
  'Freesound is disabled: no commercial agreement. Use a different audio source or import the file directly.';

export function isFreesoundCommercialEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return /^(1|true|yes|on)$/i.test((env[FREESOUND_COMMERCIAL_ENV] ?? '').trim());
}

/** Result for a "test connection" click on the Freesound key page while disabled; null = go ahead. */
export function freesoundProbeBlock(
  page: string,
  env: Record<string, string | undefined> = process.env,
): { ok: false; message: string } | null {
  if (page !== 'stock/freesound' || isFreesoundCommercialEnabled(env)) return null;
  return { ok: false, message: FREESOUND_DISABLED_MESSAGE };
}
