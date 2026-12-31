// Scripted interactions. Each step function receives (page) positioned on its start path and leaves the page in the state to capture.
const L = require('./lib.cjs');
const CSV = require('path').join(__dirname, 'bulk-sample.csv');
const openCreateNew = async (p) => { await p.getByRole('button', { name: 'Create new' }).click(); await p.waitForTimeout(600); };
async function designerNew(p) {
  await p.getByText('New Photo', { exact: true }).click();
  await p.waitForTimeout(600);
  await p.locator('.z-400').getByText('Instagram Post', { exact: true }).click();
  await p.locator('.z-400 button').filter({ hasText: /^Create/ }).last().click();
  await p.waitForTimeout(1800);
}
async function openFile(p) { await p.getByText('File', { exact: true }).first().click(); await p.waitForTimeout(500); }
const cal = (display, extra = []) => ({ path: '/posts', cookies: [{ name: 'calendar-display', value: display }, ...extra], steps: async () => {} });
const list = [
  { id: 'i-cal-week', ...cal('week') },
  { id: 'i-cal-month', ...cal('month') },
  { id: 'i-cal-day', ...cal('day') },
  { id: 'i-cal-list', ...cal('list') },
  { id: 'i-cal-list-month', ...cal('list', [{ name: 'calendar-list-range', value: 'month' }]) },
  { id: 'i-cal-open-post', path: '/posts', cookies: [{ name: 'calendar-display', value: 'month' }], steps: async (p) => { await p.getByText('Fixture: scheduled post this afternoon').first().click(); await p.waitForTimeout(1500); } },
  { id: 'i-composer', path: '/posts', cookies: [{ name: 'calendar-display', value: 'week' }], steps: async (p) => { await openCreateNew(p); await p.getByText('New Post', { exact: true }).click(); await p.waitForTimeout(1500); } },
  { id: 'i-composer-from-dashboard', path: '/dashboard', steps: async (p) => { await p.getByRole('button', { name: 'New post' }).click(); await p.waitForTimeout(1500); } },
  { id: 'i-add-channel', path: '/posts', cookies: [{ name: 'calendar-display', value: 'week' }], steps: async (p) => { await openCreateNew(p); await p.getByText('New Channel', { exact: true }).click(); await p.waitForTimeout(1200); } },
  { id: 'i-add-channel-click-bluesky', path: '/posts', cookies: [{ name: 'calendar-display', value: 'week' }], steps: async (p) => { await openCreateNew(p); await p.getByText('New Channel', { exact: true }).click(); await p.waitForTimeout(1000); await p.getByText('Bluesky', { exact: true }).first().click(); await p.waitForTimeout(1200); } },
  { id: 'i-create-new-menu', path: '/dashboard', steps: async (p) => { await openCreateNew(p); } },
  { id: 'i-account-menu', path: '/dashboard', steps: async (p) => { await p.getByRole('button', { name: 'Account menu' }).click(); await p.waitForTimeout(700); } },
  { id: 'i-notifications', path: '/dashboard', steps: async (p) => { await p.getByRole('button', { name: 'Notifications' }).click(); await p.waitForTimeout(900); } },
  { id: 'i-agent-chat', path: '/agents', steps: async (p) => { await p.waitForTimeout(500); } },
  { id: 'i-agent-chat-typed', path: '/agents', steps: async (p) => { const t = p.locator('textarea, [contenteditable=true], input[type=text]').first(); try { await t.click({ timeout: 4000 }); await p.keyboard.type('Plan next week of posts'); } catch (e) {} await p.waitForTimeout(500); } },
  { id: 'i-settings-index', path: '/settings', steps: async () => {} },
  { id: 'i-settings-tab-team', path: '/settings', steps: async (p) => { await p.getByRole('link', { name: 'Team', exact: true }).first().click(); await p.waitForTimeout(1500); } },
  { id: 'i-settings-tab-webhooks', path: '/settings', steps: async (p) => { await p.getByRole('link', { name: 'Webhooks', exact: true }).first().click(); await p.waitForTimeout(1500); } },
  { id: 'i-settings-tab-channels', path: '/settings', steps: async (p) => { await p.getByRole('link', { name: 'Channels', exact: true }).first().click(); await p.waitForTimeout(1500); } },
  { id: 'i-designer-blank', path: '/media/designer', steps: async () => {} },
  { id: 'i-designer-new-photo', path: '/media/designer', steps: async (p) => { await p.getByText('New Photo', { exact: true }).click(); await p.waitForTimeout(900); } },
  { id: 'i-designer-canvas', path: '/media/designer', steps: async (p) => { await designerNew(p); } },
  { id: 'i-designer-file-menu', path: '/media/designer', steps: async (p) => { await designerNew(p); await openFile(p); } },
  { id: 'i-designer-bulk-create', path: '/media/designer', steps: async (p) => { await designerNew(p); await openFile(p); await p.getByText(/^Bulk Create/).first().click(); await p.waitForTimeout(1000); } },
  { id: 'i-designer-bulk-create-csv', path: '/media/designer', steps: async (p) => { await designerNew(p); await openFile(p); await p.getByText(/^Bulk Create/).first().click(); await p.waitForTimeout(900); const fc = p.waitForEvent('filechooser'); await p.getByText(/Choose CSV or TSV file/).first().click(); (await fc).setFiles(CSV); await p.waitForTimeout(1800); } },
  { id: 'i-designer-browse-templates', path: '/media/designer', steps: async (p) => { await designerNew(p); await p.getByRole('button', { name: 'Browse templates' }).click(); await p.waitForTimeout(1500); } },
  { id: 'i-files-root', path: '/files', steps: async () => {} },
  { id: 'i-composer-channel-selected', path: '/posts/post', steps: async (p) => { await p.mouse.click(185, 295); await p.waitForTimeout(800); await p.mouse.click(400, 480); await p.waitForTimeout(700); await p.keyboard.type('Parity check post text', { delay: 25 }); await p.waitForTimeout(900); } },
  { id: 'i-composer-publish-menu', path: '/posts/post', steps: async (p) => { await p.mouse.click(185, 295); await p.waitForTimeout(800); await p.mouse.click(400, 480); await p.waitForTimeout(700); await p.keyboard.type('Parity check post text', { delay: 25 }); await p.waitForTimeout(700); await p.mouse.click(1342, 806); await p.waitForTimeout(900); } },
  { id: 'w-setup-llm-step', path: '/setup', steps: async (p) => { await p.getByRole('button', { name: 'Skip', exact: true }).click(); await p.waitForTimeout(1200); } },
];
module.exports = { list };
