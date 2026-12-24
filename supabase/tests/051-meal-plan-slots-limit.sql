begin;

insert into auth.users (id, email, raw_user_meta_data)
values ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"full_name": "Alice"}'::jsonb);

update public.kitchens set id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  where owner_id = '11111111-1111-1111-1111-111111111111';

insert into public.recipes (id, slug, name, ingredients, directions)
values ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'zz-mpsl-1', 'Zzmpsl One',
  '[{"name": null, "items": ["x"]}]'::jsonb, '[{"name": null, "steps": ["x"]}]'::jsonb);

set local session_replication_role = replica;
insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id, position)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', date '2000-01-01' + d, m, 'cccccccc-cccc-cccc-cccc-cccccccccccc', 1
from generate_series(0, 16666) d, unnest(enum_range(null::public.meal_type)) m;
delete from public.meal_plan_slots where ctid in (
  select ctid from public.meal_plan_slots where kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  order by date desc, meal_type limit 2
);
insert into public.recipes (id, slug, name, ingredients, directions)
select ('dddddddd-dddd-dddd-dddd-' || lpad(i::text, 12, '0'))::uuid, 'zz-mpsl-d' || i, 'Zzmpsl D' || i,
  '[{"name": null, "items": ["x"]}]'::jsonb, '[{"name": null, "steps": ["x"]}]'::jsonb
from generate_series(1, 101) i;
insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id, position)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2200-01-01', 'dinner', id, row_number() over ()
from public.recipes where slug like 'zz-mpsl-d%';
delete from public.meal_plan_slots where ctid in (
  select ctid from public.meal_plan_slots
  where kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and date < '2100-01-01'
  order by date desc, meal_type limit 101
);
set local session_replication_role = origin;

select plan(10);

select is(
  (select count(*) from public.meal_plan_slots where kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  49999::bigint,
  'Kitchen is seeded to 49999 slots'
);

select throws_ok(
  $$update public.meal_plan_slots set date = '2200-01-01'
    where kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and date = '2000-01-01' and meal_type = 'dinner'$$,
  'SC003',
  'a day holds at most 100 meal plan slots',
  'Moving a slot onto a full day fails'
);
-- 2200-01-01 is seeded one past the cap, so this passes only if the trigger skips an unchanged date.
select lives_ok(
  $$update public.meal_plan_slots set date = date, meal_type = 'lunch'
    where kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and date = '2200-01-01'
      and recipe_id = 'dddddddd-dddd-dddd-dddd-000000000001'$$,
  'Changing only the meal of a slot skips the day cap, even when the date is resent'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '11111111-1111-1111-1111-111111111111', 'role', 'authenticated')::text,
  true
);

select lives_ok(
  $$insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2100-01-01', 'dinner', 'cccccccc-cccc-cccc-cccc-cccccccccccc')$$,
  'The 50000th slot can be inserted'
);
select throws_ok(
  $$insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2100-01-02', 'dinner', 'cccccccc-cccc-cccc-cccc-cccccccccccc')$$,
  'SC002',
  'a kitchen holds at most 50000 meal plan slots',
  'The 50001st slot fails'
);
select lives_ok(
  $$insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2100-01-01', 'dinner', 'cccccccc-cccc-cccc-cccc-cccccccccccc')
    on conflict (kitchen_id, date, meal_type, recipe_id) do nothing$$,
  'Re-adding an existing slot with ON CONFLICT DO NOTHING succeeds at the cap'
);
select throws_ok(
  $$select public.move_slot(id, '2200-01-01', 'dinner', 0) from public.meal_plan_slots
    where kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and date = '2000-01-02' and meal_type = 'dinner'$$,
  'SC003',
  'a day holds at most 100 meal plan slots',
  'Alice moving a slot onto a full day fails'
);
with u as (
  update public.meal_plan_slots set recipe_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
  where kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and date = '2200-01-01'
    and recipe_id = 'dddddddd-dddd-dddd-dddd-000000000002'
  returning 1
)
select is((select count(*) from u), 1::bigint,
  'Alice swapping the recipe of a slot on a full day succeeds');
select is(
  (select count(*) from public.meal_plan_slots where kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  50000::bigint,
  'The kitchen holds exactly 50000 slots'
);

reset role;
set local session_replication_role = replica;
insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id, position)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2100-01-02', 'dinner', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 1);
set local session_replication_role = origin;

select lives_ok(
  $$update public.meal_plan_slots set date = '2300-01-01'
    where kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and date = '2100-01-02'$$,
  'Moving a slot to another day skips the kitchen cap'
);

select * from finish();
rollback;
