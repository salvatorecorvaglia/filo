create table extensions (
  project uuid not null references projects(id),
  slug text not null,
  manifest jsonb not null,
  borrowed jsonb not null default '[]',
  installed_by uuid not null references accounts(id),
  installed_at timestamptz not null default now(),
  primary key(project, slug)
);
