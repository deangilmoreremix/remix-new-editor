#!/usr/bin/env python3
"""Pack a representative screenshot set (upstream + patched webp pairs, plus a red diff overlay for intended-difference states)."""
import json, os, sys
import numpy as np
from PIL import Image
ROOT = os.environ.get('PARITY_ROOT', '/tmp/claude-0/s/590833020237/scratchpad/parity')
DEST = sys.argv[1]
Q = 58
desk = ['r-dashboard', 'x-dashboard-seeded', 'r-posts', 'i-cal-week', 'i-cal-month', 'i-cal-day', 'i-cal-list', 'i-cal-open-post', 'i-composer', 'i-composer-channel-selected', 'i-composer-publish-menu',
        'i-add-channel', 'i-add-channel-click-bluesky', 'i-agent-chat', 'i-agent-chat-typed', 'r-analytics', 'x-analytics-seeded', 'r-brands', 'r-campaigns', 'x-campaigns', 'x-campaign-detail', 'x-campaign-report',
        'r-files', 'r-media', 'r-media-designer', 'i-designer-canvas', 'i-designer-file-menu', 'i-designer-bulk-create', 'i-designer-bulk-create-csv', 'i-designer-browse-templates', 'r-media-ai-designer',
        'r-media-queue', 'r-media-stock-photos', 'r-settings', 'i-settings-tab-team', 'i-settings-tab-webhooks', 'i-settings-tab-channels', 'r-settings-comms', 'r-settings-developers', 'r-settings-storage',
        'r-settings-subscription', 'r-billing', 'r-notifications', 'r-replies', 'r-setup', 'w-setup-llm-step', 'r-auth-login', 'r-auth', 'r-share-design-parity-share-token', 'x-share-campaign', 'x-share-analytics',
        'r-user-me', 'i-account-menu', 'i-create-new-menu', 'i-notifications', 'r-no-workspace', 'r-oauth-authorize', 'x-preview-post']
mob = ['r-dashboard', 'i-cal-week', 'i-composer', 'i-add-channel', 'i-designer-bulk-create', 'r-settings', 'r-auth-login', 'r-share-design-parity-share-token', 'i-agent-chat']
light = ['r-dashboard', 'r-posts', 'r-auth-login', 'i-composer', 'i-cal-month', 'r-share-design-parity-share-token']
import glob
alld = sorted({os.path.basename(p)[:-4] for p in glob.glob(f'{ROOT}/out/patched/png/*__desktop__dark.png')} & {os.path.basename(p)[:-4] for p in glob.glob(f'{ROOT}/out/upstream/png/*__desktop__dark.png')})
keys = alld ; keys += [f'{i}__mobile__dark' for i in mob] + [f'{i}__desktop__light' for i in light]
diff_keys = {'r-dashboard__desktop__dark', 'r-settings__mobile__dark', 'i-designer-bulk-create__desktop__dark', 'i-designer-bulk-create-csv__desktop__dark', 'i-designer-bulk-create__mobile__dark', 'r-auth-login__desktop__dark', 'i-composer__desktop__dark'}
os.makedirs(f'{DEST}/screenshots', exist_ok=True); os.makedirs(f'{DEST}/diff-overlays', exist_ok=True)
tot = 0
for k in keys:
    for tree in ('upstream', 'patched'):
        src = f'{ROOT}/out/{tree}/png/{k}.png'
        if not os.path.exists(src): print('missing', src); continue
        out = f'{DEST}/screenshots/{k}__{tree}.webp'
        Image.open(src).convert('RGB').save(out, 'WEBP', quality=Q, method=6); tot += os.path.getsize(out)
    if k in diff_keys:
        a = Image.open(f'{ROOT}/out/upstream/png/{k}.png').convert('RGB'); b = Image.open(f'{ROOT}/out/patched/png/{k}.png').convert('RGB')
        h = min(a.size[1], b.size[1]); w = min(a.size[0], b.size[0])
        A = np.asarray(a)[:h, :w].astype(int); B = np.asarray(b)[:h, :w].astype(int)
        m = np.abs(A - B).max(axis=2) > 12
        o = (B * 0.35).astype(np.uint8); o[m] = [255, 40, 40]
        out = f'{DEST}/diff-overlays/{k}.webp'; Image.fromarray(o).save(out, 'WEBP', quality=Q); tot += os.path.getsize(out)
# SSO-mode login (patched with SMARTVIDEO_SSO=1)
for k in ['r-auth-login__desktop__dark', 'r-auth-login__mobile__dark']:
    src = f'{ROOT}/out/patched-sso/png/{k}.png'
    out = f'{DEST}/screenshots/{k}__patched-sso-mode.webp'; Image.open(src).convert('RGB').save(out, 'WEBP', quality=Q, method=6); tot += os.path.getsize(out)
print(len(keys), 'states', round(tot / 1e6, 2), 'MB')
