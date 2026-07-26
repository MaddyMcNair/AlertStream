begin;

alter table public.incident_sms_deliveries
  add column if not exists failure_category text,
  add column if not exists retryable boolean not null default false,
  add column if not exists next_retry_at timestamptz,
  add column if not exists provider_request_started_at timestamptz,
  add column if not exists webhook_received_at timestamptz;

alter table public.incident_sms_deliveries drop constraint if exists incident_sms_deliveries_status_check;
alter table public.incident_sms_deliveries add constraint incident_sms_deliveries_status_check
  check (status in ('pending', 'queued', 'sending', 'accepted', 'delivered', 'failed', 'undelivered', 'cancelled'));

alter table public.incident_sms_deliveries drop constraint if exists incident_sms_deliveries_failure_category_check;
alter table public.incident_sms_deliveries add constraint incident_sms_deliveries_failure_category_check
  check (failure_category is null or failure_category in ('authentication', 'rate_limit', 'provider_rejection', 'temporary', 'carrier', 'unknown'));

create or replace function public.update_incident_area_name(
  p_client_request_id uuid,
  p_area_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare result public.incidents;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if nullif(trim(p_area_name), '') is null then raise exception 'AREA_REQUIRED'; end if;

  update public.incidents
  set area_name = left(trim(p_area_name), 300)
  where client_request_id = p_client_request_id and reporter_id = auth.uid()
  returning * into result;

  if not found then raise exception 'INCIDENT_NOT_FOUND'; end if;
  return to_jsonb(result) - 'location';
end;
$$;

create or replace function public.get_my_incidents()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    (to_jsonb(i) - 'location') || jsonb_build_object(
      'sms_status', d.status,
      'sms_accepted_at', d.accepted_at
    ) order by i.created_at desc
  ), '[]'::jsonb)
  from public.incidents i
  left join lateral (
    select delivery.status, delivery.accepted_at
    from public.incident_sms_deliveries delivery
    where delivery.incident_id = i.id
    order by case delivery.status
      when 'delivered' then 0
      when 'accepted' then 1
      when 'sending' then 2
      when 'pending' then 3
      when 'undelivered' then 4
      when 'failed' then 5
      else 6
    end
    limit 1
  ) d on true
  where i.reporter_id = auth.uid();
$$;

revoke all on function public.update_incident_area_name(uuid,text) from public, anon;
grant execute on function public.update_incident_area_name(uuid,text) to authenticated;

commit;
