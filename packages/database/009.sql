alter table sessions add column session_id uuid not null default gen_random_uuid() unique;
create index sessions_account on sessions(account);
create index invites_expiry on invites(expires);
alter table agents add column token_expires timestamptz, add column token_last_used timestamptz;
create table security_events(
  recorded timestamptz not null default clock_timestamp(),
  actor uuid not null references accounts,
  project uuid references projects,
  action text not null,
  subject uuid
);
create index security_events_time on security_events(recorded desc);
