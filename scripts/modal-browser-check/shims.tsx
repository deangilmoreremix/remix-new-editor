// Stand-ins for the few app modules the modal reaches that need a logged-in Next.js app (router, social publishing, key storage, upload).
import React from 'react'
export const useRouter = () => ({ push: () => undefined, replace: () => undefined, back: () => undefined, forward: () => undefined, refresh: () => undefined, prefetch: () => undefined })
export const usePathname = () => '/'
export const useSearchParams = () => new URLSearchParams()
export const SocialPublishContext = { Provider: ({ children }: { children: React.ReactNode }) => <>{children}</>, Consumer: ({ children }: { children: (v: null) => React.ReactNode }) => <>{children(null)}</> }
export const useSocialPublish = () => { throw new Error('useSocialPublish must be used within a <SocialPublishProvider>') }
export const useAuthConfig = () => ({ apiKey: 'test-key', openaiKey: '', setApiKey: () => undefined, setOpenAiKey: () => undefined, clearApiKey: () => undefined, clearOpenAiKey: () => undefined, clearAllKeys: () => undefined, hasApiKey: true, hasOpenaiKey: false, isAuthenticated: true })
export const uploadFile = async () => ''
