import { menuProducts, menuPricing } from "@/lib/menu-data";

export type SubmittedItem =
  | { type: "donut"; flavors: string[]; toppings: string[][] }
  | { type: "drink"; productId: string; temperature: "HOT" | "ICE"; quantity: number };

export function priceOrder(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) throw new Error("カートに商品がありません。");
  if (value.length > 10) throw new Error("1回の注文は合計10点までです。");
  const normalized: Record<string, unknown>[] = [];
  let itemCount = 0;
  let donuts = 0;
  let drinks = 0;
  let subtotal = 0;

  for (const raw of value) {
    if (!raw || typeof raw !== "object") throw new Error("商品情報を確認できません。");
    const item = raw as Record<string, unknown>;
    if (item.type === "donut") {
      if (!Array.isArray(item.flavors) || item.flavors.length !== 3 || !item.flavors.every((id) => typeof id === "string" && menuProducts.donuts.some((product) => product.id === id))) throw new Error("ドーナツは3個セットで選択してください。");
      if (!Array.isArray(item.toppings) || item.toppings.length !== 3) throw new Error("トッピングの選択を確認してください。");
      const toppings = item.toppings.map((list) => {
        if (!Array.isArray(list) || list.length > menuProducts.toppings.length || !list.every((id) => typeof id === "string" && menuProducts.toppings.some((product) => product.id === id)) || new Set(list).size !== list.length) throw new Error("トッピングの選択を確認してください。");
        return list as string[];
      });
      const extra = toppings.reduce((sum, list) => sum + Math.max(0, list.length - menuPricing.includedToppingCountPerDonut) * menuPricing.additionalToppingPrice, 0);
      const price = menuPricing.donutSetPrice + extra;
      normalized.push({ type: "donut", flavors: item.flavors, toppings, quantity: 1, unit_price: menuPricing.donutSetPrice, topping_extra: extra, total: price });
      itemCount += 1; donuts += 1; subtotal += price;
    } else if (item.type === "drink") {
      const product = menuProducts.drinks.find((candidate) => candidate.id === item.productId);
      const quantity = item.quantity;
      if (!product || !Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 10 || (item.temperature !== "HOT" && item.temperature !== "ICE") || (item.temperature === "HOT" && !product.hotImage)) throw new Error("ドリンクの内容を確認してください。");
      normalized.push({ type: "drink", product_id: product.id, temperature: item.temperature, quantity, unit_price: menuPricing.drinkBasePrice, total: menuPricing.drinkBasePrice * (quantity as number) });
      itemCount += quantity as number; drinks += quantity as number; subtotal += menuPricing.drinkBasePrice * (quantity as number);
    } else throw new Error("未対応の商品です。");
  }

  if (itemCount > 10) throw new Error("1回の注文は合計10点までです。");
  const discount = Math.min(donuts, drinks) * menuPricing.setDiscount;
  return { items: normalized, itemCount, donutSets: donuts, drinkCount: drinks, subtotal, discount, total: subtotal - discount };
}
