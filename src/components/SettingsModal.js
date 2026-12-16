import { listMcpKeys, createMcpKey, revokeMcpKey, rotateMcpKey, listMcpAudit, mcpInstallSnippets } from '../lib/mcpAccess.js';
import { apiKeyManager } from '../lib/apiKeyManager.js';
import { videoDb } from '../lib/videoDb.js';
import { showToast } from '../lib/loading.js';

/**
 * Build a self-contained settings form for a single provider.
 * Each provider gets its own <form> so the Muapi, OpenAI and VideoDB keys are
 * configured and saved completely independently. Every form also exposes a
 * "Grab API Key" link that opens the provider's key dashboard in a new tab.
 *
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.description
 * @param {string} opts.grabUrl   - URL the "Grab API Key" link points to
 * @param {() => string|null} opts.getKey
 * @param {(k: string, persist?: boolean) => Promise<void>} opts.setKey
 * @param {() => void} opts.clearKey
 * @param {string} opts.placeholder
 * @param {(key: string) => Promise<{ ok: boolean, message: string }>} [opts.testConnection]
 *        Optional. Pings the provider with the given key to prove it is valid
 *        before the user relies on it. Throws or returns { ok:false } on failure.
 */
/**
 * Validate a provider API key's *format* before saving/testing.
 * Catches the mistakes we hit in real testing:
 *   - stray whitespace
 *   - a key accidentally pasted twice (same token concatenated)
 *   - obviously too short
 * Returns null when valid (or empty, which is allowed to clear the key),
 * or a user-facing error string.
 *
 * @param {string} raw   the raw input value
 * @param {string} label provider title, used in the message
 */
export function validateApiKeyFormat(raw, label = 'API key') {
    const value = (raw || '').trim();
    if (!value) return null; // empty is allowed (clears the key)
    if (/\s/.test(value)) {
        return `${label} contains spaces — copy the key without any extra characters.`;
    }
    // Detect an accidentally duplicated key (same token concatenated twice).
    const half = Math.floor(value.length / 2);
    if (value.length > 20 && value.slice(0, half) === value.slice(value.length - half)) {
        return `${label} looks duplicated — it appears to be pasted twice. Paste it once.`;
    }
    if (value.length < 10) {
        return `${label} appears too short. Please check it and try again.`;
    }
    return null;
}

function buildProviderForm({ title, description, grabUrl, getKey, setKey, clearKey, placeholder, testConnection }) {
    const form = document.createElement('form');
    form.className = 'w-full bg-black/30 border border-white/5 rounded-xl p-4 mb-3';
    form.autocomplete = 'off';

    const heading = document.createElement('h3');
    heading.textContent = title;
    heading.className = 'text-sm font-black text-white mb-1';

    const desc = document.createElement('p');
    desc.textContent = description;
    desc.className = 'text-[11px] text-muted mb-3';

    const input = document.createElement('input');
    input.type = 'password';
    input.name = title.toLowerCase().replace(/\s+/g, '_') + '_key';
    input.className = 'w-full mb-2 bg-black/40 border border-white/5 rounded-xl px-4 py-3 text-white placeholder:text-muted focus:outline-none focus:border-primary/50 transition-colors shadow-inner';
    input.value = getKey() || '';
    input.placeholder = placeholder;

    const grabLink = document.createElement('a');
    grabLink.href = grabUrl;
    grabLink.target = '_blank';
    grabLink.rel = 'noopener noreferrer';
    grabLink.textContent = 'Grab API Key';
    grabLink.className = 'inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:text-primary/80 hover:underline transition-colors mb-3';

    const status = document.createElement('p');
    status.className = 'text-[11px] text-muted mb-3';

    const btnRow = document.createElement('div');
    btnRow.className = 'flex items-center gap-2';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'submit';
    saveBtn.textContent = 'Save ' + title;
    saveBtn.className = 'px-4 py-2 rounded-xl btn-secondary-modern font-black text-xs hover:shadow-glow hover:scale-[1.02] active:scale-[0.98] transition-all';

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.textContent = 'Clear';
    clearBtn.className = 'px-3 py-2 rounded-xl text-xs font-bold text-white/50 hover:text-white hover:bg-white/5 transition-all';

    const testBtn = document.createElement('button');
    testBtn.type = 'button';
    testBtn.textContent = 'Test';
    testBtn.className = 'px-3 py-2 rounded-xl text-xs font-bold text-white/70 border border-white/10 hover:text-white hover:bg-white/5 transition-all';

    const refreshStatus = () => {
        const key = getKey();
        status.textContent = key ? `${title} is configured.` : `No ${title} configured.`;
        status.className = 'text-[11px] text-muted mb-3';
    };

    const setStatus = (text, kind = 'muted') => {
        status.textContent = text;
        status.className = `text-[11px] mb-3 ${kind === 'error' ? 'text-rose-400' : kind === 'ok' ? 'text-emerald-400' : 'text-muted'}`;
    };

    /**
     * Catch the exact mistakes we hit in testing: a key pasted twice
     * (duplicated token), stray whitespace, or an obviously wrong shape.
     * Returns null when valid, or a user-facing error string.
     */
    const validateKeyFormat = (raw) => validateApiKeyFormat(raw, title);

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const value = input.value.trim();
        const fmtErr = validateKeyFormat(value);
        if (fmtErr) {
            setStatus(fmtErr, 'error');
            return;
        }
        try {
            if (value) {
                await setKey(value, true);
            } else {
                clearKey();
            }
            refreshStatus();
            saveBtn.textContent = 'Saved ✓';
            setTimeout(() => { saveBtn.textContent = 'Save ' + title; }, 1500);
        } catch (err) {
            showToast('Failed to save ' + title + ': ' + err.message, 'error');
        }
    });

    clearBtn.addEventListener('click', () => {
        input.value = '';
        clearKey();
        refreshStatus();
    });

    if (testConnection) {
        testBtn.addEventListener('click', async () => {
            const value = input.value.trim();
            const fmtErr = validateKeyFormat(value);
            if (fmtErr) {
                setStatus(fmtErr, 'error');
                return;
            }
            if (!value) {
                setStatus(`Enter a ${title} first, then Test.`, 'error');
                return;
            }
            const original = testBtn.textContent;
            testBtn.disabled = true;
            testBtn.textContent = 'Testing…';
            setStatus(`Testing ${title} connection…`);
            try {
                const result = await testConnection(value);
                if (result && result.ok) {
                    setStatus(result.message || `${title} connected ✓`, 'ok');
                } else {
                    setStatus(result?.message || `${title} connection failed.`, 'error');
                }
            } catch (err) {
                setStatus(`${title} test failed: ${err.message}`, 'error');
            } finally {
                testBtn.disabled = false;
                testBtn.textContent = original;
            }
        });
    }

    btnRow.appendChild(saveBtn);
    btnRow.appendChild(clearBtn);
    if (testConnection) btnRow.appendChild(testBtn);

    form.appendChild(heading);
    form.appendChild(desc);
    form.appendChild(grabLink);
    form.appendChild(input);
    form.appendChild(status);
    form.appendChild(btnRow);

    refreshStatus();
    return form;
}

/**
 * Provider API key popup. Shown once when the user lands in the app so they
 * can wire up the providers they want to use before creating content.
 *
 * @param {(typeof import('../lib/apiKeyManager.js').apiKeyManager)['hasAnyKey'] extends () => boolean ? (() => void) | undefined : never} onClose
 */
/** "MCP access": create, copy-once and revoke the keys that let Claude/Cursor use SmartVid as a tool. */
function buildMcpAccessSection() {
    const wrap = document.createElement('div');
    wrap.className = 'mb-4 p-4 rounded-xl bg-white/[0.03] border border-white/10';
    wrap.setAttribute('data-testid', 'mcp-access');
    wrap.innerHTML = '<h3 class="text-sm font-bold text-white mb-1">MCP access</h3><p class="text-[11px] text-muted mb-3">Use SmartVid from Claude, Cursor and other MCP apps. Create a key, then paste it into your MCP client. It uses the API keys you saved above.</p>';
    const status = document.createElement('p');
    status.className = 'text-[11px] text-muted mb-2';
    const list = document.createElement('div');
    list.className = 'space-y-1.5 mb-3';
    const reveal = document.createElement('div');
    const createBtn = document.createElement('button');
    createBtn.textContent = 'Create MCP key';
    createBtn.className = 'px-3 py-2 rounded-lg text-xs font-bold btn-secondary-modern';

    const say = (msg, bad = false) => { status.textContent = msg; status.className = `text-[11px] mb-2 ${bad ? 'text-red-400' : 'text-muted'}`; };
    const row = (k) => {
        const r = document.createElement('div');
        r.className = 'flex items-center justify-between gap-2 text-[12px] text-white/80';
        const label = document.createElement('span');
        label.textContent = `${k.label} · ${k.prefix}${k.last_used_at ? ' · last used ' + new Date(k.last_used_at).toLocaleString() : ' · never used'}${k.expires_at ? ' · expires ' + new Date(k.expires_at).toLocaleDateString() : ''}`;
        const rotate = document.createElement('button');
        rotate.textContent = 'Rotate';
        rotate.className = 'text-[11px] text-sky-300 hover:text-sky-200';
        rotate.onclick = async () => {
            rotate.disabled = true;
            try { const made = await rotateMcpKey(k.id); showKey(made); await refresh(); say('Key replaced. The old key no longer works.'); } catch (e) { say(e.message, true); rotate.disabled = false; }
        };
        const revoke = document.createElement('button');
        revoke.textContent = 'Revoke';
        revoke.className = 'text-[11px] text-red-400 hover:text-red-300';
        revoke.onclick = async () => {
            revoke.disabled = true;
            try { await revokeMcpKey(k.id); await refresh(); say('Key revoked.'); } catch (e) { say(e.message, true); revoke.disabled = false; }
        };
        const actions = document.createElement('span');
        actions.className = 'flex gap-3 shrink-0';
        actions.append(rotate, revoke);
        r.append(label, actions);
        return r;
    };
    async function refresh() {
        const keys = await listMcpKeys();
        list.replaceChildren(...keys.map(row));
        if (!keys.length) list.textContent = 'No MCP keys yet.';
    }
    function showKey(made) {
        const snip = mcpInstallSnippets(made.key);
        reveal.innerHTML = '';
        const warn = document.createElement('p');
        warn.className = 'text-[11px] text-amber-300 mb-1';
        warn.textContent = 'Copy this now. It is shown once.';
        const code = document.createElement('textarea');
        code.readOnly = true;
        code.rows = 8;
        code.value = `${made.key}\n\n# Claude Code (hosted, nothing to install)\n${snip.http}\n\n# Claude Code (local)\n${snip.claudeCode}\n\n# Claude Desktop / Cursor\n${snip.json}`;
        code.className = 'w-full text-[11px] font-mono bg-black/40 border border-white/10 rounded-lg p-2 text-white/80';
        reveal.append(warn, code);
    }
    createBtn.onclick = async () => {
        createBtn.disabled = true;
        say('Creating…');
        try {
            showKey(await createMcpKey('MCP key'));
            say('Key created.');
            await refresh();
        } catch (e) { say(e.message, true); } finally { createBtn.disabled = false; }
    };
    // What the keys did lately: tool, kind of action, outcome and time. Never arguments or content.
    const auditBtn = document.createElement('button');
    auditBtn.textContent = 'Show recent activity';
    auditBtn.className = 'ml-2 px-3 py-2 rounded-lg text-xs font-bold btn-secondary-modern';
    const audit = document.createElement('div');
    audit.className = 'mt-3 space-y-0.5 text-[11px] text-white/70 font-mono';
    auditBtn.onclick = async () => {
        auditBtn.disabled = true;
        try {
            const events = await listMcpAudit();
            audit.replaceChildren(...(events.length ? events : [{ tool: 'No activity yet.' }]).map((e) => {
                const line = document.createElement('div');
                line.textContent = e.at ? `${new Date(e.at).toLocaleString()} · ${e.tool} · ${e.risk} · ${e.ok ? 'ok' : 'failed'}` : e.tool;
                return line;
            }));
        } catch (e) { say(e.message, true); } finally { auditBtn.disabled = false; }
    };
    wrap.append(status, list, reveal, createBtn, auditBtn, audit);
    refresh().catch(() => { list.textContent = ''; say('Sign in to manage MCP access.'); });
    return wrap;
}

export function SettingsModal(onClose) {
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm px-6';
    overlay.dataset.apiKeysModal = '';

    const removeModal = () => {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        if (onClose) onClose();
    };

    const modal = document.createElement('div');
    modal.className = 'relative w-full max-w-sm bg-panel-bg border border-white/10 rounded-2xl p-5 shadow-3xl animate-fade-in-up max-h-[90vh] overflow-y-auto';

    // Top-right close (X) button
    const closeX = document.createElement('button');
    closeX.setAttribute('aria-label', 'Close');
    closeX.innerHTML = '&times;';
    closeX.className = 'absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-lg text-white/50 hover:text-white hover:bg-white/10 text-2xl leading-none transition-all';
    closeX.onclick = removeModal;

    const title = document.createElement('h2');
    title.textContent = 'Welcome — set up your API keys';
    title.className = 'text-lg font-black text-white mb-1 pr-8';

    const subtitle = document.createElement('p');
    subtitle.textContent = 'Add your provider API keys to create content. Each key is stored separately on this device. You can change these anytime from Settings.';
    subtitle.className = 'text-[12px] text-muted mb-4';

    const muapiForm = buildProviderForm({
        title: 'Muapi API Key',
        description: 'Used for video generation and Muapi-powered effects.',
        grabUrl: 'https://muapi.ai/access-keys',
        getKey: () => apiKeyManager.getMuapiKey(),
        setKey: (k, p) => apiKeyManager.setMuapiKey(k, p),
        clearKey: () => apiKeyManager.clearMuapiKey(),
        placeholder: 'sk-... (Muapi key)',
        // Muapi is server-proxied, so we can't ping it from the browser. We
        // verify the key is accepted by the manager (format + persistence).
        testConnection: async (key) => {
            await apiKeyManager.setMuapiKey(key, false);
            const stored = apiKeyManager.getMuapiKey();
            return {
                ok: !!stored && stored === key,
                message: stored ? 'Muapi key saved and ready (validated on first API call).' : 'Muapi key could not be stored.',
            };
        },
    });

    const openaiForm = buildProviderForm({
        title: 'OpenAI API Key',
        description: 'Used for image and text generation via OpenAI models.',
        grabUrl: 'https://platform.openai.com/login',
        getKey: () => apiKeyManager.getOpenAIKey(),
        setKey: (k, p) => apiKeyManager.setOpenAIKey(k, p),
        clearKey: () => apiKeyManager.clearOpenAIKey(),
        placeholder: 'sk-... (OpenAI key)',
        testConnection: async (key) => {
            await apiKeyManager.setOpenAIKey(key, false);
            const stored = apiKeyManager.getOpenAIKey();
            return {
                ok: !!stored && stored === key,
                message: stored ? 'OpenAI key saved and ready (validated on first API call).' : 'OpenAI key could not be stored.',
            };
        },
    });

    const videodbForm = buildProviderForm({
        title: 'VideoDB API Key',
        description: 'Used by the Timeline Editor, Video Agent, Render and Director for video indexing, search and retrieval via VideoDB.',
        grabUrl: 'https://console.videodb.io/auth?utm_source=docs_videodb_io&utm_medium=docs_link&utm_campaign=console_auth&utm_content=docs:/pages/getting-started/quickstart&id=docs:/pages/getting-started/quickstart&referrer=https://docs.videodb.io/pages/getting-started/quickstart',
        getKey: () => apiKeyManager.getVideoDBKey(),
        setKey: (k, p) => apiKeyManager.setVideoDBKey(k, p),
        clearKey: () => apiKeyManager.clearVideoDBKey(),
        placeholder: 'VideoDB access token',
        // Real, live authentication check against the VideoDB API.
        testConnection: async (key) => {
            const res = await fetch('https://api.videodb.io/collection/default', {
                method: 'GET',
                headers: { 'x-access-token': key, 'Content-Type': 'application/json' },
            });
            if (res.ok) {
                const json = await res.json().catch(() => ({}));
                const name = json?.data?.name;
                return { ok: true, message: `Connected ✓${name ? ' — ' + name : ''}` };
            }
            let msg = `Connection failed (${res.status}).`;
            try {
                const body = await res.json();
                if (body?.message) msg = body.message;
            } catch { /* ignore */ }
            return { ok: false, message: msg };
        },
    });

    const closeRow = document.createElement('div');
    closeRow.className = 'mt-2 flex items-center justify-between gap-3';

    const skipBtn = document.createElement('button');
    skipBtn.textContent = 'Skip for now';
    skipBtn.className = 'px-4 py-2.5 rounded-xl text-sm font-bold text-white/60 hover:text-white hover:bg-white/5 transition-all';
    skipBtn.onclick = removeModal;

    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Done';
    closeBtn.className = 'px-6 py-2.5 rounded-xl text-sm font-bold btn-secondary-modern hover:shadow-glow hover:scale-[1.02] active:scale-[0.98] transition-all';
    closeBtn.onclick = removeModal;

    closeRow.appendChild(skipBtn);
    closeRow.appendChild(closeBtn);

    modal.appendChild(title);
    modal.appendChild(subtitle);
    modal.appendChild(muapiForm);
    modal.appendChild(openaiForm);
    modal.appendChild(videodbForm);
    modal.appendChild(buildMcpAccessSection());

    // Restart the app-wide onboarding (answers are kept as defaults). It is a full page, so this reloads into it.
    const redoBtn = document.createElement('button');
    redoBtn.type = 'button';
    redoBtn.textContent = 'Redo onboarding';
    redoBtn.setAttribute('data-redo-onboarding', '');
    redoBtn.className = 'self-start text-xs font-semibold text-white/45 hover:text-white underline-offset-2 hover:underline';
    redoBtn.onclick = () => {
        removeModal();
        window.location.assign(`${window.location.pathname}?redo=1#/onboarding`); // the query changes, so this loads the page afresh
    };
    modal.appendChild(redoBtn);

    // Edit the studios picked in the onboarding ("Your studios" on the Apps page and in the side menu).
    const studiosBox = document.createElement('details');
    studiosBox.setAttribute('data-edit-studios', '');
    studiosBox.className = 'text-xs text-white/60';
    const studiosSummary = document.createElement('summary');
    studiosSummary.textContent = 'Edit your studios';
    studiosSummary.className = 'cursor-pointer font-semibold text-white/45 hover:text-white';
    studiosBox.appendChild(studiosSummary);
    studiosBox.addEventListener('toggle', async () => {
        if (!studiosBox.open || studiosBox.dataset.ready) return;
        studiosBox.dataset.ready = '1';
        try {
            const [{ buildToolGroups }, { currentUserId }, store] = await Promise.all([
                import('../lib/onboarding/toolCatalog.js'), import('../lib/onboarding/yourStudios.js'), import('../lib/onboarding/store.js'),
            ]);
            const uid = currentUserId();
            const mine = new Set(store.getFavorites(uid));
            const list = document.createElement('div');
            list.className = 'mt-2 max-h-48 overflow-y-auto pr-1 flex flex-col gap-2';
            buildToolGroups().forEach((g) => {
                const head = document.createElement('div');
                head.className = 'text-[10px] font-black uppercase tracking-wider text-white/30';
                head.textContent = g.title;
                list.appendChild(head);
                g.items.forEach((t) => {
                    const row = document.createElement('label');
                    row.className = 'flex items-center gap-2 cursor-pointer';
                    const box = document.createElement('input');
                    box.type = 'checkbox';
                    box.checked = mine.has(t.id);
                    box.setAttribute('data-edit-studio', t.id);
                    box.addEventListener('change', () => {
                        const now = store.getFavorites(uid);
                        store.setFavorites(uid, box.checked ? [...now.filter((x) => x !== t.id), t.id] : now.filter((x) => x !== t.id));
                    });
                    const name = document.createElement('span');
                    name.textContent = t.name;
                    row.append(box, name);
                    list.appendChild(row);
                });
            });
            studiosBox.appendChild(list);
        } catch { studiosBox.appendChild(Object.assign(document.createElement('p'), { textContent: 'Could not load your studios.' })); }
    });
    modal.appendChild(studiosBox);

    // Guided tours: replay the app tour, show every tour again, or turn tours off / on.
    const toursRow = document.createElement('div');
    toursRow.className = 'flex flex-wrap items-center gap-x-4 gap-y-1';
    const tourLink = (label, attr, onClick) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.setAttribute(attr, '');
        b.className = 'text-xs font-semibold text-white/45 hover:text-white underline-offset-2 hover:underline';
        b.onclick = onClick;
        return b;
    };
    const tourUser = () => window.Clerk?.user?.id || '';
    toursRow.appendChild(tourLink('Replay app tour', 'data-replay-app-tour', () => {
        removeModal();
        window.dispatchEvent(new CustomEvent('tour:replay-shell'));
    }));
    toursRow.appendChild(tourLink('Reset all tours', 'data-reset-tours', async () => {
        const { resetTours } = await import('../lib/tours/tourState.js');
        await resetTours(tourUser());
        window.dispatchEvent(new CustomEvent('tour:state-changed'));
        showToast('Tours reset. Each studio will show its tour again.', 'success', 3000);
    }));
    toursRow.appendChild(tourLink('Turn guided tours off or on', 'data-toggle-tours', async () => {
        const t = await import('../lib/tours/tourState.js');
        const off = t.toursDisabled(t.loadLocalTours(tourUser()));
        await t.setToursDisabled(tourUser(), !off);
        window.dispatchEvent(new CustomEvent('tour:state-changed'));
        showToast(off ? 'Guided tours are on.' : 'Guided tours are off.', 'success', 3000);
    }));
    modal.appendChild(toursRow);
    modal.appendChild(closeRow);
    modal.appendChild(closeX);

    overlay.appendChild(modal);

    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) removeModal();
    });

    return overlay;
}
