-- Task 1.12: the reason of a skipped task, and "back to the Inbox" for open tasks only (ADR-0015,
-- design doc §3.3). The value 'skipped' comes from the previous migration, already committed.
-- Grants and policies of tasks are per table, not per column: nothing to add for the new column.

-- ---------------------------------------------------------------------------
-- Column. Nullable, no default: the existing rows get null without being rewritten or updated
-- (no trigger runs, updated_at unchanged).
-- A reason is there only on a skipped task, and it is not blank: at least one character that is
-- not white space, like the titles (btrim would only strip plain spaces). A check lets null
-- through, so "no reason" is always allowed.
-- ---------------------------------------------------------------------------
alter table public.tasks
  add column skip_reason text
  constraint tasks_skip_reason_only_when_skipped check (
    skip_reason is null or (status = 'skipped' and skip_reason ~ '\S')
  );

-- ---------------------------------------------------------------------------
-- Trigger: whoever takes a task out of "skipped" does not carry an old reason with them. Same
-- pattern as set_task_completed_at: the database owns the column, whoever writes the row
-- (service_role skips RLS, not triggers). Before triggers run before the checks, so a reason sent
-- with any other status is cleared, not refused: the check stays as the guarantee if the trigger
-- is ever dropped or skipped.
-- completed_at needs nothing: set_task_completed_at already clears it for every status but done.
-- ---------------------------------------------------------------------------
create function public.clear_task_skip_reason()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.status <> 'skipped' then
    new.skip_reason := null;
  end if;
  return new;
end;
$$;

-- Nobody calls it directly: firing a trigger does not need execute on its function.
revoke all on function public.clear_task_skip_reason()
  from public, anon, authenticated, service_role;

create trigger tasks_clear_skip_reason
before insert or update on public.tasks
for each row execute function public.clear_task_skip_reason();

-- ---------------------------------------------------------------------------
-- "Back to the Inbox" for open tasks only: a skipped task, like a done one, is closed and stays.
-- Same function as in the inbox_items migration (already applied in the cloud, so it is replaced
-- here, not edited there), with one change: the status in the first lock, from "<> 'done'" to
-- "in ('todo', 'in_progress')". A list of the open statuses, not of the closed ones: a status
-- added one day is refused until someone decides otherwise.
-- "create or replace" keeps the owner and the privileges of the function (execute for
-- authenticated only): no grant to repeat.
-- ---------------------------------------------------------------------------
create or replace function public.return_task_to_inbox(p_task_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1
  from public.tasks as t
  where t.id = p_task_id and t.status in ('todo', 'in_progress')
  for update;
  if not found then
    raise exception 'task cannot go back to the inbox' using errcode = 'PT409';
  end if;

  perform 1
  from public.inbox_items as i
  where i.result_type = 'task' and i.result_id = p_task_id
  for update;
  if not found then
    raise exception 'task cannot go back to the inbox' using errcode = 'PT409';
  end if;

  delete from public.tasks where id = p_task_id;

  update public.inbox_items
  set processed_at = null, result_type = null, result_id = null
  where result_type = 'task' and result_id = p_task_id;
end;
$$;
