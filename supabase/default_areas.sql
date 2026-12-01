-- The 7 starting areas, for every user that does not have them yet. Repeatable: an area whose
-- name already exists for that user is left exactly as it is.
--
-- The migration areas_tasks runs the same statement for the users that exist when it is applied.
-- For a user created later (e.g. after a local `supabase db reset`):
--   supabase db query --file supabase/default_areas.sql
-- A default area that was renamed comes back under its original name: run it only for new users.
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
