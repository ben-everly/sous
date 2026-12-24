-- Dev user's extra kitchens and a mixed meal plan. Loaded only by db reset / fresh start.
-- ffffffff-ffff-f… sorts after every v4 UUID, so the trigger-made unnamed kitchen (same created_at) stays the oldest.
insert into public.kitchens (id, owner_id, name, deleted_at)
values
  ('ffffffff-ffff-f000-8000-000000000001', 'd0d0d0d0-0000-4000-8000-000000000001', 'Lake House', null),
  ('ffffffff-ffff-f000-8000-000000000002', 'd0d0d0d0-0000-4000-8000-000000000001', 'Old Apartment', now());

-- Pattern keyed on (date - current_date) mod 7 so any 7-day window shows all of it.
-- Scalar recipe subquery: an unknown slug makes recipe_id null and fails the seed.
-- Position follows insertion order, hence the order by.
insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id)
select
  (select id from public.kitchens where owner_id = 'd0d0d0d0-0000-4000-8000-000000000001' and name is null),
  d.d,
  p.meal_type::public.meal_type,
  (select id from public.recipes where slug = p.slug)
from generate_series(current_date - 13, current_date + 13, interval '1 day') as g(ts)
cross join lateral (select g.ts::date as d) as d
join (
  values
    (0, 'breakfast', 'apple-oatmeal-muffins', 1),
    (0, 'lunch', 'apple-chicken-salad', 1),
    (0, 'dinner', '2-step-chicken', 1),
    (1, 'breakfast', 'apple-slice-pancakes', 1),
    (1, 'lunch', 'apple-tuna-sandwiches', 1),
    (1, 'lunch', 'apple-salad', 2),
    (1, 'dinner', '3-can-chili', 1),
    (1, 'dinner', 'apple-corn-chili', 2),
    (2, 'breakfast', 'apple-coffee-cake', 1),
    (2, 'dinner', '20-minute-chicken-creole', 1),
    (4, 'breakfast', 'apple-cake', 1),
    (4, 'breakfast', 'apple-oatmeal-muffins', 2),
    (4, 'breakfast', 'apple-cinnamon-bars', 3),
    (4, 'lunch', 'apple-sandwiches', 1),
    (4, 'dinner', 'apple-stuffed-squash', 1),
    (5, 'breakfast', 'apple-slice-pancakes', 1),
    (5, 'lunch', 'apple-carrot-soup', 1),
    (5, 'dinner', 'anytime-pizza', 1),
    (6, 'breakfast', 'apple-cinnamon-bars', 1),
    (6, 'lunch', 'apple-coleslaw', 1),
    (6, 'dinner', 'apple-fennel-chicken-salad-couscous', 1)
) as p(k, meal_type, slug, ord) on p.k = ((d.d - current_date) % 7 + 7) % 7
order by d.d, p.meal_type::public.meal_type, p.ord;

insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id)
select
  'ffffffff-ffff-f000-8000-000000000001',
  current_date + p.off,
  p.meal_type::public.meal_type,
  (select id from public.recipes where slug = p.slug)
from (
  values
    (-2, 'dinner', 'beef-pozole-soup', 1),
    (-1, 'lunch', 'brunswick-stew', 1),
    (0, 'breakfast', 'banana-cupcakes', 1),
    (0, 'dinner', 'citrus-salmon-fillets', 1),
    (0, 'dinner', 'easy-baked-acorn-squash', 2),
    (2, 'lunch', 'cheese-and-corn-chowder', 1),
    (3, 'dinner', 'chicken-salad-ramen-noodles', 1)
) as p(off, meal_type, slug, ord)
order by p.off, p.meal_type::public.meal_type, p.ord;
