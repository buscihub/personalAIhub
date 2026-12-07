-- The 7 starting areas, for every user that does not have them yet. Repeatable: an area whose
-- name already exists for that user is left exactly as it is.
--
-- The migrations areas_tasks and area_colors give the same areas to the users that exist when
-- they are applied (tests/rls/areas.test.ts checks that the result is the same).
-- For a user created later (e.g. after a local `supabase db reset`):
--   supabase db query --file supabase/default_areas.sql
-- A default area that was renamed comes back under its original name: run it only for new users.
insert into public.areas (user_id, name, emoji, color, sort_order)
select u.id, a.name, a.emoji, a.color, a.sort_order
from auth.users as u
cross join (
  values
    ('Studio', '📚', 'blue', 1),
    ('Palestra/Sport', '🏋️', 'green', 2),
    ('Progetti', '💡', 'amber', 3),
    ('Lavoro', '👨🏻‍💻', 'indigo', 4),
    ('Faccende', '🧾', 'slate', 5),
    ('Vita personale', '❤️', 'rose', 6),
    ('Tempo libero', '🎮', 'violet', 7)
) as a (name, emoji, color, sort_order)
on conflict (user_id, name) do nothing;
