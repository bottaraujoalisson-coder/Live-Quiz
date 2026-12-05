import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { createServerRuntime } from '../server.ts';

interface ScenarioResult {
  name: string;
  target: string;
  virtualUsers: number;
  durationMs: number;
  totalRequests: number;
  rps: number;
  errors: number;
  errorRatePct: number;
  statusCodes: Record<string, number>;
  latencyMs: {
    avg: number;
    p50: number;
    p90: number;
    p95: number;
    p99: number;
    max: number;
  };
  memoryAfterMb: {
    rss: number;
    heapUsed: number;
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[Math.max(0, idx)].toFixed(2));
}

async function runStage(options: {
  name: string;
  target: string;
  baseUrl: string;
  virtualUsers: number;
  durationMs: number;
  pickPath: (seq: number) => string;
}): Promise<ScenarioResult> {
  const latencies: number[] = [];
  const statusCodes: Record<string, number> = {};
  let errors = 0;
  let seq = 0;

  const startWall = performance.now();
  const deadline = startWall + options.durationMs;

  const workers = Array.from({ length: options.virtualUsers }, async () => {
    while (performance.now() < deadline) {
      const reqPath = options.pickPath(seq++);
      const t0 = performance.now();
      try {
        const res = await fetch(`${options.baseUrl}${reqPath}`, {
          headers: { 'x-load-test': 'local-isolated' },
        });
        await res.arrayBuffer();
        const elapsed = performance.now() - t0;
        latencies.push(elapsed);
        const key = String(res.status);
        statusCodes[key] = (statusCodes[key] ?? 0) + 1;
        if (res.status >= 400) errors += 1;
      } catch {
        const elapsed = performance.now() - t0;
        latencies.push(elapsed);
        statusCodes['NETWORK_ERR'] = (statusCodes['NETWORK_ERR'] ?? 0) + 1;
        errors += 1;
      }
    }
  });

  await Promise.all(workers);
  const actualDurationMs = performance.now() - startWall;
  latencies.sort((a, b) => a - b);
  const sum = latencies.reduce((acc, v) => acc + v, 0);
  const totalRequests = latencies.length;
  const mem = process.memoryUsage();

  return {
    name: options.name,
    target: options.target,
    virtualUsers: options.virtualUsers,
    durationMs: Math.round(actualDurationMs),
    totalRequests,
    rps: Number(((totalRequests / actualDurationMs) * 1000).toFixed(2)),
    errors,
    errorRatePct: totalRequests > 0 ? Number(((errors / totalRequests) * 100).toFixed(3)) : 0,
    statusCodes,
    latencyMs: {
      avg: totalRequests > 0 ? Number((sum / totalRequests).toFixed(2)) : 0,
      p50: percentile(latencies, 50),
      p90: percentile(latencies, 90),
      p95: percentile(latencies, 95),
      p99: percentile(latencies, 99),
      max: latencies.length > 0 ? Number(latencies[latencies.length - 1].toFixed(2)) : 0,
    },
    memoryAfterMb: {
      rss: Math.round(mem.rss / 1024 / 1024),
      heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
    },
  };
}

async function main() {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'leveluplive-load-'));
  const runtime = await createServerRuntime({
    port: 0,
    storageDir: tmpDir,
    skipDatabaseHydration: true,
  });

  await new Promise<void>((resolve) => {
    runtime.server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = runtime.server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  const cpuStart = process.cpuUsage();
  const memStart = process.memoryUsage();

  const mixedPaths = [
    '/',
    '/api/health',
    '/api/health/ready',
    '/api/auth/tiktok/status',
    '/robots.txt',
    '/sitemap.xml',
  ];

  const results: ScenarioResult[] = [];
  try {
    // Scenario A — Normal Load (15 VUs, 4s)
    results.push(
      await runStage({
        name: 'A — Carga Normal (Mixed)',
        target: 'Landing + APIs + SEO',
        baseUrl,
        virtualUsers: 15,
        durationMs: 4000,
        pickPath: (i) => mixedPaths[i % mixedPaths.length],
      }),
    );

    // Scenario B — 100 Simultaneous Users Load (100 VUs, 5s)
    results.push(
      await runStage({
        name: 'B — 100 Usuarios Simultaneos (Mixed)',
        target: 'Landing + APIs + SEO (100 VUs)',
        baseUrl,
        virtualUsers: 100,
        durationMs: 5000,
        pickPath: (i) => mixedPaths[i % mixedPaths.length],
      }),
    );

    // Scenario C — Spike / Peak Load (150 VUs, 4s)
    results.push(
      await runStage({
        name: 'C — Pico / Spike (150 Usuarios Simultaneos)',
        target: 'Landing + APIs + SEO (150 VUs)',
        baseUrl,
        virtualUsers: 150,
        durationMs: 4000,
        pickPath: (i) => mixedPaths[i % mixedPaths.length],
      }),
    );

    // Scenario D — Duration / Soak (50 VUs, 8s)
    results.push(
      await runStage({
        name: 'D — Duracao / Soak (50 VUs Continuos)',
        target: 'Landing + APIs + SEO',
        baseUrl,
        virtualUsers: 50,
        durationMs: 8000,
        pickPath: (i) => mixedPaths[i % mixedPaths.length],
      }),
    );

    // Scenario E — Individual Critical APIs
    for (const endpoint of [
      '/api/health',
      '/api/health/ready',
      '/api/auth/tiktok/status',
      '/sitemap.xml',
      '/',
    ]) {
      results.push(
        await runStage({
          name: `E — Endpoint Individual (${endpoint})`,
          target: endpoint,
          baseUrl,
          virtualUsers: 50,
          durationMs: 2000,
          pickPath: () => endpoint,
        }),
      );
    }

    // Scenario F — Recovery after Spike (15 VUs, 2.5s)
    results.push(
      await runStage({
        name: 'F — Recuperacao Pos-Pico',
        target: 'Landing + /api/health',
        baseUrl,
        virtualUsers: 15,
        durationMs: 2500,
        pickPath: (i) => (i % 2 === 0 ? '/' : '/api/health'),
      }),
    );

    // Scenario G — 100 Concurrent Authenticated Users: Exclusive Profile Binding Race + Concurrent Hours Audit
    const tRace0 = performance.now();
    const userTokens: Array<{ id: string; token: string }> = [];
    for (let i = 0; i < 100; i += 1) {
      const regRes = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-load-test': 'local-isolated',
          'x-forwarded-for': `10.200.${Math.floor(i / 250)}.${(i % 250) + 1}`,
        },
        body: JSON.stringify({
          displayName: `Streamer Stress ${i + 1}`,
          email: `stress.user.${i + 1}@leveluplive.test`,
          password: 'StressPassword#2026',
        }),
      });
      const regData = (await regRes.json()) as {
        ok?: boolean;
        token?: string;
        account?: { id: string };
      };
      if (regData?.ok && regData.token && regData.account?.id) {
        userTokens.push({ id: regData.account.id, token: regData.token });
      }
    }

    // 100 simultaneous requests trying to bind the exact same TikTok profile '@canal_disputado_100'
    const bindRaceLatencies: number[] = [];
    const bindRaceResponses = await Promise.all(
      userTokens.map(async (u, idx) => {
        const t0 = performance.now();
        const res = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${u.token}`,
            'x-load-test': 'local-isolated',
            'x-forwarded-for': `10.201.0.${(idx % 250) + 1}`,
          },
          body: JSON.stringify({ username: '@canal_disputado_100' }),
        });
        const body = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
        } | null;
        bindRaceLatencies.push(performance.now() - t0);
        return { status: res.status, body };
      }),
    );
    const bindWinners = bindRaceResponses.filter((r) => r.status === 200 && r.body?.ok).length;
    const bindConflicts409 = bindRaceResponses.filter(
      (r) =>
        r.status === 409 &&
        r.body?.error ===
          'Este perfil já está vinculado a outra conta e não pode ser vinculado novamente.',
    ).length;

    // 100 simultaneous distinct profile bindings (each user binds their own unique profile)
    const uniqueBindResponses = await Promise.all(
      userTokens.map(async (u, idx) => {
        const res = await fetch(`${baseUrl}/api/account/tiktok-binding`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${u.token}`,
            'x-load-test': 'local-isolated',
            'x-forwarded-for': `10.202.0.${(idx % 250) + 1}`,
          },
          body: JSON.stringify({ username: `@streamer_exclusivo_${idx + 1}` }),
        });
        return res.status;
      }),
    );
    const uniqueBindSuccessCount = uniqueBindResponses.filter((s) => s === 200).length;
    const concurrencyDurationMs = Math.round(performance.now() - tRace0);
    bindRaceLatencies.sort((a, b) => a - b);

    const cpuEnd = process.cpuUsage(cpuStart);
    const memEnd = process.memoryUsage();
    const readyRes = await fetch(`${baseUrl}/api/health/ready`);
    const readyPayload = await readyRes.json();

    console.log(
      JSON.stringify(
        {
          environment: 'isolated-local-production-build',
          nodeVersion: process.version,
          cpuCount: os.cpus().length,
          processCpuMs: {
            user: Math.round(cpuEnd.user / 1000),
            system: Math.round(cpuEnd.system / 1000),
          },
          memoryStartMb: {
            rss: Math.round(memStart.rss / 1024 / 1024),
            heapUsed: Math.round(memStart.heapUsed / 1024 / 1024),
          },
          memoryEndMb: {
            rss: Math.round(memEnd.rss / 1024 / 1024),
            heapUsed: Math.round(memEnd.heapUsed / 1024 / 1024),
          },
          concurrencyVerification100Users: {
            registeredUsers: userTokens.length,
            contestedProfileWinners: bindWinners,
            contestedProfileConflicts409ExactMessage: bindConflicts409,
            uniqueProfileBindingsSucceeded: uniqueBindSuccessCount,
            raceLatencyP50Ms: percentile(bindRaceLatencies, 50),
            raceLatencyP95Ms: percentile(bindRaceLatencies, 95),
            raceLatencyP99Ms: percentile(bindRaceLatencies, 99),
            totalConcurrencyStageDurationMs: concurrencyDurationMs,
          },
          serverMetricsSummary: readyPayload?.apiMetrics ?? null,
          scenarios: results,
        },
        null,
        2,
      ),
    );
  } finally {
    await runtime.accountStore.purgeScopeFromSupabaseAsync().catch(() => {});
    process.env.NODE_ENV = prevEnv;
    await runtime.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

void main();
