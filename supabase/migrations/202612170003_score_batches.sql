-- A lost response can cover several plays, including a basket and its undo.
-- Retain the receipt in the same transaction as the score updates.
create table team_private.score_batch_receipts (
  game_id uuid references public.games(id) on delete cascade,
  batch_id uuid,
  payload_hash text not null,
  primary key (game_id,batch_id)
);
alter table team_private.score_batch_receipts enable row level security;
revoke all on team_private.score_batch_receipts from public,anon,authenticated;

create function public.web_score_batch(p_team_id uuid,p_game_id uuid,p_batch uuid,p_updates jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor uuid:=team_private.member_actor(p_team_id);
  g public.games;
  fingerprint text:=encode(sha256(convert_to(p_updates::text,'UTF8')),'hex');
  receipt text;
  item jsonb;
begin
  if p_batch is null or jsonb_typeof(p_updates) is distinct from 'array'
     or jsonb_array_length(p_updates) not between 1 and 32 or octet_length(p_updates::text)>32000 then
    raise exception 'Invalid score batch' using errcode='22023';
  end if;
  select * into g from public.games where id=p_game_id and team_id=p_team_id for update;
  if not found or g.box_user_id is distinct from actor or not team_private.game_seat_eligible(p_team_id,actor,'box')
    or exists(select 1 from jsonb_array_elements(p_updates) u where (u->>'seat')::bigint is distinct from g.box_seat_revision) then
    raise exception 'Current box recorder required' using errcode='42501';
  end if;
  select payload_hash into receipt from team_private.score_batch_receipts
    where game_id=p_game_id and batch_id=p_batch;
  if found then
    if receipt<>fingerprint then raise exception 'Batch changed' using errcode='PT409'; end if;
  else
    for item in select value from jsonb_array_elements(p_updates) loop
      perform public.web_plus_minus(p_team_id,p_game_id,'score',item);
    end loop;
    insert into team_private.score_batch_receipts values (p_game_id,p_batch,fingerprint);
  end if;
  return public.web_plus_minus(p_team_id,p_game_id,'revision');
end $$;
revoke all on function public.web_score_batch(uuid,uuid,uuid,jsonb) from public,anon;
grant execute on function public.web_score_batch(uuid,uuid,uuid,jsonb) to authenticated;
notify pgrst,'reload schema';
