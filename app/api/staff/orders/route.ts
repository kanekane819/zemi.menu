import { requireStaff } from "@/lib/server/staff";
import { supabaseRequest } from "@/lib/server/supabase";

export async function GET() {
  const staff = await requireStaff();
  if (!staff) return Response.json({ error: "スタッフ認証が必要です。" }, { status: 401 });
  const response = await supabaseRequest("/rest/v1/orders?select=id,sale_day,order_number,line_items,item_count,subtotal,discount,total,payment_status,fulfillment_status,created_at&order=created_at.desc&limit=100");
  if (!response.ok) return Response.json({ error: "注文を取得できません。" }, { status: 503 });
  return Response.json({ orders: await response.json() });
}

export async function PATCH(request: Request) {
  const staff = await requireStaff();
  if (!staff) return Response.json({ error: "スタッフ認証が必要です。" }, { status: 401 });
  let body: { id?: string; paymentStatus?: string; fulfillmentStatus?: string };
  try { body = await request.json() as typeof body; } catch { return Response.json({ error: "入力を確認してください。" }, { status: 400 }); }
  if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id) || !["unpaid", "paid", "refunded"].includes(body.paymentStatus ?? "") || !["pending", "preparing", "ready", "completed", "cancelled"].includes(body.fulfillmentStatus ?? "")) return Response.json({ error: "注文状態を確認してください。" }, { status: 400 });
  const response = await supabaseRequest("/rest/v1/rpc/change_order_status", { method: "POST", body: JSON.stringify({ p_order_id: body.id, p_payment_status: body.paymentStatus, p_fulfillment_status: body.fulfillmentStatus, p_staff_id: staff.userId }) });
  if (!response.ok) return Response.json({ error: "現在の注文状態ではその操作を実行できません。画面を更新して確認してください。" }, { status: response.status === 403 ? 403 : 409 });
  return Response.json({ order: await response.json() });
}
