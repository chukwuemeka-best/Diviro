const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !anon || !service) return json(503, { error: "Analytics service unavailable" });
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json(401, { error: "Authentication required" });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json(400, { error: "Invalid request" }); }
  if (body.action === "count") {
    const device = String(body.device_id || "");
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuid.test(device)) return json(400, { error: "Invalid device identifier" });
    let userId: string | null = null;
    const who = await fetch(url + "/auth/v1/user", { headers: { apikey: anon, Authorization: auth } });
    if (who.ok) {
      const user = await who.json();
      userId = typeof user.id === "string" ? user.id : null;
    }
    const tracked = await fetch(url + "/rest/v1/rpc/platform_count_device", {
      method: "POST", headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" },
      body: JSON.stringify({ p_device_id: device, p_user_id: userId }),
    });
    if (!tracked.ok) return json(502, { error: "Could not record app usage" });
    return json(200, { ok: true });
  }
  if (body.action === "summary") {
    const owner = await fetch(url + "/rest/v1/rpc/am_owner", {
      method: "POST", headers: { apikey: anon, Authorization: auth, "Content-Type": "application/json" }, body: "{}",
    });
    if (!owner.ok || await owner.json() !== true) return json(403, { error: "Owner access required" });
    const result = await fetch(url + "/rest/v1/rpc/platform_analytics_summary", {
      method: "POST", headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" }, body: "{}",
    });
    if (!result.ok) return json(502, { error: "Could not load analytics" });
    return json(200, await result.json());
  }
  return json(400, { error: "Unknown action" });
});