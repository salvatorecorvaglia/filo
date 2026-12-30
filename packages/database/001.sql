create table organization(id int primary key check(id=1), name text not null);
create table accounts(id uuid primary key default gen_random_uuid(),email text unique not null,name text not null,password text not null, role text not null check(role in ('Owner','Admin','Member')));
create table projects(id uuid primary key default gen_random_uuid(),name text unique not null);
create table memberships(account uuid references accounts,project uuid references projects,role text check(role in ('Lead','Member','Viewer')) not null,primary key(account,project));
create table sessions(token text primary key, account uuid references accounts,expires timestamptz default now()+interval '7 days');
create table invites(token text primary key, project uuid references projects,role text not null,expires timestamptz default now()+interval '48 hours');
