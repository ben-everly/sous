-- Always appends, overwriting any client-supplied position: move_slot is the only way to place a
-- slot anywhere else.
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
