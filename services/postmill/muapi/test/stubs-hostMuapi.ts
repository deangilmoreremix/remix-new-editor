// TEST-ONLY: the host orchestrator imports the app's MuAPI client at module load. Its submit/poll functions are always passed in
// through `deps`, so these are never called; they exist so the real orchestrator module can be loaded without the app's bundler.
const never = async () => {
  throw new Error('host muapi client must not be called in adapter tests')
}
export const publishToYouTube = never
export const publishToInstagram = never
export const publishToTikTok = never
export const publishToFacebook = never
export const publishToLinkedIn = never
export const publishToPinterest = never
export const publishToThreads = never
export const publishToX = never
export const pollSocialResult = never
export const setYouTubeThumbnail = never
