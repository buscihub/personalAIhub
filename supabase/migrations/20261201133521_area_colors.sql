-- Task 1.8: colors of the 7 starting areas (ADR-0012), the first seven names of the palette in
-- lib/core/area-colors.ts. Data only: the column exists since areas_tasks, and stays free text
-- (the list of names lives in the app, so adding a color needs no migration).
--
-- Matched by name, for every user. Only where the color is empty: a color chosen by the user is
-- never overwritten, a renamed area is left alone, and running this twice changes nothing.
-- set_updated_at moves updated_at on the rows it touches, as for any other update.
update public.areas as a
set color = d.color
from (
  values
    ('Studio', 'blue'),
    ('Palestra/Sport', 'green'),
    ('Progetti', 'amber'),
    ('Lavoro', 'indigo'),
    ('Faccende', 'slate'),
    ('Vita personale', 'rose'),
    ('Tempo libero', 'violet')
) as d (name, color)
where a.name = d.name and a.color is null;
