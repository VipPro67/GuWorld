export interface ApertureMapSnapshot {
  x: number;
  y: number;
  vision_radius: number;
  world_map_id?: string;
  map_instance_id?: string;
  players_on_map?: { id: string; username: string; x: number; y: number }[];
  ground_drops?: { id: string; x: number; y: number }[];
}

export interface DaoGroupDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  color: string;
  badgeBg: string;
}

export const DAO_GROUPS: DaoGroupDef[] = [
  { id: "ALL", name: "Tất Cả", icon: "🌌", desc: "Tất cả các lưu phái Đạo Ngân", color: "text-amber-300 border-amber-500/40 bg-amber-950/30", badgeBg: "bg-amber-500/20 text-amber-300 border-amber-500/30" },
  { id: "ELEMENTAL", name: "Nguyên Tố", icon: "🔥", desc: "Kim, Mộc, Thủy, Hỏa, Thổ, Phong, Lôi, Băng, Vân, Quang, Ám, Tinh, Âm", color: "text-red-300 border-red-500/40 bg-red-950/30", badgeBg: "bg-red-500/20 text-red-300 border-red-500/30" },
  { id: "SPACE_TIME", name: "Không - Thời", icon: "⏳", desc: "Vũ Đạo (Không), Trụ Đạo (Thời)", color: "text-cyan-300 border-cyan-500/40 bg-cyan-950/30", badgeBg: "bg-cyan-500/20 text-cyan-300 border-cyan-500/30" },
  { id: "RULE_ORDER", name: "Quy Luật & Trận", icon: "📜", desc: "Luật Đạo, Cấm Đạo, Trận Đạo", color: "text-emerald-300 border-emerald-500/40 bg-emerald-950/30", badgeBg: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" },
  { id: "KINETIC_WEAPON", name: "Binh Khí & Sát", icon: "⚔️", desc: "Kiếm Đạo, Đao Đạo, Binh Đạo, Sát Đạo", color: "text-slate-200 border-slate-400/40 bg-slate-900/50", badgeBg: "bg-slate-500/20 text-slate-300 border-slate-400/30" },
  { id: "BODY_LIFE", name: "Thể Phách & Sinh", icon: "💪", desc: "Lực Đạo, Cốt Đạo, Biến Hóa Đạo, Thực Đạo", color: "text-orange-300 border-orange-500/40 bg-orange-950/30", badgeBg: "bg-orange-500/20 text-orange-300 border-orange-500/30" },
  { id: "SOUL_MIND", name: "Hồn Phách & Trí", icon: "🧠", desc: "Hồn Đạo, Trí Đạo, Tình Đạo, Nô Đạo, Mộng Đạo", color: "text-purple-300 border-purple-500/40 bg-purple-950/30", badgeBg: "bg-purple-500/20 text-purple-300 border-purple-500/30" },
  { id: "INFORMATION_STEALTH", name: "Tín Đạo & Vận", icon: "🕵️", desc: "Tín Đạo, Vận Đạo, Thâu Đạo, Huyễn Đạo, Họa Đạo", color: "text-pink-300 border-pink-500/40 bg-pink-950/30", badgeBg: "bg-pink-500/20 text-pink-300 border-pink-500/30" },
  { id: "ORGANIC_CORRUPTION", name: "Huyết & Độc", icon: "🩸", desc: "Huyết Đạo, Độc Đạo", color: "text-rose-300 border-rose-500/40 bg-rose-950/30", badgeBg: "bg-rose-500/20 text-rose-300 border-rose-500/30" },
  { id: "CRAFT_ALCHEMY", name: "Luyện & Đan", icon: "⚗️", desc: "Luyện Đạo, Đan Đạo", color: "text-yellow-300 border-yellow-500/40 bg-yellow-950/30", badgeBg: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30" },
  { id: "HEAVEN_HUMAN", name: "Thiên Nhân & Khí", icon: "☯️", desc: "Thiên Đạo, Nhân Đạo, Khí Đạo", color: "text-blue-300 border-blue-500/40 bg-blue-950/30", badgeBg: "bg-blue-500/20 text-blue-300 border-blue-500/30" },
];

export const PATH_TO_DAO_GROUP: Record<string, string> = {
  metal: "ELEMENTAL", wood: "ELEMENTAL", water: "ELEMENTAL", fire: "ELEMENTAL", earth: "ELEMENTAL",
  wind: "ELEMENTAL", lightning: "ELEMENTAL", ice: "ELEMENTAL", cloud: "ELEMENTAL", light: "ELEMENTAL",
  dark: "ELEMENTAL", star: "ELEMENTAL", sound: "ELEMENTAL",
  space: "SPACE_TIME", time: "SPACE_TIME",
  rule: "RULE_ORDER", restriction: "RULE_ORDER", formation: "RULE_ORDER",
  sword: "KINETIC_WEAPON", blade: "KINETIC_WEAPON", weapon: "KINETIC_WEAPON", killing: "KINETIC_WEAPON", kill: "KINETIC_WEAPON",
  strength: "BODY_LIFE", bone: "BODY_LIFE", transformation: "BODY_LIFE", food: "BODY_LIFE",
  soul: "SOUL_MIND", wisdom: "SOUL_MIND", emotion: "SOUL_MIND", enslavement: "SOUL_MIND", dream: "SOUL_MIND",
  information: "INFORMATION_STEALTH", luck: "INFORMATION_STEALTH", theft: "INFORMATION_STEALTH", phantom: "INFORMATION_STEALTH", painting: "INFORMATION_STEALTH", investigation: "INFORMATION_STEALTH",
  blood: "ORGANIC_CORRUPTION", poison: "ORGANIC_CORRUPTION", death: "ORGANIC_CORRUPTION",
  refinement: "CRAFT_ALCHEMY", pill: "CRAFT_ALCHEMY", creation: "CRAFT_ALCHEMY",
  destruction: "RULE_ORDER",
  heaven: "HEAVEN_HUMAN", human: "HEAVEN_HUMAN", qi: "HEAVEN_HUMAN",
};

export function getAttainmentBadge(name?: string, level?: number): { text: string; bg: string; textCol: string; border: string } {
  const normName = (name || "").toLowerCase();
  if (normName.includes("vô thượng") || level === 5) {
    return { text: name || "Vô Thượng Đại Tông Sư", bg: "bg-rose-950/80", textCol: "text-rose-300", border: "border-rose-500/50" };
  }
  if (normName.includes("đại tông sư") || level === 4) {
    return { text: name || "Đại Tông Sư", bg: "bg-amber-950/80", textCol: "text-amber-300", border: "border-amber-500/50" };
  }
  if (normName.includes("tông sư") || level === 3) {
    return { text: name || "Tông Sư", bg: "bg-purple-950/80", textCol: "text-purple-300", border: "border-purple-500/50" };
  }
  if (normName.includes("đại sư") || level === 2) {
    return { text: name || "Đại Sư", bg: "bg-emerald-950/80", textCol: "text-emerald-300", border: "border-emerald-500/50" };
  }
  if (normName.includes("chuẩn") || level === 1) {
    return { text: name || "Chuẩn Đại Sư", bg: "bg-cyan-950/80", textCol: "text-cyan-300", border: "border-cyan-500/50" };
  }
  return { text: name || "Phổ Thông", bg: "bg-slate-800/80", textCol: "text-slate-400", border: "border-slate-700/50" };
}

export function getPathIconAndColor(path: string | undefined, nodeType: string | undefined): { icon: string; color: string } {
  if (nodeType === "WALL") return { icon: "🧱", color: "bg-orange-950/50 border-orange-500/40" };
  if (nodeType === "WATCHTOWER") return { icon: "🗼", color: "bg-blue-950/50 border-blue-500/40" };
  if (nodeType === "GUARDIAN_STATUE") return { icon: "🗿", color: "bg-emerald-950/50 border-emerald-500/40" };
  if (nodeType === "BARRACKS") return { icon: "⚔️", color: "bg-red-950/50 border-red-500/40" };
  if (nodeType === "FORCE_FIELD") return { icon: "🔮", color: "bg-purple-950/50 border-purple-500/40" };

  if (nodeType === "MOON_ORCHID_FIELD") return { icon: "🌸", color: "bg-fuchsia-950/40 border-fuchsia-500/30" };
  if (nodeType === "GREEN_BAMBOO_GROVE") return { icon: "🎋", color: "bg-emerald-950/40 border-emerald-500/30" };
  if (nodeType === "JADE_STONE_MINE") return { icon: "💎", color: "bg-cyan-950/40 border-cyan-500/30" };
  if (nodeType === "PRIMEVAL_MINE") return { icon: "🪙", color: "bg-amber-950/40 border-amber-500/30" };
  if (nodeType === "SPIRIT_DEER_PASTURE") return { icon: "🦌", color: "bg-amber-950/30 border-amber-600/30" };
  if (nodeType === "SILVER_WOLF_DEN") return { icon: "🐺", color: "bg-rose-950/30 border-rose-600/30" };

  const norm = (path || "").toLowerCase().trim();

  if (norm.includes("wisdom") || norm.includes("trí")) return { icon: "🧠", color: "bg-violet-950/40 border-violet-500/30" };
  if (norm.includes("wood") || norm.includes("mộc")) return { icon: "🌱", color: "bg-emerald-950/40 border-emerald-500/30" };
  if (norm.includes("fire") || norm.includes("hỏa")) return { icon: "🔥", color: "bg-red-950/40 border-red-500/30" };
  if (norm.includes("earth") || norm.includes("thổ")) return { icon: "🪨", color: "bg-amber-950/40 border-amber-600/30" };
  if (norm.includes("metal") || norm.includes("kim")) return { icon: "🔩", color: "bg-slate-800/60 border-slate-500/30" };
  if (norm.includes("water") || norm.includes("thủy")) return { icon: "💧", color: "bg-blue-950/40 border-blue-500/30" };
  if (norm.includes("wind") || norm.includes("phong")) return { icon: "🌪️", color: "bg-sky-950/40 border-sky-500/30" };
  if (norm.includes("light") || norm.includes("quang")) return { icon: "☀️", color: "bg-yellow-950/40 border-yellow-500/30" };
  if (norm.includes("dark") || norm.includes("ám")) return { icon: "🌑", color: "bg-zinc-950/40 border-zinc-500/30" };
  if (norm.includes("ice") || norm.includes("băng")) return { icon: "❄️", color: "bg-sky-950/50 border-sky-400/40" };
  if (norm.includes("time") || norm.includes("thời") || norm.includes("trụ")) return { icon: "🕰️", color: "bg-purple-950/40 border-purple-500/30" };
  if (norm.includes("space") || norm.includes("không") || norm.includes("vũ")) return { icon: "🌌", color: "bg-indigo-950/40 border-indigo-500/30" };
  if (norm.includes("blood") || norm.includes("huyết")) return { icon: "🩸", color: "bg-rose-950/40 border-rose-500/30" };
  if (norm.includes("blade") || norm.includes("đao")) return { icon: "🗡️", color: "bg-slate-900 border-slate-600/40" };
  if (norm.includes("sword") || norm.includes("kiếm")) return { icon: "⚔️", color: "bg-slate-800/60 border-slate-500/30" };
  if (norm.includes("food") || norm.includes("thực")) return { icon: "🍖", color: "bg-amber-950/30 border-amber-600/30" };
  if (norm.includes("star") || norm.includes("tinh")) return { icon: "⭐", color: "bg-fuchsia-950/40 border-fuchsia-500/30" };
  if (norm.includes("poison") || norm.includes("độc")) return { icon: "☠️", color: "bg-green-950/40 border-green-500/30" };
  if (norm.includes("human") || norm.includes("nhân")) return { icon: "🧔", color: "bg-indigo-950/40 border-indigo-500/30" };
  if (norm.includes("enslavement") || norm.includes("nô") || norm.includes("thú")) return { icon: "🐄", color: "bg-amber-950/40 border-amber-500/30" };
  if (norm.includes("strength") || norm.includes("lực")) return { icon: "💪", color: "bg-red-950/40 border-red-500/30" };
  if (norm.includes("bone") || norm.includes("cốt")) return { icon: "🦴", color: "bg-stone-950/40 border-stone-500/30" };
  if (norm.includes("transformation") || norm.includes("biến hóa")) return { icon: "🎭", color: "bg-purple-950/40 border-purple-500/30" };
  if (norm.includes("rule") || norm.includes("luật")) return { icon: "⚖️", color: "bg-indigo-950/40 border-indigo-500/30" };
  if (norm.includes("luck") || norm.includes("vận")) return { icon: "🍀", color: "bg-emerald-950/40 border-emerald-500/30" };
  if (norm.includes("refinement") || norm.includes("luyện")) return { icon: "🔨", color: "bg-amber-950/40 border-amber-500/30" };
  if (norm.includes("soul") || norm.includes("hồn")) return { icon: "👻", color: "bg-purple-950/40 border-purple-500/30" };
  if (norm.includes("sound") || norm.includes("âm")) return { icon: "🔊", color: "bg-purple-950/40 border-purple-500/30" };
  if (norm.includes("information") || norm.includes("faith") || norm.includes("tín")) return { icon: "📜", color: "bg-amber-950/40 border-amber-500/30" };
  if (norm.includes("phantom") || norm.includes("ảo") || norm.includes("huyễn")) return { icon: "🌫️", color: "bg-slate-900 border-slate-600/40" };
  if (norm.includes("formation") || norm.includes("trận")) return { icon: "⛩️", color: "bg-cyan-950/40 border-cyan-500/30" };
  if (norm.includes("theft") || norm.includes("thâu")) return { icon: "🗝️", color: "bg-zinc-900 border-zinc-600" };
  if (norm.includes("pill") || norm.includes("đan")) return { icon: "💊", color: "bg-rose-950/40 border-rose-500/30" };
  if (norm.includes("qi") || norm.includes("khí")) return { icon: "💨", color: "bg-sky-950/40 border-sky-500/30" };

  if (nodeType === "FARMING_ZONE") return { icon: "🌱", color: "bg-emerald-950/40 border-emerald-500/30" };
  if (nodeType === "BREEDING_ZONE") return { icon: "🐄", color: "bg-amber-950/40 border-amber-500/30" };
  if (nodeType === "MINING_ZONE") return { icon: "⛏️", color: "bg-cyan-950/40 border-cyan-500/30" };

  return { icon: "📦", color: "bg-slate-800 border-slate-700" };
}

export function getTribulationTypeName(type: string): string {
  switch (type) {
    case "EARTH_CALAMITY": return "Địa Tai";
    case "HEAVENLY_TRIBULATION": return "Thiên Kiếp";
    case "GRAND_TRIBULATION": return "Hạo Kiếp";
    case "MYRIAD_TRIBULATION": return "Vạn Kiếp";
    case "CHAOS_CALAMITY": return "Hỗn Độn Đại Nạn";
    case "CHAOTIC_TRIBULATION": return "Kiếp Nạn Hỗn Loạn";
    default: return type;
  }
}

export function getRankName(rank: number): string {
  switch (rank) {
    case 6: return "Lục Chuyển";
    case 7: return "Thất Chuyển";
    case 8: return "Bát Chuyển";
    case 9: return "Cửu Chuyển";
    case 10: return "Vĩnh Sinh";
    default: return `${rank} Chuyển`;
  }
}

export function getItemZoneCategory(item: { id: string; name: string; item_type?: string; type?: string; description?: string; path?: string }): "khu_trong" | "khu_nuoi" | "khu_khai_thac" {
  const text = `${item.id} ${item.name} ${item.description || ''} ${item.path || ''}`.toLowerCase();

  // 1. Check Trồng Trọt (Farming / Plants / Flowers / Grass / Trees / Herbs / Wine / Seeds / Dew / Wood)
  const farmingKeywords = [
    "trúc", "bamboo", "rượu", "wine", "cỏ", "grass", "thảo", "herb", "hoa", "flower",
    "cây", "tree", "diệp", "leaf", "lá", "dịch", "fluid", "sâm", "ginseng",
    "quả", "fruit", "hạt", "seed", "lộ", "dew", "chi", "nấm", "mushroom",
    "mầm", "sprout", "tảo", "algae", "mạc", "nha", "trà", "tea", "hương", "incense",
    "họa", "painting", "trục", "scroll", "mực", "ink", "bột màu", "gỗ", "wood",
    "bạch quả", "liên", "bọt mây", "vân ti", "tơ mây"
  ];
  if (farmingKeywords.some(kw => text.includes(kw))) {
    return "khu_trong";
  }

  // 2. Check Chăn Nuôi (Breeding / Animals / Beast / Meat / Food / Organisms / Insects / Blood / Bone)
  const breedingKeywords = [
    "thịt", "meat", "thú", "beast", "hươu", "deer", "sói", "wolf", "dơi", "bat",
    "ngư", "fish", "long ngư", "máu", "blood", "huyết", "xương", "bone", "tủy", "marrow",
    "noãn", "egg", "cánh", "wing", "gấu", "bear", "lợn", "boar", "trư", "mãng", "python",
    "lông", "fur", "scale", "vảy", "mật", "gall", "tạng", "gan", "tâm", "tằm", "silkworm",
    "côn trùng", "insect", "sâu", "worm", "bọ", "hạc", "crane", "cọp", "tiger",
    "báo", "leopard", "ngưu", "ox", "bull", "xà", "snake", "hạt", "scorpion",
    "nhện", "spider", "tổ", "nest", "gân", "sinew", "nanh", "tusk", "rùa", "turtle",
    "long", "dragon", "phượng", "phoenix", "mao nhân", "hairy_man", "vũ nhân", "featherman",
    "thạch nhân", "rockman", "dị nhân", "tộc", "dạ minh sa", "bức", "nọc độc"
  ];
  if (breedingKeywords.some(kw => text.includes(kw))) {
    return "khu_nuoi";
  }

  // 3. Check Khai Thác (Mining / Minerals / Ores / Metals / Cores / Gem / Oil / Dust / Sand / Ice)
  const miningKeywords = [
    "đá", "stone", "khoáng", "ore", "thạch", "jade", "tinh thiết", "thiết", "iron",
    "đồng", "copper", "ngọc", "kim", "metal", "hạch", "core", "cát", "sand",
    "dầu", "oil", "bùn", "mud", "phấn", "dust", "tinh thể", "crystal", "băng", "ice",
    "ma ngọc", "nham", "hỏa dung", "thiết sa", "thiết bì", "bán thạch", "lưu ly", "glass",
    "hóa thạch", "fossil", "kim cương", "diamond", "ngô đồng thiết", "giới thạch", "chân không thạch",
    "diệt thế", "lôi hỏa tương", "hồng hoang trận hạch", "xu đấu trường", "tiền"
  ];
  if (miningKeywords.some(kw => text.includes(kw))) {
    return "khu_khai_thac";
  }

  // Fallback check by item type
  const itemType = (item.item_type || item.type || "").toLowerCase();
  if (itemType === "food") return "khu_nuoi";

  return "khu_khai_thac";
}
