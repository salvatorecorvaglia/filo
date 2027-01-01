-- Written atomically with the mutation, under the existing project row lock.
create table mutation_receipts (
  project uuid not null references projects,
  actor uuid not null references accounts,
  operation uuid not null,
  fingerprint text not null,
  response jsonb not null,
  recorded timestamptz not null default clock_timestamp(),
  primary key (project,actor,operation)
);
create index mutation_receipts_recorded on mutation_receipts(recorded);
