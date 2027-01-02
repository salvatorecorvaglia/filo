alter table invites alter column expires set default now()+interval '24 hours';
