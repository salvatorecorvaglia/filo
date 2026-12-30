alter table projects add column code text unique, add column counter int not null default 0;
create table tasks (
 project uuid references projects not null,
 num int not null,
 title text not null,
 description text not null,
 status text not null,
 priority text not null,
 assignee uuid references accounts,
 due date,
 labels text not null,
 version int not null default 1,
 position int not null,
 archived boolean not null default false,
 primary key(project,num)
);
create table activity (
 id serial primary key,
 project uuid not null,
 num int not null,
 actor uuid not null references accounts,
 created timestamptz not null default now(),
 kind text not null,
 body text not null,
 foreign key(project,num) references tasks
);
create index activity_task on activity(project,num,id);
