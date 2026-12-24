import client from "prom-client";
import { Request, Response, NextFunction } from "express";

// ═══════════════════════════════════════════
// Prometheus Metrics (SSVM ERP Unified Vocabulary)
// ═══════════════════════════════════════════
// Canonical Prefix: "ssvm_" across all default and custom metrics

const register = new client.Registry();

register.setDefaultLabels({
  app: "ssvm-backend",
});
function safeRegister(metric: Parameters<typeof register.registerMetric>[0]) { try { register.registerMetric(metric); } catch { /* already registered */ } }


// Default process & runtime metrics with canonical ssvm_ prefix
client.collectDefaultMetrics({ register, prefix: "ssvm_" });

// ─── HTTP Requests Counter (SLI) ───
export const httpRequestsTotal = new client.Counter({
  registers: [],
    name: "ssvm_http_requests_total",
  help: "Total number of HTTP requests processed",
  labelNames: ["method", "route", "code"],
});
safeRegister(httpRequestsTotal);

// ─── HTTP Latency & Throughput (SLI) ───
export const httpRequestDurationMicroseconds = new client.Histogram({
  registers: [],
    name: "ssvm_http_request_duration_seconds",
  help: "Duration of HTTP requests in seconds",
  labelNames: ["method", "route", "code"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
});
safeRegister(httpRequestDurationMicroseconds);

// ─── HTTP Error Rate (SLI) ───
export const httpErrorsTotal = new client.Counter({
  registers: [],
    name: "ssvm_http_errors_total",
  help: "Total number of HTTP errors (4xx and 5xx)",
  labelNames: ["method", "route", "code"],
});
safeRegister(httpErrorsTotal);

// ─── JWT Verification (SLI) ───
export const jwtVerificationTotal = new client.Counter({
  registers: [],
    name: "ssvm_jwt_verification_total",
  help: "Total number of successful JWT verifications by algorithm",
  labelNames: ["algorithm"],
});
safeRegister(jwtVerificationTotal);

// ─── Payslip PDF Failures (B9.3) ───
export const payslipPdfFailuresTotal = new client.Counter({
  registers: [],
  name: "ssvm_payslip_pdf_failures_total",
  help: "Total number of payslip PDF generation failures",
});
safeRegister(payslipPdfFailuresTotal);

// ─── Public Form Submissions (GAP A5) ───
export const publicFormSubmissionsTotal = new client.Counter({
  registers: [],
    name: "ssvm_public_form_submissions_total",
  help: "Total number of public form submissions with spam/captcha status",
  labelNames: ["endpoint", "status"],
});
safeRegister(publicFormSubmissionsTotal);

// ─── Active Connections ───
export const activeConnectionsGauge = new client.Gauge({
  registers: [],
    name: "ssvm_http_active_connections",
  help: "Number of active HTTP connections",
});
safeRegister(activeConnectionsGauge);

// ─── Payment Processing ───
export const paymentProcessingDuration = new client.Histogram({
  registers: [],
    name: "ssvm_payment_processing_duration_seconds",
  help: "Duration of payment processing in seconds",
  labelNames: ["gateway", "status"],
  buckets: [0.1, 0.5, 1, 2, 5, 10],
});
safeRegister(paymentProcessingDuration);

export const paymentTotal = new client.Counter({
  registers: [],
    name: "ssvm_payment_total",
  help: "Total number of payments processed",
  labelNames: ["gateway", "status"],
});
safeRegister(paymentTotal);

export const paymentRefundsTotal = new client.Counter({
  registers: [],
    name: "ssvm_payment_refunds_total",
  help: "Total number of payment refunds processed",
  labelNames: ["gateway", "status"],
});
safeRegister(paymentRefundsTotal);

// ─── Webhook Processing (GAP A14) ───
export const webhookProcessingTotal = new client.Counter({
  registers: [],
    name: "ssvm_webhook_processing_total",
  help: "Total number of webhooks processed",
  labelNames: ["gateway", "status", "event"],
});
safeRegister(webhookProcessingTotal);

// ─── Database Query Duration ───
export const dbQueryDuration = new client.Histogram({
  registers: [],
    name: "ssvm_db_query_duration_seconds",
  help: "Duration of database queries in seconds",
  labelNames: ["operation", "model"],
  buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
});
safeRegister(dbQueryDuration);

// ─── BullMQ Job Metrics ───
export const jobProcessingDuration = new client.Histogram({
  registers: [],
    name: "ssvm_bullmq_job_duration_seconds",
  help: "Duration of BullMQ job processing in seconds",
  labelNames: ["queue", "name", "status"],
  buckets: [0.1, 0.5, 1, 5, 10, 30],
});
safeRegister(jobProcessingDuration);

export const jobQueueSize = new client.Gauge({
  registers: [],
    name: "ssvm_bullmq_queue_size",
  help: "Current number of jobs waiting in queue",
  labelNames: ["queue"],
});
safeRegister(jobQueueSize);

// ─── Auth Metrics ───
export const authAttemptsTotal = new client.Counter({
  registers: [],
    name: "ssvm_auth_attempts_total",
  help: "Total authentication attempts",
  labelNames: ["method", "result"],
});
safeRegister(authAttemptsTotal);

export const activeSessionsGauge = new client.Gauge({
  registers: [],
    name: "ssvm_active_sessions_total",
  help: "Number of active user sessions",
  labelNames: ["role"],
});
safeRegister(activeSessionsGauge);

// ─── Tenant Metrics ───
export const tenantRequestsTotal = new client.Counter({
  registers: [],
    name: "ssvm_tenant_requests_total",
  help: "Total requests per tenant",
  labelNames: ["schoolId"],
});
safeRegister(tenantRequestsTotal);

// ═══════════════════════════════════════════
// Block M3 Security Metrics (Strict No-PII Labels)
// ═══════════════════════════════════════════

export const authFailuresTotal = new client.Counter({
  registers: [],
    name: "ssvm_auth_failures_total",
  help: "Total authentication failures by reason",
  labelNames: ["reason"],
});
safeRegister(authFailuresTotal);

export const accountLockoutsTotal = new client.Counter({
  registers: [],
    name: "ssvm_account_lockouts_total",
  help: "Total number of account lockouts triggered",
});
safeRegister(accountLockoutsTotal);

export const wrongPortalDenialsTotal = new client.Counter({
  registers: [],
    name: "ssvm_wrong_portal_denials_total",
  help: "Total number of wrong-portal access denials",
});
safeRegister(wrongPortalDenialsTotal);

export const csrfFailuresTotal = new client.Counter({
  registers: [],
    name: "ssvm_csrf_failures_total",
  help: "Total number of CSRF verification failures",
});
safeRegister(csrfFailuresTotal);

export const rateLimitHitsTotal = new client.Counter({
  registers: [],
    name: "ssvm_rate_limit_hits_total",
  help: "Total number of rate limiter hits",
  labelNames: ["limiter"],
});
safeRegister(rateLimitHitsTotal);

export const webhookSignatureFailuresTotal = new client.Counter({
  registers: [],
    name: "ssvm_webhook_signature_failures_total",
  help: "Total number of webhook signature verification failures",
});
safeRegister(webhookSignatureFailuresTotal);

export const rlsContextMissingTotal = new client.Counter({
  registers: [],
    name: "ssvm_rls_context_missing_total",
  help: "Total database operations attempted without tenant RLS context",
});
safeRegister(rlsContextMissingTotal);

export const supportSessionsActive = new client.Gauge({
  registers: [],
    name: "ssvm_support_sessions_active",
  help: "Number of currently active platform support sessions",
});
safeRegister(supportSessionsActive);

export const auditEventsTotal = new client.Counter({
  registers: [],
    name: "ssvm_audit_events_total",
  help: "Total number of audit events recorded",
  labelNames: ["action"],
});
safeRegister(auditEventsTotal);

// ─── Financial Operations & Outbox Metrics (M5) ───
export const reconciliationGapsTotal = new client.Counter({
  registers: [],
    name: "ssvm_reconciliation_gaps_total",
  help: "Total detected financial reconciliation gaps",
});
safeRegister(reconciliationGapsTotal);

export const outboxEventsTotal = new client.Counter({
  registers: [],
    name: "ssvm_outbox_events_total",
  help: "Total transactional outbox events processed",
  labelNames: ["status"],
});
safeRegister(outboxEventsTotal);

export const outboxDeadLettersTotal = new client.Counter({
  registers: [],
    name: "ssvm_outbox_dead_letters_total",
  help: "Total outbox events moved to dead-letter queue",
});
safeRegister(outboxDeadLettersTotal);

// ═══════════════════════════════════════════
// Middleware
// ═══════════════════════════════════════════

export const metricsMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const start = Date.now();
  activeConnectionsGauge.inc();

  res.on("finish", () => {
    const durationSeconds = (Date.now() - start) / 1000;
    const route = req.route ? req.route.path : req.path;
    const code = res.statusCode.toString();

    // Record HTTP request count
    httpRequestsTotal.labels(req.method, route, code).inc();

    // Record request duration in seconds
    httpRequestDurationMicroseconds
      .labels(req.method, route, code)
      .observe(durationSeconds);

    // Track errors
    if (res.statusCode >= 400) {
      httpErrorsTotal.labels(req.method, route, code).inc();
    }

    // Track per-tenant requests (bounded cardinality)
    const schoolId = (req as { user?: { schoolId?: string } }).user?.schoolId;
    if (schoolId) {
      tenantRequestsTotal.labels(schoolId).inc();
      recordSchoolTelemetry(schoolId, res.statusCode, durationSeconds * 1000);
    }

    activeConnectionsGauge.dec();
  });

  next();
};

interface SchoolTelemetryBucket {
  requestVolume: number;
  errorCount: number;
  totalDurationMs: number;
  lastObservedAt: string;
}

const schoolTelemetryMap = new Map<string, SchoolTelemetryBucket>();

function recordSchoolTelemetry(schoolId: string, statusCode: number, durationMs: number): void {
  const existing = schoolTelemetryMap.get(schoolId) || {
    requestVolume: 0,
    errorCount: 0,
    totalDurationMs: 0,
    lastObservedAt: new Date().toISOString(),
  };
  existing.requestVolume += 1;
  if (statusCode >= 500) {
    existing.errorCount += 1;
  }
  existing.totalDurationMs += durationMs;
  existing.lastObservedAt = new Date().toISOString();
  schoolTelemetryMap.set(schoolId, existing);
}

export function getSchoolTelemetry(schoolId: string): {
  requestVolume: number | null;
  errorRate: number | null;
  avgLatencyMs: number | null;
  lastObservedAt: string | null;
  telemetryStatus: "LIVE" | "UNAVAILABLE";
} {
  const bucket = schoolTelemetryMap.get(schoolId);
  if (!bucket || bucket.requestVolume === 0) {
    return {
      requestVolume: null,
      errorRate: null,
      avgLatencyMs: null,
      lastObservedAt: null,
      telemetryStatus: "UNAVAILABLE",
    };
  }
  return {
    requestVolume: bucket.requestVolume,
    errorRate: Math.round((bucket.errorCount / bucket.requestVolume) * 10000) / 100,
    avgLatencyMs: Math.round((bucket.totalDurationMs / bucket.requestVolume) * 100) / 100,
    lastObservedAt: bucket.lastObservedAt,
    telemetryStatus: "LIVE",
  };
}

export function isLoopbackAddress(ip: string): boolean {
  if (!ip) return false;
  const cleanIp = ip.replace(/^::ffff:/, "").trim();
  return cleanIp === "127.0.0.1" || ip === "::1" || cleanIp === "::1" || cleanIp === "localhost";
}

/**
 * @deprecated For metrics security, only loopback addresses are allowed outside production.
 * Private ranges (10.x, 172.16-31.x, 192.168.x) are never granted unauthenticated access.
 */
export function isInternalNetwork(ip: string): boolean {
  return isLoopbackAddress(ip);
}

export const getMetrics = async (req: Request, res: Response): Promise<void> => {
  const isProduction = process.env.NODE_ENV === "production";
  const metricsToken = process.env.METRICS_TOKEN;
  const authHeader = req.headers.authorization;

  // Authorized if valid bearer token matches METRICS_TOKEN
  if (metricsToken && authHeader) {
    const [scheme, token] = authHeader.split(" ");
    if (scheme === "Bearer" && token === metricsToken) {
      res.setHeader("Content-Type", register.contentType);
      const metrics = await register.metrics();
      res.send(metrics);
      return;
    }
    res.status(401).json({
      type: "https://ssvm.in/errors/unauthorized",
      title: "Unauthorized",
      status: 401,
      detail: "Invalid metrics authorization credentials",
    });
    return;
  }

  // In production, bearer token is strictly required. No network position bypass allowed.
  if (isProduction) {
    res.status(401).json({
      type: "https://ssvm.in/errors/unauthorized",
      title: "Unauthorized",
      status: 401,
      detail: "Bearer token required for /metrics in production",
    });
    return;
  }

  // Outside production: network position allow rule for loopback only (never private IP ranges).
  // Strictly reject if request has x-forwarded-for header (could be spoofed or forwarded).
  const directSocketIp = req.socket.remoteAddress || "";
  const hasForwardedHeader = Boolean(req.headers["x-forwarded-for"]);

  if (isLoopbackAddress(directSocketIp) && !hasForwardedHeader) {
    res.setHeader("Content-Type", register.contentType);
    const metrics = await register.metrics();
    res.send(metrics);
    return;
  }

  // If authHeader was present but token did not match or METRICS_TOKEN was missing
  if (authHeader) {
    res.status(401).json({
      type: "https://ssvm.in/errors/unauthorized",
      title: "Unauthorized",
      status: 401,
      detail: "Invalid metrics authorization credentials",
    });
    return;
  }

  res.status(403).json({
    type: "https://ssvm.in/errors/forbidden",
    title: "Forbidden",
    status: 403,
    detail: "Public access to /metrics is restricted",
  });
};

export { register };
