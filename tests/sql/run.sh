#!/usr/bin/env bash
# Applies the real Supabase migrations to a throwaway database and runs the RLS tests.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres tests/sql/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=${CR4TES_TEST_DB:-cr4tes_rls_test}
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/sql/supabase-shim.sql
for f in supabase/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -q -d "$DB" -f "$f"; done
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/sql/rls.test.sql 2>&1 | grep -E "NOTICE|ERROR" | sed "s/^.*NOTICE:  //"
echo "SQL/RLS tests: all passed"
