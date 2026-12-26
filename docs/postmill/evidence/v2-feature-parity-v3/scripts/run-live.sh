#!/bin/bash
# usage: run-live.sh <upstream|patched> <label> [ENV=VAL ...]   Fresh DB copy from the seeded template, starts that backend, MCP probe + HTTP probe of the union route list, row counts, stops it.
# PARITY_ROOT defaults to the scratch rig; the scripts dir is this file's dir.
R=${PARITY_ROOT:-/tmp/claude-0/s/590833020237/scratchpad/p3}; S=/home/user/OpenHiggsBolt/docs/postmill/evidence/feature-parity-v2/scripts; T=$1; L=$2; shift 2
export PATH=/opt/node24/bin:$PATH
case $T in upstream) DBN=pm_upstream; REDISDB=1; SCH=public; PORT=3100;; patched) DBN=pm_patched; REDISDB=0; SCH=postmill; PORT=3400;; esac
su postgres -c "psql -q -c 'DROP DATABASE IF EXISTS ${DBN}_run' -c 'CREATE DATABASE ${DBN}_run TEMPLATE ${DBN}_base'" || exit 1
redis-cli -p 6390 -n $REDISDB flushdb >/dev/null
[ "${MEDIA_MCP:-}" = 1 ] && su postgres -c "psql -q -d ${DBN}_run -c \"insert into $SCH.\\\"AISystemSettings\\\"(id, \\\"mcpSettings\\\", \\\"updatedAt\\\") values ('singleton', '{\\\"enabled\\\":true,\\\"mediaEnabled\\\":true}', now())\""
/tmp/claude-0/s/590833020237/scratchpad/p3/run/be.sh start $T ${DBN}_run "$@" || exit 1
export PM_BASE=http://127.0.0.1:$PORT
cd $S; node mcp-probe.cjs $L $R/out || echo mcp-probe-failed
if [ "${MCP_WRITE:-}" = 1 ]; then node mcp-write-probe.cjs $L $R/out ${DBN}_run $SCH; elif [ "${MEDIA_MCP:-}" = 1 ]; then node media-mcp-probe.cjs $L $R/out; else node probe.cjs $R/$T $R/out/union-routes.json $L $R/out; fi
su postgres -c "psql -d ${DBN}_run -At -F, -c \"select table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text from information_schema.tables where table_schema='$SCH' and table_type='BASE TABLE' order by 1\"" > $R/out/rowcounts-$L.csv
/tmp/claude-0/s/590833020237/scratchpad/p3/run/be.sh stop $T
