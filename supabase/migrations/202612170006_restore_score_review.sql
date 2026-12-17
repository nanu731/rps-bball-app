-- Reversing an attribution must not silently approve the arrival lineup.
do $migration$
declare
  body text:=pg_get_functiondef('public.web_plus_minus(uuid,uuid,text,jsonb)'::regprocedure);
begin
  body:=replace(body,'r.moves:=r.moves-entry.key;', $code$
       if next_plays->(entry.key::int)<>'[0,0]'::jsonb then
         r.pending_attribution:=r.pending_attribution||jsonb_build_array(entry.key::int);
       end if;
       r.moves:=r.moves-entry.key;$code$);
  body:=replace(body,'r.moves:=r.moves-i::text;', $code$
     if r.plays->i<>'[0,0]'::jsonb then
       r.pending_attribution:=r.pending_attribution||jsonb_build_array(i);
     end if;
     r.moves:=r.moves-i::text;$code$);
  if position('jsonb_build_array(entry.key::int)' in body)=0 or position('jsonb_build_array(i);' in body)=0 then
    raise exception 'Unknown review contract';
  end if;
  execute body;
end $migration$;
