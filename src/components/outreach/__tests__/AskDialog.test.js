// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { askConfirm } from '../AskDialog.js';

const $ = (s) => document.querySelector(s);
const opts = { title: 'Download the speech model?', message: 'Captions are made on this computer.', details: ['Size: about 40 MB', 'From: huggingface.co'], confirmLabel: 'Download', cancelLabel: 'Not now' };

describe('the studio\'s own yes/no question', () => {
  beforeEach(() => { document.body.innerHTML = '<button id="opener">Make captions</button>'; });

  it('is a real dialog with a title, the message and the details', () => {
    askConfirm(opts);
    const box = $('[data-outreach-ask] [role="dialog"]');
    expect(box).not.toBeNull();
    expect(box.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(box.getAttribute('aria-labelledby')).textContent).toBe('Download the speech model?');
    expect(document.getElementById(box.getAttribute('aria-describedby')).textContent).toBe('Captions are made on this computer.');
    expect(box.textContent).toContain('Size: about 40 MB');
    expect(box.textContent).toContain('From: huggingface.co');
    expect($('[data-ask-yes]').textContent).toBe('Download');
    expect($('[data-ask-no]').textContent).toBe('Not now');
  });

  it('answers true for the confirm button, and removes itself', async () => {
    const p = askConfirm(opts);
    $('[data-ask-yes]').click();
    expect(await p).toBe(true);
    expect($('[data-outreach-ask]')).toBeNull();
  });

  it('answers false for the other button, Escape and a click outside', async () => {
    let p = askConfirm(opts); $('[data-ask-no]').click(); expect(await p).toBe(false);
    p = askConfirm(opts); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); expect(await p).toBe(false);
    p = askConfirm(opts); $('[data-outreach-ask]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); expect(await p).toBe(false);
    expect($('[data-outreach-ask]')).toBeNull();
  });

  it('does not close when the dialog itself is clicked', async () => {
    const p = askConfirm(opts);
    $('[role="dialog"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect($('[data-outreach-ask]')).not.toBeNull();
    $('[data-ask-no]').click(); await p;
  });

  it('starts on the confirm button, keeps Tab inside, and gives focus back', async () => {
    const opener = document.getElementById('opener'); opener.focus();
    const p = askConfirm(opts);
    expect(document.activeElement).toBe($('[data-ask-yes]'));
    // Tab from the last control wraps to the first, never out of the dialog.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect($('[role="dialog"]').contains(document.activeElement)).toBe(true);
    $('[data-ask-no]').click(); await p;
    expect(document.activeElement).toBe(opener);
  });

  it('answers once, even if clicked twice', async () => {
    const p = askConfirm(opts);
    const yes = $('[data-ask-yes]'); const no = $('[data-ask-no]'); // held, because the first click removes the dialog
    yes.click(); no.click();
    expect(await p).toBe(true);
  });

  it('says no when there is nowhere to ask', async () => {
    expect(await askConfirm({ ...opts, doc: null })).toBe(false);
  });

  it('shows no details list when there are none', () => {
    askConfirm({ title: 'T', message: 'M' });
    expect($('[role="dialog"] ul')).toBeNull();
    expect($('[data-ask-yes]').textContent).toBe('Continue');
  });
});
