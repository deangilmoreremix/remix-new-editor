// POST /api/director-pass: a 5-minute buyer pass for the videoagent backend (see _shared/directorPass.mjs). No Beam call.
import { createDirectorPassHandler } from './_shared/directorPass.mjs';

let handler = null;
export default (req) => {
  if (!handler) handler = createDirectorPassHandler();
  return handler(req);
};

export const config = { path: '/api/director-pass' };
