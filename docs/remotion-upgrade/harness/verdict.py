import json, sys
rows = json.load(open(sys.argv[1])); bad = 0
print('aspect kind y | off-frame before -> after | export footprint inside 2% margin | ink inside Step4 text rect (+/-0.12 fs) | Step4 rect vs layout box (px)')
for r in rows:
    c = r['case']; W, H = r['frame']; mx, my = r['safeMarginPx']
    ex = r['afterExport']; f = ex.get('footprint'); ink = ex.get('ink'); dom = r['afterDom']; bx = r['boxAfter']
    ob = any(i['code'] == 'off-frame' for i in r['issuesBefore']); oa = any(i['code'] == 'off-frame' for i in r['issuesAfter'])
    inside_fp = bool(f and f['l'] >= mx - 1 and f['t'] >= my - 1 and f['r'] <= W - mx + 1 and f['b'] <= H - my + 1)
    # footprint includes the soft shadow; the ink or the pill is what the customer sees: use ink when there is one, else footprint
    box = ink or f
    inside = bool(box and box['l'] >= mx - 1 and box['t'] >= my - 1 and box['r'] <= W - mx + 1 and box['b'] <= H - my + 1)
    tol = 0.12 * dom['fs'] if dom else 0
    in_dom = bool(ink and dom and ink['l'] >= dom['l'] - tol and ink['r'] <= dom['r'] + tol and ink['t'] >= dom['t'] - 0.3 * dom['fs'] and ink['b'] <= dom['b'] + tol)
    dd = (round(dom['t'] - bx['top'], 1), round(dom['b'] - bx['bottom'], 1)) if dom else None
    ok = ob and not oa and inside
    bad += 0 if ok else 1
    print(f"{c['aspect']:5} {c['kind']:12} {c['y']:.2f} | {ob}->{oa} | {inside} fp={'-' if not f else (f['t'], f['b'])} | {in_dom if ink else 'n/a (no white ink)'} | dom-box top/bottom {dd} | {'OK' if ok else 'CHECK'}")
print('rows needing a look:', bad, 'of', len(rows))
