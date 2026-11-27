export type MenuCategory = "donuts" | "toppings" | "drinks";

export type MenuProduct = {
  id: string;
  name: string;
  description: string;
  image: string;
  hotImage?: string;
};

export const menuCategories: {
  id: MenuCategory;
  label: string;
  englishLabel: string;
}[] = [
  { id: "donuts", label: "ドーナツ", englishLabel: "DONUTS" },
  { id: "toppings", label: "トッピング", englishLabel: "TOPPINGS" },
  { id: "drinks", label: "ドリンク", englishLabel: "DRINKS" },
];

export const menuProducts: Record<MenuCategory, MenuProduct[]> = {
  donuts: [
    { id: "chocolate", name: "チョコ", description: "ドーナツベース", image: "/donut-images/chocolate.webp" },
    { id: "strawberry", name: "ストロベリー", description: "ドーナツベース", image: "/donut-images/strawberry.webp" },
    { id: "white", name: "ホワイト", description: "ドーナツベース", image: "/donut-images/white.webp" },
    { id: "matcha", name: "抹茶", description: "ドーナツベース", image: "/donut-images/matcha.webp" },
    { id: "sugar", name: "シュガー", description: "ドーナツベース", image: "/donut-images/sugar.webp" },
  ],
  toppings: [
    { id: "oreo", name: "オレオ", description: "トッピング", image: "/topping-images/oreo.webp" },
    { id: "color-sprinkles", name: "カラースプレー", description: "トッピング", image: "/topping-images/color-sprinkles.webp" },
    { id: "mini-marshmallow", name: "ミニマシュマロ", description: "トッピング", image: "/topping-images/mini-marshmallows.webp" },
    { id: "dried-strawberry", name: "ドライいちご", description: "トッピング", image: "/topping-images/dried-strawberry.webp" },
    { id: "silver-balls", name: "アラザン", description: "トッピング", image: "/topping-images/silver-dragees.webp" },
    { id: "caramel-sauce", name: "キャラメルソース", description: "トッピング", image: "/topping-images/caramel-sauce.webp" },
    { id: "chocolate-sauce", name: "チョコソース", description: "トッピング", image: "/topping-images/chocolate-sauce.webp" },
  ],
  drinks: [
    { id: "cocoa", name: "ココア", description: "ホット／アイス", image: "/ice-drink-images/ice-cocoa.webp", hotImage: "/hot-drink-images/hot-cocoa.webp" },
    { id: "coffee", name: "コーヒー", description: "ホット／アイス", image: "/ice-drink-images/ice-coffee.webp", hotImage: "/hot-drink-images/hot-coffee.webp" },
    { id: "cafe-au-lait", name: "カフェオレ", description: "ホット／アイス", image: "/ice-drink-images/ice-cafe-au-lait.webp", hotImage: "/hot-drink-images/hot-cafe-au-lait.webp" },
    { id: "black-tea", name: "紅茶", description: "ホット／アイス", image: "/ice-drink-images/ice-tea.webp", hotImage: "/hot-drink-images/hot-tea.webp" },
    { id: "calpis", name: "カルピス", description: "アイスのみ", image: "/ice-drink-images/ice-calpis.webp" },
    { id: "orange", name: "オレンジ", description: "アイスのみ", image: "/ice-drink-images/ice-orange.webp" },
    { id: "apple", name: "りんご", description: "アイスのみ", image: "/ice-drink-images/ice-apple.webp" },
    { id: "blue-hawaii", name: "ブルーハワイ", description: "アイスのみ", image: "/ice-drink-images/ice-blue-hawaii.webp" },
  ],
};

export const menuPricing = {
  donutSetPrice: 300,
  donutsPerSet: 3,
  drinkBasePrice: 300,
  includedToppingCountPerDonut: 1,
  additionalToppingPrice: 50,
  whippedCreamPrice: 50,
  setDiscount: 100,
  setPrice: 500,
  whippedCreamDrinkIds: null as string[] | null,
};
