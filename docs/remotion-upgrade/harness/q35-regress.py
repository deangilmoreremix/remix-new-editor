# slice final35: compares the new 6-frame sweep (tplfix-compare lines "id  f:x% ...", several shard files) with an older sweep on the frames both have.
# usage: q35-regress.py <old.txt> <new1.txt> [new2.txt ...]
import re, sys
def parse(files):
    d = {}
    for f in files:
        for line in open(f):
            m = re.match(r'^(\S+)\s+((?:\d+:[\d.]+%\s*)+)$', line.rstrip())
            if not m: continue
            d[m.group(1)] = {int(a): float(b) for a, b in re.findall(r'(\d+):([\d.]+)%', m.group(2))}
    return d
old = parse([sys.argv[1]]); new = parse(sys.argv[2:])
worse, better, above, cmp_n = [], [], [], 0
worst_new = (0, '', 0)
for i, fr in new.items():
    for f, v in fr.items():
        if v > worst_new[0]: worst_new = (v, i, f)
        if v >= 1.0: above.append((i, f, v))
    if i in old:
        for f, v in fr.items():
            if f in old[i]:
                cmp_n += 1
                dlt = round(v - old[i][f], 2)
                if dlt > 0.05: worse.append((i, f, old[i][f], v))
                if dlt < -0.05: better.append((i, f, old[i][f], v))
print(f'designs new {len(new)}, old {len(old)}, frames compared {cmp_n}')
print(f'worst new: {worst_new[1]} f{worst_new[2]} {worst_new[0]}%')
print(f'frames >= 1.0 (new): {len(above)}', above)
print(f'worse by > 0.05: {len(worse)}'); [print('  W', w) for w in sorted(worse, key=lambda x: x[2] - x[3])]
print(f'better by > 0.05: {len(better)}')
for b in sorted(better, key=lambda x: x[3] - x[2])[:12]: print('  B', b)
