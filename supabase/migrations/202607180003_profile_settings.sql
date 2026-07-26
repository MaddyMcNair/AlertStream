begin;

create or replace function public.update_my_profile(
  p_display_name text,
  p_phone_number text,
  p_preferred_language text,
  p_voice_assistance_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  normalized_name text := nullif(trim(coalesce(p_display_name, '')), '');
  normalized_phone text := nullif(trim(coalesce(p_phone_number, '')), '');
  saved_profile public.profiles;
begin
  if current_user_id is null then raise exception 'AUTH_REQUIRED'; end if;
  if normalized_name is not null and length(normalized_name) > 120 then raise exception 'NAME_TOO_LONG'; end if;
  if normalized_phone is not null and normalized_phone !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'INVALID_PHONE'; end if;
  if p_preferred_language not in ('en', 'ml') then raise exception 'INVALID_LANGUAGE'; end if;

  insert into public.profiles (
    id,
    display_name,
    phone_number,
    preferred_language,
    voice_assistance_enabled
  ) values (
    current_user_id,
    normalized_name,
    normalized_phone,
    p_preferred_language,
    coalesce(p_voice_assistance_enabled, false)
  )
  on conflict (id) do update set
    display_name = excluded.display_name,
    phone_number = excluded.phone_number,
    preferred_language = excluded.preferred_language,
    voice_assistance_enabled = excluded.voice_assistance_enabled
  returning * into saved_profile;

  return to_jsonb(saved_profile);
end;
$$;

revoke all on function public.update_my_profile(text,text,text,boolean) from public, anon;
grant execute on function public.update_my_profile(text,text,text,boolean) to authenticated;

commit;
