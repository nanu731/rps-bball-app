-- Synthetic accounts on an isolated database. All test writes roll back.
begin;
insert into auth.users(id,email,email_confirmed_at)
select ('aa000000-0000-4000-8000-00000000000'||n)::uuid,'bulletin-'||n||'@example.invalid',now()
from generate_series(1,5) n;
insert into auth.sessions(id,user_id)
select ('bb000000-0000-4000-8000-00000000000'||n)::uuid,('aa000000-0000-4000-8000-00000000000'||n)::uuid
from generate_series(1,5) n;
insert into public.teams(id,name,owner_auth_uuid) values
('cc000000-0000-4000-8000-000000000001','TEST ONLY bulletin','aa000000-0000-4000-8000-000000000001');
insert into public.team_memberships(team_id,user_id,status,web_role)
select 'cc000000-0000-4000-8000-000000000001',('aa000000-0000-4000-8000-00000000000'||n)::uuid,'active',r
from (values (2,'manager'),(3,'coach'),(4,'player')) roles(n,r);

set local role authenticated;
do $$
declare t uuid:='cc000000-0000-4000-8000-000000000001'; k uuid; feed jsonb;
begin
  for n in 1..5 loop
    perform set_config('request.jwt.claims',jsonb_build_object('sub','aa000000-0000-4000-8000-00000000000'||n,
      'session_id','bb000000-0000-4000-8000-00000000000'||n,'exp',4102444800)::text,true);
    k:=gen_random_uuid();
    if n<=3 then
      if not (public.web_announcements(t)->>'can_post')::boolean then raise exception 'Staff composer missing'; end if;
      perform public.web_post_announcement(t,k,'Title '||n,'Message');
      perform public.web_post_announcement(t,k,'Title '||n,'Message');
      begin perform public.web_post_announcement(t,k,'Changed','Message');
        raise exception 'Different content accepted for same ID'; exception when sqlstate 'PT409' then null; end;
      begin perform public.web_post_announcement(t,gen_random_uuid(),E' \t ','Message');
        raise exception 'Blank title accepted'; exception when invalid_parameter_value then null; end;
    else
      begin perform public.web_post_announcement(t,k,'Title','Message');
        raise exception 'Unprivileged post'; exception when insufficient_privilege then null; end;
      if n=4 then
        feed:=public.web_announcements(t);
        if (feed->>'can_post')::boolean or jsonb_array_length(feed->'posts')<>3 or
          feed->'posts'->0->>'title'<>'Title 3' then raise exception 'Incorrect player feed'; end if;
      else
        begin perform public.web_announcements(t); raise exception 'Outsider saw feed';
          exception when insufficient_privilege then null; end;
      end if;
    end if;
  end loop;
  if has_function_privilege('anon','public.web_announcements(uuid)','execute') or
    has_function_privilege('anon','public.web_post_announcement(uuid,uuid,text,text)','execute') or
    has_table_privilege('authenticated','team_private.web_announcements','INSERT, SELECT') then
    raise exception 'Unexpected announcement privileges'; end if;
end $$;
rollback;
