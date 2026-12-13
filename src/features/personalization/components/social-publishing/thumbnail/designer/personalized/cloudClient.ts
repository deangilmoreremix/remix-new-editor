/** The app's signed-in Supabase client for the saved-designs table (loaded only when a design is synced). */
import { appRemote, type DesignRemote } from './cloudDesigns'

export const defaultDesignRemote = (): DesignRemote => appRemote(async (uid) => {
  // @ts-expect-error plain JS module
  const m = await import('../../../../../../../lib/supabase.js')
  await m.primeSupabaseIdentity?.()
  await m.assertVerifiedWriteIdentity?.(uid)
  return m.supabase
})
