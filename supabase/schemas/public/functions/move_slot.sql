-- Places a slot at an index of a meal, renumbering it and the meal it leaves to 1..n, and returns
-- both meals' rows. The kitchen lock comes before any row lock, the order an add's triggers take
-- them in, so two moves or a move and an add can't deadlock. Every position write holds that lock,
-- so the meals can't change while they're ranked; a delete meanwhile only leaves a gap.
-- SECURITY DEFINER because clients hold no UPDATE grant on the table, so this is the only path that
-- changes a slot's meal or position; it bypasses RLS, so it checks the caller owns the live kitchen.
CREATE OR REPLACE FUNCTION public.move_slot (
  id uuid,
  date date,
  meal_type public.meal_type,
  index integer
)
  RETURNS SETOF public.meal_plan_slots
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
declare
  slot public.meal_plan_slots;
begin
  select s.* into slot from public.meal_plan_slots s
     where s.id = move_slot.id
       and exists (
         select 1 from public.kitchens k
          where k.id = s.kitchen_id and k.owner_id = (select auth.uid()) and k.deleted_at is null
       );
  if not found then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(slot.kitchen_id::text, 0));
  select * into slot from public.meal_plan_slots s where s.id = move_slot.id for update;
  if not found then
    return;
  end if;
  with others as (
    select s.id, s.date, s.meal_type,
           row_number() over (
             partition by s.date, s.meal_type order by s.position, s.created_at, s.id
           ) as rank
      from public.meal_plan_slots s
     where s.kitchen_id = slot.kitchen_id
       and s.id <> slot.id
       and (s.date, s.meal_type) in ((slot.date, slot.meal_type), (move_slot.date, move_slot.meal_type))
  ),
  target as (
    select least(greatest(move_slot.index, 0), count(*)) as at
      from others o
     where o.date = move_slot.date and o.meal_type = move_slot.meal_type
  ),
  placed as (
    select o.id, o.date, o.meal_type,
           o.rank + (o.date = move_slot.date and o.meal_type = move_slot.meal_type and o.rank > t.at)::int
             as position
      from others o, target t
     union all
    select slot.id, move_slot.date, move_slot.meal_type, t.at + 1
      from target t
  )
  update public.meal_plan_slots s
     set date = p.date, meal_type = p.meal_type, position = p.position
    from placed p
   where s.id = p.id
     and (s.id = slot.id or s.position <> p.position);
  return query
    select s.*
      from public.meal_plan_slots s
     where s.kitchen_id = slot.kitchen_id
       and (s.date, s.meal_type) in ((slot.date, slot.meal_type), (move_slot.date, move_slot.meal_type));
end
$function$;
