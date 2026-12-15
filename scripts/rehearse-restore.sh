#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../serevo/backend"
bin="${PG_BIN:-$(pg_config --bindir)}"
umask 077
export LD_LIBRARY_PATH="$bin/../lib"
tmp=$(mktemp -d)
password=$(openssl rand -hex 24)
printf '%s\n' "$password" >"$tmp/pw"
"$bin/initdb" -D "$tmp/db" --locale=C -E UTF8 -U serevotest --auth-local=trust --auth-host=scram-sha-256 --pwfile="$tmp/pw" >/dev/null
"$bin/pg_ctl" -D "$tmp/db" -l "$tmp/log" -o "-F -h 127.0.0.1 -c unix_socket_directories='' -p 55489" start
trap '"$bin/pg_ctl" -D "$tmp/db" stop' EXIT
export DATABASE_URL=postgres://serevotest:$password@127.0.0.1:55489/postgres JWT_SECRET=$(openssl rand -hex 32) CHAT_ENCRYPTION_KEY=$(openssl rand -hex 32) LOCAL_AI_ENABLED=false EXTERNAL_AI_FALLBACK_ENABLED=false

node dist/scripts/migrate.js
node dist/scripts/migrate.js
node schema-check.cjs
node test-staging.cjs
node retention-report.cjs
"$bin/pg_ctl" -D "$tmp/db" stop
trap - EXIT
cp -a "$tmp/db" "$tmp/snapshot"
cp -a "$tmp/snapshot" "$tmp/restored"
"$bin/pg_ctl" -D "$tmp/restored" -l "$tmp/log" -o "-F -h 127.0.0.1 -c unix_socket_directories='' -p 55489" start
trap '"$bin/pg_ctl" -D "$tmp/restored" stop' EXIT
node schema-check.cjs
node - <<'JS'
const db=require('postgres')(process.env.DATABASE_URL);
(async()=>{try{
const r=await db`select count(*) as n from audit_logs where action='account.self_deleted'`;
require('node:assert/strict').equal(Number(r[0].n),1);
console.log("Disposable offline snapshot restore and deletion audit check passed.");
}finally{await db.end()}})()
JS
"$bin/pg_ctl" -D "$tmp/restored" stop
trap - EXIT
rm -rf -- "${tmp:?}"
