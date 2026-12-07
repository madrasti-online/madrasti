function selfSetPlan(plan){if(!(plan in SELF_PLANS))return false;selfSub.plan=plan;render();return true}
