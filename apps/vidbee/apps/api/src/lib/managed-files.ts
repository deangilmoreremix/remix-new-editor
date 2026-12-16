import { apiDataDir, apiDefaultDownloadDir, apiSettingsFilesDir } from './api-paths'
import { resolveFileInsideRoots, resolveFileInsideRootsSync } from './host-lockdown'

// [host patch] Only this API's own download folder is a root: the download folder setting is fixed on the server
// (host-lockdown.ts), so a client can no longer widen what is served by pointing it at another folder.
const roots = (): string[] => [apiDefaultDownloadDir]
// The data directory can sit inside the default download directory; it holds the saved API key, databases and uploaded
// cookie files, none of which may be served as media.
const privateDirs = (): string[] => [apiDataDir, apiSettingsFilesDir]

/**
 * Resolve a media file the web client is allowed to stream, open or delete on the server.
 *
 * @param rawPath User-supplied filesystem path.
 * @returns The file's real path, or null when the file is missing, not a regular file, private, or outside this user's
 *   download folder (symlinks and `..` are resolved first, so neither can lead out of it).
 */
export const resolveReadableMediaFile = async (rawPath: string): Promise<string | null> =>
  resolveFileInsideRoots(rawPath, roots(), privateDirs())

/** Synchronous resolveReadableMediaFile (transcript sources). */
export const resolveReadableMediaFileSync = (rawPath: string | null | undefined): string | null =>
  resolveFileInsideRootsSync(rawPath, roots(), privateDirs())
