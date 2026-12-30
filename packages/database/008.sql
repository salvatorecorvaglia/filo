alter table agent_requests add column payload_hash text;

-- Task versions and run leases must change in the same transaction.
create function invalidate_task_runs() returns trigger language plpgsql as $$
declare invalidated uuid;
begin
  for invalidated in
    update runs set state='failed', error='Task changed', updated=now(), lease=null
    where project=new.project and num=new.num and state in ('queued','working')
      and version is distinct from new.version
    returning id
  loop
    perform pg_notify('filo_abort', invalidated::text);
  end loop;
  return new;
end $$;

create trigger task_run_version after update of version on tasks
for each row when (old.version is distinct from new.version)
execute function invalidate_task_runs();

update runs r set state='failed', error='Task changed', updated=now(), lease=null
from tasks t where r.project=t.project and r.num=t.num
  and r.state in ('queued','working') and r.version is distinct from t.version;
