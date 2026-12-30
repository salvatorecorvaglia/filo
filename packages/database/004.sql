alter table projects add column settings jsonb, add column revision int not null default 0;
alter table tasks add column extras jsonb not null default '{}', add column complete boolean not null default false;
update tasks set complete=true where status='Done';
create or replace function track_flow() returns trigger language plpgsql as $$
begin
 new.complete=new.status='Done' or exists(
 select 1 from projects p cross join lateral jsonb_array_elements(p.settings->'columns') c
 where p.id=new.project and c->>'id'=new.status and (c->>'complete')::boolean);
 if new.complete then
   if tg_op='INSERT' or not old.complete then new.done_at=clock_timestamp(); end if;
 else
   if tg_op='UPDATE' and old.complete then new.started_at=null; end if;
   if new.status not in ('Ready','Backlog') then new.started_at=coalesce(new.started_at,clock_timestamp()); end if;
   new.done_at=null;
 end if;
 return new;
end $$;
