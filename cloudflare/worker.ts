interface AssetBinding {
  fetch(request: Request): Promise<Response>;
}

interface ScheduledEvent {
  cron?: string;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

interface Env {
  ASSETS: AssetBinding;
  NEXUS_WORKER_URL?: string;
  NEXUS_WORKER_SECRET?: string;
}

async function runNexusWorker(env: Env): Promise<void> {
  if (!env.NEXUS_WORKER_URL || !env.NEXUS_WORKER_SECRET) {
    console.error('Nexus scheduled worker is disabled: set NEXUS_WORKER_URL and NEXUS_WORKER_SECRET.');
    return;
  }

  const response = await fetch(env.NEXUS_WORKER_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Nexus-Worker-Secret': env.NEXUS_WORKER_SECRET,
    },
    body: '{}',
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) {
    console.error(`Nexus worker endpoint returned HTTP ${response.status}.`);
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return env.ASSETS.fetch(request);
  },

  scheduled(_event: ScheduledEvent, env: Env, context: ExecutionContext): void {
    context.waitUntil(runNexusWorker(env));
  },
};
