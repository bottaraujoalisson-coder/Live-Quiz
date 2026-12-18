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
  'privatekey',
  'private_key',
  'ed25519privatekeypem',
  'pixkey',
  'pix_key',
  'defaultpixkey',
  'cpf',
  'cnpj',
  'document',
  'holderdocument',
  'holder_document',
  'signature',
  'x-signature',
  'widgeturl',
  'widget_url',
  'auth',
  'credential',
  'credentials',
  'session',
]);

function scrubSensitiveString(value: string): string {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]')
    .replace(/\b(https?:\/\/)[^/\s@]+:[^/\s@]+@/gi, '$1[REDACTED]@')
    .replace(/([?&](?:token|key|secret|access_token|password|apikey)=)[^&\s]+/gi, '$1[REDACTED]');
}

export function redactSensitiveFields(
  input: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') return scrubSensitiveString(input);
  if (typeof input !== 'object') return input;
  if (depth > 4) return '[MAX_DEPTH_TRUNCATED]';
  if (seen.has(input)) return '[CIRCULAR]';
  seen.add(input);
  if (Array.isArray(input)) {
    return input.slice(0, 20).map((item) => redactSensitiveFields(item, depth + 1, seen));
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const lower = key.toLowerCase();
    if (
      REDACTED_KEYS.has(lower) ||
      lower.includes('secret') ||
      lower.includes('password') ||
      lower.includes('token') ||
      lower.includes('privatekey') ||
      lower.includes('pixkey') ||
      lower.includes('pix_key') ||
      lower.includes('cpf') ||
      lower.includes('cnpj') ||
      lower.includes('credential')
    ) {
      result[key] = '[REDACTED]';
    } else {
      result[key] = redactSensitiveFields(value, depth + 1, seen);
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
  let line: string;
  try {
    line = JSON.stringify(entry);
  } catch {
    line = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      event,
      serializationError: true,
    });
  }
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export interface EndpointBandwidthMetric {
  endpoint: string;
  calls: number;
  bytesIn: number;
  bytesOut: number;
  avgBytesOut: number;
  cacheHits: number;
  cacheMisses: number;
  notModified304: number;
  errors: number;
  avgMs: number;
}

export interface ServiceInitiatedMetric {
  service: string;
  operation: string;
  calls: number;
  bytesOut: number;
  bytesIn: number;
  totalBytes: number;
  cacheHits: number;
  throttledSkips: number;
  errors: number;
  avgMs: number;
}

export interface WebSocketBandwidthSummary {
  activeConnections: number;
  totalConnectionsOpened: number;
  reconnections: number;
  messagesReceived: number;
  messagesSent: number;
  bytesReceived: number;
  bytesSentRaw: number;
  bytesSentEstimatedWire: number;
  avgBytesPerSentMessage: number;
  coalescedOrSkippedFrames: number;
  lightweightSyncReplies: number;
  byMessageType: Record<string, { count: number; bytesRaw: number }>;
}

export interface BandwidthMetricsSummary {
  http: {
    totalRequests: number;
    bytesIn: number;
    bytesOut: number;
    avgBytesOut: number;
    cacheHits: number;
    cacheMisses: number;
    notModified304: number;
    cacheHitRatePct: number;
    topEndpointsByBytes: EndpointBandwidthMetric[];
  };
  websocket: WebSocketBandwidthSummary;
  serviceInitiated: {
    totalCalls: number;
    bytesOut: number;
    bytesIn: number;
    totalBytes: number;
    cacheHits: number;
    throttledSkips: number;
    byServiceOperation: ServiceInitiatedMetric[];
  };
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
  bandwidth?: BandwidthMetricsSummary;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

export function normalizeEndpointPattern(method: string, rawPath: string): string {
  const cleanPath = (rawPath || '/').split('?')[0] || '/';
  if (cleanPath.startsWith('/api/livepix/embed/')) {
    return `${method.toUpperCase()} /api/livepix/embed/:widget`;
  }
  if (cleanPath.startsWith('/api/livepix/widget-asset/')) {
    return `${method.toUpperCase()} /api/livepix/widget-asset/*`;
  }
  if (cleanPath.startsWith('/api/livepix/api/')) {
    return `${method.toUpperCase()} /api/livepix/api/*`;
  }
  if (cleanPath.startsWith('/api/livepix/widget-static/')) {
    return `${method.toUpperCase()} /api/livepix/widget-static/*`;
  }
  if (cleanPath.startsWith('/api/livepix/asset/')) {
    return `${method.toUpperCase()} /api/livepix/asset/*`;
  }
  const normalized = cleanPath
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:uuid')
    .replace(/\/(acc|ord|sess|q|usr|pwd|prt|pcom|pled)_[a-zA-Z0-9_-]+/g, '/:id')
    .replace(/\/\d{4,}/g, '/:num')
    .slice(0, 120);
  return `${method.toUpperCase()} ${normalized}`;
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

  private httpBytesIn = 0;
  private httpBytesOut = 0;
  private httpCacheHits = 0;
  private httpCacheMisses = 0;
  private httpNotModified304 = 0;
  private endpointStats = new Map<
    string,
    {
      calls: number;
      bytesIn: number;
      bytesOut: number;
      cacheHits: number;
      cacheMisses: number;
      notModified304: number;
      errors: number;
      totalMs: number;
    }
  >();

  private wsActiveConnections = 0;
  private wsTotalConnectionsOpened = 0;
  private wsReconnections = 0;
  private wsMessagesReceived = 0;
  private wsMessagesSent = 0;
  private wsBytesReceived = 0;
  private wsBytesSentRaw = 0;
  private wsBytesSentEstimatedWire = 0;
  private wsCoalescedOrSkippedFrames = 0;
  private wsLightweightSyncReplies = 0;
  private wsByType = new Map<string, { count: number; bytesRaw: number }>();

  private serviceCalls = 0;
  private serviceBytesOut = 0;
  private serviceBytesIn = 0;
  private serviceCacheHits = 0;
  private serviceThrottledSkips = 0;
  private serviceStats = new Map<
    string,
    {
      service: string;
      operation: string;
      calls: number;
      bytesOut: number;
      bytesIn: number;
      cacheHits: number;
      throttledSkips: number;
      errors: number;
      totalMs: number;
    }
  >();

  constructor(maxSamples = 500) {
    this.maxSamples = Math.max(20, maxSamples);
  }

  record(
    statusCode: number,
    durationMs: number,
    extra?: {
      method?: string;
      path?: string;
      bytesIn?: number;
      bytesOut?: number;
      cacheStatus?: 'HIT' | 'MISS' | 'BYPASS' | null;
    },
  ): void {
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

    const safeIn = Math.max(0, Math.round(Number(extra?.bytesIn ?? 0) || 0));
    const safeOut = Math.max(0, Math.round(Number(extra?.bytesOut ?? 0) || 0));
    this.httpBytesIn += safeIn;
    this.httpBytesOut += safeOut;

    const is304 = statusCode === 304;
    const isCacheHit = is304 || extra?.cacheStatus === 'HIT';
    const isCacheMiss = extra?.cacheStatus === 'MISS';
    if (is304) this.httpNotModified304 += 1;
    if (isCacheHit) this.httpCacheHits += 1;
    else if (isCacheMiss) this.httpCacheMisses += 1;

    if (extra?.method || extra?.path) {
      const key = normalizeEndpointPattern(extra.method ?? 'GET', extra.path ?? '/');
      let entry = this.endpointStats.get(key);
      if (!entry) {
        if (this.endpointStats.size >= 150) {
          const oldestKey = this.endpointStats.keys().next().value;
          if (oldestKey) this.endpointStats.delete(oldestKey);
        }
        entry = {
          calls: 0,
          bytesIn: 0,
          bytesOut: 0,
          cacheHits: 0,
          cacheMisses: 0,
          notModified304: 0,
          errors: 0,
          totalMs: 0,
        };
        this.endpointStats.set(key, entry);
      }
      entry.calls += 1;
      entry.bytesIn += safeIn;
      entry.bytesOut += safeOut;
      if (is304) entry.notModified304 += 1;
      if (isCacheHit) entry.cacheHits += 1;
      else if (isCacheMiss) entry.cacheMisses += 1;
      if (statusCode >= 400) entry.errors += 1;
      entry.totalMs += safeMs;
    }
  }

  recordWsConnectionChange(delta: 1 | -1, isReconnect = false): void {
    if (delta === 1) {
      this.wsActiveConnections += 1;
      this.wsTotalConnectionsOpened += 1;
      if (isReconnect) this.wsReconnections += 1;
    } else {
      this.wsActiveConnections = Math.max(0, this.wsActiveConnections - 1);
    }
  }

  recordWsInbound(bytes: number): void {
    this.wsMessagesReceived += 1;
    this.wsBytesReceived += Math.max(0, Math.round(bytes || 0));
  }

  recordWsOutbound(
    msgType: string,
    rawBytes: number,
    recipientCount = 1,
    deflateEnabled = true,
  ): void {
    const count = Math.max(0, Math.round(recipientCount || 0));
    if (count === 0) return;
    const safeRaw = Math.max(0, Math.round(rawBytes || 0));
    const totalRaw = safeRaw * count;
    // Realistic wire estimate when perMessageDeflate is enabled (threshold 512B, ~32% of original JSON size)
    const perFrameWire =
      deflateEnabled && safeRaw >= 512 ? Math.max(120, Math.round(safeRaw * 0.32)) : safeRaw;
    const totalWire = perFrameWire * count;

    this.wsMessagesSent += count;
    this.wsBytesSentRaw += totalRaw;
    this.wsBytesSentEstimatedWire += totalWire;

    const typeKey = String(msgType || 'unknown').slice(0, 40);
    const current = this.wsByType.get(typeKey) ?? { count: 0, bytesRaw: 0 };
    current.count += count;
    current.bytesRaw += totalRaw;
    this.wsByType.set(typeKey, current);
  }

  recordWsOptimizationHit(kind: 'coalesced_frame' | 'lightweight_sync'): void {
    if (kind === 'coalesced_frame') {
      this.wsCoalescedOrSkippedFrames += 1;
    } else {
      this.wsLightweightSyncReplies += 1;
    }
  }

  recordServiceInitiatedCall(params: {
    service: string;
    operation: string;
    bytesOut?: number;
    bytesIn?: number;
    durationMs?: number;
    cached?: boolean;
    throttledSkip?: boolean;
    error?: boolean;
  }): void {
    const service = String(params.service || 'external').slice(0, 40);
    const operation = String(params.operation || 'call').slice(0, 60);
    const key = `${service}:${operation}`;
    let entry = this.serviceStats.get(key);
    if (!entry) {
      entry = {
        service,
        operation,
        calls: 0,
        bytesOut: 0,
        bytesIn: 0,
        cacheHits: 0,
        throttledSkips: 0,
        errors: 0,
        totalMs: 0,
      };
      this.serviceStats.set(key, entry);
    }

    if (params.throttledSkip) {
      this.serviceThrottledSkips += 1;
      entry.throttledSkips += 1;
      return;
    }

    if (params.cached) {
      this.serviceCacheHits += 1;
      entry.cacheHits += 1;
      return;
    }

    const bOut = Math.max(0, Math.round(Number(params.bytesOut ?? 0) || 0));
    const bIn = Math.max(0, Math.round(Number(params.bytesIn ?? 0) || 0));
    const ms = Math.max(0, Number(params.durationMs ?? 0) || 0);

    this.serviceCalls += 1;
    this.serviceBytesOut += bOut;
    this.serviceBytesIn += bIn;

    entry.calls += 1;
    entry.bytesOut += bOut;
    entry.bytesIn += bIn;
    if (params.error) entry.errors += 1;
    entry.totalMs += ms;
  }

  getBandwidthSummary(): BandwidthMetricsSummary {
    const topEndpointsByBytes: EndpointBandwidthMetric[] = Array.from(
      this.endpointStats.entries(),
    )
      .map(([endpoint, st]) => ({
        endpoint,
        calls: st.calls,
        bytesIn: st.bytesIn,
        bytesOut: st.bytesOut,
        avgBytesOut: st.calls > 0 ? Math.round(st.bytesOut / st.calls) : 0,
        cacheHits: st.cacheHits,
        cacheMisses: st.cacheMisses,
        notModified304: st.notModified304,
        errors: st.errors,
        avgMs: st.calls > 0 ? Number((st.totalMs / st.calls).toFixed(2)) : 0,
      }))
      .sort((a, b) => b.bytesOut - a.bytesOut)
      .slice(0, 25);

    const byMessageType: Record<string, { count: number; bytesRaw: number }> = {};
    for (const [k, v] of this.wsByType.entries()) {
      byMessageType[k] = { count: v.count, bytesRaw: v.bytesRaw };
    }

    const byServiceOperation: ServiceInitiatedMetric[] = Array.from(this.serviceStats.values())
      .map((st) => ({
        service: st.service,
        operation: st.operation,
        calls: st.calls,
        bytesOut: st.bytesOut,
        bytesIn: st.bytesIn,
        totalBytes: st.bytesOut + st.bytesIn,
        cacheHits: st.cacheHits,
        throttledSkips: st.throttledSkips,
        errors: st.errors,
        avgMs: st.calls > 0 ? Number((st.totalMs / st.calls).toFixed(2)) : 0,
      }))
      .sort((a, b) => b.totalBytes - a.totalBytes);

    const totalCacheLookups = this.httpCacheHits + this.httpCacheMisses;

    return {
      http: {
        totalRequests: this.totalRequests,
        bytesIn: this.httpBytesIn,
        bytesOut: this.httpBytesOut,
        avgBytesOut:
          this.totalRequests > 0 ? Math.round(this.httpBytesOut / this.totalRequests) : 0,
        cacheHits: this.httpCacheHits,
        cacheMisses: this.httpCacheMisses,
        notModified304: this.httpNotModified304,
        cacheHitRatePct:
          totalCacheLookups > 0
            ? Number(((this.httpCacheHits / totalCacheLookups) * 100).toFixed(1))
            : 0,
        topEndpointsByBytes,
      },
      websocket: {
        activeConnections: this.wsActiveConnections,
        totalConnectionsOpened: this.wsTotalConnectionsOpened,
        reconnections: this.wsReconnections,
        messagesReceived: this.wsMessagesReceived,
        messagesSent: this.wsMessagesSent,
        bytesReceived: this.wsBytesReceived,
        bytesSentRaw: this.wsBytesSentRaw,
        bytesSentEstimatedWire: this.wsBytesSentEstimatedWire,
        avgBytesPerSentMessage:
          this.wsMessagesSent > 0 ? Math.round(this.wsBytesSentRaw / this.wsMessagesSent) : 0,
        coalescedOrSkippedFrames: this.wsCoalescedOrSkippedFrames,
        lightweightSyncReplies: this.wsLightweightSyncReplies,
        byMessageType,
      },
      serviceInitiated: {
        totalCalls: this.serviceCalls,
        bytesOut: this.serviceBytesOut,
        bytesIn: this.serviceBytesIn,
        totalBytes: this.serviceBytesOut + this.serviceBytesIn,
        cacheHits: this.serviceCacheHits,
        throttledSkips: this.serviceThrottledSkips,
        byServiceOperation,
      },
    };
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
      bandwidth: this.getBandwidthSummary(),
    };
  }
}

export const globalBandwidthMetrics = new ApiMetricsTracker();
