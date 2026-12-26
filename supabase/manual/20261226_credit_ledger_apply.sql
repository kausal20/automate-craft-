-- =============================================================================
-- 20261226_credit_ledger_apply.sql — PASTE IN SUPABASE SQL EDITOR (live)
-- RUN ORDER: AFTER 20261226_credit_holes_revoke.sql.
-- =============================================================================
-- 1. Applies supabase/migrations/20260614_credit_ledger.sql exactly as written
--    (copied verbatim below): 6-argument credit functions that lock the balance
--    row (FOR UPDATE), write one ledger row per movement with its reference,
--    and a unique (reference_id, type) index so nothing is charged or granted
--    twice. The old 4-argument functions are dropped. Live check on 26 Dec:
--    no duplicate (reference_id, type) pairs exist, so the index will build.
-- 2. Backfills profiles for users who have none (200 free credits each).
-- 3. Verification queries. Copy every result back to Claude.
--
-- Note: the code still grants 10 credits to NEW signups until Phase 3 sets the
-- free plan to 200 everywhere. The backfill already uses 200, as instructed.
-- =============================================================================


-- ── 1. Migration 20260614_credit_ledger.sql (verbatim) ──────────────────────
-- Credit ledger fix.
--
-- 1. deduct_credits_atomic / add_credits_atomic take p_reference_id and write
--    the credit_transactions row WITH that reference in the same transaction.
--    The RPC's row is the only ledger row per movement (no post-hoc tagging,
--    no duplicate inserts from application code).
-- 2. A partial unique index on (reference_id, type) makes a duplicate deduct or
--    a duplicate refund for the same reference impossible. The functions report
--    a duplicate as success with "duplicate": true (idempotent), never an error.
-- 3. deduct records which purse paid (plan_part, extra_part) in metadata so a
--    refund can restore exactly that split. add_credits_atomic takes p_to_plan:
--    the part that goes back to plan_credits; the rest goes to extra_credits.
-- 4. A failed (insufficient) deduct writes NO ledger row (it moved nothing) —
--    only a Failed usage_logs entry. Otherwise a failed attempt would carry the
--    reference and block the real charge later.
-- The allowed transaction types are unchanged. Run charges stay type 'deduct'.

-- Old signatures: drop so the new ones are the only overloads.
drop function if exists public.deduct_credits_atomic(uuid, numeric, text, text);
drop function if exists public.add_credits_atomic(uuid, numeric, text, text);

create unique index if not exists credit_transactions_reference_type_uniq
  on public.credit_transactions (reference_id, type)
  where reference_id is not null;

create or replace function public.deduct_credits_atomic(
  p_user_id uuid,
  p_amount numeric,
  p_action text,
  p_description text default '',
  p_reference_id text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan numeric;
  v_extra numeric;
  v_plan_part numeric;
  v_extra_part numeric;
  v_total numeric;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('success', false, 'error', 'Amount must be positive');
  end if;

  if p_reference_id is not null and exists (
    select 1 from public.credit_transactions where reference_id = p_reference_id and type = 'deduct'
  ) then
    return jsonb_build_object('success', true, 'duplicate', true);
  end if;

  select plan_credits, extra_credits into v_plan, v_extra
  from public.profiles where id = p_user_id for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'User not found');
  end if;

  if (v_plan + v_extra) < p_amount then
    insert into public.usage_logs (user_id, action, credits_used, status)
    values (p_user_id, p_action, p_amount, 'Failed');
    return jsonb_build_object('success', false, 'error', 'Insufficient credits', 'balance', v_plan + v_extra);
  end if;

  -- Plan purse first, then extra purse.
  v_plan_part := least(v_plan, p_amount);
  v_extra_part := p_amount - v_plan_part;
  v_total := v_plan + v_extra - p_amount;

  begin
    update public.profiles
       set plan_credits = v_plan - v_plan_part,
           extra_credits = v_extra - v_extra_part
     where id = p_user_id;

    insert into public.credit_transactions (user_id, type, amount, balance_after, description, reference_id, metadata)
    values (
      p_user_id, 'deduct', p_amount, v_total, coalesce(p_description, ''), p_reference_id,
      coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('plan_part', v_plan_part, 'extra_part', v_extra_part)
    );

    insert into public.usage_logs (user_id, action, credits_used, status)
    values (p_user_id, p_action, p_amount, 'Success');
  exception when unique_violation then
    -- A concurrent call with the same reference won the race; this block's
    -- profile update is rolled back with it. Same outcome: charged once.
    return jsonb_build_object('success', true, 'duplicate', true);
  end;

  return jsonb_build_object(
    'success', true, 'duplicate', false,
    'plan_part', v_plan_part, 'extra_part', v_extra_part, 'total_credits', v_total
  );
end;
$$;

create or replace function public.add_credits_atomic(
  p_user_id uuid,
  p_amount numeric,
  p_type text,
  p_description text default '',
  p_reference_id text default null,
  p_to_plan numeric default 0,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan numeric;
  v_extra numeric;
  v_total numeric;
  v_to_plan numeric := coalesce(p_to_plan, 0);
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('success', false, 'error', 'Amount must be positive');
  end if;
  if v_to_plan < 0 or v_to_plan > p_amount then
    return jsonb_build_object('success', false, 'error', 'Invalid purse split');
  end if;

  if p_reference_id is not null and exists (
    select 1 from public.credit_transactions where reference_id = p_reference_id and type = p_type
  ) then
    return jsonb_build_object('success', true, 'duplicate', true);
  end if;

  select plan_credits, extra_credits into v_plan, v_extra
  from public.profiles where id = p_user_id for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'User not found');
  end if;

  v_total := v_plan + v_extra + p_amount;

  begin
    update public.profiles
       set plan_credits = v_plan + v_to_plan,
           extra_credits = v_extra + (p_amount - v_to_plan)
     where id = p_user_id;

    insert into public.credit_transactions (user_id, type, amount, balance_after, description, reference_id, metadata)
    values (
      p_user_id, p_type, p_amount, v_total, coalesce(p_description, ''), p_reference_id,
      coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('plan_part', v_to_plan, 'extra_part', p_amount - v_to_plan)
    );

    insert into public.usage_logs (user_id, action, credits_used, status)
    values (p_user_id, coalesce(p_description, p_type), 0, 'Success');
  exception when unique_violation then
    return jsonb_build_object('success', true, 'duplicate', true);
  end;

  return jsonb_build_object(
    'success', true, 'duplicate', false,
    'plan_credits', v_plan + v_to_plan, 'extra_credits', v_extra + (p_amount - v_to_plan), 'total_credits', v_total
  );
end;
$$;

-- Server only. Signed-in users must never move credits themselves.
revoke execute on function public.deduct_credits_atomic(uuid, numeric, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.add_credits_atomic(uuid, numeric, text, text, text, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.deduct_credits_atomic(uuid, numeric, text, text, text, jsonb) to service_role;
grant execute on function public.add_credits_atomic(uuid, numeric, text, text, text, numeric, jsonb) to service_role;



-- ── 2. Backfill: give every signed-up user without a profile their row ─────
-- 10 of 11 live users have no profiles row, so their balance reads as 0 and
-- every charge fails with "User not found". Each one gets a profile with the
-- 200-credit free signup grant and ONE matching ledger row (reference
-- welcome:<user id>), plus an owner-visible usage entry. Users who already
-- have a profile are not touched. Safe to run twice: nothing is inserted twice.
begin;

with missing as (
  select u.id, coalesce(nullif(u.email, ''), u.id::text || '@no-email.local') as email,
         nullif(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'), '') as full_name
  from auth.users u
  where not exists (select 1 from public.profiles p where p.id = u.id)
    -- profiles.email is UNIQUE; skip an address another profile already uses
    and not exists (select 1 from public.profiles p where p.email = coalesce(nullif(u.email, ''), u.id::text || '@no-email.local'))
),
inserted as (
  insert into public.profiles (id, email, full_name, plan_credits, extra_credits)
  select id, email, full_name, 200, 0 from missing
  on conflict (id) do nothing
  returning id
),
ledger as (
  insert into public.credit_transactions (user_id, type, amount, balance_after, description, reference_id, metadata)
  select id, 'grant', 200, 200, 'Welcome bonus — 200 free credits', 'welcome:' || id::text,
         jsonb_build_object('source', 'backfill-20261226', 'plan_part', 200, 'extra_part', 0)
  from inserted
  where not exists (select 1 from public.credit_transactions t where t.reference_id = 'welcome:' || inserted.id::text and t.type = 'grant')
  returning user_id
)
insert into public.usage_logs (user_id, action, credits_used, status)
select user_id, 'Welcome bonus — 200 free credits', 0, 'Success' from ledger;

commit;


-- ── 3. VERIFY (copy all results back to Claude) ───────────────────────────────

-- 3a. Expect exactly two functions, both with 6 arguments, server-only:
--     add_credits_atomic(p_user_id uuid, p_amount numeric, p_type text, p_description text, p_reference_id text, p_to_plan numeric, p_metadata jsonb)
--     deduct_credits_atomic(p_user_id uuid, p_amount numeric, p_action text, p_description text, p_reference_id text, p_metadata jsonb)
--     with anon_exec = false, auth_exec = false, server_exec = true. No 4-argument rows.
select p.proname, pg_get_function_identity_arguments(p.oid) as args,
       has_function_privilege('anon', p.oid, 'execute')          as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec,
       has_function_privilege('service_role', p.oid, 'execute')  as server_exec,
       p.prosecdef as security_definer,
       p.prosrc ilike '%for update%' as row_lock
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('deduct_credits_atomic', 'add_credits_atomic')
order by 1;

-- 3b. Expect one row: the unique (reference_id, type) index.
select indexname, indexdef from pg_indexes
where schemaname = 'public' and indexname = 'credit_transactions_reference_type_uniq';

-- 3c. Expect users_without_profile = 0 (or only addresses skipped as duplicates;
--     list them with 3d), negative_balances = 0, duplicate_references = 0.
select
  (select count(*) from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id)) as users_without_profile,
  (select count(*) from public.profiles where plan_credits + extra_credits < 0) as negative_balances,
  (select count(*) from (select reference_id, type from public.credit_transactions
                         where reference_id is not null group by 1, 2 having count(*) > 1) d) as duplicate_references,
  (select count(*) from public.profiles) as profiles,
  (select count(*) from auth.users) as auth_users;

-- 3d. Users still without a profile (expect none). Shows ids only.
select u.id from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id);

-- 3e. Every profile's balance matches its ledger (expect zero rows).
--     Ledger sum = grants/purchases/refunds etc. minus deducts.
select p.id, p.plan_credits + p.extra_credits as balance,
       coalesce(sum(case when t.type in ('deduct', 'usage') then -t.amount else t.amount end), 0) as ledger_sum
from public.profiles p left join public.credit_transactions t on t.user_id = p.id
group by p.id, p.plan_credits, p.extra_credits
having p.plan_credits + p.extra_credits <> coalesce(sum(case when t.type in ('deduct', 'usage') then -t.amount else t.amount end), 0);
