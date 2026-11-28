"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { menuProducts } from "@/lib/menu-data";

type Order = { id: string; sale_day: "A" | "B"; order_number: number; line_items: Array<Record<string, unknown>>; total: number; payment_status: string; fulfillment_status: string; created_at: string };
type Settings = { accepting_orders: boolean; sale_day: "A" | "B"; lease_controlled: boolean };
const paymentLabels: Record<string, string> = { unpaid: "未払い", paid: "支払い済み", refunded: "返金済み" };
const fulfillmentLabels: Record<string, string> = { pending: "調理待ち", preparing: "調理中", ready: "受取可能", completed: "受取完了", cancelled: "キャンセル" };

function formatOrderItem(item: Record<string, unknown>) {
  if (item.type === "donut") {
    const flavors = Array.isArray(item.flavors) ? item.flavors as string[] : [];
    const toppings = Array.isArray(item.toppings) ? item.toppings as string[][] : [];
    return "ドーナツ3個セット：" + flavors.map((id, index) => {
      const flavor = menuProducts.donuts.find((product) => product.id === id)?.name ?? id;
      const selected = (toppings[index] ?? []).map((toppingId) => menuProducts.toppings.find((topping) => topping.id === toppingId)?.name ?? toppingId);
      return (index + 1) + "個目 " + flavor + "（" + (selected.length ? selected.join("・") : "トッピングなし") + "）";
    }).join(" / ");
  }
  const drink = menuProducts.drinks.find((product) => product.id === item.product_id)?.name ?? String(item.product_id ?? "ドリンク");
  return drink + " " + String(item.temperature ?? "") + " × " + String(item.quantity ?? 0);
}

export default function StaffPage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [settings, setSettings] = useState<Settings>({ accepting_orders: false, sale_day: "A", lease_controlled: false });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const [ordersResponse, settingsResponse, leaseResponse] = await Promise.all([fetch("/api/staff/orders", { cache: "no-store" }), fetch("/api/staff/intake", { cache: "no-store" }), fetch("/api/staff/lease", { cache: "no-store" })]);
    if (ordersResponse.status === 401 || settingsResponse.status === 401) { setAuthenticated(false); return; }
    if (!ordersResponse.ok || !settingsResponse.ok || !leaseResponse.ok) { setMessage("管理データを取得できません。接続を確認して再読み込みしてください。"); return; }
    const orderBody = await ordersResponse.json() as { orders: Order[] };
    setOrders(orderBody.orders);
    const settings = await settingsResponse.json() as Omit<Settings, "lease_controlled">;
    const lease = await leaseResponse.json() as { controlled: boolean };
    setSettings({ ...settings, accepting_orders: settings.accepting_orders && lease.controlled, lease_controlled: lease.controlled });
    setAuthenticated(true);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (!authenticated || !settings.lease_controlled) return;
    const timer = window.setInterval(() => {
      void fetch("/api/staff/lease", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "heartbeat" }) }).then(async (response) => {
        if (!response.ok) { setSettings((current) => ({ ...current, lease_controlled: false, accepting_orders: false })); return; }
        const body = await response.json() as Array<{ controlled?: boolean }>;
        if (!body[0]?.controlled) { setSettings((current) => ({ ...current, lease_controlled: false, accepting_orders: false })); setMessage("受付制御権を失いました。受付状態を確認してください。"); }
      }).catch(() => { setMessage("制御状態を確認できません。120秒後に受付が停止します。"); });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [authenticated, settings.lease_controlled]);

  async function login(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/staff/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ loginId, password }) });
      const body = await response.json() as { error?: string };
      if (!response.ok) { setMessage(body.error ?? "ログインできませんでした。"); return; }
      setPassword(""); await refresh();
    } catch { setMessage("認証サービスに接続できません。"); }
    finally { setBusy(false); }
  }

  async function updateIntake(accepting: boolean, saleDay = settings.sale_day) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/staff/intake", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accepting, saleDay }) });
      const body = await response.json() as { error?: string };
      if (!response.ok) { setMessage(body.error ?? "受付状態を更新できませんでした。"); return; }
      await refresh();
      setMessage(accepting ? "注文受付を開始しました。" : "注文受付を停止しました。");
    } catch { setMessage("受付状態を保存できませんでした。"); }
    finally { setBusy(false); }
  }

  async function acquireLease() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/staff/lease", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "acquire" }) });
      const result = await response.json() as Array<{ controlled?: boolean }>;
      if (!response.ok || !result[0]?.controlled) { setMessage("別のスタッフ端末が受付を制御中です。担当者に確認してください。"); return; }
      await refresh();
      setMessage("この端末が受付を制御しています。受付開始は別途操作してください。");
    } catch { setMessage("受付制御権を取得できませんでした。"); }
    finally { setBusy(false); }
  }

  async function updateOrder(order: Order, paymentStatus: string, fulfillmentStatus: string) {
    setBusy(true); setMessage("");
    try {
      if (fulfillmentStatus === "cancelled" && order.payment_status === "paid" && !window.confirm("先に店頭で現金を返金したことを確認してください。返金済みとしてキャンセルを記録します。続けますか？")) return;
      const finalPaymentStatus = fulfillmentStatus === "cancelled" && order.payment_status === "paid" ? "refunded" : paymentStatus;
      const response = await fetch("/api/staff/orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: order.id, paymentStatus: finalPaymentStatus, fulfillmentStatus }) });
      const body = await response.json() as { error?: string };
      if (!response.ok) { setMessage(body.error ?? "注文状態を更新できませんでした。画面を再読み込みしてください。"); await refresh(); return; }
      setMessage("注文状態を更新しました。");
      await refresh();
    } catch { setMessage("通信できず、状態を更新できませんでした。再読み込みして確認してください。"); }
    finally { setBusy(false); }
  }

  async function logout() { await fetch("/api/staff/session", { method: "DELETE" }); setAuthenticated(false); }

  if (!authenticated) return <main className="staff-page"><Link href="/" className="staff-back">← メニューへ</Link><section className="staff-login"><span>ANAゼミ / STAFF</span><h1>スタッフログイン</h1><form onSubmit={login}><label>ログインID<input autoComplete="username" value={loginId} onChange={(event) => setLoginId(event.target.value)} required /></label><label>スタッフ用パスワード<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label><button disabled={busy}>ログイン</button></form>{message && <p role="alert">{message}</p>}<small>Authの内部メールアドレスは画面に表示しません。</small></section></main>;

  return <main className="staff-page">
    <header className="staff-header"><div><span>ANAゼミ / STAFF CONSOLE</span><h1>注文管理</h1></div><button onClick={logout}>ログアウト</button></header>
    <section className={`staff-intake ${settings.accepting_orders ? "is-open" : ""}`}>
      <div><span>注文受付</span><strong>{settings.accepting_orders ? "受付中" : "停止中"}</strong></div>
      <label>営業日<select disabled={busy} value={settings.sale_day} onChange={(event) => void updateIntake(false, event.target.value as "A" | "B")}><option value="A">A日（1日目）</option><option value="B">B日（2日目）</option></select></label>
      {settings.lease_controlled ? <button disabled={busy} onClick={() => void updateIntake(!settings.accepting_orders)}>{settings.accepting_orders ? "受付を停止" : "受付を開始"}</button> : <button disabled={busy} onClick={() => void acquireLease()}>この端末で受付制御を取得</button>}
      <p>{settings.lease_controlled ? "30秒ごとに制御状態を確認します。通信が120秒途絶えると受付を停止します。" : "受付開始には制御権の取得が必要です。初期状態は受付停止です。"}</p>
    </section>
    {message && <p className={`staff-message${message.endsWith("しました。") || message.includes("制御しています") ? " is-success" : ""}`} role="status">{message}</p>}
    <div className="staff-orders-heading"><h2>注文一覧</h2><button onClick={() => void refresh()}>更新</button></div>
    <section className="staff-orders">{orders.length === 0 ? <p>注文はありません。</p> : orders.map((order) => {
      const payment = paymentLabels[order.payment_status] ?? order.payment_status;
      const fulfillment = fulfillmentLabels[order.fulfillment_status] ?? order.fulfillment_status;
      const terminal = order.fulfillment_status === "completed" || order.fulfillment_status === "cancelled";
      return <article className="staff-order-card" key={order.id}>
        <header><strong>{order.sale_day}-{String(order.order_number).padStart(3, "0")}</strong><b>{order.total}円</b></header>
        <small>{new Date(order.created_at).toLocaleString("ja-JP")}</small>
        <div className="staff-order-items">{order.line_items.map((item, index) => <span key={index}>{formatOrderItem(item)}</span>)}</div>
        <div className="staff-order-statuses">
          <div className={`staff-status staff-payment-status ${order.payment_status}`}><span>支払い状況</span><strong>{payment}</strong></div>
          <div className={`staff-status staff-fulfillment-status ${order.fulfillment_status}`}><span>調理状況</span><strong>{fulfillment}</strong></div>
        </div>
        <div className="staff-order-actions">
          {!terminal && order.payment_status === "unpaid" && <button className="primary-action payment-action" disabled={busy} onClick={() => void updateOrder(order, "paid", order.fulfillment_status)}>支払いを確認</button>}
          {!terminal && order.payment_status === "paid" && order.fulfillment_status === "pending" && <button className="primary-action preparing-action" disabled={busy} onClick={() => void updateOrder(order, "paid", "preparing")}>調理を開始</button>}
          {!terminal && order.payment_status === "paid" && order.fulfillment_status === "preparing" && <button className="primary-action ready-action" disabled={busy} onClick={() => void updateOrder(order, "paid", "ready")}>受取可能にする</button>}
          {!terminal && order.payment_status === "paid" && order.fulfillment_status === "ready" && <button className="primary-action completed-action" disabled={busy} onClick={() => void updateOrder(order, "paid", "completed")}>受取完了</button>}
          {!terminal && <button className="cancel-action" disabled={busy} onClick={() => void updateOrder(order, order.payment_status, "cancelled")}>キャンセル</button>}
        </div>
      </article>;
    })}</section>
  </main>;
}
