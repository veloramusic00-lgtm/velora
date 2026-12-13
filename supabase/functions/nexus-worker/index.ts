import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

interface AudiusTrack {
  id?: string | number;
  title?: string;
  genre?: string;
  release_date?: string;
  permalink?: string;
  artwork?: { "480x480"?: string; "1000x1000"?: string };
  user?: { name?: string; handle?: string };
}

function constantTimeEqual(left: string, right: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  let mismatch = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    mismatch |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return mismatch === 0;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function enqueueDailyDiscovery(admin: ReturnType<typeof createClient>): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  const { error } = await admin.rpc("nexus_enqueue_background_job", {
    p_job_type: "discovery",
    p_payload: { provider: "audius", feed: "trending", limit: 25 },
    p_idempotency_key: `audius-trending:${day}`,
    p_priority: 20,
    p_max_attempts: 5,
  });
  if (error) throw new Error("Unable to enqueue scheduled discovery.");
}

async function runDiscovery(
  admin: ReturnType<typeof createClient>,
  job: { id: string; payload: Record<string, unknown> },
  workerId: string,
): Promise<number> {
  const requestedLimit = Number(job.payload.limit ?? 25);
  const limit = Number.isFinite(requestedLimit)
    ? Math.max(1, Math.min(25, Math.floor(requestedLimit)))
    : 25;
  const url = new URL("https://api.audius.co/v1/tracks/trending");
  url.searchParams.set("app_name", "VELORA");
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("time", "week");

  const upstream = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!upstream.ok) throw new Error(`Audius discovery returned HTTP ${upstream.status}.`);
  const response = await upstream.json() as { data?: AudiusTrack[] };
  if (!Array.isArray(response.data)) throw new Error("Audius discovery response was invalid.");

  const rows = response.data.flatMap((track) => {
    const trackId = String(track.id ?? "").trim();
    const title = track.title?.trim();
    const artistName = track.user?.name?.trim() || track.user?.handle?.trim();
    if (!trackId || !title || !artistName) return [];
    return [{
      provider_key: "audius",
      provider_track_id: trackId,
      title: title.slice(0, 500),
      artist_name: artistName.slice(0, 300),
      artwork_url: track.artwork?.["1000x1000"] ?? track.artwork?.["480x480"] ?? null,
      genre: track.genre?.slice(0, 120) ?? null,
      release_date: track.release_date?.slice(0, 80) ?? null,
      source_url: track.permalink?.startsWith("https://audius.co/") ? track.permalink : null,
      discovered_at: new Date().toISOString(),
      metadata: {},
    }];
  });

  const { error: checkpointError } = await admin.rpc("nexus_heartbeat_job", {
    p_job_id: job.id,
    p_worker_id: workerId,
    p_progress_pct: 50,
    p_checkpoint: {
      provider: "audius",
      feed: "trending",
      fetched: rows.length,
      completedAt: new Date().toISOString(),
    },
    p_lease_seconds: 90,
  });
  if (checkpointError) throw new Error("Unable to persist discovery checkpoint.");

  if (rows.length > 0) {
    const { error } = await admin.from("nexus_discovery_items").upsert(rows, {
      onConflict: "provider_key,provider_track_id",
    });
    if (error) throw new Error("Unable to persist discovered catalogue metadata.");
  }
  return rows.length;
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const expectedSecret = Deno.env.get("NEXUS_WORKER_SECRET");
  const suppliedSecret = request.headers.get("X-Nexus-Worker-Secret") ?? "";
  if (!expectedSecret || !constantTimeEqual(suppliedSecret, expectedSecret)) {
    return jsonResponse({ error: "Unauthorized worker request" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Server worker configuration is incomplete" }, 503);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const workerId = crypto.randomUUID();

  try {
    await enqueueDailyDiscovery(admin);
    const { data: jobs, error } = await admin.rpc("nexus_claim_jobs", {
      p_worker_id: workerId,
      p_batch_size: 1,
      p_lease_seconds: 90,
      p_job_types: ["discovery"],
      p_scope: "background",
    });
    if (error) throw new Error("Unable to claim scheduled discovery work.");
    if (!jobs?.length) return jsonResponse({ processed: 0 });

    const job = jobs[0] as { id: string; payload: Record<string, unknown> };
    try {
      const discoveredCount = await runDiscovery(admin, job, workerId);
      const { error: finishError } = await admin.rpc("nexus_finish_job", {
        p_job_id: job.id,
        p_worker_id: workerId,
        p_success: true,
        p_result: { discoveredCount },
      });
      if (finishError) throw new Error("Unable to finish discovery job.");
      return jsonResponse({ processed: 1, discoveredCount });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Discovery job failed.";
      const { error: finishError } = await admin.rpc("nexus_finish_job", {
        p_job_id: job.id,
        p_worker_id: workerId,
        p_success: false,
        p_error: message,
      });
      if (finishError) throw new Error("Discovery failed and the retry state could not be saved.");
      return jsonResponse({ processed: 1, retryScheduled: true });
    }
  } catch (error) {
    console.error(error);
    return jsonResponse(
      { error: error instanceof Error ? error.message : "Nexus worker failed." },
      500,
    );
  }
});
