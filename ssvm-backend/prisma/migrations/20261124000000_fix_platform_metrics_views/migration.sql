-- Fix join fan-out in school_aggregates_v using independent CTE aggregations.
DROP VIEW IF EXISTS platform_metrics.school_aggregates_v;
CREATE VIEW platform_metrics.school_aggregates_v AS
WITH student_counts AS (
  SELECT "schoolId" AS school_id, COUNT(*)::bigint AS cnt
  FROM students
  WHERE "deletedAt" IS NULL
  GROUP BY "schoolId"
),
teacher_counts AS (
  SELECT "schoolId" AS school_id, COUNT(*)::bigint AS cnt
  FROM teachers
  WHERE "deletedAt" IS NULL
  GROUP BY "schoolId"
),
invoice_agg AS (
  SELECT "schoolId" AS school_id,
         COUNT(*) FILTER (WHERE status <> 'PAID')::bigint AS active_invoices,
         COALESCE(SUM("amountPaid"), 0) AS total_revenue
  FROM invoices
  GROUP BY "schoolId"
)
SELECT
  s.id AS school_id,
  s.code AS school_code,
  s.name AS school_name,
  s.status AS status,
  COALESCE(sc.cnt, 0)::bigint AS student_count,
  COALESCE(tc.cnt, 0)::bigint AS staff_count,
  COALESCE(ia.active_invoices, 0)::bigint AS active_invoices,
  COALESCE(ia.total_revenue, 0) AS total_revenue
FROM schools s
LEFT JOIN student_counts sc ON sc.school_id = s.id
LEFT JOIN teacher_counts tc ON tc.school_id = s.id
LEFT JOIN invoice_agg ia ON ia.school_id = s.id
WHERE s."deletedAt" IS NULL;

-- Add temporal bounds to outbox queue stats.
DROP VIEW IF EXISTS platform_metrics.outbox_queue_stats_v;
CREATE VIEW platform_metrics.outbox_queue_stats_v AS
SELECT
  status,
  COUNT(*)::bigint AS event_count,
  MIN("createdAt") AS oldest_event_at,
  MAX("createdAt") AS newest_event_at
FROM "OutboxMessage"
GROUP BY status;

GRANT SELECT ON platform_metrics.school_aggregates_v TO ssvm_grafana_ro;
GRANT SELECT ON platform_metrics.outbox_queue_stats_v TO ssvm_grafana_ro;
