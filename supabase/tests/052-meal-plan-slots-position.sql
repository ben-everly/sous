begin;

insert into auth.users (id, email, raw_user_meta_data)
values
  ('11111111-1111-1111-1111-111111111111', 'alice@example.com', '{"full_name": "Alice"}'::jsonb),
  ('22222222-2222-2222-2222-222222222222', 'bob@example.com', '{"full_name": "Bob"}'::jsonb);

update public.kitchens set id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  where owner_id = '11111111-1111-1111-1111-111111111111';
update public.kitchens set id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
  where owner_id = '22222222-2222-2222-2222-222222222222';

insert into public.recipes (slug, name, ingredients, directions)
select 'zz-mpp-' || i, 'Zzmpp ' || i,
  '[{"name": null, "items": ["x"]}]'::jsonb, '[{"name": null, "steps": ["x"]}]'::jsonb
from generate_series(1, 6) i;

create function pg_temp.r(n int) returns uuid language sql as
  $$select id from public.recipes where slug = 'zz-mpp-' || n$$;
create function pg_temp.slot(n int) returns uuid language sql as
  $$select id from public.meal_plan_slots where recipe_id = pg_temp.r(n)
      and kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and date = '2030-01-01'$$;
-- A meal's recipes in position order, as zz-mpp numbers.
create function pg_temp.meal(m public.meal_type) returns int[] language sql as
  $$select array_agg(substr(r.slug, 8)::int order by s.position)
      from public.meal_plan_slots s join public.recipes r on r.id = s.recipe_id
     where s.kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and s.date = '2030-01-01' and s.meal_type = m$$;
create function pg_temp.positions(m public.meal_type) returns int[] language sql as
  $$select array_agg(position order by position) from public.meal_plan_slots
     where kitchen_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and date = '2030-01-01' and meal_type = m$$;
grant execute on function pg_temp.r(int), pg_temp.slot(int), pg_temp.meal(public.meal_type),
  pg_temp.positions(public.meal_type) to authenticated;

select plan(16);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', '11111111-1111-1111-1111-111111111111', 'role', 'authenticated')::text,
  true
);

insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2030-01-01', 'dinner', pg_temp.r(1));
select is(
  (select position from public.meal_plan_slots where id = pg_temp.slot(1)),
  1,
  'The first slot of an empty meal gets position 1'
);

insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2030-01-01', 'dinner', pg_temp.r(2)),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2030-01-01', 'dinner', pg_temp.r(3));
select is(pg_temp.positions('dinner'), array[1, 2, 3], 'A slot without a position goes to the end of its meal');

insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2030-01-01', 'lunch', pg_temp.r(4));
select is(pg_temp.positions('lunch'), array[1], 'Another meal on the same day starts at 1');

insert into public.meal_plan_slots (kitchen_id, date, meal_type, recipe_id, position)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2030-01-01', 'breakfast', pg_temp.r(5), 7);
select is(
  (select position from public.meal_plan_slots where id = pg_temp.slot(5)),
  1,
  'A supplied position is overwritten with the end of the meal'
);

reset role;
select throws_ok(
  $$update public.meal_plan_slots set position = 0 where id = pg_temp.slot(5)$$,
  '23514',
  null,
  'A position below 1 fails'
);
set local role authenticated;

select is(
  (select count(*) from public.move_slot(pg_temp.slot(3), '2030-01-01', 'dinner', 0)),
  3::bigint,
  'A reorder returns its meal''s rows'
);
select is(pg_temp.meal('dinner'), array[3, 1, 2], 'A reorder places the slot at its index');
select is(pg_temp.positions('dinner'), array[1, 2, 3], 'A reorder numbers the meal 1..n');

select is(
  (select array_agg(r.meal_type::text || r.position order by r.meal_type, r.position)
     from public.move_slot(pg_temp.slot(1), '2030-01-01', 'lunch', 0) r),
  array['lunch1', 'lunch2', 'dinner1', 'dinner2'],
  'A move to another meal returns both meals'' rows'
);
select is(pg_temp.meal('lunch'), array[1, 4], 'A move places the slot at its index in the new meal');
select is(pg_temp.meal('dinner'), array[3, 2], 'A move closes the gap it leaves');

select public.move_slot(pg_temp.slot(3), '2030-01-01', 'lunch', 99);
select is(pg_temp.meal('lunch'), array[1, 4, 3], 'An index past the end appends');
select public.move_slot(pg_temp.slot(3), '2030-01-01', 'lunch', -1);
select is(pg_temp.meal('lunch'), array[3, 1, 4], 'A negative index goes first');

reset role;
insert into public.meal_plan_slots (id, kitchen_id, date, meal_type, recipe_id)
values ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '2030-01-01', 'dinner', pg_temp.r(1));
create temp table trashed as select pg_temp.slot(1) as id;
grant select on trashed to authenticated;
set local role authenticated;
select is(
  (select count(*) from public.move_slot('cccccccc-cccc-cccc-cccc-cccccccccccc', '2030-01-01', 'lunch', 0)),
  0::bigint,
  'move_slot returns nothing for another user''s slot'
);
reset role;
select is(
  (select meal_type::text from public.meal_plan_slots where id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'),
  'dinner',
  'move_slot changed nothing in another user''s kitchen'
);

update public.kitchens set deleted_at = now() where id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
set local role authenticated;
select is(
  (select count(*) from public.move_slot((select id from trashed), '2030-01-01', 'dinner', 0)),
  0::bigint,
  'move_slot returns nothing for a trashed kitchen'
);

select * from finish();
rollback;
