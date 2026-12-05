begin;

-- Keep the legacy response field and optional argument for older clients.
create or replace function public.web_roster(p_team_id uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare a uuid := team_private.actor();
begin
  if a is null or not team_private.is_active(p_team_id,a) then
    raise exception 'Active membership required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'can_edit', team_private.can_edit_web_roster(p_team_id,a),
    'players', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'display_name', r.display_name, 'number', r.jersey_number,
      'version', r.version, 'first_name', p.first_name, 'last_name', p.last_name,
      'account_linked', exists (select 1 from public.team_player_accounts account
        where account.team_id = r.team_id and account.player_id = r.id),
      'photo', null
    ) order by r.display_name, r.id), '[]'::jsonb)
    from public.roster_entries r
    left join team_private.web_roster_profiles p on p.team_id = r.team_id and p.roster_id = r.id
    where r.team_id = p_team_id and r.archived_at is null)
  );
end $$;

create or replace function public.web_save_roster_player(
  p_team_id uuid, p_roster_id uuid, p_expected_version bigint,
  p_expected_access_revision bigint, p_first_name text, p_last_name text,
  p_jersey_number text, p_photo text default null
) returns uuid language plpgsql security definer set search_path = pg_catalog as $$
declare
  a uuid := team_private.command_actor(p_team_id,p_expected_access_revision);
  first_name_clean text := btrim(p_first_name);
  last_name_clean text := btrim(p_last_name);
  number_clean text := btrim(p_jersey_number);
begin
  if not team_private.can_edit_web_roster(p_team_id,a) then
    raise exception 'Coach or owner required' using errcode = '42501';
  end if;
  if p_roster_id is null or first_name_clean is null or last_name_clean is null
    or length(first_name_clean) not between 1 and 49 or length(last_name_clean) not between 1 and 50
    or first_name_clean ~ '[[:cntrl:]]' or last_name_clean ~ '[[:cntrl:]]'
    or number_clean is null or number_clean !~ '^[0-9]{1,10}$' then
    raise exception 'First name, last name and jersey number required' using errcode = '22023';
  end if;
  if p_photo is not null then
    raise exception 'Roster photos are disabled' using errcode = '22023';
  end if;

  if p_expected_version is null then
    insert into public.roster_entries(id, team_id, display_name, jersey_number)
    values(p_roster_id, p_team_id, first_name_clean || ' ' || last_name_clean, number_clean)
    on conflict (id) do nothing;
  else
    update public.roster_entries set display_name = first_name_clean || ' ' || last_name_clean,
      jersey_number = number_clean, version = version + 1
    where id = p_roster_id and team_id = p_team_id and archived_at is null and version = p_expected_version;
  end if;
  if not found then raise exception 'Roster changed; refresh before saving' using errcode = 'PT409'; end if;

  insert into team_private.web_roster_profiles(team_id, roster_id, first_name, last_name)
  values(p_team_id, p_roster_id, first_name_clean, last_name_clean)
  on conflict (team_id, roster_id) do update
    set first_name = excluded.first_name, last_name = excluded.last_name;
  perform team_private.audit(p_team_id, a,
    case when p_expected_version is null then 'roster.added' else 'roster.edited' end, p_roster_id);
  perform team_private.advance_access_revision(p_team_id);
  return p_roster_id;
end $$;

commit;
