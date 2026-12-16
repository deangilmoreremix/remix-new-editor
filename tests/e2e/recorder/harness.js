/* global window */
// Test only: exposes the recorder's real modules to a real Chromium page (run with fake camera and microphone devices).
import '/src/style.css';
import '/src/components/modals/modal-styles.css';
import * as effects from '/src/lib/recorder/effects.js';
import { RecorderModal } from '/src/components/modals/RecorderModal.jsx';

window.__rec = { effects, RecorderModal, composeBoth: (...a) => import('/src/lib/recorder/composeBoth.jsx').then((m) => m.composeBoth(...a)) };
window.__harnessReady = true;
