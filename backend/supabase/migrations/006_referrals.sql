-- 006: Referral (affiliate) tracking.
--
--   referral_partners     people who promote Doc Notary; each has a link doc-notary.com/?ref=<code>
--   profiles.referred_by  the partner code a new account arrived with (set once, only for new accounts)
--   referral_conversions  the first time a referred account starts paying (one row per account)
--
-- Payouts are made by hand from the conversions report. Pay only for conversions older than the
-- 14-day refund window, and check the account still has a paid plan.

create table if not exists public.referral_partners (
  code        text primary key check (code ~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$'),
  name        text not null,
  contact     text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

alter table public.referral_partners enable row level security;  -- no policies: service role only

alter table public.profiles
  add column if not exists referred_by text references public.referral_partners (code) on update cascade on delete set null,
  add column if not exists referred_at timestamptz;

create table if not exists public.referral_conversions (
  id            bigint generated always as identity primary key,
  user_id       uuid unique references auth.users (id) on delete set null,
  partner_code  text not null references public.referral_partners (code) on update cascade,
  plan          text not null,
  period        text check (period in ('monthly', 'yearly')),
  created_at    timestamptz not null default now()
);

create index if not exists referral_conversions_partner_idx on public.referral_conversions (partner_code, created_at);

alter table public.referral_conversions enable row level security;  -- no policies: service role only

grant select, insert, update on table public.referral_partners to service_role;
grant select, insert on table public.referral_conversions to service_role;

-- Attach a partner code to a NEW account. Returns 'ok', 'unknown' (no such active partner),
-- 'already' (the account already has one) or 'too_old' (the account is older than p_max_age_days,
-- so existing customers can't credit a code to themselves later).
create or replace function public.attach_referral(p_user_id uuid, p_code text, p_max_age_days integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code    text := lower(trim(p_code));
  v_profile public.profiles;
begin
  if not exists (select 1 from public.referral_partners where code = v_code and active) then
    return 'unknown';
  end if;
  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then
    return 'unknown';
  end if;
  if v_profile.referred_by is not null then
    return 'already';
  end if;
  if v_profile.created_at < now() - make_interval(days => p_max_age_days) then
    return 'too_old';
  end if;
  update public.profiles set referred_by = v_code, referred_at = now() where id = p_user_id;
  return 'ok';
end;
$$;

-- Record the first paid conversion of a referred account (no-op if not referred or already recorded).
create or replace function public.record_referral_conversion(p_user_id uuid, p_plan text, p_period text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  select referred_by into v_code from public.profiles where id = p_user_id;
  if v_code is null then
    return false;
  end if;
  insert into public.referral_conversions (user_id, partner_code, plan, period)
  values (p_user_id, v_code, p_plan, case when p_period in ('monthly', 'yearly') then p_period end)
  on conflict (user_id) do nothing;
  return found;
end;
$$;

revoke all on function public.attach_referral(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.attach_referral(uuid, text, integer) to service_role;
revoke all on function public.record_referral_conversion(uuid, text, text) from public, anon, authenticated;
grant execute on function public.record_referral_conversion(uuid, text, text) to service_role;

-- Rollback:
--   drop function if exists public.record_referral_conversion(uuid, text, text);
--   drop function if exists public.attach_referral(uuid, text, integer);
--   drop table if exists public.referral_conversions;
--   alter table public.profiles drop column if exists referred_at, drop column if exists referred_by;
--   drop table if exists public.referral_partners;
