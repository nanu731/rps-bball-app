-- Scoring slots stay in box order, including undone baskets. Move only their attribution.
alter table team_private.plus_minus
  add column flags jsonb not null default '[]',
  add column moves jsonb not null default '{}',
  add column history jsonb not null default '[]';

do $migration$
declare
  body text:=pg_get_functiondef('public.web_plus_minus(uuid,uuid,text,jsonb)'::regprocedure);
begin
  body:=replace(body,' actor uuid:=team_private.member_actor', $code$
 op text; flag jsonb; entry record; side int; pts int; alternatives jsonb; event text; boundary int;
 actor uuid:=team_private.member_actor$code$);
  body:=replace(body,$a$'save','attribute'$a$,$a$'save','review'$a$);
  body:=replace(body,'   update team_private.plus_minus set delayed_zero=', $code$
   -- A changed competing play makes the earlier match ambiguous again.
   for entry in select key,value from jsonb_each(r.moves) loop
     if entry.value ? 'flag' and exists (
       select 1 from jsonb_array_elements_text(entry.value->'alternatives') alt
       where r.plays->(alt::int) is distinct from next_plays->(alt::int)
     ) then
       r.flags:=r.flags||jsonb_build_array(entry.value->'flag');
       r.moves:=r.moves-entry.key;
       r.history:=r.history||jsonb_build_array(format('Play %s · Match reversed after box correction',entry.key::int+1));
     end if;
   end loop;
   select coalesce(jsonb_agg(v order by v::int),'[]') into r.pending_attribution
     from jsonb_array_elements(r.pending_attribution) v where next_plays->(v::int)<>'[0,0]'::jsonb;
   update team_private.plus_minus set flags=r.flags,moves=r.moves,history=r.history,delayed_zero=$code$);
  if position('elsif p_action=''attribute'' then' in body)=0 or position('elsif p_action=''save'' then' in body)=0 then
    raise exception 'Unexpected recorder contract';
  end if;
  body:=split_part(body,'elsif p_action=''attribute'' then',1)||$code$
 elsif p_action='review' then
   if r.recorder is distinct from actor or r.finished then raise exception 'Current tracker required' using errcode='42501'; end if;
   if (p_input->>'revision')::bigint is distinct from r.revision then raise exception 'Refresh first' using errcode='PT409'; end if;
   op:=p_input->>'op';
   target:=(p_input->>'run')::int;
   i:=(p_input->>'play')::int;
   if op in ('move','flag') and (target is null or target not between 0 and jsonb_array_length(r.runs)-1) then
     raise exception 'Unknown stint';
   end if;
   if op in ('move','reopen') and (i is null or i not between 0 and jsonb_array_length(r.plays)-1) then
     raise exception 'Unknown play';
   end if;
   if p_input->>'flag' is not null then
     select v into flag from jsonb_array_elements(r.flags) v where v->>'id'=p_input->>'flag';
     if flag is null then raise exception 'Flag already resolved'; end if;
   end if;
   if op='flag' then
     side:=(p_input->>'side')::int; pts:=(p_input->>'pts')::int;
     if side is null or side not in (0,1) or pts is null or pts not between 1 and 3 then raise exception 'Invalid basket'; end if;
     r.flags:=r.flags||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'side',side,'pts',pts,'run',target,'when',r.score));
     event:=format('Flagged %s PT · Stint %s',pts,target+1);
   elsif op='dismiss' and flag is not null then
     event:='Flag dismissed · No score change';
   elsif op='move' then
     if r.plays->i='[0,0]'::jsonb or (r.moves->i::text) ? 'flag' then raise exception 'Choose an unmatched basket'; end if;
     if flag is not null then
       side:=(flag->>'side')::int;
       if (r.plays->i->>side)::int<>(flag->>'pts')::int or (r.plays->i->>(1-side))::int<>0 then raise exception 'Different basket'; end if;
       select coalesce(jsonb_agg(idx),'[]') into alternatives from generate_series(0,jsonb_array_length(r.plays)-1) idx
       where idx<>i and r.plays->idx=r.plays->i and not coalesce((r.moves->idx::text) ? 'flag',false);
     end if;
     r.moves:=jsonb_set(r.moves,array[i::text],jsonb_strip_nulls(jsonb_build_object('run',target,'flag',flag,'alternatives',alternatives)));
     select coalesce(jsonb_agg(v order by v::int),'[]') into r.pending_attribution from jsonb_array_elements(r.pending_attribution) v where v::int<>i;
     event:=format('Play %s → Stint %s',i+1,target+1);
   elsif op='reopen' and r.moves ? i::text then
     if (r.moves->i::text) ? 'flag' then r.flags:=r.flags||jsonb_build_array(r.moves->i::text->'flag'); end if;
     r.moves:=r.moves-i::text;
     event:=format('Play %s · Attribution reversed',i+1);
   else raise exception 'Unknown review'; end if;
   if op in ('move','dismiss') and flag is not null then
     select coalesce(jsonb_agg(v order by ord),'[]') into r.flags from jsonb_array_elements(r.flags) with ordinality f(v,ord) where v<>flag;
   end if;
   update team_private.plus_minus set flags=r.flags,moves=r.moves,pending_attribution=r.pending_attribution,
      history=r.history||jsonb_build_array(event),revision=revision+1 where game_id=g.id returning * into r;
 elsif p_action='save' then
   if p_input->'finish'='true'::jsonb and r.flags<>'[]'::jsonb then raise exception 'Review missing baskets' using errcode='PT409'; end if;
   if exists(select 1 from jsonb_array_elements(p_input->'runs') item where item->'adjust' is distinct from '[0,0]'::jsonb) then
     raise exception 'Only the box recorder can score';
   end if;
   -- Preserve references across a split or an undone substitution.
   boundary:=0;
   while boundary<least(jsonb_array_length(r.runs),jsonb_array_length(p_input->'runs'))
     and r.runs->boundary=p_input->'runs'->boundary loop boundary:=boundary+1; end loop;
   delta:=jsonb_array_length(p_input->'runs')-jsonb_array_length(r.runs);
   if delta<>0 and (r.moves<>'{}'::jsonb or r.flags<>'[]'::jsonb) then
     if abs(delta)<>1 or boundary<1 then raise exception 'Review lineup change'; end if;
     select coalesce(jsonb_agg(case when (v->>'run')::int>=boundary
       then jsonb_set(v,'{run}',to_jsonb((v->>'run')::int+delta)) else v end order by ord),'[]')
       into r.flags from jsonb_array_elements(r.flags) with ordinality f(v,ord);
     for entry in select key,value from jsonb_each(r.moves) loop
       if (entry.value->>'run')::int>=boundary then
         r.moves:=jsonb_set(r.moves,array[entry.key,'run'],to_jsonb((entry.value->>'run')::int+delta));
       end if;
       if (entry.value->'flag'->>'run')::int>=boundary then
         r.moves:=jsonb_set(r.moves,array[entry.key,'flag','run'],to_jsonb((entry.value->'flag'->>'run')::int+delta));
       end if;
     end loop;
   end if;
$code$||split_part(body,'elsif p_action=''save'' then',2);
  body:=replace(body,'set runs=p_input','set moves=r.moves, flags=r.flags, runs=p_input');
  body:=replace(body,'r.plays:=''[]'';', 'r.flags:=''[]''; r.moves:=''{}''; r.history:=''[]''; r.plays:=''[]'';');
  body:=replace(body,'''pending'',coalesce(r.pending_attribution', $code$'flags',coalesce(r.flags,'[]'),'moves',coalesce(r.moves,'{}'),'history',coalesce(r.history,'[]'),'pending',coalesce(r.pending_attribution$code$);
  if position('op text;' in body)=0 or position('r.history:=' in body)=0 or position('set moves=r.moves' in body)=0
    or position('''save'',''review''' in body)=0 or position('r.flags:=''[]''' in body)=0
    or position('''history'',coalesce' in body)=0 then raise exception 'Unexpected tracking function'; end if;
  execute body;
end $migration$;
