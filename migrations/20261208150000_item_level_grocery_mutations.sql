begin;

-- v0.23.2: grocery and meal-preference changes are item-level.
-- Two phones shopping the same list must not block each other, so these RPCs
-- no longer compare the caller's week revision. They still lock the week and
-- still bump weekly_plans.revision (through the child-row triggers), so a
-- whole-week save built from an older snapshot keeps failing with PT409.
-- p_expected_revision stays in the signature for client compatibility; it is
-- ignored. Safe to apply before or after the matching application deploy.

create or replace function public.mealz_mutate_grocery(p_plan uuid,p_item uuid,p_expected_revision bigint,p_action text,p_fields jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_plan public.weekly_plans; v_item public.grocery_items;
begin
  select * into v_plan from public.weekly_plans where id=p_plan and status='active';
  if not found then raise sqlstate 'PT403' using message='Saved week access denied.'; end if;
  perform public.mealz_lock_week(v_plan.household_id,v_plan.week_start);
  select * into v_plan from public.weekly_plans where id=p_plan for update;
  if p_action='add' then
    insert into public.grocery_items(weekly_plan_id,name,quantity,unit,category,source,user_modified,needed_this_week)
      values(p_plan,p_fields->>'name',(p_fields->>'quantity')::numeric,p_fields->>'unit',p_fields->>'category','manual',true,coalesce((p_fields->>'needed_this_week')::boolean,false)) returning * into v_item;
  else
    select * into v_item from public.grocery_items where id=p_item and weekly_plan_id=p_plan and deleted=false for update;
    if not found then raise sqlstate 'PT404' using message='Grocery item was not found.'; end if;
    if p_action='toggle' then
      update public.grocery_items set checked=(p_fields->>'checked')::boolean,updated_at=now() where id=v_item.id returning * into v_item;
    elsif p_action='set_needed' then
      update public.grocery_items set needed_this_week=(p_fields->>'needed_this_week')::boolean,checked=case when (p_fields->>'needed_this_week')::boolean then checked else false end,updated_at=now() where id=v_item.id returning * into v_item;
    elsif p_action='edit' then
      update public.grocery_items set name=p_fields->>'name',quantity=(p_fields->>'quantity')::numeric,unit=p_fields->>'unit',category=p_fields->>'category',user_modified=true,updated_at=now() where id=v_item.id returning * into v_item;
    elsif p_action='delete' then
      update public.grocery_items set deleted=true,updated_at=now() where id=v_item.id returning * into v_item;
    else raise sqlstate 'PT400' using message='Unknown grocery action.';
    end if;
  end if;
  select * into v_plan from public.weekly_plans where id=p_plan;
  return jsonb_build_object('item',to_jsonb(v_item),'revision',v_plan.revision,'ok',true);
end $$;

create or replace function public.mealz_set_feedback(p_plan uuid,p_meal_key text,p_expected_revision bigint,p_make_again boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_plan public.weekly_plans; v_meal public.meals;
begin
  select * into v_plan from public.weekly_plans where id=p_plan and status='active';
  if not found then raise sqlstate 'PT403' using message='Saved week access denied.'; end if;
  perform public.mealz_lock_week(v_plan.household_id,v_plan.week_start);
  select * into v_plan from public.weekly_plans where id=p_plan for update;
  if p_make_again is null then raise sqlstate 'PT400' using message='Choose a valid meal preference.'; end if;
  update public.meals set tags=array_remove(coalesce(tags,'{}'),'Make again')||case when p_make_again then array['Make again'] else '{}'::text[] end
    where weekly_plan_id=p_plan and meal_key=p_meal_key returning * into v_meal;
  if not found then raise sqlstate 'PT404' using message='Meal not found.'; end if;
  select * into v_plan from public.weekly_plans where id=p_plan;
  return jsonb_build_object('ok',true,'makeAgain',p_make_again,'tags',v_meal.tags,'revision',v_plan.revision);
end $$;

revoke all on function public.mealz_set_feedback(uuid,text,bigint,boolean),public.mealz_mutate_grocery(uuid,uuid,bigint,text,jsonb) from public,anon;
grant execute on function public.mealz_set_feedback(uuid,text,bigint,boolean),public.mealz_mutate_grocery(uuid,uuid,bigint,text,jsonb) to authenticated,service_role;
commit;
