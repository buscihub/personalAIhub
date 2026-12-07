-- Tasks 1.4 and 1.9: inbox_items, the sorting functions and their undo (design doc §3.3, §3.4,
-- ADR-0011).

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table public.inbox_items (
  -- The browser may choose the id: retrying a capture with the same id makes no second row.
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text text not null constraint inbox_items_text_not_blank check (text ~ '\S'),
  -- Where it was captured: the app itself for now. Free text, the list of sources is still open.
  source text not null default 'web',
  processed_at timestamptz,
  result_type text,
  -- Not a foreign key, on purpose (ADR-0011): history, it survives the task or note it names.
  result_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The only three states: to be sorted, sorted, discarded. A check lets through not only true but
  -- also null, so "result_type is not null" is spelled out: without it "processed, but nobody knows
  -- how" would be null, and pass.
  constraint inbox_items_state check (
    (processed_at is null and result_type is null and result_id is null)
    or (
      processed_at is not null
      and result_type is not null
      and (
        (result_type in ('task', 'note', 'event') and result_id is not null)
        or (result_type = 'discarded' and result_id is null)
      )
    )
  )
);

-- Items to be sorted (processed_at is null) by age, and the discarded ones by when; user_id first
-- also serves RLS and the cascade from auth.users.
create index inbox_items_user_id_processed_at_created_at_idx
  on public.inbox_items (user_id, processed_at, created_at);

-- From a task or a note to the item it came from. Sorted items are never deleted: they only grow.
create index inbox_items_user_id_result_id_idx
  on public.inbox_items (user_id, result_id)
  where result_id is not null;

-- ---------------------------------------------------------------------------
-- Triggers: the function of areas_tasks, and the history of what was sorted.
-- ---------------------------------------------------------------------------
create trigger inbox_items_set_updated_at
before update on public.inbox_items
for each row execute function public.set_updated_at();

-- A sorted item does not change, whoever writes it (service_role skips RLS, not triggers). The one
-- way out is back to be sorted, when its task or note is no longer there.
--
-- security invoker: the caller's RLS decides which tasks and notes are seen here. It cannot hide the
-- one that matters: whoever may update the item is its owner with aal2, and the policies of tasks
-- and notes show such a session all of its rows (and user_id cannot change, so a row cannot be put
-- out of sight); service_role and the table owner see every row. What stays hidden is a row of
-- someone else, named by a made-up result_id: it counts as missing, and only the caller's own item
-- is reopened. As definer the answer would tell whether that row exists.
--
-- Volatile (the default), so that the select sees what this same transaction has just deleted.
create function public.protect_sorted_inbox_item()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  -- The only row allowed: the old one, to be sorted again. Whole rows are compared, so a column
  -- added one day is covered too.
  v_reopened public.inbox_items := old;
begin
  v_reopened.processed_at := null;
  v_reopened.result_type := null;
  v_reopened.result_id := null;
  -- Left out of the comparison: the result does not depend on which trigger runs first.
  v_reopened.updated_at := new.updated_at;

  if new is distinct from v_reopened
    -- Only these two go back. Events have no table yet (phase 3): what cannot be checked stays.
    or not (
      (
        old.result_type = 'task'
        and not exists (select 1 from public.tasks as t where t.id = old.result_id)
      )
      or (
        old.result_type = 'note'
        and not exists (select 1 from public.notes as n where n.id = old.result_id)
      )
    )
  then
    raise exception 'a sorted inbox item cannot be changed' using errcode = 'PT409';
  end if;
  return new;
end;
$$;

-- Nobody calls it directly: firing a trigger does not need execute on its function.
revoke all on function public.protect_sorted_inbox_item()
  from public, anon, authenticated, service_role;

-- The condition is on the old row: sorting, discarding and restoring start from another state and
-- do not come here. To be sorted is null, and "null <> ..." is not true. Any other type is sorted,
-- one that does not exist yet included.
-- Before triggers run by name: this one, then set_updated_at, which only writes updated_at.
create trigger inbox_items_protect_sorted
before update on public.inbox_items
for each row
when (old.result_type <> 'discarded')
execute function public.protect_sorted_inbox_item();

-- ---------------------------------------------------------------------------
-- Grants. Start from nothing (Supabase's default privileges give everything to anon and
-- authenticated), then only what is needed.
-- ---------------------------------------------------------------------------
revoke all on table public.inbox_items from public, anon, authenticated, service_role;

grant select, insert, update, delete on table public.inbox_items to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security. Permissive policies: own rows only, one per operation.
-- Restrictive policy: ANDed with the others, so nothing passes without aal2.
-- ---------------------------------------------------------------------------
alter table public.inbox_items enable row level security;

create policy inbox_items_select_own on public.inbox_items
for select to authenticated
using (user_id = (select auth.uid()));

create policy inbox_items_insert_own on public.inbox_items
for insert to authenticated
with check (user_id = (select auth.uid()));

create policy inbox_items_update_own on public.inbox_items
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy inbox_items_delete_own on public.inbox_items
for delete to authenticated
using (user_id = (select auth.uid()) and result_type = 'discarded');

create policy inbox_items_require_aal2 on public.inbox_items
as restrictive
for all to authenticated
using (((select auth.jwt()) ->> 'aal') = 'aal2')
with check (((select auth.jwt()) ->> 'aal') = 'aal2');

-- ---------------------------------------------------------------------------
-- Sorting, one function per destination (ADR-0011). A function call is one transaction: the new
-- row and the mark on the item are both there, or neither is.
-- security invoker: they run as the caller, so RLS and aal2 hold on every statement inside.
-- The p_ names cannot be mistaken for columns. The defaults make the optional fields optional in
-- the generated types too.
--
-- The lock: "for update" makes a second call on the same item wait for the first one, and then
-- check processed_at again on the row as it is now; it finds it sorted, and fails. Under RLS
-- "for update" also asks for the update policies: what is locked here can be marked below.
-- PT409: PostgREST answers 409 (conflict). One error for an item already sorted or discarded,
-- deleted, of someone else, or seen from aal1: the caller cannot tell them apart.
-- ---------------------------------------------------------------------------
create function public.sort_inbox_item_to_task(
  p_item_id uuid,
  p_title text,
  p_notes text default null,
  p_priority public.task_priority default null,
  p_due_date date default null,
  p_area_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_task_id uuid;
begin
  perform 1
  from public.inbox_items as i
  where i.id = p_item_id and i.processed_at is null
  for update;
  if not found then
    raise exception 'inbox item is not to be sorted' using errcode = 'PT409';
  end if;

  insert into public.tasks (title, notes, priority, due_date, area_id)
  values (p_title, p_notes, p_priority, p_due_date, p_area_id)
  returning id into v_task_id;

  update public.inbox_items
  set processed_at = now(), result_type = 'task', result_id = v_task_id
  where id = p_item_id;

  return v_task_id;
end;
$$;

create function public.sort_inbox_item_to_note(
  p_item_id uuid,
  p_title text,
  p_body text default null,
  p_url text default null,
  p_area_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_note_id uuid;
begin
  perform 1
  from public.inbox_items as i
  where i.id = p_item_id and i.processed_at is null
  for update;
  if not found then
    raise exception 'inbox item is not to be sorted' using errcode = 'PT409';
  end if;

  insert into public.notes (title, body, url, area_id)
  values (p_title, p_body, p_url, p_area_id)
  returning id into v_note_id;

  update public.inbox_items
  set processed_at = now(), result_type = 'note', result_id = v_note_id
  where id = p_item_id;

  return v_note_id;
end;
$$;

-- Postgres gives execute on a new function to everyone, and Supabase to each API role by name.
revoke all on function public.sort_inbox_item_to_task(
  uuid, text, text, public.task_priority, date, uuid
) from public, anon, authenticated, service_role;
revoke all on function public.sort_inbox_item_to_note(uuid, text, text, text, uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.sort_inbox_item_to_task(
  uuid, text, text, public.task_priority, date, uuid
) to authenticated;
grant execute on function public.sort_inbox_item_to_note(uuid, text, text, text, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- "Back to the Inbox", one function per kind (ADR-0011): the task or the note is deleted and its
-- item is to be sorted again, with its own text. One transaction, security invoker: as above.
--
-- The locks, always in this order: the task or note, then the item.
-- - The first makes a concurrent "done", deletion or second call wait, or waits for it and then
--   checks the row again as it is now: what was completed meanwhile is refused, not deleted.
-- - No deadlock with the sorting, which locks the item first: the row it adds is new, nobody else
--   can have a lock on it. The trigger above takes no lock on tasks and notes.
--
-- PT409 again, one error for a task completed (a note archived), missing, not born from the Inbox,
-- of someone else, or seen from aal1.
--
-- If the delete removed nothing (a narrower policy, one day) the trigger would refuse the update
-- and undo everything. Two items can name the same task only if one was written by hand: they both
-- go back, since neither has its task any more.
-- ---------------------------------------------------------------------------
create function public.return_task_to_inbox(p_task_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1
  from public.tasks as t
  where t.id = p_task_id and t.status <> 'done'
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

create function public.return_note_to_inbox(p_note_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1
  from public.notes as n
  where n.id = p_note_id and n.status <> 'archived'
  for update;
  if not found then
    raise exception 'note cannot go back to the inbox' using errcode = 'PT409';
  end if;

  perform 1
  from public.inbox_items as i
  where i.result_type = 'note' and i.result_id = p_note_id
  for update;
  if not found then
    raise exception 'note cannot go back to the inbox' using errcode = 'PT409';
  end if;

  delete from public.notes where id = p_note_id;

  update public.inbox_items
  set processed_at = null, result_type = null, result_id = null
  where result_type = 'note' and result_id = p_note_id;
end;
$$;

revoke all on function public.return_task_to_inbox(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.return_note_to_inbox(uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.return_task_to_inbox(uuid) to authenticated;
grant execute on function public.return_note_to_inbox(uuid) to authenticated;
