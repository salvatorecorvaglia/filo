alter table invites add column invite_id uuid not null default gen_random_uuid() unique;
create index invites_project_expiry on invites(project,expires);
create index memberships_project on memberships(project);
