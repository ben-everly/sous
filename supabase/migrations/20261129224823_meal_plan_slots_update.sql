CREATE POLICY "meal_plan_slots_update_own" ON "public"."meal_plan_slots"
  FOR UPDATE
  TO "authenticated"
  USING ((kitchen_id IN ( SELECT live_kitchens.id
   FROM public.live_kitchens)))
  WITH CHECK ((kitchen_id IN ( SELECT live_kitchens.id
   FROM public.live_kitchens)));

REVOKE ALL ("date") ON TABLE "public"."meal_plan_slots" FROM "authenticated";

GRANT UPDATE ("date") ON TABLE "public"."meal_plan_slots" TO "authenticated";

REVOKE ALL ("meal_type") ON TABLE "public"."meal_plan_slots" FROM "authenticated";

GRANT UPDATE ("meal_type") ON TABLE "public"."meal_plan_slots" TO "authenticated";
