# netlify.toml regression guard

**What happened.** A stale copy of `netlify.toml` was committed over the real one. It dropped 28 redirects, all 14
`[functions.*]` settings, the lint and studio smoke test in the build command and the camera and microphone permissions,
and it added a `frame-src` rule that blocked every framed studio that was not listed.

**What guards it now.** `npm run check:netlify` (`scripts/check-netlify-config.mjs`) compares `netlify.toml` with
`scripts/netlify-config-baseline.json`: every baseline redirect and `[functions.*]` setting must still exist unchanged,
the build command must still run `npm run lint`, `npm run test:smoke` and `npm run build`, `Permissions-Policy` must
still allow the camera for the site and the microphone for the site, SmartAgentSDR and SmartSales, and the
`Content-Security-Policy` must keep its `frame-ancestors` list and must not gain `frame-src` or `default-src`.
It is part of `npm run lint`, and the Netlify build runs lint, so a bad overwrite fails the deploy.

**Rules for changing `netlify.toml`.**
1. Make a targeted edit (add or change the lines you need). Never replace the file with another copy.
2. Adding a redirect, function setting or header never fails the check.
3. If you really mean to remove or change something the baseline lists, edit the baseline in the same commit and say why
   in the pull request. That is the point where a reviewer sees it.
4. Do not add names to `SECRETS_SCAN_OMIT_KEYS` to make a deploy pass. Find where the value leaks into the build output.
5. A route that a function declares for itself (`export const config = { path: ... }`, as `director-api` does) needs no
   redirect here. A `${ENV}` substitution in a redirect target is never expanded by Netlify.
