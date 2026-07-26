begin;

drop policy if exists incidents_select_verified_admin on public.incidents;
drop policy if exists sms_select_recipient_admin on public.incident_sms_deliveries;

drop function if exists public.get_nearby_incidents(double precision,double precision,integer,text,text,text);
drop function if exists public.acknowledge_incident(uuid);
drop function if exists public.claim_incident(uuid);
drop function if exists public.resolve_incident(uuid);
drop function if exists public.cancel_own_incident(uuid);
drop function if exists public.expire_stale_incidents();
drop function if exists public.is_verified_admin(uuid);

create table if not exists public.emergency_receivers (
  id uuid primary key default extensions.gen_random_uuid(),
  display_name text not null,
  phone_number text not null check (phone_number ~ '^\+[1-9][0-9]{7,14}$'),
  is_active boolean not null default true,
  priority_order integer not null default 1 check (priority_order > 0),
  preferred_language text not null default 'en' check (preferred_language in ('en', 'ml')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists emergency_receivers_active_priority_idx
  on public.emergency_receivers (is_active, priority_order, created_at);

drop trigger if exists emergency_receivers_set_updated_at on public.emergency_receivers;
create trigger emergency_receivers_set_updated_at
  before update on public.emergency_receivers
  for each row execute function public.set_updated_at();

alter table public.emergency_receivers enable row level security;
revoke all on public.emergency_receivers from anon, authenticated;

alter table public.incidents
  add column if not exists victim_name text,
  add column if not exists callback_phone text;

alter table public.incidents drop column if exists assigned_admin_id;
alter table public.incidents drop column if exists acknowledged_by;
alter table public.incidents drop column if exists acknowledged_at;
alter table public.incidents drop column if exists assigned_at;
alter table public.incidents drop column if exists resolved_at;
alter table public.incidents drop column if exists status;
alter table public.incidents drop column if exists expires_at;

alter table public.incident_sms_deliveries
  add column if not exists receiver_id uuid references public.emergency_receivers(id) on delete set null;
alter table public.incident_sms_deliveries drop column if exists recipient_admin_id;
alter table public.incident_sms_deliveries drop constraint if exists incident_sms_deliveries_incident_id_key;
alter table public.incident_sms_deliveries drop constraint if exists incident_sms_deliveries_status_check;
alter table public.incident_sms_deliveries add constraint incident_sms_deliveries_status_check
  check (status in ('pending', 'queued', 'sending', 'accepted', 'delivered', 'failed', 'cancelled'));
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'incident_sms_deliveries_incident_receiver_key') then
    alter table public.incident_sms_deliveries
      add constraint incident_sms_deliveries_incident_receiver_key unique (incident_id, receiver_id);
  end if;
end $$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, preferred_language)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), ''),
    case when new.raw_user_meta_data ->> 'preferred_language' = 'ml' then 'ml' else 'en' end
  ) on conflict (id) do nothing;
  return new;
end;
$$;

alter table public.profiles drop constraint if exists profiles_admin_sms_guard;
alter table public.profiles drop column if exists role;
alter table public.profiles drop column if exists is_verified;
alter table public.profiles drop column if exists receives_emergency_sms;

create or replace function public.has_emergency_sms_recipient()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'available', exists (
      select 1 from public.emergency_receivers r
      where r.is_active = true and r.phone_number ~ '^\+[1-9][0-9]{7,14}$'
    )
  );
$$;

create or replace function public.submit_incident(
  p_client_request_id uuid,
  p_request_category text,
  p_request_subtypes text[],
  p_latitude double precision,
  p_longitude double precision,
  p_area_name text,
  p_location_accuracy_meters double precision,
  p_location_captured_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  result public.incidents;
  reporter public.profiles;
  allowed_subtypes text[];
begin
  if current_user_id is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_request_category not in ('medical', 'supplies', 'danger') then raise exception 'INVALID_CATEGORY'; end if;
  if p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then raise exception 'INVALID_COORDINATES'; end if;
  if p_location_accuracy_meters is not null and p_location_accuracy_meters < 0 then raise exception 'INVALID_ACCURACY'; end if;
  if p_location_captured_at < now() - interval '30 minutes' or p_location_captured_at > now() + interval '5 minutes' then raise exception 'INVALID_CAPTURE_TIME'; end if;
  if coalesce(cardinality(p_request_subtypes), 0) = 0 then raise exception 'SUBTYPE_REQUIRED'; end if;

  allowed_subtypes := case p_request_category
    when 'medical' then array['serious_injury','breathing_difficulty','unconscious_person','unable_to_move','essential_medical_support','other_medical']
    when 'supplies' then array['drinking_water','cooked_food','packaged_food','temporary_shelter','baby_food','diapers_baby_supplies','sanitary_products','essential_medicines','blankets','clothing','cooking_supplies','other_supplies']
    else array['active_fire','heavy_smoke','gas_leak','electrical_hazard','building_damage','collapse_risk','trapped_person','flooding','rising_flood_water','unsafe_area','other_danger']
  end;
  if exists (select 1 from unnest(p_request_subtypes) subtype where not subtype = any(allowed_subtypes)) then
    raise exception 'INVALID_SUBTYPE';
  end if;
  if p_request_category <> 'supplies' and cardinality(p_request_subtypes) <> 1 then raise exception 'SINGLE_SUBTYPE_REQUIRED'; end if;

  select i.* into result from public.incidents i where i.client_request_id = p_client_request_id;
  if found then
    if result.reporter_id <> current_user_id then raise exception 'REQUEST_ID_CONFLICT'; end if;
    return to_jsonb(result) - 'location';
  end if;

  select * into reporter from public.profiles where id = current_user_id;
  insert into public.incidents (
    client_request_id, reporter_id, victim_name, callback_phone, request_category, request_subtypes, priority,
    location, latitude, longitude, area_name, location_accuracy_meters, location_captured_at
  ) values (
    p_client_request_id, current_user_id, reporter.display_name, reporter.phone_number,
    p_request_category, p_request_subtypes, case when p_request_category = 'supplies' then 'medium' else 'high' end,
    extensions.st_setsrid(extensions.st_makepoint(p_longitude, p_latitude), 4326)::extensions.geography,
    p_latitude, p_longitude, left(coalesce(nullif(trim(p_area_name), ''), 'Area name unavailable'), 300),
    p_location_accuracy_meters, p_location_captured_at
  ) returning * into result;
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
      'sms_status', (
        select d.status from public.incident_sms_deliveries d
        where d.incident_id = i.id
        order by case d.status when 'delivered' then 0 when 'accepted' then 1 when 'sending' then 2 when 'failed' then 3 else 4 end
        limit 1
      )
    ) order by i.created_at desc
  ), '[]'::jsonb)
  from public.incidents i
  where i.reporter_id = auth.uid();
$$;

revoke all on function public.has_emergency_sms_recipient() from public, anon;
revoke all on function public.submit_incident(uuid,text,text[],double precision,double precision,text,double precision,timestamptz) from public, anon;
revoke all on function public.get_my_incidents() from public, anon;
grant execute on function public.has_emergency_sms_recipient() to authenticated;
grant execute on function public.submit_incident(uuid,text,text[],double precision,double precision,text,double precision,timestamptz) to authenticated;
grant execute on function public.get_my_incidents() to authenticated;

commit;
