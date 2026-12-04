// Proxies /director-api/* to director-backend on Beam; the address comes from the service registry at runtime.
import { directorHandler } from './_shared/directorProxy.mjs';

export default (req) => directorHandler()(req);

export const config = { path: ['/director-api', '/director-api/*'] };
