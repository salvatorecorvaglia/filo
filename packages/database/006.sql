create index if not exists activity_project_order on activity(project,id desc);
create index if not exists tasks_project_order on tasks(project,position,num);
create index if not exists tasks_project_status on tasks(project,status,position,num);
create index if not exists tasks_sprint on tasks(sprint) where sprint is not null;
create index if not exists runs_project_order on runs(project,created desc);
create index if not exists runs_task on runs(project,num,created desc);
create index if not exists sessions_expiry on sessions(expires);
