create index if not exists activity_project_order on activity(project,id desc);
create index if not exists tasks_project_order on tasks(project,position,num);
create index if not exists tasks_project_status on tasks(project,status,position,num);
create index if not exists tasks_sprint on tasks(sprint) where sprint is not null;
create index if not exists sessions_expiry on sessions(expires);
alter table sessions add column session_id uuid not null default gen_random_uuid() unique;
create index sessions_account on sessions(account);
create index invites_expiry on invites(expires);
create table security_events(
  recorded timestamptz not null default clock_timestamp(),
  actor uuid not null references accounts,
  project uuid references projects,
  action text not null,
  subject uuid
);
create index security_events_time on security_events(recorded desc);
