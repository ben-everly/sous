REVOKE ALL ("recipe_id") ON TABLE "public"."meal_plan_slots" FROM "authenticated";

GRANT UPDATE ("recipe_id") ON TABLE "public"."meal_plan_slots" TO "authenticated";
