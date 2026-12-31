alter table providers add column revision integer not null default 1;
alter table agents add column revision integer not null default 1;
