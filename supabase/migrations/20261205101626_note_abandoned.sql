-- Task 1.13: the reason of an abandoned note (ADR-0015, ADR-0016, design doc §3.3). The value
-- 'abandoned' is already in note_status (note_kind migration): no enum to change here.
-- Grants and policies of notes are per table, not per column: nothing to add for the new column.
-- return_note_to_inbox needs nothing: note_kind already limits it to active notes.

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
