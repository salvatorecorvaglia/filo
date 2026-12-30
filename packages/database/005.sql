alter table organization add column paused boolean not null default false;
create table providers (
 project uuid primary key references projects,
 endpoint text not null, model text not null, secret text, retries int not null, timeout int not null, workers int not null
);
create table agents (
 id uuid primary key references accounts,
 project uuid not null references projects,
 name text not null, specialty text not null, instructions text not null, mode text not null,
 trigger_mode text not null, enabled boolean not null default true,
 token_hash text unique, unique(project,id)
);
create unique index agent_names on agents(project,lower(name));
create table runs (
 id uuid primary key default gen_random_uuid(),project uuid not null,
 agent uuid not null, num int, version int, sprint int references sprints,
 state text not null default 'queued',created timestamptz not null default now(),updated timestamptz not null default now(),
 attempts int not null default 0, lease uuid, requester uuid not null references accounts,
 output jsonb, error text, tokens int, reviewer uuid references accounts,
 foreign key(project,num) references tasks(project,num),
 foreign key(project,agent) references agents(project,id),
 check((num is null)<>(sprint is null))
);
create index run_queue on runs(state,created);
create unique index active_task_run on runs(project,num) where state in ('queued','working');
create unique index active_plan_run on runs(project,sprint) where state in ('queued','working');
create table agent_requests(agent uuid references agents, request uuid, response jsonb not null, primary key(agent,request));
alter table tasks add column parent int, add foreign key(project,parent) references tasks(project,num);
