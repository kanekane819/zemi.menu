"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  menuCategories,
  menuProducts,
  menuPricing,
  type MenuCategory,
} from "@/lib/menu-data";

type DonutCartItem = { type: "donut"; id: string; flavors: string[]; toppings: string[][]; price: number };
type DrinkCartItem = { type: "drink"; id: string; productId: string; temperature: "HOT" | "ICE"; quantity: number; unitPrice: number };
type CartItem = DonutCartItem | DrinkCartItem;
const CART_STORAGE_KEY = "zemi-menu-donut-cart";
const ORDER_RESULT_KEY = "zemi-menu-order-result";
type OrderResult = { day: "A" | "B"; number: number; token: string; total: number };
type OrderStatus = { payment_status: string; fulfillment_status: string };
const fulfillmentLabels: Record<string, string> = { pending: "受付済み・お支払い待ち", preparing: "調理中", ready: "受取可能", completed: "受取完了", cancelled: "キャンセル" };

export default function MenuClient() {
  const [activeCategory, setActiveCategory] = useState<MenuCategory>("donuts");
  const [screen, setScreen] = useState<"menu" | "donut-builder" | "drink-builder" | "cart" | "confirm" | "order-status">("menu");
  const [selectedFlavors, setSelectedFlavors] = useState<(string | null)[]>([null, null, null]);
  const [selectedToppings, setSelectedToppings] = useState<string[][]>([[], [], []]);
  const [donutCart, setDonutCart] = useState<CartItem[]>([]);
  const [cartHydrated, setCartHydrated] = useState(false);
  const [editingCartId, setEditingCartId] = useState<string | null>(null);
  const [builderReturnToCart, setBuilderReturnToCart] = useState(false);
  const [selectedDrinkId, setSelectedDrinkId] = useState<string | null>(null);
  const [selectedTemperature, setSelectedTemperature] = useState<"HOT" | "ICE">("ICE");
  const [drinkQuantity, setDrinkQuantity] = useState(1);
  const [orderingAvailable, setOrderingAvailable] = useState(false);
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderMessage, setOrderMessage] = useState("");
  const [orderPendingRecovery, setOrderPendingRecovery] = useState(false);
  const [orderResult, setOrderResult] = useState<OrderResult | null>(null);
  const [orderResultStatus, setOrderResultStatus] = useState<OrderStatus | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const products = menuProducts[activeCategory];
  const category = menuCategories.find((item) => item.id === activeCategory);
  const donutProducts = menuProducts.donuts;
  const toppingProducts = menuProducts.toppings;
  const toppingExtra = selectedToppings.reduce((total, toppings) => total + Math.max(0, toppings.length - 1) * menuPricing.additionalToppingPrice, 0);
  const currentDonutTotal = menuPricing.donutSetPrice + toppingExtra;
  const donutItems = donutCart.filter((item): item is DonutCartItem => item.type === "donut");
  const drinkItems = donutCart.filter((item): item is DrinkCartItem => item.type === "drink");
  const donutSubtotal = donutItems.reduce((total, item) => total + item.price, 0);
  const drinkSubtotal = drinkItems.reduce((total, item) => total + item.unitPrice * item.quantity, 0);
  const drinkCount = drinkItems.reduce((total, item) => total + item.quantity, 0);
  const setDiscount = Math.min(donutItems.length, drinkCount) * menuPricing.setDiscount;
  const cartSubtotal = donutSubtotal + drinkSubtotal;
  const cartTotal = cartSubtotal - setDiscount;
  const selectedCount = donutItems.length + drinkCount;

  const refreshOrderStatus = useCallback(async () => {
    if (!orderResult) return;
    setStatusMessage("");
    try {
      const params = new URLSearchParams({ day: orderResult.day, number: String(orderResult.number), token: orderResult.token });
      const response = await fetch(`/api/order-status?${params}`, { cache: "no-store" });
      const body = await response.json() as OrderStatus & { error?: string };
      if (!response.ok) { setStatusMessage(body.error ?? "状況を取得できません。"); return; }
      setOrderResultStatus(body);
    } catch { setStatusMessage("通信できません。時間をおいて再度お試しください。"); }
  }, [orderResult]);

  useEffect(() => {
    const hydrationTimer = window.setTimeout(() => {
      let restoredItems: typeof donutCart = [];
      try {
        const saved = window.localStorage.getItem(CART_STORAGE_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            restoredItems = parsed.flatMap((item, index): CartItem[] => {
              if (typeof item !== "object" || item === null) return [];
              const record = item as Record<string, unknown>;
              const id = typeof record.id === "string" ? record.id : `legacy-${index}`;
              if (record.type === "drink") {
                if (typeof record.productId !== "string" || !menuProducts.drinks.some((product) => product.id === record.productId) || (record.temperature !== "HOT" && record.temperature !== "ICE") || typeof record.quantity !== "number" || !Number.isInteger(record.quantity) || record.quantity < 1 || typeof record.unitPrice !== "number" || !Number.isFinite(record.unitPrice)) return [];
                return [{ type: "drink", id, productId: record.productId, temperature: record.temperature, quantity: record.quantity, unitPrice: record.unitPrice }];
              }
              if ((record.type === "donut" || record.type === undefined) && Array.isArray(record.flavors) && record.flavors.length === 3 && record.flavors.every((flavorId) => typeof flavorId === "string" && menuProducts.donuts.some((product) => product.id === flavorId)) && Array.isArray(record.toppings) && record.toppings.length === 3 && record.toppings.every((list) => Array.isArray(list) && list.every((toppingId) => typeof toppingId === "string" && menuProducts.toppings.some((product) => product.id === toppingId))) && typeof record.price === "number" && Number.isFinite(record.price)) {
                return [{ type: "donut", id, flavors: record.flavors as string[], toppings: record.toppings as string[][], price: record.price }];
              }
              return [];
            });
          }
        }
      } catch {
        try {
          window.localStorage.removeItem(CART_STORAGE_KEY);
        } catch {
          // Ignore disabled or unavailable browser storage.
        }
      }
      setDonutCart(restoredItems);
      setCartHydrated(true);
    }, 0);
    return () => window.clearTimeout(hydrationTimer);
  }, []);

  useEffect(() => {
    if (!orderResult) return;
    const timer = window.setTimeout(() => { void refreshOrderStatus(); }, 0);
    return () => window.clearTimeout(timer);
  }, [orderResult, refreshOrderStatus]);

  useEffect(() => {
    void fetch("/api/ordering", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return;
      const status = await response.json() as { accepting?: boolean };
      setOrderingAvailable(status.accepting === true);
    }).catch(() => setOrderingAvailable(false));
    try {
      const saved = window.sessionStorage.getItem(ORDER_RESULT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as OrderResult;
        if ((parsed.day === "A" || parsed.day === "B") && Number.isInteger(parsed.number) && typeof parsed.token === "string" && typeof parsed.total === "number") {
          window.setTimeout(() => { setOrderResult(parsed); setScreen("order-status"); }, 0);
        }
      }
    } catch { window.sessionStorage.removeItem(ORDER_RESULT_KEY); }
    if (window.sessionStorage.getItem("zemi-menu-pending-order")) window.setTimeout(() => setOrderPendingRecovery(true), 0);
  }, []);

  useEffect(() => {
    if (!cartHydrated) return;
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(donutCart));
    } catch {
      // Keep the current in-memory cart usable when browser storage is unavailable.
    }
  }, [cartHydrated, donutCart]);

  const closeBuilder = () => {
    setScreen(builderReturnToCart ? "cart" : "menu");
    setEditingCartId(null);
  };

  const editCartItem = (item: (typeof donutCart)[number]) => {
    setEditingCartId(item.id);
    setBuilderReturnToCart(true);
    if (item.type === "drink") {
      setSelectedDrinkId(item.productId);
      setSelectedTemperature(item.temperature);
      setDrinkQuantity(item.quantity);
      setScreen("drink-builder");
      return;
    }
    setSelectedFlavors(item.flavors);
    setSelectedToppings(item.toppings.map((values) => [...values]));
    setScreen("donut-builder");
  };

  const selectFlavor = (slot: number, flavorId: string) => {
    setSelectedFlavors((current) => current.map((value, index) => index === slot ? flavorId : value));
  };

  const toggleTopping = (slot: number, toppingId: string) => {
    setSelectedToppings((current) => current.map((values, index) => {
      if (index !== slot) return values;
      return values.includes(toppingId) ? values.filter((value) => value !== toppingId) : [...values, toppingId];
    }));
  };

  const addDonutSet = () => {
    if (selectedFlavors.some((flavor) => flavor === null)) return;
    const updatedItem = {
      type: "donut" as const,
      id: editingCartId ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      flavors: selectedFlavors as string[],
      toppings: selectedToppings.map((values) => [...values]),
      price: currentDonutTotal,
    };
    const remainingCount = donutCart.reduce((sum, item) => sum + (item.id === editingCartId ? 0 : item.type === "donut" ? 1 : item.quantity), 0);
    if (remainingCount + 1 > 10) { window.alert("1回の注文は合計10点までです。"); return; }
    if (editingCartId) {
      setDonutCart((current) => current.map((item) => item.id === editingCartId ? updatedItem : item));
    } else {
      setDonutCart((current) => [...current, updatedItem]);
    }
    setSelectedFlavors([null, null, null]);
    setSelectedToppings([[], [], []]);
    setScreen(builderReturnToCart ? "cart" : "menu");
    setEditingCartId(null);
    setBuilderReturnToCart(false);
    setActiveCategory("donuts");
  };

  const openDrinkBuilder = (productId: string) => {
    const product = menuProducts.drinks.find((item) => item.id === productId);
    if (!product) return;
    setEditingCartId(null);
    setBuilderReturnToCart(false);
    setSelectedDrinkId(productId);
    setSelectedTemperature("ICE");
    setDrinkQuantity(1);
    setScreen("drink-builder");
  };

  const addDrinkToCart = () => {
    if (!selectedDrinkId) return;
    const product = menuProducts.drinks.find((item) => item.id === selectedDrinkId);
    if (!product) return;
    const temperature = product.hotImage ? selectedTemperature : "ICE";
    const nextItem: DrinkCartItem = {
      type: "drink",
      id: editingCartId ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      productId: product.id,
      temperature,
      quantity: drinkQuantity,
      unitPrice: menuPricing.drinkBasePrice,
    };
    const remainingCount = donutCart.reduce((sum, item) => sum + (item.id === editingCartId ? 0 : item.type === "donut" ? 1 : item.quantity), 0);
    if (remainingCount + drinkQuantity > 10) { window.alert("1回の注文は合計10点までです。"); return; }
    setDonutCart((current) => {
      const withoutEdited = editingCartId ? current.filter((item) => item.id !== editingCartId) : current;
      const matching = withoutEdited.find((item): item is DrinkCartItem => item.type === "drink" && item.productId === nextItem.productId && item.temperature === nextItem.temperature);
      if (matching) return withoutEdited.map((item) => item.id === matching.id ? { ...matching, quantity: matching.quantity + nextItem.quantity } : item);
      return [...withoutEdited, nextItem];
    });
    setSelectedDrinkId(null);
    setDrinkQuantity(1);
    setEditingCartId(null);
    setScreen(builderReturnToCart ? "cart" : "menu");
    setBuilderReturnToCart(false);
    setActiveCategory("drinks");
  };

  const placeOrder = async () => {
    if ((!orderingAvailable && !orderPendingRecovery) || !cartHydrated || donutCart.length === 0 || orderBusy) return;
    setOrderBusy(true); setOrderMessage("");
    try {
      let pending: { key: string; token: string };
      const saved = window.sessionStorage.getItem("zemi-menu-pending-order");
      try { pending = saved ? JSON.parse(saved) as { key: string; token: string } : { key: crypto.randomUUID(), token: Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("") }; }
      catch { pending = { key: crypto.randomUUID(), token: Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("") }; }
      window.sessionStorage.setItem("zemi-menu-pending-order", JSON.stringify(pending));
      setOrderPendingRecovery(true);
      const items = donutCart.map((item) => item.type === "donut" ? { type: item.type, flavors: item.flavors, toppings: item.toppings } : { type: item.type, productId: item.productId, temperature: item.temperature, quantity: item.quantity });
      const response = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": pending.key }, body: JSON.stringify({ items, confirmationToken: pending.token }) });
      const body = await response.json() as { day?: "A" | "B"; number?: number; total?: number; error?: string };
      if (!response.ok || !body.day || !body.number || typeof body.total !== "number") { setOrderMessage(body.error ?? "注文を確定できませんでした。カートを保持しています。"); return; }
      const result = { day: body.day, number: body.number, total: body.total, token: pending.token } satisfies OrderResult;
      window.sessionStorage.setItem(ORDER_RESULT_KEY, JSON.stringify(result));
      window.sessionStorage.removeItem("zemi-menu-pending-order");
      setOrderPendingRecovery(false); setOrderResult(result); setDonutCart([]); setScreen("order-status");
    } catch { setOrderMessage("通信結果が不明です。「前回の注文結果を再確認」から同じ注文の結果を確認してください。"); }
    finally { setOrderBusy(false); }
  };

  return (
    <>
    <main className={`menu-page${screen === "menu" ? "" : " is-screen-hidden"}`}>
      <header className="site-header">
        <Link className="brand" href="/" aria-label="ANAゼミ メニューのトップ">
          <span className="brand-mark" aria-hidden="true">
            A
          </span>
          <span className="brand-name">
            <strong>ANAゼミ</strong>
            <span>SWEET FLIGHT CREW</span>
          </span>
        </Link>
        <span className="open-badge"><span aria-hidden="true" /> TODAY&apos;S MENU</span>
      </header>

      <section className="flight-banner" aria-label="SWEET FLIGHT">
        <span className="banner-cloud cloud-one" aria-hidden="true">☁</span>
        <span className="banner-cloud cloud-two" aria-hidden="true">☁</span>
        <span className="banner-plane" aria-hidden="true">✈</span>
        <div className="banner-copy">
          <span className="banner-kicker">ANAゼミ DONUTS & DRINKS</span>
          <h1>SWEET <span>FLIGHT</span></h1>
          <p>おいしい空の旅へ、ようこそ！</p>
        </div>
        <div className="flight-ticket" aria-label="お得なセット、500円">
          <span>おすすめ搭乗券</span>
          <strong>SET <b>500</b><small>円</small></strong>
          <span>ドーナツ3個 ＋ ドリンク1杯</span>
        </div>
        <div className="banner-price-strip">
          <span>🍩 ドーナツ <b>3個 300円</b></span>
          <i aria-hidden="true" />
          <span>🥤 ドリンク <b>1杯 300円</b></span>
        </div>
      </section>

      <section className="catalog" aria-label="商品一覧">
        <div className="section-heading">
          <div>
            <span className="section-kicker">PICK YOUR FAVORITE</span>
            <h2>メニュー <span aria-hidden="true">✦</span></h2>
          </div>
          <span className="catalog-count"><b>{products.length}</b> ITEMS</span>
        </div>

        <div className="category-tabs" role="tablist" aria-label="商品カテゴリ">
          {menuCategories.map((item) => (
            <button
              key={item.id}
              className={`category-tab${activeCategory === item.id ? " is-active" : ""}`}
              id={`tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={activeCategory === item.id}
              aria-controls="product-list"
              onClick={() => setActiveCategory(item.id)}
            >
              <span>{item.label}</span>
              <span className="tab-count">{menuProducts[item.id].length}</span>
            </button>
          ))}
        </div>

        <div
          className="product-grid"
          id="product-list"
          role="tabpanel"
          aria-labelledby={`tab-${activeCategory}`}
        >
          {products.map((product) => (
            <article className="product-card" key={product.id}>
              <div className={`product-art art-${activeCategory}`}>
                <span className="art-label">{category?.englishLabel}</span>
                <Image
                  className="product-image"
                  src={product.image}
                  alt={product.name}
                  fill
                  sizes="(max-width: 679px) 46vw, (max-width: 959px) 30vw, 23vw"
                />
              </div>
              <div className="product-details">
                <div>
                  <h3>{product.name}</h3>
                  <p>{product.description}</p>
                </div>
                <span className={`product-price price-${activeCategory}`}>
                  {activeCategory === "toppings"
                    ? "選択数に応じて計算"
                    : activeCategory === "donuts"
                      ? `3個セット ${menuPricing.donutSetPrice}円`
                      : `${menuPricing.drinkBasePrice}円`}
                </span>
                {activeCategory === "donuts" && (
                  <button className="choose-donut-button" type="button" onClick={() => { setEditingCartId(null); setBuilderReturnToCart(false); setScreen("donut-builder"); }}>
                    このドーナツを選ぶ <span aria-hidden="true">✈</span>
                  </button>
                )}
                {activeCategory === "drinks" && (
                  <button className="choose-drink-button" type="button" onClick={() => openDrinkBuilder(product.id)}>
                    このドリンクを選ぶ <span aria-hidden="true">✈</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>

        {activeCategory === "donuts" && (
          <p className="price-note">
            ドーナツは3個1セット{menuPricing.donutSetPrice}円です。味とトッピングは1個ずつ選べます。
            <br />※商品画像はイメージです。
          </p>
        )}
        {activeCategory === "toppings" && (
          <p className="price-note">
            ドーナツ1個につき1種類無料、2種類目から1種類につき
            {menuPricing.additionalToppingPrice}円です。無料分は他のドーナツに移せません。
            <br />※商品画像はイメージです。
          </p>
        )}
        {activeCategory === "drinks" && (
          <p className="price-note">
            1杯{menuPricing.drinkBasePrice}円。ドーナツ3個セットとドリンク1杯の組み合わせで
            {menuPricing.setDiscount}円引き（基本セット価格{menuPricing.setPrice}円）です。
            <br />ホイップは対象商品未確定のため、現在選択できません。
            <br />※商品画像はイメージです。
          </p>
        )}
      </section>

      <footer className="page-footer">
        <span>ANA SEMINAR</span>
        <span>THANK YOU FOR VISITING</span>
        <Link href="/staff">スタッフ画面</Link>
      </footer>

      <div className="cart-bar">
        <div className="cart-summary">
          <span className="cart-icon" aria-hidden="true">🛒</span>
          <span className="cart-summary-copy">
            <small>{selectedCount ? `${selectedCount}点 ・ ${cartTotal}円` : "すてきな商品を選んでね！"}</small>
          </span>
        </div>
        <button className="cart-button cart-menu-button" type="button" onClick={() => setScreen("menu")}>
          商品一覧へ <span aria-hidden="true">✈</span>
        </button>
        <button className="cart-view-button cart-primary-button" type="button" onClick={() => setScreen("cart")} aria-label="カート詳細を見る">
          <strong>カートを見る <i>{selectedCount}</i></strong>
          <span aria-hidden="true">›</span>
        </button>
      </div>
    </main>
    {(screen === "cart" || screen === "confirm") && (
      <main className={`cart-page${screen === "confirm" ? " order-confirm-page" : ""}`}>
        <header className="cart-page-header">
          <button className="builder-back" type="button" onClick={() => setScreen(screen === "confirm" ? "cart" : "menu")} aria-label={screen === "confirm" ? "カートに戻る" : "商品一覧に戻る"}>←</button>
          <div><span>{screen === "confirm" ? "BOARDING PASS / ORDER REVIEW" : "YOUR FLIGHT ORDER"}</span><h1>{screen === "confirm" ? "ご注文内容の確認" : "カートの中身"}</h1></div>
          <span className="cart-count-pill">{selectedCount}点 / 10点まで</span>
        </header>
        {screen === "confirm" && <section className="payment-guide"><span aria-hidden="true">🎟️</span><div><strong>お支払いは店頭で</strong><p>店頭で現金をお支払いいただいた後、調理を開始します。</p></div><b>現金払い</b></section>}
        {donutCart.length === 0 ? (
          <section className="cart-empty">
            <span aria-hidden="true">🛒</span>
            <h2>カートは空です</h2>
            <p>お気に入りのドーナツやドリンクを選んでね！</p>
            <button type="button" className="add-donut-button" onClick={() => setScreen("menu")}>商品一覧へ戻る</button>
          </section>
        ) : (
          <>
            <div className="cart-items">
              {donutCart.map((item, itemIndex) => {
                if (item.type === "drink") {
                  const drink = menuProducts.drinks.find((product) => product.id === item.productId);
                  if (!drink) return null;
                  const drinkImage = item.temperature === "HOT" && drink.hotImage ? drink.hotImage : drink.image;
                  return <article className="cart-set-card drink-cart-card" key={item.id}>
                    <header className="cart-set-heading"><div><span>DRINK {String(itemIndex + 1).padStart(2, "0")}</span><h2>{drink.name} <i className={`temperature-tag ${item.temperature.toLowerCase()}`}>{item.temperature}</i></h2></div><strong>{item.unitPrice * item.quantity}<small>円</small></strong></header>
                    <div className="drink-cart-detail"><span className="cart-donut-image"><Image src={drinkImage} alt={drink.name} width={76} height={72} /></span><div className="cart-donut-info"><span className="cart-donut-number">{item.temperature === "HOT" ? "あたたかい" : "つめたい"}ドリンク</span><strong>{item.quantity}杯 × {item.unitPrice}円</strong><small>{drink.description}</small></div></div>
                  {screen === "cart" && <div className="cart-item-actions"><button type="button" onClick={() => editCartItem(item)}>内容・数量を編集</button><button type="button" className="remove-cart-item" onClick={() => setDonutCart((current) => current.filter((cartItem) => cartItem.id !== item.id))}>削除</button></div>}
                  </article>;
                }
                const toppingFee = item.price - menuPricing.donutSetPrice;
                return <article className="cart-set-card" key={item.id}>
                  <header className="cart-set-heading"><div><span>DONUT SET {String(itemIndex + 1).padStart(2, "0")}</span><h2>ドーナツ3個セット</h2></div><strong>{item.price}<small>円</small></strong></header>
                  <div className="cart-donut-list">
                    {item.flavors.map((flavorId, slot) => {
                      const flavor = donutProducts.find((product) => product.id === flavorId);
                      const selectedToppingNames = item.toppings[slot].map((id) => toppingProducts.find((topping) => topping.id === id)?.name).filter((name): name is string => Boolean(name));
                      return <div className="cart-donut-row" key={`${item.id}-${slot}`}>
                        <span className="cart-donut-image"><Image src={flavor?.image ?? donutProducts[0].image} alt={flavor?.name ?? "ドーナツ"} width={72} height={66} /></span>
                        <div className="cart-donut-info"><span className="cart-donut-number">{slot + 1}個目</span><strong>{flavor?.name ?? "未登録の商品"}</strong><small>トッピング：{selectedToppingNames.length ? selectedToppingNames.join("・") : "なし"}</small></div>
                        <span className="cart-donut-fee">{item.toppings[slot].length > 1 ? `+${(item.toppings[slot].length - 1) * menuPricing.additionalToppingPrice}円` : ""}</span>
                      </div>;
                    })}
                  </div>
                  <div className="cart-price-breakdown"><span>基本料金 <b>{menuPricing.donutSetPrice}円</b></span><span>追加トッピング <b>{toppingFee}円</b></span></div>
                  {screen === "cart" && <div className="cart-item-actions">
                    <button type="button" onClick={() => editCartItem(item)}>内容を編集</button>
                    <button type="button" className="remove-cart-item" onClick={() => setDonutCart((current) => current.filter((cartItem) => cartItem.id !== item.id))}>このセットを削除</button>
                  </div>}
                </article>;
              })}
            </div>
            <section className="cart-total-card">
              <span>小計</span><b className="cart-subtotal-value">{cartSubtotal}円</b>
              <span>セット割引（{Math.min(donutItems.length, drinkCount)}組）</span><b className="cart-discount-value">−{setDiscount}円</b>
              <span className="cart-final-label">お支払い合計</span><strong>{cartTotal}<small>円</small></strong>
              {screen === "cart" ? <button type="button" className="checkout-button" disabled={donutCart.length === 0} onClick={() => { if (donutCart.length > 0) setScreen("confirm"); }}>注文確認へ進む <span aria-hidden="true">→</span></button> : <><button type="button" className={orderingAvailable || orderPendingRecovery ? "checkout-button" : "checkout-disabled"} disabled={(!orderingAvailable && !orderPendingRecovery) || orderBusy || donutCart.length === 0} onClick={() => void placeOrder()}>{orderBusy ? "注文を送信中…" : orderingAvailable ? "注文を確定する" : orderPendingRecovery ? "前回の注文結果を再確認" : "オンライン注文は停止中です"}</button>{orderMessage && <p className="order-submit-message" role="alert">{orderMessage}</p>}</>}
            </section>
            {screen === "cart" ? <button type="button" className="return-menu-button" onClick={() => setScreen("menu")}>＋ 商品一覧に戻る</button> : <button type="button" className="return-menu-button" onClick={() => setScreen("cart")}>注文内容を修正する</button>}
          </>
        )}
        <p className="cart-image-note">※商品画像はイメージです。</p>
      </main>
    )}
    {screen === "order-status" && orderResult && <main className="cart-page order-status-page">
      <header className="cart-page-header"><button className="builder-back" type="button" onClick={() => setScreen("menu")} aria-label="商品一覧へ戻る">←</button><div><span>SWEET FLIGHT / BOARDING PASS</span><h1>ご注文を受け付けました</h1></div></header>
      <section className="order-number-card"><span>受付番号</span><strong>{orderResult.day}-{String(orderResult.number).padStart(3, "0")}</strong><b>お支払い合計 {orderResult.total}円</b></section>
      <section className="order-status-card"><h2>注文状況</h2><div><span>お支払い</span><strong>{orderResultStatus?.payment_status === "paid" ? "お支払い確認済み" : "店頭で現金払い（未確認）"}</strong></div><div><span>調理状況</span><strong>{fulfillmentLabels[orderResultStatus?.fulfillment_status ?? "pending"] ?? "確認中"}</strong></div><p>店頭でのお支払い確認後に調理を開始します。</p><button type="button" onClick={() => void refreshOrderStatus()}>注文状況を更新</button>{statusMessage && <small role="status">{statusMessage}</small>}</section>
      <button type="button" className="return-menu-button" onClick={() => setScreen("menu")}>メニューへ戻る</button>
    </main>}
    {screen === "donut-builder" && (
        <div className="builder-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeBuilder(); }}>
        <section className="donut-builder" role="dialog" aria-modal="true" aria-labelledby="builder-title">
          <div className="builder-header">
            <button className="builder-back" type="button" onClick={closeBuilder} aria-label="カスタマイズを閉じる">×</button>
            <div><span>YOUR SWEET FLIGHT</span><h2 id="builder-title">ドーナツをカスタム</h2></div>
            <span className="builder-ticket">3個 300円</span>
          </div>
          <p className="builder-intro">3個それぞれの味とトッピングを選んでね！トッピングなしでもOK。</p>
          <div className="donut-slots">
            {selectedFlavors.map((flavorId, slot) => (
              <section className="donut-slot" key={slot} aria-labelledby={`slot-title-${slot}`}>
                <div className="slot-heading"><span className="slot-number">{slot + 1}</span><h3 id={`slot-title-${slot}`}>{slot + 1}個目</h3><span className="slot-free">トッピング1種無料</span></div>
                <div className="option-grid flavor-grid" role="group" aria-label={`${slot + 1}個目の味`}>
                  {donutProducts.map((flavor) => {
                    const isSelected = flavorId === flavor.id;
                    return <button key={flavor.id} type="button" className={`option-card${isSelected ? " is-selected" : ""}`} aria-pressed={isSelected} onClick={() => selectFlavor(slot, flavor.id)}>
                      <span className="option-image"><Image src={flavor.image} alt="" width={82} height={76} sizes="82px" /></span>
                      <span className="option-name">{flavor.name}</span>
                      {isSelected && <span className="option-check" aria-label="選択中">✓</span>}
                    </button>;
                  })}
                </div>
                <h4 className="topping-heading">トッピング <small>選ばなくてもOK</small></h4>
                <div className="option-grid topping-grid" role="group" aria-label={`${slot + 1}個目のトッピング`}>
                  {toppingProducts.map((topping) => {
                    const isSelected = selectedToppings[slot].includes(topping.id);
                    return <button key={topping.id} type="button" className={`topping-option${isSelected ? " is-selected" : ""}`} aria-pressed={isSelected} onClick={() => toggleTopping(slot, topping.id)}>
                      <span>{topping.name}</span>{isSelected && <b aria-hidden="true">✓</b>}
                    </button>;
                  })}
                </div>
                {selectedToppings[slot].length > 1 && <p className="slot-extra">追加トッピング {selectedToppings[slot].length - 1}種類：+{(selectedToppings[slot].length - 1) * menuPricing.additionalToppingPrice}円</p>}
              </section>
            ))}
          </div>
          <div className="builder-footer">
            <div className="builder-total"><span>このセット</span><strong>{currentDonutTotal}<small>円</small></strong></div>
            <button className="add-donut-button" type="button" disabled={selectedFlavors.some((flavor) => flavor === null)} onClick={addDonutSet}>カートに追加 <span aria-hidden="true">＋</span></button>
          </div>
        </section>
      </div>
    )}
    {screen === "drink-builder" && selectedDrinkId && (() => {
      const drink = menuProducts.drinks.find((product) => product.id === selectedDrinkId);
      if (!drink) return null;
      const canChooseTemperature = Boolean(drink.hotImage);
      const temperature = canChooseTemperature ? selectedTemperature : "ICE";
      const drinkImage = temperature === "HOT" && drink.hotImage ? drink.hotImage : drink.image;
      return <div className="builder-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeBuilder(); }}>
        <section className="donut-builder drink-builder" role="dialog" aria-modal="true" aria-labelledby="drink-builder-title">
          <div className="builder-header">
            <button className="builder-back" type="button" onClick={closeBuilder} aria-label="ドリンク選択を閉じる">×</button>
            <div><span>SWEET FLIGHT DRINKS</span><h2 id="drink-builder-title">ドリンクをカスタム</h2></div>
            <span className="builder-ticket">1杯 {menuPricing.drinkBasePrice}円</span>
          </div>
          <div className="drink-builder-content">
            <div className="drink-preview"><div className="drink-preview-image"><Image src={drinkImage} alt={drink.name} width={220} height={220} /></div><span className={`temperature-tag ${temperature.toLowerCase()}`}>{temperature}</span></div>
            <h3 className="drink-product-name">{drink.name}</h3>
            <p className="drink-product-description">{drink.description}</p>
            <p className="drink-unit-price">1杯 <strong>{menuPricing.drinkBasePrice}円</strong></p>
            <div className="temperature-options" role="group" aria-label="ドリンクの温度">
              {canChooseTemperature ? <>
                <button type="button" className="drink-temp-button drink-temp-hot" data-selected={temperature === "HOT"} aria-pressed={temperature === "HOT"} onClick={() => setSelectedTemperature("HOT")}>☕ <span>HOT</span></button>
                <button type="button" className="drink-temp-button drink-temp-ice" data-selected={temperature === "ICE"} aria-pressed={temperature === "ICE"} onClick={() => setSelectedTemperature("ICE")}>🧊 <span>ICE</span></button>
              </> : <span className="ice-only-note">🧊 ICEのみ</span>}
            </div>
            <div className="quantity-picker"><span className="quantity-label">数量</span><div className="quantity-controls"><button className="quantity-decrease" type="button" aria-label="数量を1減らす" disabled={drinkQuantity <= 1} onClick={() => setDrinkQuantity((quantity) => Math.max(1, quantity - 1))}>−</button><strong aria-live="polite">{drinkQuantity}</strong><button className="quantity-increase" type="button" aria-label="数量を1増やす" onClick={() => setDrinkQuantity((quantity) => quantity + 1)}>＋</button></div></div>
            <p className="drink-image-note">※商品画像はイメージです。</p>
          </div>
          <div className="builder-footer"><div className="builder-total"><span>合計金額</span><strong aria-live="polite">{menuPricing.drinkBasePrice * drinkQuantity}<small>円</small></strong></div><button className="add-donut-button" type="button" onClick={addDrinkToCart}>{editingCartId ? "内容を更新" : "カートに追加"} <span aria-hidden="true">＋</span></button></div>
        </section>
      </div>;
    })()}
    </>
  );
}
