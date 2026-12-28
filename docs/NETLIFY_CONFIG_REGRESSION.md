# netlify.toml regression guard

**What happened.** A stale copy of `netlify.toml` was committed over the real one. It dropped 28 redirects, all 14
`[functions.*]` settings, the lint and studio smoke test in the build command and the camera and microphone permissions,
and it added a `frame-src` rule that blocked every framed studio that was not listed.

**What guards it now.** `npm run check:netlify` (`scripts/check-netlify-config.mjs`) compares `netlify.toml` with
`scripts/netlify-config-baseline.json`:
- every baseline redirect (target and status) and every `[functions.*]` setting must still exist unchanged, and the
  SPA catch-all `/*` must not move ahead of them (Netlify uses the first match);
- the build command must still run `npm run lint` and `npm run test:smoke` before `npm run build` (steps are read as
  shell steps, so a step after a `#` does not count);
- `X-Frame-Options`, the `Content-Security-Policy` `frame-ancestors` origins and the `Permissions-Policy` camera and
  microphone origins (SmartAgentSDR and the SmartSales frame) must still apply to `for = "/*"`, with the exact origins;
  the CSP must not gain `frame-src` or `default-src`;
- `SECRETS_SCAN_OMIT_KEYS` must not gain names beyond the three in the baseline.

It is part of `npm run lint`, and the Netlify build runs lint, so a bad overwrite fails the deploy. Adding redirects,
functions or headers never fails it; whitespace and trailing comments are ignored.

**Rules for changing `netlify.toml`.**
1. Make a targeted edit (add or change the lines you need). Never replace the file with another copy.
2. Adding a redirect, function setting or header never fails the check.
3. If you really mean to remove or change something the baseline lists, edit the baseline in the same commit and say why
   in the pull request. That is the point where a reviewer sees it.
4. Do not add names to `SECRETS_SCAN_OMIT_KEYS` to make a deploy pass. Find where the value leaks into the build output.
5. A route that a function declares for itself (`export const config = { path: ... }`, as `director-api` does) needs no
   redirect here. A `${ENV}` substitution in a redirect target is never expanded by Netlify.
