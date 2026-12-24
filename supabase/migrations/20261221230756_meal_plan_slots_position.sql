SET local check_function_bodies = off;

REVOKE ALL ("date") ON TABLE "public"."meal_plan_slots" FROM "authenticated";

REVOKE ALL ("meal_type") ON TABLE "public"."meal_plan_slots" FROM "authenticated";

ALTER TABLE "public"."meal_plan_slots"
  ADD COLUMN "position" integer;

-- Numbers each existing meal 1..n in its old (created_at, id) order.
UPDATE public.meal_plan_slots s
   SET position = ranked.n
  FROM (
    SELECT id, row_number() OVER (PARTITION BY kitchen_id, date, meal_type ORDER BY created_at, id) AS n
      FROM public.meal_plan_slots
  ) ranked
 WHERE s.id = ranked.id;

ALTER TABLE "public"."meal_plan_slots"
  ALTER COLUMN "position" SET NOT NULL;

CREATE OR REPLACE FUNCTION internal.meal_plan_slots_set_position()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.kitchen_id::text, 0));
  select coalesce(max(position), 0) + 1 into new.position
    from public.meal_plan_slots
   where kitchen_id = new.kitchen_id and date = new.date and meal_type = new.meal_type;
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION public.move_slot (
  id        uuid,
  date      date,
  meal_type public.meal_type,
  index     integer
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

REVOKE ALL ON FUNCTION "public"."move_slot"(uuid, date, public.meal_type, integer) FROM PUBLIC, "anon";

ALTER TABLE "public"."meal_plan_slots"
  ADD CONSTRAINT "meal_plan_slots_position_check" CHECK (("position" > 0));

CREATE TRIGGER meal_plan_slots_set_position
  BEFORE INSERT ON public.meal_plan_slots
  FOR EACH ROW
  EXECUTE FUNCTION internal.meal_plan_slots_set_position();

REVOKE ALL ON FUNCTION "internal"."meal_plan_slots_set_position"() FROM PUBLIC;

REVOKE ALL ON FUNCTION "internal"."meal_plan_slots_set_position"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "internal"."meal_plan_slots_set_position"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."move_slot"(uuid, date, public.meal_type, integer) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."move_slot"(uuid, date, public.meal_type, integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."move_slot"(uuid, date, public.meal_type, integer) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."move_slot"(uuid, date, public.meal_type, integer) TO "service_role";
