import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://velora.veloramusic00.workers.dev",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "capacitor://localhost",
  "https://localhost",
];

function buildAllowedOrigins(): Set<string> {
  const allowed = new Set(DEFAULT_ALLOWED_ORIGINS);
  const extra = Deno.env.get("ALLOWED_ORIGINS") ?? "";
  for (const raw of extra.split(",")) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "capacitor:") {
        allowed.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries
    }
  }
  return allowed;
}

function resolveCors(req: Request): { allowed: boolean; headers: Record<string, string> } {
  const allowedOrigins = buildAllowedOrigins();
  const origin = req.headers.get("origin");
  const baseHeaders: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
  if (!origin) return { allowed: true, headers: baseHeaders };
  if (!allowedOrigins.has(origin)) return { allowed: false, headers: baseHeaders };
  return {
    allowed: true,
    headers: {
      ...baseHeaders,
      "Access-Control-Allow-Origin": origin,
    },
  };
}

function jsonResponse(headers: Record<string, string>, payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...headers,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

Deno.serve(async (req: Request) => {
  const cors = resolveCors(req);
  if (!cors.allowed) {
    return jsonResponse(cors.headers, { error: "Origin not allowed" }, 403);
  }
  const corsHeaders = cors.headers;

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(corsHeaders, { error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse(corsHeaders, { error: "Server configuration incomplete" }, 503);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return jsonResponse(corsHeaders, { error: "Missing authorization bearer token" }, 401);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();

  if (userError || !user) {
    return jsonResponse(corsHeaders, { error: "Invalid or expired user session" }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Best-effort paginated cleanup of ALL user storage objects (including private user-audio) before deleting user/cascade rows
  const buckets = ["avatars", "playlist-artwork", "user-assets", "user-audio"];
  for (const bucket of buckets) {
    try {
      while (true) {
        const { data: files } = await adminClient.storage.from(bucket).list(user.id, { limit: 100, offset: 0 });
        if (!files || files.length === 0) break;
        const paths = files.map((f) => `${user.id}/${f.name}`);
        await adminClient.storage.from(bucket).remove(paths);
        if (files.length < 100) break;
      }
    } catch {
      // Do not fail account deletion if storage cleanup encounters empty folder
    }
  }

  // Delete auth user; PostgreSQL ON DELETE CASCADE removes profiles, playlists, likes, history, settings, devices.
  const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);
  if (deleteError) {
    return jsonResponse(corsHeaders, { error: "Unable to delete user account cleanly" }, 500);
  }

  return jsonResponse(corsHeaders, { success: true }, 200);
});
