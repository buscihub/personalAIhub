-- Task 1.3: notes (design doc §3.3, §3.4). Same shape as tasks in areas_tasks.

-- ---------------------------------------------------------------------------
-- Enum. The declared order is the sort order.
-- ---------------------------------------------------------------------------
create type public.note_status as enum ('idea', 'in_progress', 'archived');

-- ---------------------------------------------------------------------------
-- Table
-- ---------------------------------------------------------------------------
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null constraint notes_title_not_blank check (title ~ '\S'),
  -- Markdown, as it was written: it is made safe when it is shown, not when it is stored.
  body text,
  -- It ends up in an href: a javascript: address must not be storable, whoever writes the row.
  -- ~* ignores case; $ is the very end of the text, so a trailing line break is refused too.
  url text constraint notes_url_http check (url ~* '^https?://\S+$'),
  status public.note_status not null default 'idea',
  area_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Foreign key checks bypass RLS: with area_id alone a note could point to another user's area.
  -- With area_id null the constraint is not checked (match simple): a note can have no area.
  constraint notes_area_id_user_id_fkey
    foreign key (area_id, user_id) references public.areas (id, user_id)
);

-- Lists by status, last change first; user_id first also serves RLS and the cascade from auth.users.
create index notes_user_id_status_updated_at_idx
  on public.notes (user_id, status, updated_at desc);
-- Postgres does not index the referencing side of a foreign key by itself.
create index notes_area_id_user_id_idx on public.notes (area_id, user_id);

-- ---------------------------------------------------------------------------
-- Trigger: the function of areas_tasks, so no new function (and no new execute to revoke).
-- ---------------------------------------------------------------------------
create trigger notes_set_updated_at
before update on public.notes
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Grants. Start from nothing (Supabase's default privileges give everything to anon and
-- authenticated), then only what is needed.
-- ---------------------------------------------------------------------------
revoke all on table public.notes from public, anon, authenticated, service_role;

grant select, insert, update, delete on table public.notes to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security. Permissive policies: own rows only, one per operation.
-- Restrictive policy: ANDed with the others, so nothing passes without aal2.
-- ---------------------------------------------------------------------------
alter table public.notes enable row level security;

create policy notes_select_own on public.notes
for select to authenticated
using (user_id = (select auth.uid()));

create policy notes_insert_own on public.notes
for insert to authenticated
with check (user_id = (select auth.uid()));

create policy notes_update_own on public.notes
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy notes_delete_own on public.notes
for delete to authenticated
using (user_id = (select auth.uid()));

create policy notes_require_aal2 on public.notes
as restrictive
for all to authenticated
using (((select auth.jwt()) ->> 'aal') = 'aal2')
with check (((select auth.jwt()) ->> 'aal') = 'aal2');
