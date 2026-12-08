begin;

-- v0.23.5: profile food rules + quick-login PIN lockout.
--
-- Part 1: the household profile owns its food rules.
-- Until now "never use beef or pork", "avoid mushrooms" and the store order
-- were hardcoded in every AI prompt. They become profile fields so the
-- household can change them. Existing profiles are backfilled with exactly
-- the old hardcoded rules, so generated meals do not change on deploy.
-- Idempotent: the backfill runs only in the same statement that adds the
-- column, so reapplying never overwrites a household's later edits.
-- Apply BEFORE the matching application deploy (the app writes these columns).

do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema='public' and table_name='profiles' and column_name='never_use') then
    alter table public.profiles add column never_use text[] not null default '{}';
    update public.profiles set never_use=array['beef','pork'];
  end if;
  if not exists (select 1 from information_schema.columns
                 where table_schema='public' and table_name='profiles' and column_name='avoid') then
    alter table public.profiles add column avoid text[] not null default '{}';
    update public.profiles set avoid=array['mushrooms'];
  end if;
end $$;

-- stores already exists (v0.13). Keep the old order for any empty rows.
update public.profiles set stores=array['Trader Joe''s','Wegmans'] where stores is null or cardinality(stores)=0;

comment on column public.profiles.never_use is 'Ingredients the AI must never use (hard rule).';
comment on column public.profiles.avoid is 'Ingredients the AI should avoid when practical (soft rule).';
comment on column public.profiles.stores is 'Where the household shops, in order of preference.';

-- v0.23.5: quick-login PIN lockout. A 4-digit code has only 10,000 values, and
-- the per-minute rate limit alone still allowed thousands of guesses a day.
-- After 10 wrong codes in a row the remembered device is revoked; the person
-- signs in with email and password and sets quick login up again.
alter table public.mealz_trusted_devices add column if not exists failed_pin_attempts integer not null default 0;

create or replace function public.mealz_record_pin_failure(p_device uuid,p_limit integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_attempts integer; v_revoked timestamptz;
begin
  if p_limit is null or p_limit<1 or p_limit>100 then raise exception 'Invalid PIN limit'; end if;
  update public.mealz_trusted_devices
     set failed_pin_attempts=failed_pin_attempts+1,
         revoked_at=case when failed_pin_attempts+1>=p_limit then coalesce(revoked_at,now()) else revoked_at end,
         updated_at=now()
   where id=p_device and revoked_at is null
  returning failed_pin_attempts,revoked_at into v_attempts,v_revoked;
  if v_attempts is null then return jsonb_build_object('attempts',p_limit,'remaining',0,'locked',true); end if;
  return jsonb_build_object('attempts',v_attempts,'remaining',greatest(0,p_limit-v_attempts),'locked',v_revoked is not null);
end $$;
revoke all on function public.mealz_record_pin_failure(uuid,integer) from public,anon,authenticated;
grant execute on function public.mealz_record_pin_failure(uuid,integer) to service_role;

commit;
