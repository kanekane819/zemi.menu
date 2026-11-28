import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { priceOrder } from "@/lib/server/order-pricing";
import { hashSecret } from "@/lib/server/staff";
import { orderingEnabled, supabaseReady, supabaseRequest } from "@/lib/server/supabase";

export async function POST(request: Request) {
  if (!supabaseReady()) return Response.json({ error: "注文サービスに接続できません。" }, { status: 503 });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 32_000) return Response.json({ error: "注文データが大きすぎます。" }, { status: 413 });
  const key = request.headers.get("idempotency-key") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) return Response.json({ error: "注文情報を確認できません。ページを再読み込みしてください。" }, { status: 400 });
  const deviceId = (await cookies()).get("zemi_terminal_id")?.value;
  if (!deviceId || !/^[0-9a-f-]{36}$/i.test(deviceId)) return Response.json({ error: "注文端末を確認できません。ページを再読み込みしてください。" }, { status: 400 });
  let body: { items?: unknown; confirmationToken?: unknown };
  try { body = await request.json() as typeof body; } catch { return Response.json({ error: "注文内容を読み取れません。" }, { status: 400 }); }
  if (typeof body.confirmationToken !== "string" || !/^[A-Za-z0-9_-]{32,128}$/.test(body.confirmationToken)) return Response.json({ error: "注文確認情報が不足しています。" }, { status: 400 });
  let priced;
  try { priced = priceOrder(body.items); } catch (error) { return Response.json({ error: error instanceof Error ? error.message : "注文内容を確認してください。" }, { status: 400 }); }
  const requestHash = createHash("sha256").update(JSON.stringify(priced)).digest("hex");
  const response = await supabaseRequest("/rest/v1/rpc/create_order", {
    method: "POST",
    body: JSON.stringify({ p_idempotency_key: key, p_request_hash: requestHash, p_confirmation_token_hash: hashSecret(body.confirmationToken), p_device_id: deviceId, p_allow_new_order: orderingEnabled(), p_line_items: priced.items, p_item_count: priced.itemCount, p_subtotal: priced.subtotal, p_discount: priced.discount, p_total: priced.total }),
  });
  const result = await response.json().catch(() => null) as Array<{ order_id: string; sale_day: "A" | "B"; order_number: number; duplicate: boolean }> | null;
  if (!response.ok || !result?.[0]) {
    const message = JSON.stringify(result ?? "");
    const limited = message.includes("DEVICE_UNPAID_LIMIT") || message.includes("DEVICE_COOLDOWN");
    const status = limited ? 429 : message.includes("ORDERS_CLOSED") || message.includes("ORDERING_DISABLED") || message.includes("IDEMPOTENCY_CONFLICT") ? 409 : 503;
    return Response.json({ error: limited ? "端末の注文間隔または未払い注文数の上限に達しました。店頭スタッフへご相談ください。" : status === 409 ? "受付状態または再送内容を確認してください。スタッフへご相談ください。" : "保存結果を確認できません。同じ画面の再確認ボタンから結果を取得するか、スタッフにご確認ください。" }, { status });
  }
  const order = result[0];
  return Response.json({ day: order.sale_day, number: order.order_number, duplicate: order.duplicate, total: priced.total }, { status: order.duplicate ? 200 : 201 });
}
