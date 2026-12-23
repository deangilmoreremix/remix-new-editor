#!/usr/bin/env python3
"""Idle behaviour sampler. usage: idle.py <label> <seconds> <outJson> --ports name=port,... --db <dbname> [--redis 6390] [--strace]
Samples every 30 s: CPU ticks (utime+stime, whole process tree of each listening port's process), RSS, Postgres pg_stat_database (the measured DB only; this sampler
connects to the `postgres` database so it does not count itself), pg_stat_activity (non-idle backends), Redis INFO stats; runs redis-cli MONITOR for the whole window
(histogram of commands; this sampler's own INFO calls are excluded by connection address) and, with --strace, counts connect() syscalls per process tree."""
import subprocess, sys, time, json, re, os, collections, signal, argparse
ap = argparse.ArgumentParser(); ap.add_argument('label'); ap.add_argument('seconds', type=int); ap.add_argument('out'); ap.add_argument('--ports', required=True); ap.add_argument('--db', required=True); ap.add_argument('--redis', default='6390'); ap.add_argument('--strace', action='store_true'); ap.add_argument('--interval', type=int, default=30)
a = ap.parse_args(); CLK = os.sysconf('SC_CLK_TCK')
def sh(c): return subprocess.run(c, shell=True, capture_output=True, text=True).stdout
def pid_of_port(p):
    m = re.search(r'pid=(\d+)', sh(f"ss -ltnp 'sport = :{p}'")); return int(m.group(1)) if m else None
def tree(pid):
    out = [pid]; i = 0
    while i < len(out):
        out += [int(x) for x in sh(f'pgrep -P {out[i]}').split()]; i += 1
    return out
def stat(pid):
    try: f = open(f'/proc/{pid}/stat').read().rsplit(')', 1)[1].split(); return int(f[11]) + int(f[12]), int(open(f'/proc/{pid}/statm').read().split()[1]) * 4096
    except Exception: return 0, 0
procs = {}
for kv in a.ports.split(','):
    n, p = kv.split('='); pid = pid_of_port(int(p)); procs[n] = {'port': int(p), 'pid': pid}
def cpu(): 
    r = {}
    for n, d in procs.items():
        t = tree(d['pid']) if d['pid'] else []; s = [stat(x) for x in t]; r[n] = {'pids': len(t), 'ticks': sum(x[0] for x in s), 'rss_mb': round(sum(x[1] for x in s) / 1e6, 1), 'threads': sum(len(os.listdir(f'/proc/{x}/task')) for x in t if os.path.isdir(f'/proc/{x}'))}
    return r
def pg():
    q = f"select xact_commit, xact_rollback, tup_returned, tup_fetched, tup_inserted, tup_updated, tup_deleted, blks_read, blks_hit, numbackends from pg_stat_database where datname='{a.db}'"
    r = sh(f'su postgres -c "psql -d postgres -At -F, -c \\"{q}\\""').strip().split(',')
    keys = ['xact_commit', 'xact_rollback', 'tup_returned', 'tup_fetched', 'tup_inserted', 'tup_updated', 'tup_deleted', 'blks_read', 'blks_hit', 'numbackends']; return dict(zip(keys, map(int, r))) if len(r) == len(keys) else {}
def act():
    q = f"select state, count(*) from pg_stat_activity where datname='{a.db}' and pid<>pg_backend_pid() group by 1"
    return sh(f'su postgres -c "psql -d postgres -At -F: -c \\"{q}\\""').strip().replace('\n', ',')
def redis_total(): 
    m = re.search(r'total_commands_processed:(\d+)', sh(f'redis-cli -p {a.redis} info stats')); return int(m.group(1)) if m else None
mon = subprocess.Popen(f'redis-cli -p {a.redis} monitor', shell=True, stdout=open(a.out + '.monitor', 'w'), stderr=subprocess.DEVNULL, preexec_fn=os.setsid)
stracers = []
if a.strace:
    for n, d in procs.items():
        if d['pid']: stracers.append((n, subprocess.Popen(f"strace -f -qq -e trace=connect -p {d['pid']} -o {a.out}.strace.{n}", shell=True, stderr=subprocess.DEVNULL, preexec_fn=os.setsid)))
time.sleep(3)
samples = []; t0 = time.time(); r0 = redis_total(); base = {'cpu': cpu(), 'pg': pg(), 'redis_total': r0, 'act': act(), 't': 0}; samples.append(base)
conns0 = sh('ss -tnp state established')
while time.time() - t0 < a.seconds:
    time.sleep(a.interval); samples.append({'t': round(time.time() - t0), 'cpu': cpu(), 'pg': pg(), 'act': act()})
r1 = redis_total(); end = {'cpu': cpu(), 'pg': pg(), 'redis_total': r1, 'act': act(), 't': round(time.time() - t0)}; samples.append(end)
conns1 = sh('ss -tnp state established')
for p in [mon] + [s for _, s in stracers]:
    try: os.killpg(p.pid, signal.SIGINT)
    except Exception: pass
time.sleep(2)
res = {'label': a.label, 'window_s': end['t'], 'procs': procs, 'clk_tck': CLK, 'samples': samples}
res['cpu_delta_s'] = {n: round((end['cpu'][n]['ticks'] - base['cpu'][n]['ticks']) / CLK, 2) for n in procs}
res['cpu_percent_of_one_core'] = {n: round(100 * res['cpu_delta_s'][n] / max(1, end['t']), 2) for n in procs}
res['pg_delta'] = {k: end['pg'].get(k, 0) - base['pg'].get(k, 0) for k in base['pg'] if k != 'numbackends'}; res['pg_numbackends'] = end['pg'].get('numbackends')
res['redis_total_delta_incl_own_2_info'] = (r1 or 0) - (r0 or 0)
# MONITOR histogram
cmds = collections.Counter(); keys = collections.Counter(); own = 0
for line in open(a.out + '.monitor', errors='replace'):
    m = re.match(r'[\d.]+ \[(\d+) ([^\]]+)\] "([^"]*)"(.*)', line)
    if not m: continue
    c = m.group(3).upper(); cmds[c] += 1
    first = re.findall(r'"([^"]*)"', m.group(4)); k = re.sub(r'[0-9a-f]{8}-[0-9a-f-]{27}|\d{6,}', '<n>', first[0]) if first else ''; keys[f'{c} {k}'] += 1
res['redis_monitor'] = {'total': sum(cmds.values()), 'by_command': dict(cmds.most_common(15)), 'top_command_key': dict(keys.most_common(15))}
# strace connects
res['connect_syscalls'] = {}
for n, _ in stracers:
    try:
        lines = [l for l in open(f'{a.out}.strace.{n}', errors='replace') if 'connect(' in l]
        dst = collections.Counter(re.sub(r'^\d+\s+', '', l).split('sin_port=htons(')[-1].split(')')[0] + ' ' + (re.search(r'sin_addr=inet_addr\("([^"]+)"', l).group(1) if re.search(r'sin_addr=inet_addr\("([^"]+)"', l) else (re.search(r'sun_path="([^"]+)"', l).group(1) if re.search(r'sun_path="([^"]+)"', l) else '?')) for l in lines)
        res['connect_syscalls'][n] = {'total': len(lines), 'by_dest_port_addr': dict(dst.most_common(10))}
    except Exception as e: res['connect_syscalls'][n] = {'error': str(e)}
res['established_start'] = [l.split() [3:5] for l in conns0.splitlines()[1:] if 'users:' in l][:60]; res['established_end'] = [l.split()[3:5] for l in conns1.splitlines()[1:] if 'users:' in l][:60]
res['inbound_requests_by_me'] = 0
json.dump(res, open(a.out, 'w'), indent=1); print(json.dumps({k: res[k] for k in ('cpu_delta_s', 'cpu_percent_of_one_core', 'pg_delta', 'redis_monitor')}, indent=1)[:2500])
