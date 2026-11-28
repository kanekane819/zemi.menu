import { requireStaff } from "@/lib/server/staff";
import { supabaseRequest } from "@/lib/server/supabase";

export async function GET() {
  const staff = await requireStaff();
  if (!staff) return Response.json({ error: "スタッフ認証が必要です。" }, { status: 401 });
  const response = await supabaseRequest(`/rest/v1/store_settings?id=eq.true&lease_owner=eq.${staff.userId}&lease_expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=lease_expires_at&limit=1`);
  if (!response.ok) return Response.json({ controlled: false }, { status: 503 });
  const rows = await response.json() as Array<{ lease_expires_at: string }>;
  return Response.json({ controlled: rows.length > 0, expiresAt: rows[0]?.lease_expires_at ?? null });
}

export async function POST(request: Request) {
  const staff = await requireStaff();
  if (!staff) return Response.json({ error: "スタッフ認証が必要です。" }, { status: 401 });
  let action: string;
  try { action = (await request.json() as { action?: string }).action ?? ""; } catch { return Response.json({ error: "操作を確認してください。" }, { status: 400 }); }
  const rpc = action === "acquire" ? "acquire_order_lease" : action === "heartbeat" ? "heartbeat_order_lease" : "";
  if (!rpc) return Response.json({ error: "操作を確認してください。" }, { status: 400 });
  const response = await supabaseRequest(`/rest/v1/rpc/${rpc}`, { method: "POST", body: JSON.stringify({ p_staff_id: staff.userId }) });
  if (!response.ok) return Response.json({ error: "受付制御権を更新できません。" }, { status: 409 });
  return Response.json(await response.json());
}
