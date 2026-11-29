-- Synthetic team, two independent recorders, one viewer. All changes roll back.
begin;
insert into auth.users(id,email,email_confirmed_at)
select ('a9000000-0000-4000-8000-00000000000'||n)::uuid,'report-'||n||'@example.invalid',now() from generate_series(1,5) n;
insert into auth.sessions(id,user_id)
select ('b9000000-0000-4000-8000-00000000000'||n)::uuid,('a9000000-0000-4000-8000-00000000000'||n)::uuid from generate_series(1,5) n;
insert into public.teams(id,name,owner_auth_uuid) values('c9000000-0000-4000-8000-000000000001','TEST ONLY report','a9000000-0000-4000-8000-000000000001');
insert into public.team_memberships(team_id,user_id,status,web_role)
select 'c9000000-0000-4000-8000-000000000001',('a9000000-0000-4000-8000-00000000000'||n)::uuid,'active',r from (values(2,'manager'),(3,'manager'),(4,'player'))roles(n,r);
create function pg_temp.sign_in(n int) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims',jsonb_build_object('sub','a9000000-0000-4000-8000-00000000000'||n,'session_id','b9000000-0000-4000-8000-00000000000'||n,'exp',4102444800)::text,true); end $$;
create function pg_temp.finish(t uuid,g uuid,seat text,review jsonb,decisions jsonb default '{}') returns jsonb language sql as $$
 select public.web_end_game(t,g,seat,(review->>'source_id')::uuid,(review->>'seat_revision')::bigint,review->>'review_token',decisions)
$$;
set local role authenticated;
do $$
declare
 t uuid:='c9000000-0000-4000-8000-000000000001'; g uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid();
 box_actor uuid:='a9000000-0000-4000-8000-000000000002'; chart_actor uuid:='a9000000-0000-4000-8000-000000000003';
 a uuid; b uuid; c uuid; bench uuid; saved jsonb; cover jsonb; item jsonb; doc jsonb; shot jsonb; change jsonb;
 box_review jsonb; chart_review jsonb; decisions jsonb; report jsonb; results jsonb; chart_save jsonb; zero jsonb;
begin
 perform pg_temp.sign_in(1);
 perform public.team_apply_staff_preset(t,box_actor,'manager',(public.team_access(t)->>'access_revision')::bigint);
 perform public.team_apply_staff_preset(t,chart_actor,'manager',(public.team_access(t)->>'access_revision')::bigint);
 a:=public.team_save_roster(p_team_id=>t,p_display_name=>'TEST A',p_jersey_number=>'1',p_expected_access_revision=>(public.team_access(t)->>'access_revision')::bigint);
 b:=public.team_save_roster(p_team_id=>t,p_display_name=>'TEST B',p_jersey_number=>'2',p_expected_access_revision=>(public.team_access(t)->>'access_revision')::bigint);
 c:=public.team_save_roster(p_team_id=>t,p_display_name=>'TEST C',p_jersey_number=>'3',p_expected_access_revision=>(public.team_access(t)->>'access_revision')::bigint);
 bench:=public.team_save_roster(p_team_id=>t,p_display_name=>'TEST bench',p_jersey_number=>'4',p_expected_access_revision=>(public.team_access(t)->>'access_revision')::bigint);
 perform public.web_create_assigned_game(t,g,current_date,'TEST opponent','home','regularSeason',array[a,b,c],box_actor,chart_actor);
 begin perform public.web_game_end_review(t,g,'box'); raise exception 'Owner confirmed unassigned box'; exception when insufficient_privilege then null; end;
 perform pg_temp.sign_in(2);
 box_review:=public.web_game_end_review(t,g,'box');
 if box_review->>'source_id' is not null then raise exception 'Invented unsaved box'; end if;
 begin perform pg_temp.finish(t,g,'box',box_review); raise exception 'Ended unsaved box'; exception when sqlstate 'PT409' then null; end;
 saved:=public.stats_open_draft(t,g,'box_scores');
 cover:=jsonb_build_array(jsonb_build_object('id',a,'version',1),jsonb_build_object('id',b,'version',1));
 item:=jsonb_build_object('version_id',saved->>'id','expected_revision',saved->'revision','seat_revision',1,'result_id',gen_random_uuid(),
   'records',jsonb_build_array(jsonb_build_object('gameID',g,'playerID',a,'values','{"assists":1}'::jsonb),
      jsonb_build_object('gameID',g,'playerID',b,'values','{"points":0,"assists":0,"twosMade":0,"twosMissed":0}'::jsonb)), 'covered_roster',cover);
 begin
   perform public.web_save_game_stats(t,g,jsonb_build_array(item||'{"opponent_box":{"twosMade":3,"twosAttempts":1}}'));
   raise exception 'Accepted excessive opponent makes';
 exception when invalid_parameter_value then null; end;
 begin
   perform public.web_save_game_stats(t,g,jsonb_build_array(item||'{"opponent_box":{"fouls":1}}'));
   raise exception 'Accepted unknown opponent counter';
 exception when invalid_parameter_value then null; end;
 item:=item||'{"opponent_box":{"twosMade":0,"threesAttempts":3}}';
 saved:=public.web_save_game_stats(t,g,jsonb_build_array(item))->0;
 if saved->'opponent_box' is distinct from item->'opponent_box' then raise exception 'Wrong saved opponent counts'; end if;
 perform pg_temp.sign_in(3);
 shot:=jsonb_build_object('id',gen_random_uuid(),'kind','shot','team','ours','playerID',b,'x',0.4,'y',0.4,
   'value',2,'made',false,'label','','note','','at','2037-01-01T12:00:00Z','period','Quarter 1','clock',null);
 change:=jsonb_build_object('id',gen_random_uuid(),'eventID',shot->'id','before',null,'after',shot,'at',shot->'at');
 doc:=jsonb_build_object('schema',1,'session',jsonb_build_object('id',sid,'kind','game','title','TEST chart','date','2037-01-01',
  'venue','home','season','regularSeason','players',(select jsonb_agg(p-'available'-'selectedAtCreation') from public.games,
     lateral jsonb_array_elements(game_roster) p where id=g and (p->>'available')::boolean),
  'spots',to_jsonb(array['1','2','3','4','5','6','7','8','9']),'protocol','','plan','[]'::jsonb,'shooting','{}'::jsonb,'ft','{}'::jsonb,
  'observations','[]'::jsonb,'changes',jsonb_build_array(change),'savedAt','2037-01-01T12:00:00Z','courtBox',true));
 chart_save:=public.web_session_command(t,gen_random_uuid(),'create_shared',sid,0,(public.team_access(t)->>'access_revision')::bigint,
   doc,jsonb_build_object('game_id',g,'seat_revision',1));
 -- A quarter-only save works before the recorder takes the next shot.
 doc:=jsonb_set(doc,'{session,quarter}','"Quarter 2"');
 chart_save:=public.web_session_command(t,gen_random_uuid(),'save_shared',sid,(chart_save#>>'{session,revision}')::bigint,
   (public.team_access(t)->>'access_revision')::bigint,doc,jsonb_build_object('assignment_revision',chart_save#>'{session,assignment_revision}'));
 if public.web_session_state(t,sid)#>'{document,session}' is distinct from doc->'session' then
   raise exception 'Quarter or original shot failed to round trip'; end if;
 chart_review:=public.web_game_end_review(t,g,'chart');
 if chart_review->>'source_id' is distinct from chart_save#>>'{session,accepted_snapshot_id}' then raise exception 'Wrong chart source'; end if;
 perform pg_temp.sign_in(4);
 results:=public.web_results(t,p_game_id=>g);
 if jsonb_array_length(results->'versions')<>1 or jsonb_array_length(results->'charts')<>1
   or (results#>>'{games,0,finish_report,started}')::boolean then raise exception 'Prior save visibility changed'; end if;
 begin perform public.web_game_end_review(t,g,'chart'); raise exception 'Viewer accessed recorder review'; exception when insufficient_privilege then null; end;
 perform pg_temp.sign_in(2);
 box_review:=public.web_game_end_review(t,g,'box');
 zero:=box_review->'zero_player_ids';
 if jsonb_array_length(zero)<>2 or not zero ? b::text or not zero ? c::text then raise exception 'Zero-filled rows, missing rows or bench eligibility miscounted'; end if;
 decisions:=jsonb_build_object(b,'dnp',c,'played');
 begin perform pg_temp.finish(t,g,'box',box_review,'{}'); raise exception 'Missing decisions accepted'; exception when invalid_parameter_value then null; end;
 begin perform pg_temp.finish(t,g,'box',box_review,decisions||jsonb_build_object(bench,'played')); raise exception 'Bench decision accepted'; exception when invalid_parameter_value then null; end;
 begin perform pg_temp.finish(t,g,'box',box_review||'{"seat_revision":0}',decisions); raise exception 'Stale seat accepted'; exception when sqlstate 'PT409' then null; end;
 -- Exercise the owner-only path, then resume the original two-recorder fixture.
 begin
   perform pg_temp.sign_in(1);
   perform public.web_create_assigned_game(t,gen_random_uuid(),current_date,'TEST owner only','home','regularSeason',array[a],auth.uid(),auth.uid());
   begin
     perform public.web_assign_game_seat(t,g,'chart',box_actor,1);
     raise exception 'Owner assigned a nonowner to both stations';
   exception when sqlstate 'PT409' then null; end;
   perform public.web_assign_game_seat(t,g,'box',auth.uid(),1);
   perform public.web_assign_game_seat(t,g,'chart',auth.uid(),1);
   perform pg_temp.finish(t,g,'chart',public.web_game_end_review(t,g,'chart'));
   report:=pg_temp.finish(t,g,'box',public.web_game_end_review(t,g,'box'),jsonb_build_object(c,'played'));
   if report->>'status' is distinct from 'final' or report#>>'{box,actor_id}' is distinct from auth.uid()::text or report#>>'{chart,actor_id}' is distinct from auth.uid()::text then
     raise exception 'Missing owner confirmations'; end if;
   raise exception using errcode='ZX001',message='rollback owner scenario';
 exception when sqlstate 'ZX001' then null; end;
 report:=pg_temp.finish(t,g,'box',box_review,decisions);
 if report#>'{box,opponent_box}' is distinct from item->'opponent_box' then raise exception 'Opponent box not pinned'; end if;
 if report->>'status'<>'partial' or report#>>'{box,version_id}'<>saved->>'id' or report->'chart'<>'null'
    or report->'participation'<>decisions||jsonb_build_object(a,'played') then raise exception 'Wrong box-only report: %',report; end if;
 if pg_temp.finish(t,g,'box',box_review,decisions)<>report then raise exception 'Retry duplicated confirmation'; end if;
 perform pg_temp.sign_in(1);
 perform public.web_assign_game_seat(t,g,'box','a9000000-0000-4000-8000-000000000001',1);
 perform public.web_assign_game_seat(t,g,'chart',box_actor,1);
 perform pg_temp.sign_in(2);
 begin perform public.web_game_end_review(t,g,'chart'); raise exception 'One manager reviewed both sources';
   exception when insufficient_privilege then null; end;
 begin perform pg_temp.finish(t,g,'chart',chart_review||'{"seat_revision":2}'); raise exception 'One manager finished both sources';
   exception when insufficient_privilege then null; end;
 perform pg_temp.sign_in(1);
 perform public.web_assign_game_seat(t,g,'chart',chart_actor,2);
 perform public.web_assign_game_seat(t,g,'box',box_actor,2);
 item:=item||'{"seat_revision":3}'::jsonb;
 perform pg_temp.sign_in(4);
 results:=public.web_results(t,p_game_id=>g);
 if results#>'{games,0,finish_report}'<>report or jsonb_array_length(results->'charts')<>0 then raise exception 'Viewer exposed unfinished chart'; end if;
 perform pg_temp.sign_in(2);
 perform public.web_add_game_player(t,g,bench);
 report:=public.web_game_report(t,g);
 if report->'box' is distinct from 'null'::jsonb or report->'zero_decisions' is distinct from '{}'::jsonb then
   raise exception 'A newly eligible substitute did not invalidate box participation'; end if;
 begin perform pg_temp.finish(t,g,'box',box_review,decisions); raise exception 'Old roster signoff replayed';
   exception when sqlstate 'PT409' then null; end;
 perform pg_temp.sign_in(3);
 chart_review:=public.web_game_end_review(t,g,'chart');
 report:=pg_temp.finish(t,g,'chart',chart_review);
 if report->>'status' is distinct from 'partial' then raise exception 'Finalized with unreviewed substitute'; end if;
 perform pg_temp.sign_in(2);
 box_review:=public.web_game_end_review(t,g,'box');
 decisions:=jsonb_build_object(c,'played',bench,'dnp');
 if box_review->>'source_id' is distinct from saved->>'id' then raise exception 'Lost original box source'; end if;
 report:=pg_temp.finish(t,g,'box',box_review,decisions);
 if pg_temp.finish(t,g,'box',box_review,decisions)<>report or report->'zero_decisions' is distinct from decisions then
   raise exception 'Fresh participation was not pinned to the same source'; end if;
 if report->>'status'<>'final' or report#>>'{chart,snapshot_id}'<>chart_review->>'source_id' or report#>'{chart,events}'<>jsonb_build_array(shot)
    or report#>>array['participation',b::text]<>'played' or report#>>'{box,actor_id}'<>box_actor::text
    or report#>>'{chart,actor_id}'<>chart_actor::text then raise exception 'Pinned final report mismatch: %',report; end if;
 perform pg_temp.sign_in(2);
 item:=item||jsonb_build_object('version_id',saved->>'id','expected_revision',saved->'revision','result_id',gen_random_uuid());
 saved:=public.web_save_game_stats(t,g,jsonb_build_array(item-'opponent_box'))->0;
 if saved->'opponent_box' is distinct from item->'opponent_box' then raise exception 'Correction lost opponent counts'; end if;
 item:=item||jsonb_build_object('version_id',saved->>'id','expected_revision',saved->'revision','result_id',gen_random_uuid(),'opponent_box',null);
 saved:=public.web_save_game_stats(t,g,jsonb_build_array(item))->0;
 if saved->'opponent_box' is distinct from 'null'::jsonb then raise exception 'Opponent counts not cleared'; end if;
 begin perform pg_temp.finish(t,g,'box',box_review,decisions); raise exception 'Stale box confirmation accepted'; exception when sqlstate 'PT409' then null; end;
 report:=public.web_game_report(t,g);
 results:=public.web_results(t,p_game_id=>g);
 if report->>'status'<>'partial' or report->'box'<>'null' or report#>>'{chart,snapshot_id}'<>chart_review->>'source_id'
   or jsonb_array_length(results->'versions')<>0 or jsonb_array_length(results->'charts')<>1 then raise exception 'Correction invalidated wrong source'; end if;
 box_review:=public.web_game_end_review(t,g,'box');
 zero:=box_review->'zero_player_ids';
 if jsonb_array_length(zero)<>2 or not zero ? c::text or not zero ? bench::text then raise exception 'Finished chart event not counted'; end if;
 report:=pg_temp.finish(t,g,'box',box_review,decisions);
 if report->>'status' is distinct from 'final' then raise exception 'Corrected box not finished'; end if;
 perform pg_temp.sign_in(3);
 doc:=jsonb_set(doc,'{session,changes}',(doc#>'{session,changes}')||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'eventID',shot->'id',
   'before',shot,'after',null,'at',shot->'at','undoOf',change->'id')));
 perform public.web_session_command(t,gen_random_uuid(),'save_shared',sid,(chart_save#>>'{session,revision}')::bigint,
   (public.team_access(t)->>'access_revision')::bigint,doc,jsonb_build_object('assignment_revision',3));
 perform pg_temp.sign_in(2);
 begin perform pg_temp.finish(t,g,'box',box_review,decisions); raise exception 'Stale DNP review accepted'; exception when sqlstate 'PT409' then null; end;
 results:=public.web_results(t,p_game_id=>g);
 if results#>>'{games,0,finish_report,started}'<>'true' or results#>>'{games,0,finish_report,status}'<>'open' or
   jsonb_array_length(results->'versions')+jsonb_array_length(results->'charts')<>0 then raise exception 'Pending reconfirmations leaked raw data'; end if;
 perform pg_temp.sign_in(3);
 chart_review:=public.web_game_end_review(t,g,'chart'); report:=pg_temp.finish(t,g,'chart',chart_review);
 if report->>'status' is distinct from 'partial' or report->'box' is distinct from 'null'::jsonb or
    report#>'{chart,events}'<>'[]' or report->'participation'<>'{}' then raise exception 'Undo left a box signoff with a missing DNP decision'; end if;
 perform pg_temp.sign_in(2);
 box_review:=public.web_game_end_review(t,g,'box');
 if not (box_review->'zero_player_ids') ? b::text then raise exception 'Missing participation after Undo'; end if;
 decisions:=decisions||jsonb_build_object(b,'dnp');
 report:=pg_temp.finish(t,g,'box',box_review,decisions);
 if report->'zero_decisions' is distinct from decisions or report->>'status'<>'final' or report#>>array['participation',b::text]<>'dnp' then raise exception 'Corrected report was not reconciled';end if;
 perform pg_temp.sign_in(1);
 perform public.team_set_membership(t,box_actor,'removed',(public.team_access(t)->>'access_revision')::bigint);
 perform pg_temp.sign_in(2);
 begin perform pg_temp.finish(t,g,'box',box_review,decisions); raise exception 'Revoked recorder retried End'; exception when insufficient_privilege then null; end;
 begin perform public.web_game_report(t,g); raise exception 'Revoked member read report'; exception when insufficient_privilege then null; end;
 perform pg_temp.sign_in(5);
 begin perform public.web_game_report(t,g); raise exception 'Outsider read report'; exception when insufficient_privilege then null; end;
 begin perform pg_temp.finish(t,g,'chart',chart_review); raise exception 'Outsider replayed end'; exception when insufficient_privilege then null; end;
 if has_function_privilege('anon','public.web_end_game(uuid,uuid,text,uuid,bigint,text,jsonb)','execute')
   or has_table_privilege('authenticated','team_private.web_game_finishes','insert') then raise exception 'Unexpected direct grant'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from (select source_id from team_private.web_game_finishes
    where team_id='c9000000-0000-4000-8000-000000000001' and role='box'
    group by source_id having count(*)=2) history)<>2 then
    raise exception 'Original confirmations or reconfirmations were lost'; end if;
end $$;
rollback;
