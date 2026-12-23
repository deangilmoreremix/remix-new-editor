# Brand audit, Postmill v2.0.0 (patched and branded tree)

Slice B3b. Audited tree: `vendor/postmill` (v2.0.0, 28dbf3bc) after `apply-patches.sh` (patches 0001 to 0011, brand script run). The product name is **SmartSocial**. This file lists every user-visible "Postmill" that is still there after the brand layer, with the decision and the reason. Package names (`@postmill-ai/*`), env var names (`POSTMILL_*`), import paths, the `postmill` DB schema, the `postmill` CLI/npm names and the `X-Postmill-Signature` wire header are identifiers and are never renamed.

Regenerate the counts with `node --test services/postmill/brand/test/brand.test.mjs` (it fails if an English catalog entry says Postmill and is neither renamed nor in `LEFT_AS_POSTMILL`).

## How the brand layer decides

`services/postmill/brand/apply-brand.mjs`:

1. `RENAMED_KEYS` (69 keys): curated catalog keys whose text is the product name for our customers. Only the value changes, in all 16 locale files, `Postmill` to `SmartSocial` (plural variants included).
2. `INLINE_ONLY_KEYS` (2 plural base keys): only the inline `t('key', 'default')` default carries the name.
3. `LEFT_AS_POSTMILL` (39 keys, table A): English entries that stay on purpose, each with a reason. The script throws if a new English entry says Postmill and is in neither list, or if a listed key is gone or no longer says Postmill. It now also throws if any other language still says Postmill in a key that is not in `LEFT_AS_POSTMILL`.
4. Page titles and metadata (`page.tsx`, `layout.tsx`, `not-found.tsx`, `global-not-found.tsx`), the Meta data-deletion page, the content-pack icon (`ProviderIcon name`), and the Reel.Farm descriptor text.
5. Agent greeting (`agent_welcome_message`) is overridden (all locales) with plan-only wording.
6. Patch 0007 carries the code part of the brand: logo and wordmark components, favicons/icons through the `ss_brand` cookie, `proxy.ts`.

Counts, v2.0.0 `en` catalog: 108 entries contain "Postmill" in the upstream source; 69 are renamed (68 by the brand script, `autopost_description` by patch 0011 wording that no longer names the product); 39 are left (table A). Brand run output: `9 icon files, 18 route files renamed, 1092 interface strings renamed, 63 inline default texts renamed, 39 catalog entries left as Postmill on purpose`. Compared with v1.6.0: 58 new English keys contain Postmill in v2.0.0 (setup wizard, Postmill Templates and ID, remote delete, MCP/CLI, notifications). 7 keys that were inline-only in v1.6.0 are now catalog keys. `setup_intro` and `setup_intro_2` were removed by upstream.

### Non-English catalogs

Same rule as the v1.6.0 layer: the translated text is kept, only the product name inside it changes (`Postmill` to `SmartSocial`) for the keys in `RENAMED_KEYS`, and the override key (`agent_welcome_message`) is replaced by the English text in every language. After the run each of the 15 other catalogs has exactly the 39 left keys that say Postmill, the same keys as English (checked in the brand test for ar, de, ja, ru). Values before to after, Postmill-containing: ar 117 to 40, de 109 to 40, en 108 to 39, es 111 to 40, fr 111 to 40, id 109 to 40, it 111 to 40, ja 106 to 40, ko 109 to 40, nl 109 to 40, pl 113 to 40, pt 111 to 40, ru 113 to 40, tr 109 to 40, vi 109 to 40, zh 109 to 40. The one extra key (`overview_counts_elsewhere`) is a translation that names the product where the English text does not; it is in `RENAMED_KEYS`. Patch 0011 puts the relabelled planning text in as English in all 16 locales (the same untranslated-English pattern as 0002 bulk-create).

## Table A: English catalog entries left as Postmill (39)

File: `libraries/react-shared-libraries/src/translation/locales/en/translation.json` (line numbers are in the patched and branded copy).

| file:line | key | text | decision | reason |
|---|---|---|---|---|
| `translation/locales/en/translation.json`:50 | `cancellation_email_data` | Your workspace and saved content will remain in Postmill. When paid access ends, the Starter plan limits ap... | left | Billing/cancellation copy of the upstream paid service. Billing is off in this deployment; renaming would make claims about SmartSocial pricing or card handling that are not ours. |
| `translation/locales/en/translation.json`:51 | `cancellation_email_card` | Postmill does not store your card details. Any saved payment method remains with your payment provider, whe... | left | Billing/cancellation copy of the upstream paid service. Billing is off in this deployment; renaming would make claims about SmartSocial pricing or card handling that are not ours. |
| `translation/locales/en/translation.json`:136 | `check_n8n` | Check out our N8N custom node for Postmill. | left | Names the n8n custom node published by upstream; the node and its name exist only under that name. |
| `translation/locales/en/translation.json`:262 | `join_10000_entrepreneurs_who_use_postmill` | Join 10,000+ Entrepreneurs Who Use Postmill | left | Upstream marketing or billing-page copy (customer counts, plan pitch). Not true of SmartSocial. |
| `translation/locales/en/translation.json`:623 | `faq_am_i_going_to_be_charged_by_postmill` | Am I going to be charged by Postmill? | left | Billing-page FAQ of the upstream service (card hold, trust, open source). Billing page is not part of this deployment. |
| `translation/locales/en/translation.json`:624 | `faq_to_confirm_credit_card_information_postmill_will_hold` | To confirm credit card information Postmill will hold $2 and release it immediately, you can cancel your su... | left | Billing-page FAQ of the upstream service (card hold, trust, open source). Billing page is not part of this deployment. |
| `translation/locales/en/translation.json`:625 | `faq_can_i_trust_postmill` | Can I trust Postmill? | left | Billing-page FAQ of the upstream service (card hold, trust, open source). Billing page is not part of this deployment. |
| `translation/locales/en/translation.json`:626 | `faq_postmill_is_proudly_open_source` | Postmill is proudly open-source! We believe in an ethical and transparent culture, meaning that Postmill wi... | left | Upstream attribution and licence statement: the open-source claim and the "will live forever" promise are upstream's, so the name must stay accurate. |
| `translation/locales/en/translation.json`:628 | `faq_postmill_allows_you_to_schedule_posts` | Postmill allows you to schedule your posts between different channels. A channel is a publishing platform w... | left | Billing-page FAQ of the upstream service (card hold, trust, open source). Billing page is not part of this deployment. |
| `translation/locales/en/translation.json`:693 | `billing_postmill_grow_social` | Postmill To Grow Their Social Presence | left | Upstream marketing or billing-page copy (customer counts, plan pitch). Not true of SmartSocial. |
| `translation/locales/en/translation.json`:905 | `watch_tutorial_title` | Learn How to Use Postmill | left | Points to upstream's tutorial video, which shows the upstream product. Rename once SmartSocial has its own video. |
| `translation/locales/en/translation.json`:906 | `watch_tutorial_description` | Watch this short video to learn how to get the most out of Postmill | left | Points to upstream's tutorial video, which shows the upstream product. Rename once SmartSocial has its own video. |
| `translation/locales/en/translation.json`:1049 | `billing_grow_fast_with_postmill_play_video` | Grow Fast With Postmill (Play the video) | left | Upstream marketing or billing-page copy (customer counts, plan pitch). Not true of SmartSocial. |
| `translation/locales/en/translation.json`:1053 | `billing_postmill_tutorial` | Postmill Tutorial | left | Upstream marketing or billing-page copy (customer counts, plan pitch). Not true of SmartSocial. |
| `translation/locales/en/translation.json`:1055 | `billing_see_the_power_of_postmill` | See the power of Postmill (click here) | left | Upstream marketing or billing-page copy (customer counts, plan pitch). Not true of SmartSocial. |
| `translation/locales/en/translation.json`:1117 | `cli_step_install_skill` | Install the Postmill skill for your AI agent | left | Names the upstream skill package the customer would install. |
| `translation/locales/en/translation.json`:1165 | `precondition_connected_previously` | This social channel was connected previously to another Postmill account. To continue, please fast-track yo... | left | Billing/cancellation copy of the upstream paid service. Billing is off in this deployment; renaming would make claims about SmartSocial pricing or card handling that are not ours. |
| `translation/locales/en/translation.json`:1468 | `chrome_extension_warning_liability` | Postmill does not take responsibility for any issues arising or account termination due to the use of this ... | left | Liability disclaimer; legal text that names the project that disclaims. Not ours to rewrite. |
| `translation/locales/en/translation.json`:5241 | `setup_import_modal_title` | Import a Postmill workspace | left | Import of an export produced by another Postmill installation; the product name is the file origin. |
| `translation/locales/en/translation.json`:5242 | `setup_import_link` | Moving from another Postmill workspace? Import it | left | Import of an export produced by another Postmill installation; the product name is the file origin. |
| `translation/locales/en/translation.json`:5244 | `setup_import_subtitle` | Import a Postmill organization export into this empty workspace. You can also skip this step and configure ... | left | Import of an export produced by another Postmill installation; the product name is the file origin. |
| `translation/locales/en/translation.json`:5879 | `template_store_disconnect_title` | Disconnect Postmill Templates? | left | Separate upstream service (Postmill Templates store). |
| `translation/locales/en/translation.json`:5886 | `template_store_wrong_org_description` | Sign out of the store, then retry Connect from {{workspace}}. The next Postmill ID sign-in must come from t... | left | Separate upstream services (Templates store, Postmill ID). |
| `translation/locales/en/translation.json`:5911 | `template_store_connect` | Connect Postmill Templates | left | Separate upstream service (Postmill Templates store). |
| `translation/locales/en/translation.json`:5913 | `template_store_callback_loading_description` | Keep this window open while Postmill verifies the organization and publishing grant. | left | Separate upstream service (Templates store connect flow). |
| `translation/locales/en/translation.json`:5916 | `template_store_callback_wrong_org` | Sign out of the store, return to this Postmill workspace, and start Connect again. The store has no organiz... | left | Separate upstream services (Templates store, Postmill ID). |
| `translation/locales/en/translation.json`:5930 | `sell_live_description` | The listing is approved and available in Postmill Templates. | left | Separate upstream service (Postmill Templates store). |
| `translation/locales/en/translation.json`:5956 | `sell_connect_description` | Postmill Templates uses your organization’s store account. Pairing requests account identification and temp... | left | Separate upstream service (Postmill Templates store). |
| `translation/locales/en/translation.json`:6056 | `sell_error_destination_mismatch` | This submission belongs to a different Postmill Templates store or seller account. Reconnect that account i... | left | Separate upstream service (Postmill Templates store). |
| `translation/locales/en/translation.json`:6064 | `sell_resume_pairing_error` | Reconnect Postmill Templates in Settings, then resume this submission. | left | Separate upstream service (Postmill Templates store). |
| `translation/locales/en/translation.json`:6146 | `remote_delete_error_manual_cleanup_required` | Earlier stories from this post were published before Postmill kept their IDs. Remove them in Facebook. | left | Statement about what upstream's earlier versions did; renaming would misstate history. |
| `translation/locales/en/translation.json`:6147 | `remote_delete_error_manual_cleanup_required_telegram` | This Telegram album was published before Postmill kept every message ID. Remove the remaining photos or vid... | left | Statement about what upstream's earlier versions did; renaming would misstate history. |
| `translation/locales/en/translation.json`:7431 | `cli_description` | Use the Postmill CLI to plan posts from your terminal, or install the skill to let your AI agent plan posts... | left | Names the upstream CLI package (`postmill`). Wording about scheduling was relabelled by patch 0011. |
| `translation/locales/en/translation.json`:7936 | `extension_not_available` | The Postmill browser extension is not installed. You need to install it before connecting this channel. | left | Names the upstream Chrome extension, which SmartSocial does not ship. |
| `translation/locales/en/translation.json`:7938 | `extension_not_installed` | Postmill browser extension is not installed or not reachable. | left | Names the upstream Chrome extension, which SmartSocial does not ship. |
| `translation/locales/en/translation.json`:8294 | `postmill_id_signins` | Postmill ID sign-ins | left | Separate upstream service (Postmill ID sign-in). |
| `translation/locales/en/translation.json`:8651 | `tiktok_restriction_upload_video` | TikTok restriction: For upload-only video, TikTok does not accept a title or message. The content will defa... | left | The text is the hashtag upstream code actually puts on the TikTok post; the string must match the behaviour. |
| `translation/locales/en/translation.json`:9109 | `sell_legacy_destination_notice` | This submission was created before Postmill recorded its store account. Its original account was never save... | left | Separate upstream service (Postmill Templates store). |
| `translation/locales/en/translation.json`:9111 | `sell_error_destination_unbound` | This submission was created before Postmill recorded its store account, so it cannot be resumed or refreshe... | left | Separate upstream service (Postmill Templates store). |

## Table B: frontend source literals and inline defaults left as Postmill

Paths are under `apps/frontend/`. Lines of catalog keys repeat table A; hard-coded strings are not in the catalog at all.

| file:line | text | decision | reason |
|---|---|---|---|
| `src/components/public-api/public.component.tsx`:407 | label: 'Install the Postmill skill for your AI agent', | left | Upstream CLI/skill package name or upstream docs; scheduling wording relabelled by patch 0011. |
| `src/components/public-api/public.component.tsx`:425 | label: 'Install the Postmill skill for your AI agent', | left | Upstream CLI/skill package name or upstream docs; scheduling wording relabelled by patch 0011. |
| `src/components/public-api/public.component.tsx`:481 | 'Use the Postmill CLI to plan posts from your terminal, or install the skill to let your AI agent pl | left | Upstream CLI/skill package name or upstream docs; scheduling wording relabelled by patch 0011. |
| `src/components/new-layout/billing.after.tsx`:28 | 'Join 10,000+ Entrepreneurs Who Use Postmill' | left | Upstream billing/marketing copy (billing is off in this deployment). |
| `src/components/composer/providers/tiktok/tiktok.provider.tsx`:52 | 'TikTok restriction: For upload-only video, TikTok does not accept a title or message. The content w | left | The literal hashtag upstream posts to TikTok. |
| `src/components/media-tools/designer/sell-design/sell-design-dialog.tsx`:95 | destination_mismatch: t('sell_error_destination_mismatch', 'This submission belongs to a different P | left (catalog key `sell_error_destination_mismatch`) | Separate upstream service (Postmill Templates store). |
| `src/components/media-tools/designer/sell-design/sell-design-dialog.tsx`:110 | ? t('sell_error_destination_unbound', 'This submission was created before Postmill recorded its stor | left (catalog key `sell_error_destination_unbound`) | Separate upstream service (Postmill Templates store). |
| `src/components/media-tools/designer/sell-design/sell-design-dialog.tsx`:164 | live: { title: t('sell_live_title', 'Your design is live'), description: t('sell_live_description',  | left | Separate upstream service (Postmill Templates), hard-coded heading/label. |
| `src/components/media-tools/designer/sell-design/sell-design-dialog.tsx`:194 | {t('sell_legacy_destination_notice', 'This submission was created before Postmill recorded its store | left (catalog key `sell_legacy_destination_notice`) | Separate upstream service (Postmill Templates store). |
| `src/components/media-tools/designer/sell-design/sell-design-dialog.tsx`:315 | ? t('sell_resume_pairing_error', 'Reconnect Postmill Templates in Settings, then resume this submiss | left (catalog key `sell_resume_pairing_error`) | Separate upstream service (Postmill Templates store). |
| `src/components/media-tools/designer/sell-design/sell-design-dialog.tsx`:318 | ? t('sell_error_destination_unbound', 'This submission was created before Postmill recorded its stor | left (catalog key `sell_error_destination_unbound`) | Separate upstream service (Postmill Templates store). |
| `src/components/media-tools/designer/sell-design/sell-design-dialog.tsx`:451 | <div className="mt-[3px] text-[12px] text-newTableText">Postmill Templates</div> | left | Separate upstream service (Postmill Templates), hard-coded heading/label. |
| `src/components/media-tools/designer/sell-design/sell-design-dialog.tsx`:474 | <p className="mt-[12px] text-[14px] leading-[1.7] text-newTableText">{t('sell_connect_description',  | left (catalog key `sell_connect_description`) | Separate upstream service (Postmill Templates store). |
| `src/components/media-tools/designer/sell-design/sell-design-dialog.tsx`:501 | {canManage ? pairing.waiting ? <Button secondary onClick={pairing.cancel}>{t('cancel', 'Cancel')}</B | left | Separate upstream service (Postmill Templates), hard-coded heading/label. |
| `src/components/media-tools/designer/sell-design/sell-design-dialog.tsx`:537 | <p className="mt-[12px] text-[14px] leading-[1.7] text-newTableText">{unboundSubmission ? t('sell_le | left (catalog key `sell_legacy_destination_notice`) | Separate upstream service (Postmill Templates store). |
| `src/components/approved-apps/approved-apps.component.tsx`:158 | {t('postmill_id_signins', 'Postmill ID sign-ins')} | left (catalog key `postmill_id_signins`) | Separate upstream service (Postmill ID sign-in). |
| `src/components/layout/pre-condition.component.tsx`:18 | 'This social channel was connected previously to another Postmill account.\nTo continue, please fast | left | Upstream billing/trial copy. |
| `src/components/settings/template-store/template-store-callback.tsx`:64 | <p className="mt-[8px] text-[13px] leading-[1.6] text-newTableText">{t('template_store_callback_load | left (catalog key `template_store_callback_loading_description`) | Separate upstream service (Templates store connect flow). |
| `src/components/settings/template-store/template-store-callback.tsx`:81 | ? t('template_store_callback_wrong_org', 'Sign out of the store, return to this Postmill workspace,  | left (catalog key `template_store_callback_wrong_org`) | Separate upstream services (Templates store, Postmill ID). |
| `src/components/settings/template-store/template-store.tab.tsx`:47 | title: t('template_store_disconnect_title', 'Disconnect Postmill Templates?'), | left (catalog key `template_store_disconnect_title`) | Separate upstream service (Postmill Templates store). |
| `src/components/settings/template-store/template-store.tab.tsx`:105 | ? t('template_store_wrong_org_description', 'Sign out of the store, then retry Connect from {{worksp | left (catalog key `template_store_wrong_org_description`) | Separate upstream services (Templates store, Postmill ID). |
| `src/components/settings/template-store/template-store.tab.tsx`:122 | <h2 className="text-[19px] font-[650] tracking-[-0.01em] text-textColor">Postmill Templates</h2> | left | Separate upstream service (Postmill Templates), hard-coded heading/label. |
| `src/components/settings/template-store/template-store.tab.tsx`:191 | {data.pairing ? t('template_store_reconnect', 'Reconnect store') : t('template_store_connect', 'Conn | left | Separate upstream service (Postmill Templates), hard-coded heading/label. |
| `src/components/billing/first.billing.component.tsx`:73 | 'Postmill To Grow Their Social Presence' | left | Upstream billing/marketing copy (billing is off in this deployment). |
| `src/components/billing/first.billing.component.tsx`:95 | 'See the power of Postmill (click here)' | left | Upstream billing/marketing copy (billing is off in this deployment). |
| `src/components/billing/first.billing.component.tsx`:239 | 'Grow Fast With Postmill (Play the video)' | left | Upstream billing/marketing copy (billing is off in this deployment). |
| `src/components/billing/first.billing.component.tsx`:245 | title={t('billing_postmill_tutorial', 'Postmill Tutorial')} | left (catalog key `billing_postmill_tutorial`) | Upstream marketing or billing-page copy (customer counts, plan pitch). Not true of SmartSocial. |
| `src/components/billing/faq.component.tsx`:17 | 'Am I going to be charged by Postmill?' | left | Upstream billing/marketing copy (billing is off in this deployment). |
| `src/components/billing/faq.component.tsx`:21 | 'To confirm credit card information Postmill will hold $2 and release it immediately, you can cancel | left | Upstream billing/marketing copy (billing is off in this deployment). |
| `src/components/billing/faq.component.tsx`:29 | `Can I trust Postmill?` | left | Upstream billing/marketing copy (billing is off in this deployment). |
| `src/components/billing/faq.component.tsx`:33 | `Postmill is proudly open-source! We believe in an ethical and transparent culture, meaning that Pos | left | Upstream billing/marketing copy (billing is off in this deployment). |
| `src/components/billing/faq.component.tsx`:40 | `Postmill allows you to schedule your posts between different channels. | left | Upstream billing/marketing copy (billing is off in this deployment). |
| `src/components/launches/add.provider.component.tsx`:328 | 'The Postmill browser extension is not installed. You need to install it before connecting this chan | left | Names the upstream browser extension or the liability disclaimer. |
| `src/components/launches/add.provider.component.tsx`:399 | 'Postmill does not take responsibility for any issues arising or account termination due to the use  | left | Names the upstream browser extension or the liability disclaimer. |
| `src/components/launches/add.provider.component.tsx`:833 | 'Postmill browser extension is not installed or not reachable.' | left | Names the upstream browser extension or the liability disclaimer. |
| `src/components/setup/setup-wizard.tsx`:229 | title: t('setup_import_modal_title', 'Import a Postmill workspace'), | left (catalog key `setup_import_modal_title`) | Import of an export produced by another Postmill installation; the product name is the file origin. |
| `src/components/setup/setup-wizard.tsx`:264 | {t('setup_import_link', 'Moving from another Postmill workspace? Import it')} | left (catalog key `setup_import_link`) | Import of an export produced by another Postmill installation; the product name is the file origin. |
| `src/components/setup/steps/step-import.tsx`:168 | 'Import a Postmill organization export into this empty workspace. You can also skip this step and co | left | Import of an export made by another Postmill. |
| `src/app/(app)/oauth/authorize/page.tsx`:36 | text: 'Install templates into your Postmill designs', | left | Postmill Templates / Postmill ID consent entry (separate upstream service); hard-coded, not in the catalog. |
| `src/app/(app)/oauth/authorize/page.tsx`:45 | name: 'Postmill Template Store', | left | Postmill Templates / Postmill ID consent entry (separate upstream service); hard-coded, not in the catalog. |
| `src/app/(app)/oauth/authorize/page.tsx`:46 | description: 'Sign in with your Postmill account', | left | Postmill Templates / Postmill ID consent entry (separate upstream service); hard-coded, not in the catalog. |

## Table C: backend and shared libraries (user-visible or customer-facing, left)

Paths are repository paths of the patched tree. The earlier brand layer was frontend-only, upstream specs assert most of these texts, and the SmartVideo deployment configures no email provider (none in `services/postmill/deploy`; not verified on a running deployment), so account and notification emails reach nobody unless an operator adds one.

| file:line | text | decision | reason |
|---|---|---|---|
| `apps/backend/src/services/auth/auth.service.ts`:366,394,478,1062 | 'Welcome to Postmill', | left | Account emails (welcome, duplicate registration, verify address). Not renamed here: the file is owned by the seamless-login patch 0006 and upstream specs assert the text (`auth.service.spec.ts`, `auth.controller.spec.ts`). The deployment configures no email provider (none in `services/postmill/deploy`), so these reach nobody unless an operator adds one. OPEN ITEM O1. |
| `apps/backend/src/api/routes/webhooks.controller.ts`:69,75,113 | data: { message: 'This is a test ping from Postmill' }, | left | Test-ping message and signature header sent to a customer's own webhook URL. Developer-facing; the header name is a wire contract with receivers, so it must not change. Message not renamed (no spec, but receivers key on it in practice). |
| `libraries/nestjs-libraries/src/inngest/activities/post.activity.ts`:1082 | 'X-Postmill-Signature': signature, | left | Same webhook signature header (wire contract). |
| `libraries/helpers/src/swagger/load.swagger.ts`:21,23 | .setTitle('Postmill API') | left | OpenAPI title and description (served by the backend docs route when enabled). Not renamed: `apps/sdk` and a spec (`media-mcp-security.spec.ts`) name it. OPEN ITEM O2. |
| `apps/backend/src/api/routes/federation.controller.ts`:52,82 | summary: 'Postmill ID discovery document (endpoints, JWKS URI, scopes)', | left | Postmill ID discovery and Template Store client names: separate upstream services. |
| `apps/backend/src/api/routes/approved-apps.controller.ts`:31,38 | summary: 'List active Postmill ID (federation) sign-in grants for the user', | left | OpenAPI summaries for Postmill ID grants: separate upstream service. |
| `apps/backend/src/api/routes/posts.controller.ts`:464 | @ApiOperation({ summary: 'Delete published releases from supported platforms and Postmill' | left | OpenAPI summary of the remote-delete route (disabled for every provider but Bluesky, where it answers 409). Not renamed: API documentation text. |
| `libraries/nestjs-libraries/src/database/prisma/notifications/notification.service.ts`:304 | const subject = `[Postmill] ${ | left | Subject prefix of notification emails. Not renamed: upstream specs assert it (`notification.service.spec.ts`, `digest.activity*.spec.ts`); no email provider is configured. OPEN ITEM O1. |
| `libraries/nestjs-libraries/src/inngest/activities/digest.activity.ts`:156,157,158 | instant: '[Postmill] Notifications digest', | left | Digest email subjects (same reason). OPEN ITEM O1. |
| `libraries/nestjs-libraries/src/newsletter/providers/listmonk.provider.ts`:40 | subject: 'Welcome to Postmill 🚀', | left | Newsletter welcome subject, only with a Listmonk newsletter provider configured (not part of this deployment). |
| `libraries/nestjs-libraries/src/emails/subscription-cancellation.ts`:59,63 | 'Your workspace and saved content will remain in Postmill. When paid access ends, the Star | left | Cancellation email: billing copy of the upstream paid service (billing off). |
| `libraries/nestjs-libraries/src/emails/campaigns/open-beta-end-2026/locales/en.ts`:6,10,15,23,57,71... | subject: 'Postmill AI Is Moving Beyond Open Beta — Thank You!', | left | Upstream's own open-beta-end marketing campaign email (company name "Postmill AI Inc."): not ours, never sent by this deployment. |
| `libraries/nestjs-libraries/src/emails/campaigns/open-beta-end-2026/renderer.ts`:62,82 | `${escapeHtml(content.role)}<br />Postmill AI Inc.<br />` + | left | Same campaign (legal entity name). |
| `libraries/nestjs-libraries/src/database/prisma/posts/post-deletion.service.ts`:105,107 | 'Earlier stories from this post were published before Postmill kept their IDs. Remove them | left | Backend copy of `remote_delete_error_manual_cleanup_required*`: history of upstream releases. |
| `libraries/nestjs-libraries/src/database/prisma/template-store/template-store-submission.service.ts`:44,77,280,288,295 | 'This submission belongs to a different Postmill Templates store or seller account. Reconn | left | Postmill Templates submission messages: separate upstream service. |
| `libraries/nestjs-libraries/src/database/prisma/template-store/template-store.service.ts`:31,104,118,231,284 | 'This workspace does not match the Postmill organization you are signed in for'; | left | Postmill Templates / Postmill ID client name and messages: separate upstream service. |
| `libraries/nestjs-libraries/src/database/prisma/storage/storage.service.ts`:1710 | name: 'Postmill Storage', | left | Storage provider display name returned by the API; the frontend card label is the catalog key `postmill_storage` (renamed). OPEN ITEM O3: confirm the card uses the catalog label (the v1.6.0 run did). |
| `libraries/nestjs-libraries/src/database/prisma/subscriptions/pricing.ts`:73,82,91,100,109,118... | productName: 'Postmill Extra Storage', | left | Stripe product names of the upstream paid add-ons (billing off). |
| `libraries/nestjs-libraries/src/media/caption/caption.service.ts`:261 | Title: Postmill Auto-Captions | left | Title line inside generated caption files (ASS metadata), not shown in the UI. |
| `libraries/nestjs-libraries/src/database/prisma/watchlist/watchlist.service.ts`:124 | 'User-Agent': 'Postmill watchlist probe', | left | HTTP User-Agent of an outbound probe (identifies the software to remote servers). |
| `libraries/nestjs-libraries/src/database/prisma/template-store/template-store.service.ts`:231,284 | client_name: `Postmill @ ${new URL(frontend).hostname}`, | left | OAuth client name sent to the Templates store. |
| `libraries/react-shared-libraries/src/helpers/testomonials.tsx`:20,34,45,69,71,84... | I just found out about Postmill, a tool for scheduling social media.{' '} | left | Quotes by real people about upstream; marketing page content, quoting them as SmartSocial would be false. Used only by upstream's sign-in marketing panel. |
| `libraries/react-shared-libraries/src/sentry/initialize.sentry.next.basic.ts`:62 | name: 'Postmill Frontend', | left | Sentry integration name (internal, not shown). |

## Table D: links, addresses, meta tags, manifest

| where | value | decision | reason |
|---|---|---|---|
| page `<title>` (login, register, setup, posts, settings, agent) | `SmartSocial Login`, `SmartSocial Register`, `SmartSocial`, `SmartSocial Posts`, `SmartSocial - Agent` (curl and Playwright, v2.0.0 build) | branded | Brand script, page metadata. The dashboard page title is `Dashboard` as upstream; its description says `SmartSocial Dashboard`. |
| favicon, apple-touch-icon | `/smartsocial/smartvid/favicon.ico`, `favicon-32.png`, `icon-192.png`, `apple-touch-icon.png` (curl of `/auth/login`) | branded | Patch 0007 and the owner-supplied icons; `ss_brand=go` cookie selects the second host's set. |
| PWA manifest | none: `/manifest.webmanifest` answers 404 | n/a | v2.0.0 ships no manifest and no `manifest` metadata export. |
| `<html>` of the login page | no "Postmill" in the served HTML (curl) | ok | |
| `register.tsx`:461,470 | `https://postmill.ai/terms`, `https://postmill.ai/privacy` | left | Upstream legal documents: they must keep pointing at what is accurate. OPEN ITEM O4: SmartSocial terms and privacy URLs and support address are an owner decision. |
| `setup-guide.tsx`:213,219; `setup-wizard.tsx`:197,215 | `support@postmill.ai`, `docs.postmill.ai/user-guide/first-run-setup` | left | Upstream support address and docs; no SmartSocial address supplied. OPEN ITEM O4. |
| `integrations/social/meta/data-deletion/route.ts`:53 | `support@postmill.ai` | left | Same (the page text itself is branded). |
| `user-avatar-menu.tsx`:185, `public.component.tsx`:277,488, `developer.component.tsx`:246,410, `designer/actions.ts`:247 | `docs.postmill.ai/...` links | left | Upstream documentation of the same features (MCP, CLI, public API OAuth, designer). Accurate to the upstream product; no SmartSocial docs site. |
| `layout.tsx`:77,95, `layout/dubAnalytics.tsx`:13 | `postmill.ai` analytics domain and referrer | left | Upstream analytics attribution, active only when upstream analytics env vars are set (not set here). |
| `sell-design-dialog.tsx`:248 | `https://templates.postmill.ai` | left | Postmill Templates store origin (separate upstream service). |

## Identifier-only occurrences (not user-visible, not audited row by row)

Import paths `@postmill-ai/*`, workspace package names, env vars `POSTMILL_*` and `NEXT_PUBLIC_POSTMILL_*`, DB schema `postmill`, cookie names, `postmill_rag`/`postmill-rag` placeholders, Discord slash command `/postmill`, CLI commands in docs text, LinkedIn company URL placeholder, spec files (assert upstream or branded text).

## Open items

- O1: backend emails and notification subjects still say Postmill (table C). Needs a decision before an email provider is configured for SmartSocial; the files are shared with patch 0006 (auth) and specs.
- O2: OpenAPI title "Postmill API".
- O3: backend storage provider display name "Postmill Storage" (the frontend card label uses the renamed catalog key `postmill_storage`; confirm in a browser when storage settings are next captured).
- O4: terms, privacy, support address and docs links point at upstream (table D). Owner decision.
- O5: `watch_tutorial_*` and `billing_postmill_tutorial` point at upstream's tutorial video; rename when SmartSocial has its own.

## Changes by patches 0016 to 0018 (brand-relevant)

- **MCP server name** (`libraries/nestjs-libraries/src/chat/start.mcp.ts`): `Postmill MCP` became `SmartSocial MCP` in the patch (0017), not in the brand script, because the string is a code constant that `apply-brand.mjs` does not scan (its checks run on the English catalog). `assertNoUnlistedPostmill()` is unaffected and stays green. The `/media-mcp` server reports the pinned third-party package's own name, `media-pipeline-mcp`, which is not a Postmill string.
- **Tab title in SSO mode** (0018): `Sign in | SmartSocial` on `/` and `/auth`. Outside SSO mode the page keeps upstream's title literal "Postmill Register", which the brand script still renames to `SmartSocial Register` (its title regex matches the retained literal).
- **Auth shell copy in SSO mode** (0018): "Plan, create and review your social content" and "Your connected channels in one composer" replace "Create. Post. Track. Engage." and "45+ social & chat channels, one composer" (the latter claimed a channel count SmartSocial does not have). Non-SSO mode keeps upstream's text.
- **Agent instruction text** (0016): a block that names `SmartSocial`, Bluesky and MuAPI is appended to the model instructions; upstream's own text, which still says "Postmill supervisor agent" and "schedule", is untouched (the model is told the SmartSocial rules override it). The word "Postmill" in instruction text is sent to the model only and is not interface text.
