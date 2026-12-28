import type { RunnerJobRequest, RunnerJobResponse } from '../shared/types.js';

export interface RunnerHealth {
  ok?: boolean;
  instanceId?: string;
  ready?: boolean;
  dirty?: boolean;
  checkpointId?: string | null;
  restoreError?: string | null;
  networkBlocked?: boolean;
  envKeysCount?: number;
}

export interface CleanupResult {
  confirmed: boolean;
  elapsedMs: number;
  reason?: string;
}

/** Empty string means the embedded sandbox: no separate Runner. */
export function resolveRunnerUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (env.RUNNER_MODE === 'embedded') return '';
  return env.RUNNER_URL?.trim().replace(/\/$/, '') || (env.VERCEL ? '' : 'http://127.0.0.1:4200');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchRunnerHealth(baseUrl: string, timeoutMs = 5000): Promise<RunnerHealth | null> {
  try {
    const r = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    return r.ok ? ((await r.json()) as RunnerHealth) : null;
  } catch {
    return null;
  }
}

export class RunnerClient {
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly baseUrl: string,
    private readonly secret: string,
    private readonly opts = { pollMs: 1000, readyTimeoutMs: 60_000, cleanupTimeoutMs: 60_000, jobTimeoutMs: 100_000 }
  ) {}

  /**
   * One job at a time, holding the slot until its cleanup is settled: restoring the
   * checkpoint restarts the Runner and would kill any job running beside it.
   */
  exclusive<T>(work: () => Promise<T>): Promise<T> {
    const next = this.tail.then(work, work);
    this.tail = next.catch(() => undefined);
    return next;
  }

  async run(job: RunnerJobRequest): Promise<RunnerJobResponse> {
    await this.waitUntilReady();
    const res = await fetch(`${this.baseUrl}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-tovu-runner-secret': this.secret },
      body: JSON.stringify(job),
      signal: AbortSignal.timeout(this.opts.jobTimeoutMs),
    });
    if (!res.ok) throw new Error(`Runner returned HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`);
    return (await res.json()) as RunnerJobResponse;
  }

  /** Confirms a checkpoint restore from outside: a new process, with the job's marker gone. */
  async confirmCleanup(job: RunnerJobResponse): Promise<CleanupResult> {
    const startedAt = Date.now();
    const done = (confirmed: boolean, reason?: string): CleanupResult => ({
      confirmed,
      elapsedMs: Date.now() - startedAt,
      reason,
    });
    if (!job.cleanupConfirmed) return done(false, 'a run workspace could not be wiped');
    if (!job.cleanupCheckpointId) return done(true);

    let last: RunnerHealth | null = null;
    while (Date.now() - startedAt < this.opts.cleanupTimeoutMs) {
      last = (await fetchRunnerHealth(this.baseUrl)) ?? last;
      if (last?.restoreError) return done(false, last.restoreError);
      if (last?.instanceId && last.instanceId !== job.runnerInstanceId && last.dirty === false) {
        // A checkpoint carries the Runner's own config, so a wrong one shows up here.
        if (last.checkpointId === job.cleanupCheckpointId) return done(true);
        return done(false, `Runner came back on ${last.checkpointId ?? 'no checkpoint'} instead of ${job.cleanupCheckpointId}`);
      }
      await sleep(this.opts.pollMs);
    }
    return done(false, last?.dirty ? 'job marker is still on the Runner disk' : 'Runner did not come back in time');
  }

  private async waitUntilReady(): Promise<void> {
    const deadline = Date.now() + this.opts.readyTimeoutMs;
    let last: RunnerHealth | null = null;
    do {
      last = await fetchRunnerHealth(this.baseUrl);
      if (last?.ready) return;
      if (last?.restoreError) throw new Error(`Runner is not clean: ${last.restoreError}`);
      await sleep(this.opts.pollMs);
    } while (Date.now() < deadline);
    throw new Error(last ? 'Runner stayed busy or uncleaned' : `Runner is unreachable at ${this.baseUrl}`);
  }
}
