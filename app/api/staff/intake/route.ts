import { requireStaff } from "@/lib/server/staff";
import { supabaseRequest } from "@/lib/server/supabase";

export async function GET() {
  const staff = await requireStaff();
  if (!staff) return Response.json({ error: "スタッフ認証が必要です。" }, { status: 401 });
  const response = await supabaseRequest("/rest/v1/store_settings?id=eq.true&select=accepting_orders,sale_day&limit=1");
  if (!response.ok) return Response.json({ error: "受付状態を取得できません。" }, { status: 503 });
  const rows = await response.json() as unknown[];
  return Response.json(rows[0] ?? { accepting_orders: false, sale_day: "A" });
}

export async function PATCH(request: Request) {
  const staff = await requireStaff();
  if (!staff) return Response.json({ error: "スタッフ認証が必要です。" }, { status: 401 });
  let body: { accepting?: boolean; saleDay?: string };
  try { body = await request.json() as typeof body; } catch { return Response.json({ error: "入力を確認してください。" }, { status: 400 }); }
  if (typeof body.accepting !== "boolean" || !["A", "B"].includes(body.saleDay ?? "")) return Response.json({ error: "受付設定を確認してください。" }, { status: 400 });
  const response = await supabaseRequest("/rest/v1/rpc/set_order_intake", { method: "POST", body: JSON.stringify({ p_accepting: body.accepting, p_sale_day: body.saleDay, p_staff_id: staff.userId }) });
  if (!response.ok) return Response.json({ error: "受付設定を更新できません。" }, { status: 409 });
  return Response.json({ settings: await response.json() });
}
