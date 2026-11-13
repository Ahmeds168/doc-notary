-- 005: Try before sign-up.
--
-- A visitor without an account may record one fingerprint (fingerprint-only, nothing stored).
-- Such operations have user_id = null and carry guest_claim_hash: the SHA-256 of a one-time
-- claim token that only the visitor's browser holds. Signing up and presenting the token moves
-- the record into that account (claim_guest_notarization).
--
-- reserve_notarization() keeps its signature. When p_user_id is null it applies guest limits:
-- p_monthly_limit is then the GLOBAL number of guest notarizations allowed per UTC day, and
-- p_max_in_flight the global number of guest notarizations in progress at once. The daily
-- relayer budget applies to everyone as before.

alter table public.notarization_operations
  add column if not exists guest_claim_hash text;

create unique index if not exists notarization_operations_guest_claim_hash_key
  on public.notarization_operations (guest_claim_hash)
  where guest_claim_hash is not null;

create or replace function public.reserve_notarization(
  p_user_id            uuid,
  p_document_hash      text,
  p_monthly_limit      integer,
  p_max_in_flight      integer,
  p_reserved_cost_wei  numeric,
  p_daily_budget_wei   numeric,
  p_storage_key        text,
  p_original_filename  text,
  p_label              text,
  p_file_size_bytes    bigint,
  p_content_type       text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing   public.notarization_operations;
  v_op         public.notarization_operations;
  v_used       integer;
  v_in_flight  integer;
  v_spent      numeric;
  v_month      timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  v_day        timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
begin
  -- One global transaction-scoped lock: every instance's reservations are serialized, so
  -- quota and budget checks can never both pass on a stale count.
  perform pg_advisory_xact_lock(hashtext('doc_notary.reserve_notarization'));

  select * into v_existing
    from public.notarization_operations
   where document_hash = p_document_hash and status <> 'failed'
   limit 1;
  if found then
    return jsonb_build_object('ok', false, 'reason', 'duplicate', 'operation', to_jsonb(v_existing));
  end if;

  if p_user_id is null then
    -- Guests: a global daily cap over today's ownerless records (claimed ones belong to accounts).
    select count(*) into v_used
      from public.notarization_operations
     where user_id is null and status <> 'failed' and created_at >= v_day;
    if v_used >= p_monthly_limit then
      return jsonb_build_object('ok', false, 'reason', 'quota', 'used', v_used);
    end if;

    select count(*) into v_in_flight
      from public.notarization_operations
     where user_id is null and created_at >= v_day
       and status in ('reserved', 'uploaded', 'broadcasting', 'submitted', 'uncertain');
    if v_in_flight >= p_max_in_flight then
      return jsonb_build_object('ok', false, 'reason', 'in_flight', 'inFlight', v_in_flight);
    end if;
  else
    -- Failed attempts never consume quota (the user was not served).
    select count(*) into v_used
      from public.notarization_operations
     where user_id = p_user_id and status <> 'failed' and created_at >= v_month;
    if v_used >= p_monthly_limit then
      return jsonb_build_object('ok', false, 'reason', 'quota', 'used', v_used);
    end if;

    select count(*) into v_in_flight
      from public.notarization_operations
     where user_id = p_user_id
       and status in ('reserved', 'uploaded', 'broadcasting', 'submitted', 'uncertain');
    if v_in_flight >= p_max_in_flight then
      return jsonb_build_object('ok', false, 'reason', 'in_flight', 'inFlight', v_in_flight);
    end if;
  end if;

  -- Spend = actual gas cost where known (including reverted txs, which still burn gas),
  -- otherwise the reservation for operations that may still spend.
  select coalesce(sum(coalesce(actual_cost_wei, case when status = 'failed' then 0 else reserved_cost_wei end)), 0)
    into v_spent
    from public.notarization_operations
   where created_at >= v_day;
  if v_spent + p_reserved_cost_wei > p_daily_budget_wei then
    return jsonb_build_object('ok', false, 'reason', 'budget');
  end if;

  insert into public.notarization_operations (
    user_id, document_hash, status, storage_key, original_filename, label,
    file_size_bytes, content_type, reserved_cost_wei
  ) values (
    p_user_id, p_document_hash, 'reserved', p_storage_key, p_original_filename, coalesce(p_label, ''),
    p_file_size_bytes, p_content_type, p_reserved_cost_wei
  )
  returning * into v_op;

  return jsonb_build_object('ok', true, 'operation', to_jsonb(v_op), 'used', v_used + 1);
end;
$$;

-- Move an unclaimed guest record into an account. The token is single-use: its hash is cleared.
create or replace function public.claim_guest_notarization(p_claim_hash text, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
begin
  update public.notarization_operations
     set user_id = p_user_id, guest_claim_hash = null, updated_at = now()
   where guest_claim_hash = p_claim_hash and user_id is null and status <> 'failed'
  returning document_hash into v_hash;
  if v_hash is null then
    return jsonb_build_object('ok', false);
  end if;

  update public.documents
     set user_id = p_user_id
   where document_hash = v_hash and user_id is null;

  return jsonb_build_object('ok', true, 'documentHash', v_hash);
end;
$$;

revoke all on function public.reserve_notarization(uuid, text, integer, integer, numeric, numeric, text, text, text, bigint, text) from public;
revoke all on function public.reserve_notarization(uuid, text, integer, integer, numeric, numeric, text, text, text, bigint, text) from anon, authenticated;
grant execute on function public.reserve_notarization(uuid, text, integer, integer, numeric, numeric, text, text, text, bigint, text) to service_role;

revoke all on function public.claim_guest_notarization(text, uuid) from public;
revoke all on function public.claim_guest_notarization(text, uuid) from anon, authenticated;
grant execute on function public.claim_guest_notarization(text, uuid) to service_role;

-- Rollback:
--   drop function if exists public.claim_guest_notarization(text, uuid);
--   re-run 001's reserve_notarization definition;
--   drop index if exists public.notarization_operations_guest_claim_hash_key;
--   alter table public.notarization_operations drop column if exists guest_claim_hash;
