// Scripted interactions for the v2.0.0 UI parity capture. Each step receives (page) on its start path and leaves the page in the state to capture.
const CSV = require('path').join(__dirname, 'bulk-sample.csv');
const T = { timeout: 12000 };
const click = async (p, name, opts = {}) => { await p.getByRole('button', { name, exact: true, ...opts }).first().click(T); await p.waitForTimeout(700); };
const openCreateNew = async (p) => { await p.getByRole('button', { name: 'Create new' }).click(T); await p.waitForTimeout(600); };
const menu = async (p, text) => { await openCreateNew(p); await p.getByText(text, { exact: true }).first().click(T); await p.waitForTimeout(1400); };
async function designerNew(p) {
  await p.getByText('New Photo', { exact: true }).click(T);
  await p.waitForTimeout(600);
  await p.locator('.z-400').getByText('Instagram Post', { exact: true }).click(T);
  await p.locator('.z-400 button').filter({ hasText: /^Create/ }).last().click(T);
  await p.waitForTimeout(1800);
}
async function openFile(p) { await p.getByText('File', { exact: true }).first().click(T); await p.waitForTimeout(500); }
const cal = (display, extra = []) => ({ path: '/posts', cookies: [{ name: 'calendar-display', value: display }, ...extra], steps: async () => {} });
const calStep = (steps, display = 'week') => ({ path: '/posts', cookies: [{ name: 'calendar-display', value: display }], steps });
const openComposer = async (p) => { await menu(p, 'New post'); };
const pickChannelAndType = async (p) => {
  await p.getByRole('button', { name: 'Add channels' }).click(T); await p.waitForTimeout(700);
  await p.getByText('Parity Bluesky', { exact: true }).first().click(T); await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Done', exact: true }).first().click(T); await p.waitForTimeout(800);
  const ed = p.locator('[contenteditable=true]').first();
  await ed.click(T); await p.keyboard.type('Parity check post text #smartsocial', { delay: 15 }); await p.waitForTimeout(600);
};
const list = [
  { id: 'i-cal-week', ...cal('week') },
  { id: 'i-cal-month', ...cal('month') },
  { id: 'i-cal-day', ...cal('day') },
  { id: 'i-cal-list', ...cal('list') },
  { id: 'i-cal-list-month', ...cal('list', [{ name: 'calendar-list-range', value: 'month' }]) },
  { id: 'i-cal-tour', ...cal('week'), tour: true },
  { id: 'i-cal-open-post', ...calStep(async (p) => { await p.getByText('Fixture: scheduled post this afternoon').first().click(T); await p.waitForTimeout(1800); }, 'month') },
  { id: 'i-cal-filter-panel', ...calStep(async (p) => { await click(p, 'Filter'); }) },
  { id: 'i-cal-timezone', ...calStep(async (p) => { await click(p, 'Calendar time'); }) },
  { id: 'i-cal-pause-all', ...calStep(async (p) => { await click(p, 'Pause all posts'); }) },
  { id: 'i-cal-share-with-client', ...calStep(async (p) => { await click(p, 'Share with client'); await p.waitForTimeout(1200); }) },
  { id: 'i-composer', path: '/posts', cookies: [{ name: 'calendar-display', value: 'week' }], steps: openComposer },
  { id: 'i-composer-from-dashboard', path: '/dashboard', steps: async (p) => { await p.getByRole('button', { name: 'New post' }).first().click(T); await p.waitForTimeout(1500); } },
  { id: 'i-composer-typed', path: '/posts/post', steps: async (p) => { await pickChannelAndType(p); } },
  { id: 'i-composer-repeat-menu', path: '/posts/post', steps: async (p) => { await pickChannelAndType(p); await p.getByRole('button', { name: /^Repeat/ }).first().click(T); await p.waitForTimeout(700); } },
  { id: 'i-composer-schedule-menu', path: '/posts/post', steps: async (p) => { await pickChannelAndType(p); await p.getByRole('button', { name: /^(Schedule|Plan)$/ }).first().click(T); await p.waitForTimeout(700); } },
  { id: 'i-composer-hashtags', path: '/posts/post', steps: async (p) => { await pickChannelAndType(p); await p.getByRole('button', { name: 'Hashtags' }).first().click(T); await p.waitForTimeout(800); } },
  { id: 'i-composer-text-style', path: '/posts/post', steps: async (p) => { await pickChannelAndType(p); await p.getByRole('button', { name: 'Text style' }).first().click(T); await p.waitForTimeout(800); } },
  { id: 'i-composer-best-time', path: '/posts/post', steps: async (p) => { await pickChannelAndType(p); await p.getByRole('button', { name: 'Best time' }).first().click({ ...T, force: true }); await p.waitForTimeout(1000); } },
  { id: 'i-composer-ai-menu', path: '/posts/post', steps: async (p) => { await pickChannelAndType(p); await p.getByRole('button', { name: 'AI', exact: true }).first().click(T); await p.waitForTimeout(800); } },
  { id: 'i-composer-insert-media', path: '/posts/post', steps: async (p) => { await pickChannelAndType(p); await p.getByRole('button', { name: 'Insert Media' }).first().click(T); await p.waitForTimeout(1200); } },
  { id: 'i-bulk-import-posts', path: '/dashboard', steps: async (p) => { await menu(p, 'Bulk import posts'); } },
  { id: 'i-new-campaign', path: '/dashboard', steps: async (p) => { await menu(p, 'New campaign'); } },
  { id: 'i-add-channel', path: '/posts', cookies: [{ name: 'calendar-display', value: 'week' }], steps: async (p) => { await menu(p, 'Connect a channel'); } },
  { id: 'i-add-channel-click-bluesky', path: '/posts', cookies: [{ name: 'calendar-display', value: 'week' }], steps: async (p) => { await menu(p, 'Connect a channel'); await p.getByText('Bluesky', { exact: true }).last().click({ ...T, force: true }); await p.waitForTimeout(1200); } },
  { id: 'i-create-new-menu', path: '/dashboard', steps: openCreateNew },
  { id: 'i-account-menu', path: '/dashboard', steps: async (p) => { await click(p, 'Account menu'); } },
  { id: 'i-org-selector', path: '/dashboard', steps: async (p) => { await click(p, 'Select organization'); } },
  { id: 'i-notifications', path: '/dashboard', steps: async (p) => { await click(p, 'Notifications'); await p.waitForTimeout(500); } },
  { id: 'i-agent-chat', path: '/agents', steps: async (p) => { await p.waitForTimeout(500); } },
  { id: 'i-agent-thread', path: '/agents/parity-thread-1', steps: async (p) => { await p.waitForTimeout(800); } },
  { id: 'i-agent-chat-typed', path: '/agents', steps: async (p) => { const t = p.locator('textarea, [contenteditable=true], input[type=text]').first(); try { await t.click({ timeout: 4000 }); await p.keyboard.type('Plan next week of posts'); } catch (e) {} await p.waitForTimeout(500); } },
  { id: 'i-settings-index', path: '/settings', steps: async () => {} },
  { id: 'i-settings-tab-team', path: '/settings', steps: async (p) => { await p.getByRole('link', { name: /^Team/ }).first().click(T); await p.waitForTimeout(1500); } },
  { id: 'i-settings-tab-webhooks', path: '/settings', steps: async (p) => { await p.getByRole('link', { name: /^Webhooks/ }).first().click(T); await p.waitForTimeout(1500); } },
  { id: 'i-settings-tab-channels', path: '/settings', steps: async (p) => { await p.getByRole('link', { name: /^Channels/ }).first().click(T); await p.waitForTimeout(1500); } },
  { id: 'i-team-invite', path: '/settings/team', steps: async (p) => { await p.getByRole('button', { name: /Invite|Add/ }).first().click(T); await p.waitForTimeout(1000); } },
  { id: 'i-developers-create-key', path: '/settings/developers', steps: async (p) => { await p.getByRole('button', { name: /Create/ }).first().click(T); await p.waitForTimeout(1000); } },
  { id: 'i-user-profile', path: '/user/me', steps: async () => {} },
  { id: 'i-user-security-sessions', path: '/user/me/security', steps: async () => {} },
  { id: 'i-user-notification-prefs', path: '/user/me/notifications', steps: async () => {} },
  { id: 'i-analytics-channels', path: '/analytics', steps: async (p) => { await p.getByRole('tab', { name: 'Channels' }).first().click({ ...T, force: true }); await p.waitForTimeout(1200); } },
  { id: 'i-analytics-insights', path: '/analytics', steps: async (p) => { await p.getByRole('tab', { name: 'Insights' }).first().click({ ...T, force: true }); await p.waitForTimeout(1200); } },
  { id: 'i-campaign-detail-tabs', path: '/campaigns/cparity0campaign0000000001', steps: async (p) => { await p.waitForTimeout(500); } },
  { id: 'i-inbox-needs-reply', path: '/replies', steps: async (p) => { await p.getByRole('tab', { name: /Needs reply/ }).first().click(T).catch(() => {}); await p.waitForTimeout(800); } },
  { id: 'i-files-tabs', path: '/files', steps: async () => {} },
  { id: 'i-designer-blank', path: '/media/designer', steps: async () => {} },
  { id: 'i-designer-new-photo', path: '/media/designer', steps: async (p) => { await p.getByText('New Photo', { exact: true }).click(T); await p.waitForTimeout(900); } },
  { id: 'i-designer-canvas', path: '/media/designer', steps: async (p) => { await designerNew(p); } },
  { id: 'i-designer-file-menu', path: '/media/designer', steps: async (p) => { await designerNew(p); await openFile(p); } },
  { id: 'i-designer-bulk-create', path: '/media/designer', steps: async (p) => { await designerNew(p); await openFile(p); await p.getByText(/^Bulk Create/).first().click(T); await p.waitForTimeout(1000); } },
  { id: 'i-designer-bulk-create-csv', path: '/media/designer', steps: async (p) => { await designerNew(p); await openFile(p); await p.getByText(/^Bulk Create/).first().click(T); await p.waitForTimeout(900); const fc = p.waitForEvent('filechooser', T); await p.getByText(/Choose CSV/).first().click(T); (await fc).setFiles(CSV); await p.waitForTimeout(1500); } },
  { id: 'i-designer-browse-templates', path: '/media/designer', steps: async (p) => { await designerNew(p); await p.getByRole('button', { name: 'Browse templates' }).click(T); await p.waitForTimeout(1500); } },
  { id: 'i-media-settings', path: '/media', steps: async (p) => { await p.getByText(/Media Settings/).first().click(T).catch(() => {}); await p.waitForTimeout(1000); } },
  { id: 'i-files-list-view', path: '/files', steps: async (p) => { await click(p, 'List view'); } },
  { id: 'i-files-sort-menu', path: '/files', steps: async (p) => { await click(p, 'Sort files'); } },
  { id: 'i-files-open-item', path: '/files', steps: async (p) => { await p.getByText('parity-image.png', { exact: true }).first().click(T); await p.waitForTimeout(1200); } },
  { id: 'i-files-new-folder', path: '/files', steps: async (p) => { await click(p, 'New folder'); } },
  { id: 'i-inbox-open', path: '/replies', steps: async (p) => { await p.waitForTimeout(800); } },
  { id: 'i-brand-studio', path: '/brands', steps: async (p) => { await p.waitForTimeout(800); } },
  { id: 'i-billing-top', path: '/billing', steps: async () => {} },
  { id: 'w-setup-step1', path: '/setup', steps: async () => {} },
  { id: 'w-setup-skip', path: '/setup', steps: async (p) => { await p.getByRole('button', { name: /Skip/ }).first().click(T); await p.waitForTimeout(1200); } },
];
module.exports = { list };
