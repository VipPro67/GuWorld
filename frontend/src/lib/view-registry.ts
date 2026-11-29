export interface FeatureViewMeta {
  title: string;
  artwork?: string;
  wide?: boolean;
  fullBleed?: boolean;
}

const WIDE_VIEWS = new Set([
  "explore",
  "mmo-world",
  "aperture",
  "sect",
  "shop",
  "auction",
  "premium-store",
  "premium-shop",
  "topup",
  "arena",
  "infinite-tower",
  "death-arena",
  "martial-arena",
]);

const FULL_BLEED_VIEWS = new Set(["practice-room"]);

export const VIEW_TITLES: Record<string, string> = {
  dashboard: "Sảnh chính",
  explore: "Khám phá dã ngoại",
  "practice-room": "Phòng tập",
  cultivation: "Tu luyện",
  character: "Nhân vật",
  inventory: "Túi đồ",
  "inventory-gu": "Cổ trùng",
  party: "Tổ đội",
  refine: "Luyện Cổ",
  topup: "Nạp",
  "premium-shop": "Cửa hàng tiên ngọc",
  "premium-store": "Cửa hàng",
  shop: "Thương hội",
  auction: "Chợ Tiên",
  arena: "Đấu trường",
  "infinite-tower": "Tháp Chiến Thuật",
  "death-arena": "Sinh tử đài",
  "martial-arena": "Đại Hội Võ Thuật",
  leaderboard: "Bảng xếp hạng",
  gacha: "Tiên duyên",
  achievements: "Thành tựu",
  pets: "Dị nhân",
  aperture: "Tiên khiếu",
  "dream-realm": "Mộng Cảnh",
  dungeon: "Bí cảnh & Truyền thừa",
  sect: "Tông môn",
  "combat-history": "Lịch sử chiến đấu",
  feedback: "Góp ý",
  "audit-logs": "Nhật ký hệ thống",
  "mmo-world": "Khám phá dã ngoại",
  utilities: "Tiện ích",
};

export const VIEW_ARTWORK: Record<string, string> = {
  character: "/assets/world/form-reckless-savage.webp",
  inventory: "/assets/world/spirit-beast.webp",
  "inventory-gu": "/assets/world/spirit-beast.webp",
  refine: "/assets/world/spirit-herb.webp",
  cultivation: "/assets/world/spirit-herb.webp",
  aperture: "/assets/world/ground-moss.webp",
  "premium-store": "/assets/items/icons/chest.webp",
  "premium-shop": "/assets/items/icons/crystal.webp",
  shop: "/assets/items/icons/gourd.webp",
  auction: "/assets/items/icons/crystal.webp",
  pets: "/assets/world/spirit-beast.webp",
  sect: "/assets/world/cultivator.webp",
  arena: "/assets/world/form-six-arm-ice-demon.webp",
  "infinite-tower": "/assets/world/form-reckless-savage.webp",
  "death-arena": "/assets/world/form-six-arm-ice-demon.webp",
  "martial-arena": "/assets/world/form-reckless-savage.webp",
  achievements: "/assets/items/icons/star.webp",
  utilities: "/assets/items/icons/formation.webp",
  gacha: "/assets/items/icons/star.webp",
  leaderboard: "/assets/items/icons/star.webp",
  "dream-realm": "/assets/world/spirit-beast.webp",
  dungeon: "/assets/world/great-regions-atlas.png",
  feedback: "/assets/items/icons/scroll.webp",
  "audit-logs": "/assets/items/icons/map.webp",
  "combat-history": "/assets/items/icons/blade.webp",
  party: "/assets/world/spirit-beast.webp",
  topup: "/assets/items/icons/coin.webp",
};

export function getFeatureViewMeta(view: string): FeatureViewMeta {
  return {
    title: VIEW_TITLES[view] || "Chức năng",
    artwork: VIEW_ARTWORK[view],
    wide: WIDE_VIEWS.has(view),
    fullBleed: FULL_BLEED_VIEWS.has(view),
  };
}
