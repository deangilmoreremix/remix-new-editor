#!/usr/bin/env bash
cd /tmp/claude-0/s/590833020237/scratchpad/t2/rig
./start.sh stop; for p in $(cat backend.pid fake.pid 2>/dev/null); do kill -9 $p 2>/dev/null; done; sleep 2; redis-cli -p 6390 ping >/dev/null 2>&1 || redis-server --port 6390 --daemonize yes --save "" --appendonly no >/dev/null; sleep 1
redis-cli -p 6390 flushall >/dev/null
su postgres -c "psql -q -c 'DROP DATABASE IF EXISTS pm_t2_run' -c 'CREATE DATABASE pm_t2_run TEMPLATE pm_patched_base'"
source env.sh; export TG_TOKENS="123456789:AAFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE00,987654321:AAFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE11,555555555:AAFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE22"
node seed.cjs && ./start.sh fake >/dev/null && ./start.sh backend
