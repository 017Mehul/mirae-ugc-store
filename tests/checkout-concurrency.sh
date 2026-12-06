#!/usr/bin/env bash
set -eu
: "${DATABASE_URL:?Use a disposable PostgreSQL database}"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create table auth.users(id uuid primary key);
create table auth.mfa_factors(user_id uuid, status text);
create function auth.uid() returns uuid language sql as 'select null::uuid';
SQL
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/schema.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/001_atomic_demo_checkout.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/checkout-postgres.sql
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# One unit left; two independent PostgreSQL clients compete.
for suffix in 2 3; do
  (psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "select public.fixture_checkout('00000000-0000-0000-0000-00000000000$suffix')" >"$tmp/$suffix" 2>&1 && echo ok >"$tmp/$suffix.status" || echo fail >"$tmp/$suffix.status") &
done
wait
test "$(grep -xcl ok "$tmp/"*.status | wc -l)" -eq 1
grep -q out_of_stock "$tmp/2" "$tmp/3"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
  assert (select stock from public.product_variants) = 0;
  assert (select count(*) from public.orders where status='paid') = 2;
  assert (select count(*) from public.order_items) = 2;
  assert (select count(*) from public.orders where status <> 'paid') = 0;
end;
$$;
SQL
