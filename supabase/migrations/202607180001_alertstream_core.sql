begin;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists postgis with schema extensions;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  role text not null default 'victim' check (role in ('victim', 'admin')),
  is_verified boolean not null default false,
  phone_number text,
  receives_emergency_sms boolean not null default false,
  preferred_language text not null default 'en' check (preferred_language in ('en', 'ml')),
  voice_assistance_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_admin_sms_guard check (not receives_emergency_sms or (role = 'admin' and is_verified)),
  constraint profiles_phone_format check (phone_number is null or phone_number ~ '^\+[1-9][0-9]{7,14}$')
);

create table if not exists public.incidents (
  id uuid primary key default extensions.gen_random_uuid(),
  client_request_id uuid not null unique,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  request_category text not null check (request_category in ('medical', 'supplies', 'danger')),
  request_subtypes text[] not null check (cardinality(request_subtypes) > 0),
  priority text not null check (priority in ('high', 'medium')),
  status text not null default 'active' check (status in ('active', 'acknowledged', 'in_progress', 'resolved', 'cancelled', 'expired')),
  location extensions.geography(Point, 4326) not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  area_name text not null,
  location_accuracy_meters double precision check (location_accuracy_meters is null or location_accuracy_meters >= 0),
  location_captured_at timestamptz not null,
  assigned_admin_id uuid references auth.users(id) on delete set null,
  acknowledged_by uuid references auth.users(id) on delete set null,
  acknowledged_at timestamptz,
  assigned_at timestamptz,
  resolved_at timestamptz,
  expires_at timestamptz not null default now() + interval '24 hours',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint incidents_priority_rule check (
    (request_category in ('medical', 'danger') and priority = 'high') or
    (request_category = 'supplies' and priority = 'medium')
  )
);

create table if not exists public.incident_sms_deliveries (
  id uuid primary key default extensions.gen_random_uuid(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  client_request_id uuid not null,
  recipient_admin_id uuid references public.profiles(id) on delete set null,
  recipient_phone_masked text,
  provider text not null,
  provider_message_id text,
  status text not null check (status in ('pending', 'sending', 'accepted', 'delivered', 'failed', 'cancelled')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_attempt_at timestamptz,
  last_error_code text,
  last_error_message text,
  accepted_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (incident_id)
);

create index if not exists incidents_location_gist_idx on public.incidents using gist (location);
create index if not exists incidents_client_request_idx on public.incidents (client_request_id);
create index if not exists incidents_reporter_idx on public.incidents (reporter_id);
create index if not exists incidents_category_idx on public.incidents (request_category);
create index if not exists incidents_priority_idx on public.incidents (priority);
create index if not exists incidents_status_idx on public.incidents (status);
create index if not exists incidents_assigned_admin_idx on public.incidents (assigned_admin_id);
create index if not exists incidents_expires_idx on public.incidents (expires_at);
create index if not exists incidents_created_idx on public.incidents (created_at desc);
create index if not exists sms_deliveries_provider_message_idx on public.incident_sms_deliveries (provider_message_id) where provider_message_id is not null;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles for each row execute function public.set_updated_at();
drop trigger if exists incidents_set_updated_at on public.incidents;
create trigger incidents_set_updated_at before update on public.incidents for each row execute function public.set_updated_at();
drop trigger if exists sms_deliveries_set_updated_at on public.incident_sms_deliveries;
create trigger sms_deliveries_set_updated_at before update on public.incident_sms_deliveries for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (
    id, display_name, role, is_verified, receives_emergency_sms, preferred_language
  ) values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), ''),
    'victim',
    false,
    false,
    case when new.raw_user_meta_data ->> 'preferred_language' = 'ml' then 'ml' else 'en' end
  ) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

insert into public.profiles (id, display_name)
select u.id, nullif(trim(coalesce(u.raw_user_meta_data ->> 'display_name', '')), '')
from auth.users u
on conflict (id) do nothing;

create or replace function public.is_verified_admin(user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = user_id and p.role = 'admin' and p.is_verified = true
  );
$$;

alter table public.profiles enable row level security;
alter table public.incidents enable row level security;
alter table public.incident_sms_deliveries enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists profiles_update_safe_own on public.profiles;
create policy profiles_update_safe_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists incidents_select_own on public.incidents;
create policy incidents_select_own on public.incidents for select to authenticated using (reporter_id = auth.uid());
drop policy if exists incidents_select_verified_admin on public.incidents;
create policy incidents_select_verified_admin on public.incidents for select to authenticated using (public.is_verified_admin(auth.uid()));

drop policy if exists sms_select_own_incident on public.incident_sms_deliveries;
create policy sms_select_own_incident on public.incident_sms_deliveries for select to authenticated using (
  exists (select 1 from public.incidents i where i.id = incident_id and i.reporter_id = auth.uid())
);
drop policy if exists sms_select_recipient_admin on public.incident_sms_deliveries;
create policy sms_select_recipient_admin on public.incident_sms_deliveries for select to authenticated using (
  recipient_admin_id = auth.uid() and public.is_verified_admin(auth.uid())
);

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, phone_number, preferred_language, voice_assistance_enabled) on public.profiles to authenticated;
revoke all on public.incidents from anon, authenticated;
grant select on public.incidents to authenticated;
revoke all on public.incident_sms_deliveries from anon, authenticated;
grant select on public.incident_sms_deliveries to authenticated;

create or replace function public.has_emergency_sms_recipient()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'available', exists (
      select 1 from public.profiles p
      where p.role = 'admin'
        and p.is_verified = true
        and p.receives_emergency_sms = true
        and p.phone_number ~ '^\+[1-9][0-9]{7,14}$'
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
    when 'supplies' then array['drinking_water','food','temporary_shelter','baby_supplies','sanitary_supplies','essential_medicines','blankets_clothing','other_supplies']
    else array['active_fire','smoke','gas_leak','electrical_hazard','collapse_risk','rising_flood_water','other_danger']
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

  insert into public.incidents (
    client_request_id, reporter_id, request_category, request_subtypes, priority,
    location, latitude, longitude, area_name, location_accuracy_meters, location_captured_at
  ) values (
    p_client_request_id, current_user_id, p_request_category, p_request_subtypes,
    case when p_request_category = 'supplies' then 'medium' else 'high' end,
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
    (to_jsonb(i) - 'location') || jsonb_build_object('sms_status', d.status)
    order by i.created_at desc
  ), '[]'::jsonb)
  from public.incidents i
  left join public.incident_sms_deliveries d on d.incident_id = i.id
  where i.reporter_id = auth.uid();
$$;

create or replace function public.get_nearby_incidents(
  responder_latitude double precision,
  responder_longitude double precision,
  radius_meters integer default 10000,
  category_filter text default null,
  search_text text default null,
  state_filter text default 'all'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
  safe_radius integer := least(greatest(coalesce(radius_meters, 10000), 100), 100000);
  origin extensions.geography(Point, 4326);
begin
  if not public.is_verified_admin(auth.uid()) then raise exception 'VERIFIED_ADMIN_REQUIRED'; end if;
  if responder_latitude not between -90 and 90 or responder_longitude not between -180 and 180 then raise exception 'INVALID_COORDINATES'; end if;
  if category_filter is not null and category_filter not in ('medical', 'supplies', 'danger') then raise exception 'INVALID_FILTER'; end if;
  origin := extensions.st_setsrid(extensions.st_makepoint(responder_longitude, responder_latitude), 4326)::extensions.geography;

  select coalesce(jsonb_agg(row_data order by priority_order, unack_order, distance_value, created_value), '[]'::jsonb)
  into result
  from (
    select
      (to_jsonb(i) - 'location') || jsonb_build_object(
        'distance_meters', extensions.st_distance(i.location, origin),
        'sms_status', d.status
      ) as row_data,
      case when i.priority = 'high' then 0 else 1 end as priority_order,
      case when i.status = 'active' then 0 else 1 end as unack_order,
      extensions.st_distance(i.location, origin) as distance_value,
      i.created_at as created_value
    from public.incidents i
    left join public.incident_sms_deliveries d on d.incident_id = i.id
    where i.status in ('active', 'acknowledged', 'in_progress')
      and i.expires_at > now()
      and extensions.st_dwithin(i.location, origin, safe_radius)
      and (category_filter is null or i.request_category = category_filter)
      and (state_filter <> 'high' or i.priority = 'high')
      and (state_filter <> 'unacknowledged' or i.status = 'active')
      and (state_filter <> 'in_progress' or i.status = 'in_progress')
      and (
        search_text is null or trim(search_text) = '' or
        i.area_name ilike '%' || search_text || '%' or
        i.request_category ilike '%' || search_text || '%' or
        array_to_string(i.request_subtypes, ' ') ilike '%' || search_text || '%' or
        ('AS-' || upper(substr(replace(i.client_request_id::text, '-', ''), 1, 6))) ilike '%' || search_text || '%'
      )
    order by priority_order, unack_order, distance_value, created_value
    limit 500
  ) ranked;
  return result;
end;
$$;

create or replace function public.acknowledge_incident(p_incident_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare result public.incidents;
begin
  if not public.is_verified_admin(auth.uid()) then raise exception 'VERIFIED_ADMIN_REQUIRED'; end if;
  update public.incidents set status = 'acknowledged', acknowledged_by = auth.uid(), acknowledged_at = now()
  where id = p_incident_id and status = 'active' and expires_at > now()
  returning * into result;
  if not found then raise exception 'INCIDENT_STATE_CONFLICT'; end if;
  return to_jsonb(result) - 'location';
end;
$$;

create or replace function public.claim_incident(p_incident_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare result public.incidents;
begin
  if not public.is_verified_admin(auth.uid()) then raise exception 'VERIFIED_ADMIN_REQUIRED'; end if;
  update public.incidents set status = 'in_progress', assigned_admin_id = auth.uid(), assigned_at = now(),
    acknowledged_by = coalesce(acknowledged_by, auth.uid()), acknowledged_at = coalesce(acknowledged_at, now())
  where id = p_incident_id and status in ('active', 'acknowledged') and assigned_admin_id is null and expires_at > now()
  returning * into result;
  if not found then raise exception 'INCIDENT_ALREADY_CLAIMED'; end if;
  return to_jsonb(result) - 'location';
end;
$$;

create or replace function public.resolve_incident(p_incident_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare result public.incidents;
begin
  if not public.is_verified_admin(auth.uid()) then raise exception 'VERIFIED_ADMIN_REQUIRED'; end if;
  update public.incidents set status = 'resolved', resolved_at = now()
  where id = p_incident_id and status = 'in_progress' and assigned_admin_id = auth.uid()
  returning * into result;
  if not found then raise exception 'RESOLUTION_NOT_ALLOWED'; end if;
  return to_jsonb(result) - 'location';
end;
$$;

create or replace function public.cancel_own_incident(p_incident_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare result public.incidents;
begin
  update public.incidents set status = 'cancelled'
  where id = p_incident_id and reporter_id = auth.uid() and status = 'active'
    and acknowledged_by is null and assigned_admin_id is null
  returning * into result;
  if not found then raise exception 'CANCELLATION_NOT_ALLOWED'; end if;
  return to_jsonb(result) - 'location';
end;
$$;

create or replace function public.expire_stale_incidents()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare affected integer;
begin
  update public.incidents set status = 'expired'
  where expires_at <= now() and status in ('active', 'acknowledged');
  get diagnostics affected = row_count;
  return affected;
end;
$$;

revoke all on function public.is_verified_admin(uuid) from public, anon;
revoke all on function public.has_emergency_sms_recipient() from public, anon;
revoke all on function public.submit_incident(uuid,text,text[],double precision,double precision,text,double precision,timestamptz) from public, anon;
revoke all on function public.get_my_incidents() from public, anon;
revoke all on function public.get_nearby_incidents(double precision,double precision,integer,text,text,text) from public, anon;
revoke all on function public.acknowledge_incident(uuid) from public, anon;
revoke all on function public.claim_incident(uuid) from public, anon;
revoke all on function public.resolve_incident(uuid) from public, anon;
revoke all on function public.cancel_own_incident(uuid) from public, anon;
revoke all on function public.expire_stale_incidents() from public, anon, authenticated;

grant execute on function public.is_verified_admin(uuid) to authenticated;
grant execute on function public.has_emergency_sms_recipient() to authenticated;
grant execute on function public.submit_incident(uuid,text,text[],double precision,double precision,text,double precision,timestamptz) to authenticated;
grant execute on function public.get_my_incidents() to authenticated;
grant execute on function public.get_nearby_incidents(double precision,double precision,integer,text,text,text) to authenticated;
grant execute on function public.acknowledge_incident(uuid) to authenticated;
grant execute on function public.claim_incident(uuid) to authenticated;
grant execute on function public.resolve_incident(uuid) to authenticated;
grant execute on function public.cancel_own_incident(uuid) to authenticated;
grant execute on function public.expire_stale_incidents() to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'incidents') then
      alter publication supabase_realtime add table public.incidents;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'incident_sms_deliveries') then
      alter publication supabase_realtime add table public.incident_sms_deliveries;
    end if;
  end if;
end $$;

commit;
