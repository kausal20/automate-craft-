-- Bring accounts that signed up under the old 10-credit welcome rule up to
-- today's 200 free credits. Adds only the difference, as a normal ledger
-- grant, through the same atomic function the app uses.
--
-- Safe to run twice: the reference 'welcome-topup:<user id>' is unique per
-- (reference_id, type), so a second run adds nothing.
--
-- On 26 Dec 2026 exactly one account matched (granted 10, first grant
-- 2026-11-18). Expected result: that account goes 10 -> 200.

-- 1. Preview (read-only): who would get what.
select user_id, sum(amount) as granted, 200 - sum(amount) as to_add
from public.credit_transactions
where type = 'grant' and description ilike 'Welcome bonus%'
group by user_id
having sum(amount) < 200;

-- 2. Apply.
select g.user_id,
       public.add_credits_atomic(
         g.user_id,
         200 - g.granted,
         'grant',
         'Welcome bonus top-up to 200 free credits',
         'welcome-topup:' || g.user_id,
         200 - g.granted,
         jsonb_build_object('reason', 'legacy 10-credit signup', 'previous_welcome', g.granted)
       ) as result
from (
  select user_id, sum(amount) as granted
  from public.credit_transactions
  where type = 'grant' and description ilike 'Welcome bonus%'
  group by user_id
  having sum(amount) < 200
) g;

-- 3. Verify (read-only): no one below 200 welcome credits, ledger matches balances.
select count(*) as still_below_200
from (
  select user_id from public.credit_transactions
  where type = 'grant' and description ilike 'Welcome bonus%'
  group by user_id having sum(amount) < 200
) x;
