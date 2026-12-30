alter table projects add column doing int not null default 0, add column review int not null default 0;
create table sprints(
 project uuid references projects not null,
 id serial primary key,
 name text not null,goal text not null,
 starts date not null, ends date not null check(ends>=starts),
 capacity int not null,
 state text not null default 'planned' check(state in ('planned','active','closed')),
 committed int, delivered int, finished timestamptz,
 unique(project,id)
);
create unique index active_project on sprints(project) where state='active';
alter table tasks add column sprint int, add column points int,
 add column started_at timestamptz, add column done_at timestamptz,
 add foreign key(project,sprint) references sprints(project,id);
create table burn(
 id serial primary key,sprint int not null references sprints, recorded timestamptz not null default clock_timestamp(), remaining int not null
);
create index burn_sprint on burn(sprint,id);
create function track_flow() returns trigger language plpgsql as $$
begin
 if new.status in ('In progress','Review') then
   new.started_at=coalesce(new.started_at,clock_timestamp());
 end if;
 if new.status='Done' then
   if tg_op='INSERT' or old.status!='Done' then new.done_at=clock_timestamp(); end if;
 else
   if tg_op='UPDATE' and old.status='Done' then
     new.started_at=case when new.status in ('In progress','Review') then clock_timestamp() end;
   end if;
   new.done_at=null;
 end if;
 return new;
end $$;
create trigger flow before insert or update of status on tasks for each row execute function track_flow();
