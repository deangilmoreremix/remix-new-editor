/* global document, window */
// Test only: mounts the real Video Outreach studio. Everything it calls goes to the stand-in backend (backend.js).
import '/src/style.css';
import '/src/components/modals/modal-styles.css';
import '/src/styles/outline-buttons.css';
import '/src/styles/studio-tooltip.css';
import { apiKeyManager } from '/src/lib/apiKeyManager.js';
import { OutreachStudio } from '/src/components/OutreachStudio.js';

// The voice and lip-sync steps need the user's own MuAPI key to be present. This one is a placeholder: every request that could
// carry it is either answered by the stand-in backend or blocked, so it can never be billed anywhere.
await apiKeyManager.setMuapiKey('test-key-never-sent-anywhere-0000000000', false);

document.getElementById('root').appendChild(OutreachStudio());
window.__harnessReady = true;
