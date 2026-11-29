// tests/e2e/personalization-tour/overlay.js
//
// A small on-screen guide for the personalization tour: a caption pill, a glowing focus ring and a click
// ripple, in the same acid-green style as the studio guide videos (tests/e2e/guide-videos.spec.js). It is
// injected into the page, so it appears in Playwright's recorded video. It is deliberately self-contained
// because that spec does not export its helpers and must stay untouched.

export async function installOverlay(page) {
  await page.evaluate(() => {
    document.getElementById('__pztour')?.remove();
    const root = document.createElement('div');
    root.id = '__pztour';
    root.innerHTML = `<style>
      #__pztour{position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif}
      #__pztour .ring{position:absolute;border:3px solid #d9ff00;border-radius:12px;opacity:0;box-shadow:0 0 22px rgba(217,255,0,.7);transition:opacity .35s,left .5s,top .5s,width .5s,height .5s}
      #__pztour .ripple{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:3px solid #d9ff00;opacity:0}
      #__pztour .ripple.go{animation:__pzrip .7s ease-out}
      @keyframes __pzrip{0%{opacity:.95;transform:scale(.4)}100%{opacity:0;transform:scale(3.2)}}
      #__pztour .cap{position:absolute;left:50%;bottom:34px;max-width:1240px;padding:16px 30px;border-radius:16px;background:rgba(10,10,12,.92);color:#fff;font-size:28px;font-weight:500;line-height:1.38;text-align:center;border:1px solid rgba(217,255,0,.45);box-shadow:0 10px 40px rgba(0,0,0,.5);opacity:0;transform:translate(-50%,10px);transition:opacity .4s,transform .4s}
      #__pztour .cap.on{opacity:1;transform:translate(-50%,0)}
      #__pztour .tag{position:absolute;left:28px;top:22px;padding:8px 16px;border-radius:999px;background:#d9ff00;color:#0a0a0c;font-size:19px;font-weight:700;opacity:0;transition:opacity .4s}
      #__pztour .tag.on{opacity:1}
    </style><div class="ring"></div><div class="ripple"></div><div class="tag"></div><div class="cap"></div>`;
    document.body.appendChild(root);
  });
}

/** Show (or clear with '') the bottom caption and the top-left chapter tag. */
export async function say(page, caption, tag) {
  await page.evaluate(({ caption, tag }) => {
    const root = document.getElementById('__pztour');
    if (!root) return;
    const cap = root.querySelector('.cap');
    cap.textContent = caption || '';
    cap.classList.toggle('on', !!caption);
    if (tag !== undefined) {
      const t = root.querySelector('.tag');
      t.textContent = tag || '';
      t.classList.toggle('on', !!tag);
    }
  }, { caption, tag });
}

/** Ring a locator and drop a click ripple on it. Never throws: a missing element just skips the effect. */
export async function spotlight(page, locator, { ripple = false } = {}) {
  const box = await locator.first().boundingBox({ timeout: 4000 }).catch(() => null);
  await page.evaluate(({ box, ripple }) => {
    const root = document.getElementById('__pztour');
    if (!root) return;
    const ring = root.querySelector('.ring');
    if (!box) { ring.style.opacity = 0; return; }
    Object.assign(ring.style, { left: `${box.x - 6}px`, top: `${box.y - 6}px`, width: `${box.width + 12}px`, height: `${box.height + 12}px`, opacity: 1 });
    if (ripple) {
      const r = root.querySelector('.ripple');
      r.style.left = `${box.x + box.width / 2}px`; r.style.top = `${box.y + box.height / 2}px`;
      r.classList.remove('go'); void r.offsetWidth; r.classList.add('go');
    }
  }, { box, ripple });
}

export const clearRing = (page) => page.evaluate(() => { const r = document.querySelector('#__pztour .ring'); if (r) r.style.opacity = 0; }).catch(() => {});
