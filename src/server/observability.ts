const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'secret',
  'client_secret',
  'clientsecret',
  'authorization',
  'cookie',
  'set-cookie',
  'apikey',
  'api_key',
]);

export function redactSensitiveFields(input: unknown, depth = 0): unknown {
  if (depth > 4 || input === null || input === undefined) return input;
  if (typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.slice(0, 20).map((item) => redactSensitiveFields(item, depth + 1));
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const lower = key.toLowerCase();
    if (
      REDACTED_KEYS.has(lower) ||
      lower.includes('secret') ||
      lower.includes('password') ||
      lower.includes('token')
    ) {
      result[key] = '[REDACTED]';
    } else {
      result[key] = redactSensitiveFields(value, depth + 1);
    }
  }
  return result;
}

export function logStructured(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta?: Record<string, unknown>,
): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta ? (redactSensitiveFields(meta) as Record<string, unknown>) : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export interface ApiMetricsSummary {
  totalRequests: number;
  error4xx: number;
  error5xx: number;
  unauthorized401: number;
  rateLimited429: number;
  slowRequestsOver500ms: number;
  sampleCount: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

export class ApiMetricsTracker {
  private readonly maxSamples: number;
  private latencies: number[] = [];
  private cursor = 0;
  private totalRequests = 0;
  private error4xx = 0;
  private error5xx = 0;
  private unauthorized401 = 0;
  private rateLimited429 = 0;
  private slowRequestsOver500ms = 0;

  constructor(maxSamples = 500) {
    this.maxSamples = Math.max(20, maxSamples);
  }

  record(statusCode: number, durationMs: number): void {
    this.totalRequests += 1;
    if (statusCode >= 500) {
      this.error5xx += 1;
    } else if (statusCode >= 400) {
      this.error4xx += 1;
      if (statusCode === 401 || statusCode === 403) {
        this.unauthorized401 += 1;
      } else if (statusCode === 429) {
        this.rateLimited429 += 1;
      }
    }

    const safeMs = Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : 0;
    if (safeMs > 500) {
      this.slowRequestsOver500ms += 1;
    }
    if (this.latencies.length < this.maxSamples) {
      this.latencies.push(safeMs);
    } else {
      this.latencies[this.cursor] = safeMs;
      this.cursor = (this.cursor + 1) % this.maxSamples;
    }
  }

  getSummary(): ApiMetricsSummary {
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    return {
      totalRequests: this.totalRequests,
      error4xx: this.error4xx,
      error5xx: this.error5xx,
      unauthorized401: this.unauthorized401,
      rateLimited429: this.rateLimited429,
      slowRequestsOver500ms: this.slowRequestsOver500ms,
      sampleCount: sorted.length,
      avgMs: sorted.length > 0 ? Number((sum / sorted.length).toFixed(2)) : 0,
      p50Ms: percentile(sorted, 50),
      p95Ms: percentile(sorted, 95),
      p99Ms: percentile(sorted, 99),
    };
  }
}
