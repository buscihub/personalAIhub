-- Task 1.13: abandoned notes and their reason (ADR-0015, ADR-0016, design doc §3.3). A note is
-- active or abandoned: there is no archive any more.
-- The status type changes here, not in the note_kind migration: that one is already applied in the
-- cloud, and an applied migration is never edited (rule 4, ADR-0016), because the cloud would
-- never run the new version.
-- Grants and policies of notes are per table, not per column: nothing to add for the new column.
-- One way only: "archived" becomes abandoned without a reason, and that difference is not kept.

-- ---------------------------------------------------------------------------
-- Enum. Postgres cannot remove a value from an enum: a new type takes the place of the old one.
-- A type created in this same transaction can be used right away: the limit of a migration
-- transaction is on "alter type ... add value", whose new value cannot be used before commit.
-- ---------------------------------------------------------------------------
alter type public.note_status rename to note_status_old;
create type public.note_status as enum ('active', 'abandoned');

-- ---------------------------------------------------------------------------
-- Status: archived becomes abandoned, active stays active. The default goes first: it is of the
-- old type. An "alter column type" rewrites the table and its indexes (the index on user_id,
-- status, updated_at is rebuilt) in place: the trigger on updated_at does not run (it is a row
-- trigger on update, not a rewrite), so no note looks changed.
-- Nothing else depends on the type: no function takes or returns it, no view, no policy uses it.
-- ---------------------------------------------------------------------------
alter table public.notes alter column status drop default;
alter table public.notes
  alter column status type public.note_status
  using (case status when 'archived' then 'abandoned' else 'active' end)::public.note_status;
alter table public.notes alter column status set default 'active';

drop type public.note_status_old;

-- ---------------------------------------------------------------------------
-- "Back to the Inbox" for active notes only. The function of the inbox_items migration (already
-- applied in the cloud, so it is replaced here, not edited there) compares the status with
-- 'archived', which the new type does not have: PL/pgSQL checks that comparison only when the
-- function runs, so without this it would fail at every call. One change: "<> 'archived'" becomes
-- "= 'active'". A list of what may go back, not of what may not: a status added one day is refused
-- until someone decides otherwise.
-- "create or replace" keeps the owner and the privileges of the function (execute for
-- authenticated only): no grant to repeat. Security invoker and the empty search_path are part
-- of the definition, repeated here as they were.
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

-- ---------------------------------------------------------------------------
-- Column. Nullable, no default: the existing rows get null without being rewritten or updated
-- (no trigger runs, updated_at unchanged). The notes that were archived become abandoned without
-- a reason, which the check allows.
-- A reason is there only on an abandoned note, and it is not blank: at least one character that is
-- not white space, like the titles (btrim would only strip plain spaces). A check lets null
-- through, so "no reason" is always allowed.
-- ---------------------------------------------------------------------------
alter table public.notes
  add column abandon_reason text
  constraint notes_abandon_reason_only_when_abandoned check (
    abandon_reason is null or (status = 'abandoned' and abandon_reason ~ '\S')
  );

-- ---------------------------------------------------------------------------
-- Trigger: whoever makes a note active again does not carry an old reason with it. Same pattern
-- as clear_task_skip_reason: the database owns the column, whoever writes the row (service_role
-- skips RLS, not triggers). Before triggers run before the checks, so a reason sent with any other
-- status is cleared, not refused: the check stays as the guarantee if the trigger is ever dropped
-- or skipped.
-- ---------------------------------------------------------------------------
create function public.clear_note_abandon_reason()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.status <> 'abandoned' then
    new.abandon_reason := null;
  end if;
  return new;
end;
$$;

-- Nobody calls it directly: firing a trigger does not need execute on its function.
revoke all on function public.clear_note_abandon_reason()
  from public, anon, authenticated, service_role;

create trigger notes_clear_abandon_reason
before insert or update on public.notes
for each row execute function public.clear_note_abandon_reason();
