-- Match production's public-table defaults without changing application CRUD.
alter default privileges for role postgres in schema public
  revoke truncate, references, trigger on tables from anon, authenticated, service_role;
do $$
declare t record;
begin
  for t in select distinct table_name from information_schema.table_privileges
    where table_schema='public' and grantee='service_role'
      and privilege_type in ('TRUNCATE','REFERENCES','TRIGGER')
  loop
    execute format('revoke truncate, references, trigger on table public.%I from service_role',t.table_name);
  end loop;
end $$;
