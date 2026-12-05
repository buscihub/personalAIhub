-- Task 1.11: the kind of a note apart from its status (ADR-0014, design doc §3.3). The notes
-- migration is already applied in the cloud: it stays as it is, this one changes the table.
-- Task 1.13 changed this file before it reached the cloud (ADR-0016, rule 4): a note is active or
-- abandoned, there is no archive.
-- Grants and policies of notes are per table, not per column: nothing to add for the new column.
-- One way only: "idea" and "in progress" both become active, "archived" becomes abandoned (no
-- reason: the abandon_reason column comes later), and those differences are not kept.

-- ---------------------------------------------------------------------------
-- Enums. The declared order is the sort order.
-- ---------------------------------------------------------------------------
create type public.note_kind as enum ('idea', 'resource', 'note');

-- Postgres cannot remove a value from an enum: a new type takes the place of the old one.
alter type public.note_status rename to note_status_old;
create type public.note_status as enum ('active', 'abandoned');

-- ---------------------------------------------------------------------------
-- Status: archived becomes abandoned, idea and in_progress both become active. The default goes
-- first: it is of the old type.
-- An "alter column type" rewrites the table and its indexes in place: the trigger on updated_at
-- does not run (it is a row trigger on update, not a rewrite), so no note looks changed.
-- ---------------------------------------------------------------------------
alter table public.notes alter column status drop default;
alter table public.notes
  alter column status type public.note_status
  using (case status when 'archived' then 'abandoned' else 'active' end)::public.note_status;
alter table public.notes alter column status set default 'active';

drop type public.note_status_old;

-- ---------------------------------------------------------------------------
-- Kind. Added with default 'idea', so the existing rows (all born as an "Idea") get it without
-- an update (no trigger, updated_at unchanged); then the default for new notes is 'note'.
-- ---------------------------------------------------------------------------
alter table public.notes
  add column kind public.note_kind not null default 'idea';
alter table public.notes alter column kind set default 'note';

-- ---------------------------------------------------------------------------
-- "Back to the Inbox" for active notes only. The function of the inbox_items migration (already
-- applied in the cloud, so it is replaced here, not edited there) compares the status with
-- 'archived', which the new type does not have: PL/pgSQL checks that comparison only when the
-- function runs, so without this it would fail at every call. One change: "<> 'archived'" becomes
-- "= 'active'". A list of what may go back, not of what may not: a status added one day is refused
-- until someone decides otherwise.
-- "create or replace" keeps the owner and the privileges of the function (execute for
-- authenticated only): no grant to repeat.
-- The other functions of the Inbox insert a note without kind or status: they work unchanged.
-- ---------------------------------------------------------------------------
create or replace function public.return_note_to_inbox(p_note_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1
  from public.notes as n
  where n.id = p_note_id and n.status = 'active'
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
