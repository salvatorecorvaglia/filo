-- Activity is append-only. Backfill once and aggregate bulk inserts per task.
alter table tasks add column comment_count int not null default 0;
update tasks t set comment_count=c.total
from (select project,num,count(*)::int total from activity where kind='comment' group by project,num) c
where t.project=c.project and t.num=c.num;

create function count_task_comments() returns trigger language plpgsql as $$
begin
  update tasks t set comment_count=t.comment_count+c.total
  from (select project,num,count(*)::int total from inserted where kind='comment' group by project,num) c
  where t.project=c.project and t.num=c.num;
  return null;
end $$;
create trigger activity_comments after insert on activity
referencing new table as inserted for each statement execute function count_task_comments();
