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

insert into public.web_join_requests(team_id,user_id,first_name,last_name,verified_email,requested_role,status,confirmed_role)
values ('cc000000-0000-4000-8000-000000000001','aa000000-0000-4000-8000-000000000003',
        'Sample','Coach','bulletin-3@example.invalid','coach','approved','coach');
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
          feed->'posts'->0->>'title'<>'Title 3' or
          feed->'posts'->0->>'author_name' is distinct from 'Sample Coach' or
          feed->'posts'->1->>'author_name' is not null or
          feed->'posts'->0 ?| array['verified_email','author_id','user_id'] then raise exception 'Incorrect player feed'; end if;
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
  -- Coaches cannot edit a manager’s post. The owner can pin and withdraw it.
  perform set_config('request.jwt.claims','{"sub":"aa000000-0000-4000-8000-000000000003","session_id":"bb000000-0000-4000-8000-000000000003","exp":4102444800}',true);
  select (item->>'id')::uuid into k from jsonb_array_elements(public.web_announcements(t)->'posts') item
    where item->>'title'='Title 2';
  begin perform public.web_change_announcement(t,k,gen_random_uuid(),1,'pin');
    raise exception 'Staff pinned someone else’s post'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims','{"sub":"aa000000-0000-4000-8000-000000000001","session_id":"bb000000-0000-4000-8000-000000000001","exp":4102444800}',true);
  if public.web_change_announcement(t,k,k,1,'pin') <> 2 or public.web_announcement_change_receipt(t,k) <> 2
    or public.web_change_announcement(t,k,k,1,'pin') <> 2 then raise exception 'Pin receipt was not stable';end if;
  if public.web_announcements(t)->'posts'->0->>'id' <> k::text then raise exception 'Pinned post not first'; end if;
  begin perform public.web_change_announcement(t,k,gen_random_uuid(),1,'withdraw');
    raise exception 'Stale withdrawal accepted'; exception when sqlstate 'PT409' then null; end;
  perform public.web_change_announcement(t,k,gen_random_uuid(),2,'edit','Edited','New message',current_date);
  feed := public.web_announcements(t);
  if feed->'posts'->0->>'title' <> 'Edited' or feed->'posts'->0->>'remind_on' <> current_date::text
    or feed->'posts'->0 ? 'author_id' then raise exception 'Incorrect edit or private author exposure'; end if;
  perform set_config('request.jwt.claims','{"sub":"aa000000-0000-4000-8000-000000000002","session_id":"bb000000-0000-4000-8000-000000000002","exp":4102444800}',true);
  if public.web_post_announcement(t,k,'Title 2','Message') <> k then raise exception 'Changed title broke initial post receipt';end if;
  perform public.web_change_announcement(t,k,gen_random_uuid(),3,'withdraw');
  if jsonb_array_length(public.web_announcements(t)->'posts')<>2 then raise exception 'Withdrawn post still visible';end if;
end $$;
rollback;
