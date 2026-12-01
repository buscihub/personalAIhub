-- Task 1.1: areas and tasks (design doc §3.3, §3.4).

-- ---------------------------------------------------------------------------
-- Enums. The declared order is the sort order: "order by priority" gives high first.
-- ---------------------------------------------------------------------------
create type public.task_status as enum ('todo', 'in_progress', 'done');
create type public.task_priority as enum ('high', 'medium', 'low');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.areas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- At least one character that is not white space (btrim would only strip plain spaces).
  name text not null constraint areas_name_not_blank check (name ~ '\S'),
  emoji text,
  -- Name of a palette color, not a hex value; the palette is decided in task 1.8.
  color text,
  sort_order integer not null default 0,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Also the index for "my areas" and for the cascade from auth.users (user_id comes first).
  constraint areas_user_id_name_key unique (user_id, name),
  -- Redundant with the primary key, but required as the target of the composite foreign keys.
  constraint areas_id_user_id_key unique (id, user_id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null constraint tasks_title_not_blank check (title ~ '\S'),
  notes text,
  status public.task_status not null default 'todo',
  priority public.task_priority,
  due_date date,
  area_id uuid,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Foreign key checks bypass RLS: with area_id alone a task could point to another user's area.
  -- With area_id null the constraint is not checked (match simple): a task can have no area.
  constraint tasks_area_id_user_id_fkey
    foreign key (area_id, user_id) references public.areas (id, user_id)
);

-- Lists by status and due date; user_id first also serves RLS and the cascade from auth.users.
create index tasks_user_id_status_due_date_idx on public.tasks (user_id, status, due_date);
-- Postgres does not index the referencing side of a foreign key by itself.
create index tasks_area_id_user_id_idx on public.tasks (area_id, user_id);

-- ---------------------------------------------------------------------------
-- Triggers: the database owns updated_at and completed_at, whoever writes the row.
-- ---------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function public.set_task_completed_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.status <> 'done' then
    new.completed_at := null;
  elsif tg_op = 'INSERT' then
    -- A task can be born done: an import may carry its own date.
    new.completed_at := coalesce(new.completed_at, now());
  elsif old.status <> 'done' then
    new.completed_at := now();
  else
    -- Already done: editing the task does not move the completion date.
    new.completed_at := old.completed_at;
  end if;
  return new;
end;
$$;

-- Nobody calls these directly: firing a trigger does not need execute on its function.
revoke all on function public.set_updated_at() from public, anon, authenticated, service_role;
revoke all on function public.set_task_completed_at()
  from public, anon, authenticated, service_role;

create trigger areas_set_updated_at
before update on public.areas
for each row execute function public.set_updated_at();

create trigger tasks_set_updated_at
before update on public.tasks
for each row execute function public.set_updated_at();

create trigger tasks_set_completed_at
before insert or update on public.tasks
for each row execute function public.set_task_completed_at();

-- ---------------------------------------------------------------------------
-- Grants. Supabase's default privileges give everything to anon and authenticated: start from
-- nothing, then grant only what is needed. Areas are archived, never deleted: no delete for
-- anyone (the cascade from auth.users runs as the table owner).
-- ---------------------------------------------------------------------------
revoke all on table public.areas, public.tasks from public, anon, authenticated, service_role;

grant select, insert, update on table public.areas to authenticated, service_role;
grant select, insert, update, delete on table public.tasks to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security. Permissive policies: own rows only, one per operation.
-- Restrictive policy: ANDed with the others, so nothing passes without aal2.
-- (select ...) makes Postgres evaluate the function once per statement, not once per row.
-- ---------------------------------------------------------------------------
alter table public.areas enable row level security;
alter table public.tasks enable row level security;

create policy areas_select_own on public.areas
for select to authenticated
using (user_id = (select auth.uid()));

create policy areas_insert_own on public.areas
for insert to authenticated
with check (user_id = (select auth.uid()));

create policy areas_update_own on public.areas
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- No delete policy on areas, on purpose.

create policy areas_require_aal2 on public.areas
as restrictive
for all to authenticated
using (((select auth.jwt()) ->> 'aal') = 'aal2')
with check (((select auth.jwt()) ->> 'aal') = 'aal2');

create policy tasks_select_own on public.tasks
for select to authenticated
using (user_id = (select auth.uid()));

create policy tasks_insert_own on public.tasks
for insert to authenticated
with check (user_id = (select auth.uid()));

create policy tasks_update_own on public.tasks
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy tasks_delete_own on public.tasks
for delete to authenticated
using (user_id = (select auth.uid()));

create policy tasks_require_aal2 on public.tasks
as restrictive
for all to authenticated
using (((select auth.jwt()) ->> 'aal') = 'aal2')
with check (((select auth.jwt()) ->> 'aal') = 'aal2');

-- ---------------------------------------------------------------------------
-- The 7 starting areas for the users that already exist (in the cloud: the only account).
-- Same statement as supabase/default_areas.sql, for users created later.
-- ---------------------------------------------------------------------------
insert into public.areas (user_id, name, emoji, sort_order)
select u.id, a.name, a.emoji, a.sort_order
from auth.users as u
cross join (
  values
    ('Studio', '📚', 1),
    ('Palestra/Sport', '🏋️', 2),
    ('Progetti', '💡', 3),
    ('Lavoro', '👨🏻‍💻', 4),
    ('Faccende', '🧾', 5),
    ('Vita personale', '❤️', 6),
    ('Tempo libero', '🎮', 7)
) as a (name, emoji, sort_order)
on conflict (user_id, name) do nothing;
