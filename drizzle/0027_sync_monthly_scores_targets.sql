-- Migration 0027: Sinkronisasi monthly_scores dan kpi_assignments untuk KPI Kualitas, Lead Tim, dan HR

-- 0. Pastikan 7 KPI standar evaluasi Lead Tim bertarget 5.00 (skala nilai 1 s.d. 5)
UPDATE kpi_assignments ka
SET monthly_target = 5.00, updated_at = NOW()
FROM kpis k
WHERE ka.kpi_id = k.id
  AND ka.year = 2026 AND ka.month = 11
  AND k.type = 'lead_tim'
  AND k.title IN ('Responsiveness', 'Communication', 'Problem Solving', 'Compliance', 'Reliability', 'Ownership & Initiative', 'Adaptability')
  AND ka.monthly_target <> 5.00;

-- 1. Selaraskan monthly_scores dengan kpi_assignments:
--    Jika kpi_assignments memiliki target bulanan > 0, pastikan monthly_scores.monthly_target mengikuti target penugasan
--    dan achievement_percentage dihitung ulang secara presisi (actual_total / target * 100).
UPDATE monthly_scores ms
SET 
  monthly_target = ka.monthly_target,
  achievement_percentage = ROUND((ms.actual_total / ka.monthly_target) * 100, 2),
  updated_at = NOW()
FROM kpi_assignments ka
WHERE ms.assignment_id = ka.id
  AND ka.monthly_target > 0
  AND (
    ms.monthly_target <> ka.monthly_target 
    OR ms.achievement_percentage <> ROUND((ms.actual_total / ka.monthly_target) * 100, 2)
  );

-- 2. Selaraskan kpi_assignments dari monthly_scores:
--    Untuk KPI evaluasi (quality, lead_tim, hr), pastikan actual_total, achievement_percentage,
--    dan performance_category di kpi_assignments mencerminkan nilai evaluasi yang tersimpan di monthly_scores.
UPDATE kpi_assignments ka
SET
  actual_total = ms.actual_total,
  achievement_percentage = ROUND((ms.actual_total / ka.monthly_target) * 100, 2),
  performance_category = (
    CASE 
      WHEN (ms.actual_total / ka.monthly_target) * 100 >= 100 THEN 'excellent'
      WHEN (ms.actual_total / ka.monthly_target) * 100 >= 80 THEN 'good'
      WHEN (ms.actual_total / ka.monthly_target) * 100 >= 50 THEN 'warning'
      ELSE 'critical'
    END
  )::performance_category,
  updated_at = NOW()
FROM monthly_scores ms
WHERE ka.id = ms.assignment_id
  AND ka.monthly_target > 0
  AND ka.year = ms.year
  AND ka.month = ms.month
  AND (
    ka.actual_total <> ms.actual_total 
    OR ka.achievement_percentage <> ROUND((ms.actual_total / ka.monthly_target) * 100, 2)
    OR ka.performance_category::text <> (
      CASE 
        WHEN (ms.actual_total / ka.monthly_target) * 100 >= 100 THEN 'excellent'
        WHEN (ms.actual_total / ka.monthly_target) * 100 >= 80 THEN 'good'
        WHEN (ms.actual_total / ka.monthly_target) * 100 >= 50 THEN 'warning'
        ELSE 'critical'
      END
    )
  );
