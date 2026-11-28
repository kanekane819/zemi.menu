import { hashSecret } from "@/lib/server/staff";
import { orderingEnabled, supabaseRequest, supabaseReady } from "@/lib/server/supabase";

export async function GET(request: Request) {
  if (!supabaseReady()) return Response.json({ available: false }, { status: 503 });
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  const saleDay = url.searchParams.get("day") ?? "";
  const number = Number(url.searchParams.get("number"));
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token) || !["A", "B"].includes(saleDay) || !Number.isInteger(number) || number < 1) return Response.json({ error: "注文情報を確認してください。" }, { status: 400 });
  const response = await supabaseRequest(`/rest/v1/orders?sale_day=eq.${saleDay}&order_number=eq.${number}&confirmation_token_hash=eq.${hashSecret(token)}&confirmation_expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=sale_day,order_number,payment_status,fulfillment_status,total,created_at&limit=1`);
  if (!response.ok) return Response.json({ error: "注文状況を取得できません。" }, { status: 503 });
  const rows = await response.json() as Array<Record<string, unknown>>;
  if (!rows[0]) return Response.json({ error: "注文が見つかりません。" }, { status: 404 });
  return Response.json({ ...rows[0], available: orderingEnabled() }, { headers: { "Cache-Control": "no-store" } });
}
