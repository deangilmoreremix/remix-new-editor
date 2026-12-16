/* global window, localStorage */
// Test only: a stand-in signed-in test user with full access (the same legacy_access flag the app already honours, so no billing).
window.Clerk = {
  loaded: true,
  user: { id: 'user_scale_test', firstName: 'Scale', lastName: 'Tester', imageUrl: '', publicMetadata: { legacy_access: true } },
  session: { getToken: async () => 'test-token', checkAuthorization: () => true },
  addListener() { return () => {}; },
};
try { localStorage.setItem('smartvideo-outreach-onboarding-v1:user_scale_test', JSON.stringify({ completedAt: new Date().toISOString(), firstVideo: 'later', savedAt: new Date().toISOString() })); } catch { /* storage blocked */ }
