-- Task 1.11: the kind of a note apart from its status (ADR-0014, design doc §3.3). The notes
-- migration is already applied in the cloud: it stays as it is, this one changes the table.
-- Grants and policies of notes are per table, not per column: nothing to add for the new column.
-- One way only: "idea" and "in progress" both become active, and that difference is not kept.

-- ---------------------------------------------------------------------------
-- Enums. The declared order is the sort order.
-- ---------------------------------------------------------------------------
create type public.note_kind as enum ('idea', 'resource', 'note');

-- Postgres cannot remove a value from an enum: a new type takes the place of the old one.
alter type public.note_status rename to note_status_old;
create type public.note_status as enum ('active', 'archived');

-- ---------------------------------------------------------------------------
-- Status: idea and in_progress both become active. The default goes first: it is of the old type.
-- An "alter column type" rewrites the table and its indexes in place: the trigger on updated_at
-- does not run (it is a row trigger on update, not a rewrite), so no note looks changed.
-- ---------------------------------------------------------------------------
alter table public.notes alter column status drop default;
alter table public.notes
  alter column status type public.note_status
  using (case status when 'archived' then 'archived' else 'active' end)::public.note_status;
alter table public.notes alter column status set default 'active';

drop type public.note_status_old;

-- ---------------------------------------------------------------------------
-- Kind. Added with default 'idea', so the existing rows (all born as an "Idea") get it without
-- an update (no trigger, updated_at unchanged); then the default for new notes is 'note'.
-- ---------------------------------------------------------------------------
alter table public.notes
  add column kind public.note_kind not null default 'idea';
alter table public.notes alter column kind set default 'note';

-- The functions of the Inbox (inbox_items migration) insert a note without kind or status, and
-- compare the status only with 'archived': they work unchanged with the new types.
