CREATE TRIGGER meal_plan_slots_enforce_kitchen_limits_on_move
  AFTER UPDATE OF date ON public.meal_plan_slots
  FOR EACH ROW
  WHEN ((old.date IS DISTINCT FROM new.date))
  EXECUTE FUNCTION internal.meal_plan_slots_enforce_kitchen_limits();
