import { orderingEnabled, supabaseReady, supabaseRequest } from "@/lib/server/supabase";
import { headers } from "next/headers";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";

export async function GET() {
  await headers();
  const jar = await cookies();
  if (!jar.get("zemi_terminal_id")) jar.set("zemi_terminal_id", randomUUID(), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  if (!supabaseReady()) return Response.json({ available: false, accepting: false }, { headers: { "Cache-Control": "no-store" } });
  try {
    const response = await supabaseRequest(`/rest/v1/store_settings?id=eq.true&accepting_orders=eq.true&lease_expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=id&limit=1`);
    if (!response.ok) return Response.json({ available: false, accepting: false }, { headers: { "Cache-Control": "no-store" } });
    const rows = await response.json() as unknown[];
    return Response.json({ available: true, accepting: orderingEnabled() && rows.length > 0 }, { headers: { "Cache-Control": "no-store" } });
  } catch { return Response.json({ available: false, accepting: false }, { headers: { "Cache-Control": "no-store" } }); }
}
