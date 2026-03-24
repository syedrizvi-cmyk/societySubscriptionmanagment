module.exports = {
  getPlans: `SELECT id,
      flat_type,
      monthly_amount,
      effective_from::text AS effective_from,
      effective_to::text AS effective_to,
      CASE
        WHEN effective_to IS NULL THEN 'ACTIVE'
        ELSE 'HISTORICAL'
      END AS plan_status
    FROM subscription_plans
    ORDER BY flat_type, effective_from DESC`,
  getPlanForMonth: `SELECT id,
      flat_type,
      monthly_amount,
      effective_from::text AS effective_from,
      effective_to::text AS effective_to
    FROM subscription_plans
    WHERE flat_type=$1 AND effective_from <= $2 AND (effective_to IS NULL OR effective_to >= $2)
    ORDER BY effective_from DESC LIMIT 1`,
  getPlanById: `SELECT id,
      flat_type,
      monthly_amount,
      effective_from::text AS effective_from,
      effective_to::text AS effective_to
    FROM subscription_plans
    WHERE id=$1`,
  closeActivePlan: `UPDATE subscription_plans
    SET effective_to = ($1::date - INTERVAL '1 day')::date
    WHERE flat_type=$2 AND effective_to IS NULL`,
  insertPlan: `INSERT INTO subscription_plans (flat_type, monthly_amount, effective_from, effective_to)
    VALUES ($1,$2,$3,$4)
    RETURNING id,
      flat_type,
      monthly_amount,
      effective_from::text AS effective_from,
      effective_to::text AS effective_to`,
  updatePlanById: `UPDATE subscription_plans
    SET monthly_amount=$1, effective_from=$2, effective_to=$3
    WHERE id=$4
    RETURNING id,
      flat_type,
      monthly_amount,
      effective_from::text AS effective_from,
      effective_to::text AS effective_to`
};
