-- Leave pre-upgrade sessions intact with unknown sign-in details.
alter table sessions add column signed_in_at timestamptz,
  add column device varchar(64);
alter table sessions alter column signed_in_at set default now();
