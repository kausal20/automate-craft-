-- =============================================================================
-- 20261226_credit_holes_revoke.sql — PASTE IN SUPABASE SQL EDITOR (live)
-- =============================================================================
-- Closes the live credit holes found in the 26 Dec 2026 audit. Run it as ONE
-- script. It is safe to run twice. It changes permissions only; no balances
-- and no rows are touched.
--
-- Why this is safe for the app: every credit write in AutomateCraft goes
-- through the server with the service_role key (src/lib/auth.ts,
-- src/lib/credit-store.ts, src/lib/credits/supabase-backend.ts), and the
-- service_role bypasses RLS. The browser only READS these tables (the credits
-- pill's realtime updates), so signed-in users keep SELECT on their own rows.
--
-- Section A prints the BEFORE state, Section B fixes, Section C prints AFTER.
-- Copy the results of A and C back to Claude so they can be checked.
-- =============================================================================


-- ── A. BEFORE ────────────────────────────────────────────────────────────────

-- A1. Who can run the credit functions (expect auth_exec = true today: the hole).
select p.proname, pg_get_function_identity_arguments(p.oid) as args,
       has_function_privilege('anon', p.oid, 'execute')          as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('deduct_credits_atomic', 'add_credits_atomic');

-- A2. Write privileges anon / signed-in users hold on the credit tables.
select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated')
  and table_name in ('profiles', 'credit_transactions', 'usage_logs', 'subscriptions')
group by table_name, grantee order by table_name, grantee;

-- A3. RLS policies on those tables (the *_service ones apply to EVERY role today).
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename in ('profiles', 'credit_transactions', 'usage_logs', 'subscriptions')
order by tablename, policyname;


-- ── B. FIX ───────────────────────────────────────────────────────────────────
begin;

-- B1. Credit functions: SECURITY DEFINER, no auth.uid() check, executable by
--     every signed-in user → anyone could add credits to, or drain, ANY user.
--     Functions get EXECUTE for PUBLIC by default, so revoke from PUBLIC too.
--     Only the server (service_role) may call them. Covers the old 4-arg
--     versions live today AND the 6-arg versions, if they already exist.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('deduct_credits_atomic', 'add_credits_atomic')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- B2. Table privileges: anon (signed-out visitors) gets nothing on credit tables.
revoke all on table public.profiles, public.credit_transactions, public.usage_logs, public.subscriptions from anon;

-- B3. Signed-in users: READ only. Removes the hole where a user updates their
--     own profiles.plan_credits / extra_credits, and blocks inserting fake
--     ledger, usage or subscription rows. SELECT stays (RLS limits it to own rows).
revoke insert, update, delete, truncate, references, trigger
  on table public.profiles, public.credit_transactions, public.usage_logs, public.subscriptions
  from authenticated;
grant select on table public.profiles, public.credit_transactions, public.usage_logs, public.subscriptions to authenticated;

-- B4. Make sure the server keeps full access (service_role bypasses RLS).
grant all on table public.profiles, public.credit_transactions, public.usage_logs, public.subscriptions to service_role;

-- B5. RLS policies. The "*_service" write policies were created for role PUBLIC
--     with `with check (true)` / `using (true)`, so they let EVERY role write
--     (subscriptions_update_service even let anyone update ANY user's plan).
--     The service_role bypasses RLS and never needed them: drop them.
drop policy if exists credit_transactions_insert_service on public.credit_transactions;
drop policy if exists usage_logs_insert_service          on public.usage_logs;
drop policy if exists subscriptions_insert_service       on public.subscriptions;
drop policy if exists subscriptions_update_service       on public.subscriptions;
-- Users never update their own profile through the API (the server does it).
drop policy if exists profiles_update_own on public.profiles;

-- B6. Read-own policies: limit to signed-in users (they were for PUBLIC).
alter policy profiles_select_own            on public.profiles            to authenticated;
alter policy credit_transactions_select_own on public.credit_transactions to authenticated;
alter policy usage_logs_select_own          on public.usage_logs          to authenticated;
alter policy subscriptions_select_own       on public.subscriptions       to authenticated;

-- B7. RLS must stay on for all four tables.
alter table public.profiles            enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.usage_logs          enable row level security;
alter table public.subscriptions       enable row level security;

commit;


-- ── C. AFTER (expected results in the comments) ─────────────────────────────

-- C1. Expect anon_exec = false and auth_exec = false on every row.
select p.proname, pg_get_function_identity_arguments(p.oid) as args,
       has_function_privilege('anon', p.oid, 'execute')          as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
       has_function_privilege('service_role', p.oid, 'execute')  as server_exec
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('deduct_credits_atomic', 'add_credits_atomic');

-- C2. Expect only: authenticated → SELECT on each of the 4 tables. No anon rows.
select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated')
  and table_name in ('profiles', 'credit_transactions', 'usage_logs', 'subscriptions')
group by table_name, grantee order by table_name, grantee;

-- C3. Expect exactly 4 policies, all cmd = SELECT, roles = {authenticated}.
select tablename, policyname, cmd, roles, qual
from pg_policies
where schemaname = 'public' and tablename in ('profiles', 'credit_transactions', 'usage_logs', 'subscriptions')
order by tablename, policyname;

-- C4. Expect rls_on = true for all 4.
select relname, relrowsecurity as rls_on
from pg_class where oid in ('public.profiles'::regclass, 'public.credit_transactions'::regclass,
                            'public.usage_logs'::regclass, 'public.subscriptions'::regclass);

-- C5. Expect 0: nobody has a negative balance.
select count(*) as negative_balances from public.profiles where plan_credits + extra_credits < 0;
