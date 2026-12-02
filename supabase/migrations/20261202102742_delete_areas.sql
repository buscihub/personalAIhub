-- Task 1.10: an area can be deleted, only if no task and no note uses it (ADR-0013, design doc
-- §3.3, §3.4). The migrations before this one are already applied in the cloud: they say "no
-- delete on areas" and stay as they are; this one changes that.

-- ---------------------------------------------------------------------------
-- Grant. Until now nobody had delete on areas, not even service_role. Same roles as the other
-- operations; anon still gets nothing.
-- ---------------------------------------------------------------------------
grant delete on table public.areas to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security. Own rows only, as for the other operations. The restrictive
-- areas_require_aal2 is "for all": it already covers delete, so without aal2 nothing goes.
--
-- "Only if nothing uses it" is not written here: the foreign keys of tasks and notes towards
-- areas (id, user_id) are "no action", so Postgres refuses the delete of an area still in use
-- (23503), for every role, service_role included, and also when a task gets the area between the
-- app's count and the delete. Those checks run as the table owner: RLS cannot hide a row from them.
-- ---------------------------------------------------------------------------
create policy areas_delete_own on public.areas
for delete to authenticated
using (user_id = (select auth.uid()));
