begin;

-- Keep the (team_id, user_id) primary key. Each approved account still
-- identifies just one player per team, even when the player has two logins.
alter table public.team_player_accounts
  drop constraint team_player_accounts_team_id_player_id_key;

-- Preserve the roster's account_linked lookup and foreign key index.
create index team_player_accounts_by_player
  on public.team_player_accounts (team_id, player_id);

commit;
