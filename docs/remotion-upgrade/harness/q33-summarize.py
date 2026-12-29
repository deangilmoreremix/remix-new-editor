# slice final33: markdown table (worst frame % before -> after) from q33-runall output. usage: q33-summarize.py <file>
import re, sys, collections
rows = collections.OrderedDict()
for line in open(sys.argv[1]):
    m = re.match(r'(\S+) (\S+) ov=(\S+) (.*?)WORST f(\d+) ([\d.]+)% fallbacks=(\[.*?\]) \|', line)
    if not m: continue
    vid, asp, ov, flags, f, w, fb = m.groups()
    kind = 'before' if 'norich' in flags else 'after'
    fr = dict(re.findall(r'(\d+):([\d.]+)(?= |$)', line.split(' | ')[1]))
    rows.setdefault((vid, asp), {})[kind] = (int(f), float(w), len(eval(fb)), fr)
ratios = ['16:9', '9:16', '1:1', '4:5', '4:3', '21:9']
vids = list(dict.fromkeys(v for v, _ in rows))
print('| variant | ' + ' | '.join(ratios) + ' |'); print('|---|' + '---|' * len(ratios))
for v in vids:
    cells = []
    for a in ratios:
        r = rows.get((v, a), {})
        b, af = r.get('before'), r.get('after')
        cells.append(f"{b[1]:.2f} -> {af[1]:.2f} (f{af[0]})" if b and af else '-')
    print(f'| {v.replace("q33-masonry-", "")} | ' + ' | '.join(cells) + ' |')
fb = sum(r['after'][2] for r in rows.values() if 'after' in r); fbb = sum(r['before'][2] for r in rows.values() if 'before' in r)
print(f'\nfallback reports: before {fbb}, after {fb}')
