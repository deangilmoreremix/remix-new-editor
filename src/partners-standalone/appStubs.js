// Stand-ins for app-only modules that landing sections load on click. On the standalone partners
// site there is no app, so each one sends the visitor to the real thing on smartvid.app.
import { SITE } from './routerShim.js';

const toSite = (path = '/') => { window.location.href = SITE + path; };

// features/personalization/mount.jsx
export const openFreeDiscovery = () => toSite('/signup');
export const openDemoPersonalization = () => toSite('/');

// lib/studioPrefill.js
export const stageStudioPrefill = () => {};
