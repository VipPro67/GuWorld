import React, { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { operationsBy } from "@/lib/effect-blocks";
import { useGameStore, ApertureResourceNode, ApertureResourcePoint, TribulationEnemy, ApertureGuest } from "@/store/useGameStore";
import { useShallow } from "zustand/react/shallow";
import { useWorldStore } from "@/store/useWorldStore";
import { MonsterSprite } from "@/components/MonsterSprite";
import {
  Shield,
  Activity,
  Map as MapIcon,
  Layers,
  Flame,
  Coins,
  Hourglass,
  Skull,
  AlertTriangle,
  Heart,
  Zap,
  Sparkles,
  Plus,
  Check,
  X,
  Sword,
  TrendingUp,
  Package,
  Lock as LockIcon,
  Users,
  RefreshCw,
  Info,
  Search,
  Star,
  Award,
  ShieldCheck,
  ShieldAlert,
  BookOpen,
  Gem,
  Settings2,
} from "lucide-react";
import { translatePath } from "@/lib/translate";
import { formatNumber, calculateTribulationProgress } from "@/lib/utils";
import { Num } from "./Num";
import { GamePanel, GameTabs, GameButton, GameCard, GameModal, GameProgressBar, GameSection, SearchableSelect } from "@/components/ui";
import { AperturePointsPanel, pointGlyph, pointIsReady } from "./AperturePointsPanel";
import { TribulationRealTimeInfo } from "./TribulationRealTimeInfo";
import { useAccessibleDialog } from "@/hooks/useAccessibleDialog";
import { usePolling } from "@/lib/usePolling";
import { uiRealtimeManager } from "@/lib/realtime/UIRealtimeManager";
import { applyWorldPosition, type WorldPositionEvent } from "@/lib/realtime/worldPositions";

interface ApertureMapSnapshot {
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

export const ImmortalApertureView: React.FC = () => {
  const {
    player,
    aperture,
    daoMarks,
    daoNgan,
    apertureNodes,
    aperturePoints,
    variantHumans,
    variantEvents,
    settlements,
    variantNPCs,
    refinementQueue,
    activeTribulation,
    itemDictionary,
    actionLoading,
    movePlayer,
    fetchAperture,
    apertureAbsorption,
    fetchApertureAbsorptionStatus,
    startApertureAbsorption,
    landSpirit,
    fetchLandSpirit,
    fulfillLandSpirit,
    fetchDaoMarks,
    fetchDaoNgan,
    cleanseDaoMarks,
    fetchApertureNodes,
    fetchAperturePoints,
    fetchVariantHumans,
    fetchVariantEvents,
    resolveVariantEvent,
    recruitVariantHumans,
    feedVariantHumans,
    toggleEssenceRelief,
    ascendVariantNPC,
    toggleNPCDefense,
    fetchSettlements,
    buildSettlement,
    upgradeSettlement,
    fetchNPCs,
    assignNPCRole,
    setNPCFormation,
    cultivateNPC,
    equipNPCGu,
    unequipNPCGu,
    fetchRefinementQueue,
    createRefinementJob,
    deleteRefinementJob,
    recipes,
    fetchRecipes,
    placeApertureNode,
    collectAllAperturePoints,
    uninstallApertureNode,
    deleteApertureNode,
    setApertureTimeRate,
    setApertureLabor,
    repairApertureNode,
    repairAllApertureNodes,
    upgradeApertureNode,
    manageApertureNodesBatch,
    fetchActiveTribulation,
    engageTribulation,
    startTribulationStage,
    mitigateHazard,
    captureBeast,
    claimTribulationSpoil,
    claimAllTribulationSpoils,
    cleanseSoil,
    pivotSoil,
    finalizeTribulationAftermath,
    useItems: consumeItems,
    setView,
    showConfirm,
    addToast,
    fetchDictionary,
    dictionaryLoaded,
    guDictionary,
    portal,
    guests,
    fetchPortal,
    managePortal,
    anchorAperture,
    unanchorAperture,
    leaveAperture,
    fetchGuests,
    setGuestRole,
    evictGuest,
    signAllianceContract,
  } = useGameStore(
    useShallow((s) => ({
      player: s.player,
      aperture: s.aperture,
      daoMarks: s.daoMarks,
      daoNgan: s.daoNgan,
      apertureNodes: s.apertureNodes,
      aperturePoints: s.aperturePoints,
      variantHumans: s.variantHumans,
      variantEvents: s.variantEvents,
      settlements: s.settlements,
      variantNPCs: s.variantNPCs,
      refinementQueue: s.refinementQueue,
      activeTribulation: s.activeTribulation,
      itemDictionary: s.itemDictionary,
      actionLoading: s.actionLoading,
      movePlayer: s.movePlayer,
      fetchAperture: s.fetchAperture,
      apertureAbsorption: s.apertureAbsorption,
      fetchApertureAbsorptionStatus: s.fetchApertureAbsorptionStatus,
      startApertureAbsorption: s.startApertureAbsorption,
      landSpirit: s.landSpirit,
      fetchLandSpirit: s.fetchLandSpirit,
      fulfillLandSpirit: s.fulfillLandSpirit,
      fetchDaoMarks: s.fetchDaoMarks,
      fetchDaoNgan: s.fetchDaoNgan,
      cleanseDaoMarks: s.cleanseDaoMarks,
      fetchApertureNodes: s.fetchApertureNodes,
      fetchAperturePoints: s.fetchAperturePoints,
      fetchVariantHumans: s.fetchVariantHumans,
      fetchVariantEvents: s.fetchVariantEvents,
      resolveVariantEvent: s.resolveVariantEvent,
      recruitVariantHumans: s.recruitVariantHumans,
      feedVariantHumans: s.feedVariantHumans,
      toggleEssenceRelief: s.toggleEssenceRelief,
      ascendVariantNPC: s.ascendVariantNPC,
      toggleNPCDefense: s.toggleNPCDefense,
      fetchSettlements: s.fetchSettlements,
      buildSettlement: s.buildSettlement,
      upgradeSettlement: s.upgradeSettlement,
      fetchNPCs: s.fetchNPCs,
      assignNPCRole: s.assignNPCRole,
      setNPCFormation: s.setNPCFormation,
      cultivateNPC: s.cultivateNPC,
      equipNPCGu: s.equipNPCGu,
      unequipNPCGu: s.unequipNPCGu,
      fetchRefinementQueue: s.fetchRefinementQueue,
      createRefinementJob: s.createRefinementJob,
      deleteRefinementJob: s.deleteRefinementJob,
      recipes: s.recipes,
      fetchRecipes: s.fetchRecipes,
      placeApertureNode: s.placeApertureNode,
      collectAllAperturePoints: s.collectAllAperturePoints,
      uninstallApertureNode: s.uninstallApertureNode,
      deleteApertureNode: s.deleteApertureNode,
      setApertureTimeRate: s.setApertureTimeRate,
      setApertureLabor: s.setApertureLabor,
      repairApertureNode: s.repairApertureNode,
      repairAllApertureNodes: s.repairAllApertureNodes,
      upgradeApertureNode: s.upgradeApertureNode,
      manageApertureNodesBatch: s.manageApertureNodesBatch,
      fetchActiveTribulation: s.fetchActiveTribulation,
      engageTribulation: s.engageTribulation,
      startTribulationStage: s.startTribulationStage,
      mitigateHazard: s.mitigateHazard,
      captureBeast: s.captureBeast,
      claimTribulationSpoil: s.claimTribulationSpoil,
      claimAllTribulationSpoils: s.claimAllTribulationSpoils,
      cleanseSoil: s.cleanseSoil,
      pivotSoil: s.pivotSoil,
      finalizeTribulationAftermath: s.finalizeTribulationAftermath,
      useItems: s.useItems,
      setView: s.setView,
      showConfirm: s.showConfirm,
      addToast: s.addToast,
      fetchDictionary: s.fetchDictionary,
      dictionaryLoaded: s.dictionaryLoaded,
      guDictionary: s.guDictionary,
      portal: s.portal,
      guests: s.guests,
      fetchPortal: s.fetchPortal,
      managePortal: s.managePortal,
      anchorAperture: s.anchorAperture,
      unanchorAperture: s.unanchorAperture,
      leaveAperture: s.leaveAperture,
      fetchGuests: s.fetchGuests,
      setGuestRole: s.setGuestRole,
      evictGuest: s.evictGuest,
      signAllianceContract: s.signAllianceContract,
    }))
  );

  const [activeTab, setActiveTab] = useState<"overview" | "map" | "points" | "dao" | "tribulation" | "variant_humans">("overview");
  const fetchGrid = useGameStore((state) => state.fetchGrid);
  const worldMonsters = useWorldStore((state) => state.worldMonsters);
  const mapRevision = useWorldStore((state) => state.mapRevision);
  const fetchWorldMonsters = useWorldStore((state) => state.fetchWorldMonsters);
  const checkWorldRevisions = useWorldStore((state) => state.checkWorldRevisions);
  const [apertureMapSnapshot, setApertureMapSnapshot] = useState<ApertureMapSnapshot | null>(null);
  const recentWorldPositions = useRef(new Map<string, WorldPositionEvent>());
  const [selectedCell, setSelectedCell] = useState<{ x: number; y: number } | null>(null);
  const [buildCells, setBuildCells] = useState<{ x: number; y: number }[]>([]);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedNode, setSelectedNode] = useState<ApertureResourceNode | null>(null);
  const [showHealMenu, setShowHealMenu] = useState(false);
  const insideApertureInstance = Boolean(
    player?.current_region === "aperture_interior" && aperture?.id && player.map_instance_id === aperture.id
  );
  const isApertureOwner = Boolean(aperture?.player_id && aperture.player_id === player?.id);
  const ownerInsideAperture = Boolean(insideApertureInstance && isApertureOwner);
  const publicAperture = Boolean(insideApertureInstance && !aperture?.player_id && aperture?.public_state === "PUBLIC");
  const ownerlessApertureInstance = Boolean(insideApertureInstance && !aperture?.player_id);

  useEffect(() => {
    if (publicAperture && aperture?.id) {
      void fetchApertureAbsorptionStatus(aperture.id);
      void fetchLandSpirit(aperture.id);
    }
  }, [aperture?.id, fetchApertureAbsorptionStatus, fetchLandSpirit, publicAperture]);
  usePolling(
    () => publicAperture && aperture?.id ? fetchApertureAbsorptionStatus(aperture.id) : Promise.resolve(),
    10000,
    publicAperture,
  );
  usePolling(() => ownerlessApertureInstance ? fetchAperture(true) : Promise.resolve(), 15000, ownerlessApertureInstance);

  const refreshApertureMap = useCallback(async () => {
    if (!insideApertureInstance) return;
    let snapshot = await fetchGrid(10) as ApertureMapSnapshot | null;
    if (snapshot) {
      const now = Date.now();
      for (const [playerID, event] of recentWorldPositions.current) {
        if (now - event.ts > 30_000) {
          recentWorldPositions.current.delete(playerID);
          continue;
        }
        snapshot = applyWorldPosition(snapshot, event, player?.id || "");
      }
    }
    if (useGameStore.getState().player?.map_instance_id === aperture?.id && snapshot) {
      setApertureMapSnapshot(snapshot);
    }
  }, [aperture?.id, fetchGrid, insideApertureInstance, player?.id]);

  useEffect(() => {
    if (activeTab === "map" && insideApertureInstance) void refreshApertureMap();
  }, [activeTab, insideApertureInstance, mapRevision, refreshApertureMap]);
  usePolling(refreshApertureMap, 10000, activeTab === "map" && insideApertureInstance);
  useEffect(() => {
    if (activeTab === "map" && insideApertureInstance) void fetchWorldMonsters();
  }, [activeTab, insideApertureInstance, fetchWorldMonsters]);
  usePolling(() => checkWorldRevisions().then(() => undefined), 5000, activeTab === "map" && insideApertureInstance);
  useEffect(() => {
    if (!insideApertureInstance || !player?.id) return;
    return uiRealtimeManager.subscribe<WorldPositionEvent>("world:pos", (event) => {
      if (!event || typeof event.id !== "string" || typeof event.ts !== "number") return;
      const previous = recentWorldPositions.current.get(event.id);
      if (previous && previous.ts > event.ts) return;
      recentWorldPositions.current.set(event.id, event);
      setApertureMapSnapshot((snapshot) => snapshot
        ? applyWorldPosition(snapshot, event, player.id)
        : snapshot);
    });
  }, [insideApertureInstance, player?.id]);

  // Aperture Anchoring & Portal / Guest State
  const [showAnchorModal, setShowAnchorModal] = useState<boolean>(false);
  const [anchorPortalName, setAnchorPortalName] = useState<string>("Môn Hộ Tiên Khiếu");
  const [anchorAccessPolicy, setAnchorAccessPolicy] = useState<string>("OPEN");
  const [showPortalManageModal, setShowPortalManageModal] = useState<boolean>(false);
  const [portalManageName, setPortalManageName] = useState<string>("");
  const [portalManagePolicy, setPortalManagePolicy] = useState<string>("OPEN");
  const [showUnanchorModal, setShowUnanchorModal] = useState<boolean>(false);
  const [showGuestModal, setShowGuestModal] = useState<boolean>(false);
  const [contractGuest, setContractGuest] = useState<ApertureGuest | null>(null);
  const [contractTier, setContractTier] = useState<string>("MAJOR");

  const [daoGroupFilter, setDaoGroupFilter] = useState<string>("ALL");
  const [daoSearch, setDaoSearch] = useState<string>("" );
  const [showDaoGuide, setShowDaoGuide] = useState<boolean>(false);
  const [showCleanseModal, setShowCleanseModal] = useState<boolean>(false);
  const [cleansePath, setCleansePath] = useState<string>("");
  const [cleanseMarks, setCleanseMarks] = useState<number>(1000);

  const [sliderRate, setSliderRate] = useState<number>(aperture?.time_rate || 10.0);
  const [variantSubTab, setVariantSubTab] = useState<"overview" | "settlements" | "npcs" | "refine">("overview");

  useEffect(() => {
    if (variantSubTab === "refine") {
      fetchRecipes();
    }
  }, [variantSubTab, fetchRecipes]);
  const [showBuildSettlementModal, setShowBuildSettlementModal] = useState<boolean>(false);
  const [buildRace, setBuildRace] = useState<string>("HAIRY_MAN");
  const [buildType, setBuildType] = useState<string>("VILLAGE");
  const [buildName, setBuildName] = useState<string>("");

  const [showBuildRefineModal, setShowBuildRefineModal] = useState<boolean>(false);
  const [refineRecipeId, setRefineRecipeId] = useState<string>("GU_LIQUOR_WORM");
  const [refineMode, setRefineMode] = useState<string>("FIXED_COUNT");
  const [refineTargetQty, setRefineTargetQty] = useState<number>(10);
  const apertureDialogOpen = Boolean(showCleanseModal || showBuildSettlementModal || showBuildRefineModal || showAnchorModal || showPortalManageModal || showUnanchorModal || showGuestModal || contractGuest);
  const apertureDialogKey = contractGuest ? `contract-${contractGuest.player_id}` : showGuestModal ? "guests" : showUnanchorModal ? "unanchor" : showPortalManageModal ? "manage" : showAnchorModal ? "anchor" : showBuildRefineModal ? "refine" : showBuildSettlementModal ? "settlement" : "cleanse";
  const closeApertureDialog = () => {
    if (contractGuest) setContractGuest(null);
    else if (showGuestModal) setShowGuestModal(false);
    else if (showUnanchorModal) setShowUnanchorModal(false);
    else if (showPortalManageModal) setShowPortalManageModal(false);
    else if (showAnchorModal) setShowAnchorModal(false);
    else if (showBuildRefineModal) setShowBuildRefineModal(false);
    else if (showBuildSettlementModal) setShowBuildSettlementModal(false);
    else if (showCleanseModal) setShowCleanseModal(false);
  };
  const { dialogRef: apertureDialogRef, onKeyDown: apertureDialogKeyDown } = useAccessibleDialog<HTMLDivElement>(closeApertureDialog, apertureDialogOpen, apertureDialogKey);
  const [buildCategory, setBuildCategory] = useState<"khu_trong" | "khu_nuoi" | "khu_khai_thac" | "defense">("defense");
  const [pendingBuildZone, setPendingBuildZone] = useState<string | null>(null);
  const [buildPath, setBuildPath] = useState<string>("Wisdom Path");
  const [buildProdKey, setBuildProdKey] = useState<string>("");
  const [pathSearch, setPathSearch] = useState<string>("");
  const [itemSearch, setItemSearch] = useState<string>("");
  const [showAllZoneItems, setShowAllZoneItems] = useState<boolean>(false);

  const essenceProd = aperture?.essence_production_per_year ?? 10;
  const rank = player?.rank ?? 6;
  const timeRate = aperture?.time_rate ?? 10;
  const timeSpeedMultiplier = player?.time_speed_multiplier ?? 1;
  const effectiveTimeRate = timeRate * timeSpeedMultiplier;
  const hourlyRegen = (essenceProd / 10.0) * effectiveTimeRate;
  const dailyRegen = Math.round(hourlyRegen * 24);

  const MANA_QUALITY_NAMES: Record<number, string> = {
    6: "Thanh Đề Tiên Nguyên",
    7: "Hồng Tảo Tiên Nguyên",
    8: "Bạch Lệ Tiên Nguyên",
    9: "Hoàng Hạnh Tiên Nguyên",
    10: "Hỗn Độn Tiên Nguyên",
  };
  const manaName = MANA_QUALITY_NAMES[rank] || "Tiên Nguyên";

  useEffect(() => {
    if (aperture) {
      setSliderRate(aperture.time_rate);
    }
  }, [aperture]);

  useEffect(() => {
    if (player?.current_region === "aperture_interior" && player.map_instance_id === aperture?.id) {
      setActiveTab("map");
    }
  }, [aperture?.id, aperture?.is_placed, player?.current_region, player?.map_instance_id]);

  const [isReloading, setIsReloading] = useState(false);

  useEffect(() => {
    if (!dictionaryLoaded) {
      fetchDictionary();
    }
    fetchAperture();
    fetchDaoMarks();
    fetchDaoNgan();
    fetchAperturePoints();
    fetchActiveTribulation();
    fetchPortal();
    fetchGuests();
  }, []);

  useEffect(() => {
    if (aperture?.id) {
      fetchPortal();
      fetchGuests();
    }
  }, [aperture?.id, aperture?.is_placed]);

  useEffect(() => {
    if (portal) {
      setPortalManageName(portal.name || "Môn Hộ Tiên Khiếu");
      setPortalManagePolicy(portal.access_policy || "OPEN");
    }
  }, [portal]);

  useEffect(() => {
    if (activeTab === "overview") {
      if (!aperture) fetchAperture(true);
    } else if (activeTab === "dao") {
      fetchDaoMarks();
      fetchDaoNgan();
    } else if (activeTab === "map") {
      if (!aperture) fetchAperture(true);
      fetchApertureNodes();
      fetchAperturePoints();
    } else if (activeTab === "points") {
      fetchAperturePoints(true);
      fetchVariantHumans();
    } else if (activeTab === "tribulation") {
      fetchActiveTribulation();
    } else if (activeTab === "variant_humans") {
      fetchVariantHumans();
      fetchVariantEvents();
      fetchApertureNodes();
      fetchSettlements();
      fetchNPCs();
      fetchRefinementQueue();
    }
  }, [activeTab]);

  const handleReloadAll = async () => {
    setIsReloading(true);
    await Promise.all([
      fetchAperture(true),
      fetchDaoMarks(true),
      fetchDaoNgan(true),
      fetchApertureNodes(true),
      fetchAperturePoints(true),
      fetchActiveTribulation(true),
      fetchVariantHumans(),
      fetchPortal(),
      fetchGuests(),
    ]);
    setIsReloading(false);
  };

  // Auto-refresh when tribulation is active to show enemy movement
  useEffect(() => {
    if (aperture?.state === "TRIBULATION_ACTIVE") {
      const interval = setInterval(() => {
        if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
        fetchApertureNodes(true);
        fetchActiveTribulation(true);
        // Also fetch aperture to update aperture HP if taking damage
        fetchAperture(true);
      }, 15000);
      return () => clearInterval(interval);
    }
  }, [aperture?.state]);

  const handleSetTimeRate = async () => {
    await setApertureTimeRate(sliderRate);
  };

  const handleSetLabor = async (race: string, intensity: string) => {
    await setApertureLabor(race, intensity);
  };

  const handleRepair = async (nodeId: string) => {
    const success = await repairApertureNode(nodeId);
    if (success) {
      setSelectedNode(null);
      setSelectedCell(null);
    }
  };

  const handleUpgrade = async (nodeId: string) => {
    const success = await upgradeApertureNode(nodeId);
    if (success) {
      // Refresh selected node data
      const updated = apertureNodes.find(n => n.id === nodeId);
      if (updated) setSelectedNode(updated);
    }
  };

  const handleUseHealingItem = async (itemId: string) => {
    const success = await consumeItems([itemId]);
    if (success) {
      await fetchAperture();
      setShowHealMenu(false);
    }
  };

  if (!player) {
    return (
      <div className="flex flex-col items-center justify-center p-8 bg-slate-900/80 backdrop-blur-md rounded-2xl border border-slate-700/50 max-w-lg mx-auto text-center">
        <Loader />
        <p className="mt-4 text-slate-400">Đang tải thông tin Cổ sư...</p>
      </div>
    );
  }

  if (player.rank < 6 && !insideApertureInstance) {
    return (
      <div className="flex flex-col items-center justify-center p-8 bg-slate-900/80 backdrop-blur-md rounded-2xl border border-slate-700/50 max-w-lg mx-auto text-center">
        <LockIcon className="w-16 h-16 text-amber-500 mb-4 animate-pulse" />
        <h2 className="text-2xl font-bold bg-gradient-to-r from-amber-200 to-yellow-500 bg-clip-text text-transparent mb-2">
          Chưa Khai Mở Tiên Khiếu
        </h2>
        <p className="text-slate-300 mb-6 leading-relaxed">
          Đạo hữu hiện tại tu vi mới là **Rank {player.rank}**.
          Chỉ sau khi đột phá **Rank 5 Đỉnh Phong**, tụ khí tam hoa thăng thiên thành công lên **Rank 6 (Hồn Tiên/Yêu Tiên)**, đạo hữu mới có thể phá vỡ phàm khiếu, khai mở **Tiên Khiếu** (Phúc Địa) của riêng mình.
        </p>
        <button
          onClick={() => setView("dashboard")}
          className="px-6 py-2 bg-gradient-to-r from-slate-700 to-slate-800 hover:from-slate-600 hover:to-slate-700 text-slate-100 rounded-lg border border-slate-600 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
        >
          Quay lại Động Phủ
        </button>
      </div>
    );
  }

  // Define nodes dict for checking cell contents
  const nodeMap = new Map<string, ApertureResourceNode>();
  apertureNodes.forEach((node) => {
    const cells = node.cells?.length ? node.cells : [{ x: node.x, y: node.y }];
    cells.forEach(cell => nodeMap.set(`${cell.x},${cell.y}`, node));
  });
  const occupiedCells = nodeMap.size;

  // Resource points live on the same 20x20 grid (x,y 0..19). Several points can
  // share a cell with a defense structure, so keep a list per coordinate.
  const pointsMap = new Map<string, ApertureResourcePoint[]>();
  aperturePoints.forEach((point) => {
    const key = `${point.x},${point.y}`;
    const bucket = pointsMap.get(key);
    if (bucket) bucket.push(point);
    else pointsMap.set(key, [point]);
  });
  const readyPointCount = aperturePoints.filter(pointIsReady).length;
  const selectedNodes = apertureNodes.filter(node => selectedNodeIds.includes(node.id));
  const repairableSelectedNodes = selectedNodes.filter(node => !node.is_destroyed && node.hp < node.max_hp);
  const upgradeableSelectedNodes = selectedNodes.filter(node => !node.is_destroyed && node.level < 5);
  const selectedRepairCost = repairableSelectedNodes.reduce((sum, node) => sum + Math.ceil((node.max_hp - node.hp) / 50), 0);
  const upgradeBaseCosts: Record<string, number> = {
    FARMING_ZONE: 10, BREEDING_ZONE: 24, MINING_ZONE: 20, WALL: 16,
    WATCHTOWER: 24, GUARDIAN_STATUE: 30, BARRACKS: 40, FORCE_FIELD: 50,
  };
  const selectedUpgradeCost = upgradeableSelectedNodes.reduce((sum, node) =>
    sum + Math.max(5, Math.floor((upgradeBaseCosts[node.node_type] || 10) * node.level * 1.5)), 0);

  const handleBatchNodeAction = async (action: "repair" | "upgrade" | "delete") => {
    const nodes = action === "repair" ? repairableSelectedNodes
      : action === "upgrade" ? upgradeableSelectedNodes : selectedNodes;
    if (!nodes.length) return;
    const nodeNames = nodes.slice(0, 4).map(node => node.name).join(", ");
    const moreCount = nodes.length > 4 ? ` và ${nodes.length - 4} node khác` : "";
    const actionText = action === "repair" ? `Sửa ${nodes.length} node, hết ${selectedRepairCost} Tiên Nguyên Thạch?`
      : action === "upgrade" ? `Nâng cấp ${nodes.length} node, hết ${selectedUpgradeCost} Tiên Nguyên Thạch?`
        : `San phẳng vĩnh viễn ${nodes.length} node (${nodeNames}${moreCount})? Không hoàn trả vật phẩm.`;
    if (!(await showConfirm(actionText))) return;
    const success = await manageApertureNodesBatch(action, nodes.map(node => node.id));
    if (success) {
      setSelectedNodeIds([]);
      setSelectedNode(null);
      setSelectedCell(null);
    }
  };

  // Define enemies dict for grid overlay
  const enemyMap = new Map<string, TribulationEnemy>();
  if (activeTribulation) {
    activeTribulation.enemies.forEach((enemy) => {
      enemyMap.set(`${enemy.x},${enemy.y}`, enemy);
    });
  }

  const playersByCell = new Map<string, { id: string; username: string }[]>();
  apertureMapSnapshot?.players_on_map?.forEach((mapPlayer) => {
    const key = `${mapPlayer.x},${mapPlayer.y}`;
    playersByCell.set(key, [...(playersByCell.get(key) || []), mapPlayer]);
  });
  const dropsByCell = new Map<string, { id: string }[]>();
  apertureMapSnapshot?.ground_drops?.forEach((drop) => {
    const key = `${drop.x},${drop.y}`;
    dropsByCell.set(key, [...(dropsByCell.get(key) || []), drop]);
  });

  const handleCellClick = (x: number, y: number) => {
    const coordKey = `${x},${y}`;
    const node = nodeMap.get(coordKey);
    const pointsHere = pointsMap.get(coordKey);

    // Resource points are harvested from the dedicated tab (stock, vitality,
    // labour, upgrades). Clicking their cell jumps there with the point
    // preselected so the grid stays a defence-building surface.
    if (pointsHere?.length && !node && !multiSelectMode && !pendingBuildZone) {
      setActiveTab("points");
      return;
    }

    if (multiSelectMode) {
      if (!node) return;
      setSelectedNodeIds(current => current.includes(node.id)
        ? current.filter(id => id !== node.id)
        : [...current, node.id]);
      setSelectedNode(null);
      setSelectedCell(null);
      return;
    }

    if (pendingBuildZone) {
      if (node) {
        addToast("Ô này đã thuộc về một khu khác.", "error");
        return;
      }
      if (buildCells.some(cell => cell.x === x && cell.y === y)) return;
      const connected = buildCells.length === 0 || buildCells.some(cell => Math.abs(cell.x - x) + Math.abs(cell.y - y) === 1);
      if (!connected) {
        addToast("Hãy chọn ô liền cạnh với khu đang khoanh.", "error");
        return;
      }
      setBuildCells(current => [...current, { x, y }]);
      if (!selectedCell) setSelectedCell({ x, y });
      return;
    }

    setSelectedCell({ x, y });
    setSelectedNode(node || null);
  };

  const handleBuildNode = async (nodeType: string, customPath?: string, customProdKey?: string) => {
    if (!selectedCell) return;
    const cells = pendingBuildZone ? buildCells : [selectedCell];
    const success = await placeApertureNode(nodeType, selectedCell.x, selectedCell.y, customPath, customProdKey, cells);
    if (success) {
      setSelectedCell(null);
      setSelectedNode(null);
      setPendingBuildZone(null);
      setBuildCells([]);
    }
  };

  const handleRepairAll = async () => {
    const success = await repairAllApertureNodes();
    if (success) {
      setSelectedCell(null);
      setSelectedNode(null);
    }
  };

  const handleUninstall = async () => {
    if (!selectedNode) return;
    if (await showConfirm(`Đạo hữu có chắc chắn muốn tháo dỡ ${selectedNode.name}? Mỏ sẽ được thu hồi thành vật phẩm cất vào túi đồ.`)) {
      const success = await uninstallApertureNode(selectedNode.id);
      if (success) {
        setSelectedCell(null);
        setSelectedNode(null);
      }
    }
  };

  const handleDelete = async () => {
    if (!selectedNode) return;
    const confirmMsg = selectedNode.is_destroyed
      ? `Mỏ này đã bị phá hủy. Đạo hữu muốn dọn dẹp phế tích và san phẳng ô đất chứ?`
      : `CẢNH BÁO: Đạo hữu có chắc chắn muốn san phẳng ${selectedNode.name}? Hành động này sẽ xóa vĩnh viễn mỏ và KHÔNG hoàn trả lại mô hình mỏ.`;
    if (await showConfirm(confirmMsg)) {
      const success = await deleteApertureNode(selectedNode.id);
      if (success) {
        setSelectedCell(null);
        setSelectedNode(null);
      }
    }
  };

  const handleStartTribulation = async () => {
    if (!activeTribulation) return;
    await engageTribulation(activeTribulation.event.id);
  };

  // Helper helper to format names nicely
  const getGradeName = (grade?: string) => {
    switch (grade) {
      case "LOW":
        return "Hạ Đẳng";
      case "MID":
        return "Trung Đẳng";
      case "HIGH":
        return "Thượng Đẳng";
      case "EXTREME":
        return "Chí Cao";
      default:
        return "Không Xác Định";
    }
  };

  const getStateName = (state?: string) => {
    switch (state) {
      case "STABLE":
        return { text: "Ổn Định", color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/30" };
      case "TRIBULATION_PENDING":
        return { text: "Kiếp Lực Tích Lũy", color: "text-yellow-400 bg-yellow-500/10 border-yellow-500/30" };
      case "TRIBULATION_ACTIVE":
        return { text: "Tai Kiếp Hoành Hành", color: "text-rose-400 bg-rose-500/10 border-rose-500/30 animate-pulse border" };
      case "DAMAGED":
        return { text: "Hư Tổn Nặng", color: "text-amber-400 bg-amber-500/10 border-amber-500/30" };
      case "DESTROYED":
        return { text: "Đã Bị Huỷ", color: "text-red-500 bg-red-500/10 border-red-500/30" };
      default:
        return { text: "Ổn Định", color: "text-emerald-400 bg-emerald-500/10" };
    }
  };

  const getApertureState = getStateName(aperture?.state);

  const getDaoConflictMultiplier = (node: ApertureResourceNode) => {
    if (typeof node.dao_conflict_multiplier === "number") return node.dao_conflict_multiplier;
    const path = node.path.toLowerCase().replace(/ path$/i, "").replace(/_path$/i, "").trim();
    const detail = daoNgan?.paths?.find(p => p.path.toLowerCase() === path);
    return detail ? 1 - detail.internal_conflict_penalty_pct / 100 : 1;
  };

  // Bulk action helpers
  const bulkDamagedNodes = apertureNodes.filter(n => !n.is_destroyed && n.hp < n.max_hp);
  const bulkRepairCount = bulkDamagedNodes.length;
  const bulkRepairCost = bulkDamagedNodes.reduce((sum, n) => {
    const baseCost = Math.ceil((n.max_hp - n.hp) / 50);
    return sum + Math.ceil(baseCost * 1.3);
  }, 0);
  const canAffordBulkRepair = player.immortal_stones >= bulkRepairCost;

  // ── Thanh Đạo Tẩy Thể (spec §6) ──
  const dominantPurity = daoNgan?.paths?.find((p) => p.path === daoNgan?.dominant_path)?.purity_pct ?? 0;
  const purityTier = dominantPurity >= 70 ? "safe" : dominantPurity >= 50 ? "warn" : "danger";
  const foreignDaoPaths = (daoNgan?.paths ?? []).filter(
    (p) => p.path !== daoNgan?.dominant_path && p.amount > 0
  );
  const cleanseTarget = foreignDaoPaths.find((p) => p.path === cleansePath) || foreignDaoPaths[0] || null;
  const cleanseAvailable = cleanseTarget?.amount ?? 0;
  const cleanseEffective = Math.min(cleanseMarks, cleanseAvailable);
  const cleanseStoneCost = Math.ceil(cleanseEffective / 100);
  const cleanseRefundQty = Math.floor((cleanseEffective * 0.3) / 1000);
  const cleanseRefundMarks = cleanseRefundQty * 1000;
  const totalMarksNow = daoNgan?.total_marks ?? 0;
  const dominantAmount = (daoNgan?.paths ?? []).find((p) => p.path === daoNgan?.dominant_path)?.amount ?? 0;
  const purityAfter = (totalMarksNow - cleanseEffective) > 0
    ? (dominantAmount / (totalMarksNow - cleanseEffective)) * 100
    : 100;

return (
    <GamePanel variant="default" className="w-full mx-auto space-y-6">
      {/* Header Panel */}
      <div className="relative overflow-hidden bg-slate-900/80 backdrop-blur-md border border-slate-700/50 rounded-2xl p-6 shadow-xl">
        <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/5 rounded-full blur-3xl -z-10" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-500 bg-clip-text text-transparent flex items-center gap-2">
              <Sparkles className="w-6 h-6 sm:w-8 sm:h-8 text-amber-400" />
              Tiên Khiếu Phúc Địa
            </h1>
            <p className="text-slate-400 mt-1 text-sm">
              Thế giới nội bộ độc lập của Cổ sư Rank 6. Tích lũy tài nguyên, tăng phúc Đạo Ngân và chống chọi thiên đạo kiếp nạn.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className={`px-4 py-2 rounded-xl text-sm font-semibold border ${getApertureState.color}`}>
              Trạng thái: {getApertureState.text}
            </div>
            <button
              onClick={handleReloadAll}
              disabled={isReloading}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-xl border border-slate-700 transition disabled:opacity-50"
              title="Tải lại dữ liệu"
            >
              <RefreshCw className={`w-4 h-4 ${isReloading ? "animate-spin" : ""}`} />
            </button>
            <button
              onClick={() => {
                if (!isApertureOwner) {
                  void leaveAperture().then((left) => {
                    if (left) setView("explore");
                  });
                  return;
                }
                setView("dashboard");
              }}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-xl border border-slate-700 transition whitespace-nowrap shrink-0"
            >
              {isApertureOwner ? "Về Động Phủ" : "Rời Tiên Khiếu"}
            </button>
          </div>
        </div>
      </div>

      {/* Placement & Tam Khí Status Banner (Canon Reverend Insanity) */}
      <div className="bg-slate-900/90 border border-slate-700/60 rounded-2xl p-4 shadow-lg backdrop-blur-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 ${
              aperture?.is_placed
                ? "bg-emerald-950/60 border-emerald-500/50 text-emerald-300"
                : "bg-amber-950/60 border-amber-500/50 text-amber-300"
            }`}>
              <span>{aperture?.is_placed ? "⛩️ Hạ Khiếu (Tọa Lạc)" : "✨ Tiên Thể (Trên Người)"}</span>
              {aperture?.is_placed && (
                <span className="text-slate-400 font-mono text-[11px]">
                  • {aperture.placed_region || portal?.region_id || "Địa Mạch"} ({aperture.placed_x ?? portal?.x ?? 500}, {aperture.placed_y ?? portal?.y ?? 500})
                </span>
              )}
            </div>

            <div className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-cyan-950/50 border border-cyan-500/40 text-cyan-300 flex items-center gap-1.5">
              <Hourglass className="w-3.5 h-3.5 text-cyan-400" />
              <span>Sông Quang Âm: <strong>{aperture?.is_placed ? "1.0x (Đồng Bộ Ngoại Giới)" : `x${aperture?.time_rate ?? 10} lần`}</strong></span>
            </div>

            {aperture?.is_placed && (
              <div className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-purple-950/50 border border-purple-500/40 text-purple-300 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-purple-400" />
                <span>Ngoại Khách: <strong>{guests.length}</strong></span>
              </div>
            )}
          </div>

          {/* Tam Khí Gauges & Controls */}
          <div className="flex flex-wrap items-center gap-4 text-xs">
            {isApertureOwner && <div className="flex items-center gap-2">
              <span className="text-cyan-400 font-semibold flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> Thiên Khí:
              </span>
              <span className="font-mono text-slate-200">
                {formatNumber(aperture?.heaven_qi ?? 1000, 0)} / {formatNumber(aperture?.max_heaven_qi ?? 1000, 0)}
              </span>
              <div className="w-16 h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-cyan-400 transition-[width] duration-300"
                  style={{ width: `${Math.min(100, ((aperture?.heaven_qi ?? 1000) / (aperture?.max_heaven_qi ?? 1000)) * 100)}%` }}
                />
              </div>
            </div>}

            <div className="flex items-center gap-2">
              <span className="text-amber-400 font-semibold flex items-center gap-1">
                <Layers className="w-3.5 h-3.5" /> Địa Khí:
              </span>
              <span className="font-mono text-slate-200">
                {formatNumber(aperture?.earth_qi ?? 1000, 0)} / {formatNumber(aperture?.max_earth_qi ?? 1000, 0)}
              </span>
              <div className="w-16 h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-amber-500 transition-[width] duration-300"
                  style={{ width: `${Math.min(100, ((aperture?.earth_qi ?? 1000) / (aperture?.max_earth_qi ?? 1000)) * 100)}%` }}
                />
              </div>
            </div>

            {/* Quick Action Buttons */}
            {isApertureOwner && <div className="flex items-center gap-2">
              {!aperture?.is_placed ? (
                <button
                  onClick={() => setShowAnchorModal(true)}
                  className="px-3.5 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs rounded-xl shadow-md border border-emerald-400/40 transition active:scale-95 flex items-center gap-1 cursor-pointer"
                >
                  ⛩️ Hạ Khiếu
                </button>
              ) : (
                <>
                  <button
                    onClick={() => setShowPortalManageModal(true)}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 text-xs font-semibold rounded-xl transition flex items-center gap-1 cursor-pointer"
                  >
                    ⛩️ Môn Hộ
                  </button>
                  <button
                    onClick={() => setShowGuestModal(true)}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-purple-300 border border-purple-500/40 text-xs font-semibold rounded-xl transition flex items-center gap-1 cursor-pointer"
                  >
                    👥 Khách ({guests.length})
                  </button>
                  <button
                    onClick={() => setShowUnanchorModal(true)}
                    className="px-3.5 py-1.5 bg-gradient-to-r from-rose-700 to-amber-700 hover:from-rose-600 hover:to-amber-600 text-white font-bold text-xs rounded-xl shadow-md border border-rose-500/40 transition active:scale-95 flex items-center gap-1 cursor-pointer"
                  >
                    ⛩️ Thu Khiếu
                  </button>
                </>
              )}
            </div>}
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <GameTabs
        items={isApertureOwner ? [
          { id: "overview", label: "Tổng Quan", icon: <Activity className="w-4 h-4 shrink-0" />, disabled: false },
          { id: "map", label: "Bản Đồ & Phòng Thủ", icon: <MapIcon className="w-4 h-4 shrink-0" />, disabled: false, badge: aperture?.state === "TRIBULATION_ACTIVE" ? <span className="absolute top-0 right-0 flex h-2.5 w-2.5"><span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span><span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500"></span></span> : undefined },
          { id: "points", label: "Điểm Tài Nguyên", icon: <Gem className="w-4 h-4 shrink-0" />, disabled: false, count: aperturePoints.filter(pointIsReady).length },
          { id: "dao", label: "Bảng Đạo Ngân", icon: <Layers className="w-4 h-4 shrink-0" />, disabled: false },
          { id: "variant_humans", label: "Dị Nhân", icon: <Users className="w-4 h-4 shrink-0" />, disabled: false },
        ] : [
          { id: "map", label: "Bản Đồ", icon: <MapIcon className="w-4 h-4 shrink-0" />, disabled: false },
          { id: "points", label: "Mỏ tài nguyên", icon: <Gem className="w-4 h-4 shrink-0" />, disabled: false },
        ]}
        activeId={activeTab}
        onChange={(id) => setActiveTab(id as ApiResponseData)}
        variant="pills"
        size="sm"
        scrollable={true}
      >
      </GameTabs>

      {/* Tab Contents */}
      <div className="grid grid-cols-1 gap-6">
        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" && !aperture && (
          <div className="flex flex-col items-center justify-center p-12 bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl text-center space-y-4">
            <RefreshCw className="w-8 h-8 text-amber-400 animate-spin" />
            <p className="text-slate-300 font-medium">Đang tải thông tin Tiên Khiếu...</p>
            <button
              onClick={() => fetchAperture(true)}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-sm font-semibold transition"
            >
              Tải lại
            </button>
          </div>
        )}
        {activeTab === "overview" && aperture && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Core Stats Card */}
            <div className="md:col-span-2 bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-6">
              <h2 className="text-xl font-bold text-slate-100 border-b border-slate-800 pb-3 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-400" />
                Thông Số Tiên Khiếu
              </h2>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80">
                  <div className="text-slate-400 text-xs font-semibold">Cấp Phúc Địa</div>
                  <div className="text-lg font-bold text-amber-400 mt-1">{getGradeName(aperture.grade)}</div>
                </div>

                <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80">
                  <div className="text-slate-400 text-xs font-semibold">Gia Tốc Thời Gian</div>
                  <div className="text-lg font-bold text-cyan-400 mt-1">x{formatNumber(aperture.time_rate, 2)} lần</div>
                </div>

                <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80">
                  <div className="text-slate-400 text-xs font-semibold">Tốc Độ Cá Nhân</div>
                  <div className="text-lg font-bold text-violet-400 mt-1">x{formatNumber(timeSpeedMultiplier, 2)} lần</div>
                </div>

                <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80">
                  <div className="text-slate-400 text-xs font-semibold">{manaName} Dự Trữ</div>
                  <div className="text-lg font-bold text-yellow-400 mt-1 flex items-center gap-1">
                    <Coins className="w-5 h-5 text-yellow-500" />
                    {formatNumber(Math.floor(player.current_mana), 0)} viên
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1 font-mono">
                    Hồi phục: +{formatNumber(hourlyRegen, 1)} viên/giờ
                  </div>
                </div>

                <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800/80 col-span-2">
                  <div className="text-slate-400 text-xs font-semibold">Diện Tích Đất Đai</div>
                  <div className="text-lg font-bold text-slate-200 mt-1">{(aperture.area_size / 666.67).toFixed(1)} Mẫu (đất cát, rừng hồ...)</div>
                </div>
              </div>

              {/* Time Flow Slider */}
              {/* <div className="bg-slate-950/50 p-6 rounded-xl border border-slate-800 space-y-4">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-md font-bold text-slate-200 flex items-center gap-1.5">
                      <Hourglass className="w-4 h-4 text-cyan-400" />
                      Điều Chỉnh Dòng Thời Gian
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Gia tốc dòng thời gian giúp sản xuất tài nguyên cực nhanh, nhưng tiêu tốn Thọ Nguyên tương ứng.
                    </p>
                  </div>
                  <span className="text-xl font-bold text-cyan-400">x{sliderRate.toFixed(1)}</span>
                </div>

                <div className="flex items-center gap-4">
                  <input
                    type="range"
                    min="1"
                    max="100"
                    step="0.5"
                    value={sliderRate}
                    onChange={(e) => setSliderRate(parseFloat(e.target.value))}
                    className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                  />
                  <button
                    onClick={handleSetTimeRate}
                    disabled={actionLoading || sliderRate === aperture.time_rate}
                    className="px-4 py-1.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold text-xs rounded-lg transition whitespace-nowrap"
                  >
                    Xác Nhận
                  </button>
                </div>



                {sliderRate > 30 && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs text-amber-300 flex items-start gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      Cảnh báo: Đạo hữu đang tăng tốc dòng thời gian lên mức cao ({sliderRate}x). Điều này sẽ đẩy nhanh Kiếp nạn ập đến!
                    </span>
                  </div>
                )}
              </div> */}
            </div>

            {/* Time / Next Tribulation Year */}
            <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-6 flex flex-col justify-between">
              <div className="space-y-4">
                <h2 className="text-xl font-bold text-slate-100 border-b border-slate-800 pb-3 flex items-center gap-2">
                  <Hourglass className="w-5 h-5 text-cyan-400" />
                  Mốc Khai Linh
                </h2>

                <div className="space-y-3">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-slate-400">Số năm nội bộ đã trôi qua</span>
                    <span className="text-slate-200 font-semibold">{Math.floor(aperture.internal_years_passed)} năm</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-slate-400">Mốc tai kiếp kế tiếp</span>
                    <span className="text-rose-400 font-semibold">
                      {player?.race === "cuong_thi" ? "Tử Khiếu (Ngưng trệ)" : (player?.rank ?? 0) >= 10 ? "Vĩnh Sinh (Bất diệt)" : `${Math.round(aperture.next_tribulation_year)} năm`}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-slate-400">Tổng số kiếp nạn vượt qua</span>
                    <span className="text-emerald-400 font-semibold">{aperture.tribulation_count} lần</span>
                  </div>
                  {aperture.earth_calamity_count > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-400">Địa Tai</span>
                      <span className="text-emerald-400 font-semibold">{aperture.earth_calamity_count} lần</span>
                    </div>
                  )}
                  {aperture.heavenly_tribulation_count > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-400">Thiên Kiếp</span>
                      <span className="text-amber-400 font-semibold">{aperture.heavenly_tribulation_count} lần</span>
                    </div>
                  )}
                  {aperture.grand_tribulation_count > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-400">Hạo Kiếp</span>
                      <span className="text-red-400 font-semibold">{aperture.grand_tribulation_count} lần</span>
                    </div>
                  )}
                  {aperture.myriad_tribulation_count > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-400">Vạn Kiếp</span>
                      <span className="text-purple-400 font-semibold">{aperture.myriad_tribulation_count} lần</span>
                    </div>
                  )}
                  {aperture.chaos_calamity_count > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-400">Hỗn Độn Đại Nạn</span>
                      <span className="text-orange-400 font-semibold">{aperture.chaos_calamity_count} lần</span>
                    </div>
                  )}
                </div>

                {/* Progress to next Tribulation */}
                <div className="space-y-2 pt-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-400">Tiến độ tích kiếp lực</span>
                    <span className="text-amber-400 font-semibold">
                      {player?.race === "cuong_thi" ? "0.0% (Tử Khiếu)" : `${calculateTribulationProgress(aperture, player?.race).toFixed(1)}%`}
                    </span>
                  </div>
                  <div className="w-full bg-slate-950/80 h-2 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-amber-500"
                      style={{ width: `${calculateTribulationProgress(aperture, player?.race)}%` }}
                    />
                  </div>
                  <TribulationRealTimeInfo aperture={aperture} timeSpeedMultiplier={player?.time_speed_multiplier ?? 1} isCompact={false} />
                </div>
              </div>

              {aperture.state === "TRIBULATION_ACTIVE" ? (
                <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-center space-y-2">
                  <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto animate-bounce" />
                  <p className="text-sm text-rose-200 font-medium">
                    Một tai kiếp cuồng bạo đã ập đến! Mau chóng vào phòng thủ bảo vệ Tiên Khiếu.
                  </p>
                  <button
                    onClick={() => setActiveTab("map")}
                    className="w-full py-2 bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm rounded-lg transition"
                  >
                    Vào Vượt Kiếp
                  </button>
                </div>
              ) : aperture.state === "TRIBULATION_PENDING" ? (
                <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl text-center space-y-2">
                  <Hourglass className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-sm text-amber-200 font-medium">
                    Tai kiếp đang chờ. Vì đạo hữu vắng mặt, quái tai kiếp chưa xuất hiện để phá hoại — chúng sẽ giáng xuống khi bạn online. Trì hoãn quá 24 giờ sẽ làm giảm phần thưởng Đạo Ngân.
                  </p>
                </div>
              ) : (''
                // <div className="p-4 bg-slate-950/50 border border-slate-850 rounded-xl text-center">
                //   <Check className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                //   <p className="text-xs text-slate-400">
                //     Tiên Khiếu hòa bình. 1 giờ thực sẽ trôi qua {aperture.time_rate / 10} năm Tiên Khiếu.
                //   </p>
                // </div>
              )}
            </div>

            {/* World Gateway & Anchoring Card (Canon) */}
            <div className="col-span-1 md:col-span-3 bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                  <span className="text-xl">⛩️</span>
                  Môn Hộ Thế Giới & Địa Mạch Hạ Khiếu
                </h2>
                <div className="flex items-center gap-2">
                  {!aperture.is_placed ? (
                    <button
                      onClick={() => setShowAnchorModal(true)}
                      className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs rounded-xl shadow-lg border border-emerald-400/40 transition active:scale-95 flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>⛩️</span>
                      <span>Hạ Khiếu Mở Cổng</span>
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => setShowPortalManageModal(true)}
                        className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        <span>Cấu Hình Môn Hộ</span>
                      </button>
                      <button
                        onClick={() => setShowUnanchorModal(true)}
                        className="px-3.5 py-2 bg-gradient-to-r from-rose-700 to-amber-700 hover:from-rose-600 hover:to-amber-600 text-white text-xs font-bold rounded-xl shadow-lg border border-rose-500/40 transition active:scale-95 flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>⛩️</span>
                        <span>Thu Khiếu Về Thể</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {!aperture.is_placed ? (
                <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 space-y-2 text-xs text-slate-300 leading-relaxed">
                  <p className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <Info className="w-4 h-4 text-amber-400" />
                    Quy Chuẩn Cổ Chân Nhân — Tiên Khiếu trên thân thể:
                  </p>
                  <p>
                    Hiện tại Tiên Khiếu đang nương tựa trong nhục thân Cổ Tiên. Trên bản đồ thế giới <strong>không tồn tại lối vào hay môn hộ độc lập</strong>. 
                    Khi ở trạng thái này, dòng sông Quang Âm chảy xiết với tốc độ <strong>x{aperture.time_rate}</strong> giúp sản xuất tài nguyên và tu luyện nhanh chóng, nhưng sẽ tiêu hao dần Thiên Địa Khí.
                  </p>
                  <p className="text-slate-400">
                    Thực hiện <strong>Hạ Khiếu</strong> sẽ neo Tiên Khiếu cắm rễ vào địa mạch hiện tại, mở Môn Hộ thế giới cho phép đồng đạo hoặc khách tiến vào, đồng thời nhục thân Cổ Tiên sẽ ở bên trong tọa trấn và liên tục nạp lại Thiên Địa Khí.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                    <div className="text-slate-400 text-xs font-semibold">Tên Môn Hộ</div>
                    <div className="text-base font-bold text-amber-300 mt-1 truncate">
                      {portal?.name || "Môn Hộ Tiên Khiếu"}
                    </div>
                  </div>

                  <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                    <div className="text-slate-400 text-xs font-semibold">Tọa Lạc Ngoại Giới</div>
                    <div className="text-base font-bold text-cyan-300 mt-1 truncate">
                      {portal?.region_id || aperture.placed_region || "Địa Mạch"} ({portal?.x ?? aperture.placed_x ?? 500}, {portal?.y ?? aperture.placed_y ?? 500})
                    </div>
                  </div>

                  <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                    <div className="text-slate-400 text-xs font-semibold">Chính Sách Ra Vào</div>
                    <div className="text-base font-bold text-emerald-400 mt-1">
                      {portal?.access_policy === "OPEN" ? "🌐 Tự Do (Mở)" :
                       portal?.access_policy === "PARTY" ? "🛡️ Chỉ Tổ Đội" :
                       portal?.access_policy === "SECT" ? "🏛️ Chỉ Tông Môn" :
                       portal?.access_policy === "HIDDEN" ? "👁️ Ẩn Mật" : portal?.access_policy || "OPEN"}
                    </div>
                  </div>

                  <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800">
                    <div className="text-slate-400 text-xs font-semibold">Tốc Độ Nạp Khí</div>
                    <div className="text-base font-bold text-emerald-300 mt-1 flex items-center gap-1">
                      <TrendingUp className="w-4 h-4 text-emerald-400" />
                      <span>+1% trần/phút</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Guest Matrix Card */}
            <div className="col-span-1 md:col-span-3 bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                    <Users className="w-5 h-5 text-purple-400" />
                    Quản Lý Ngoại Khách & Trận Pháp Hộ Khiếu ({guests.length})
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Kiểm soát những người đang hiện diện trong tiểu thế giới Tiên Khiếu. Thiết lập vai trò, ký Minh Ước Tín Đạo hoặc Trục Xuất.
                  </p>
                </div>
                <button
                  onClick={() => setShowGuestModal(true)}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-xl border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Xem Chi Tiết & Phân Quyền</span>
                </button>
              </div>

              {guests.length === 0 ? (
                <div className="p-6 bg-slate-950/40 rounded-xl border border-slate-800/80 text-center space-y-1">
                  <p className="text-slate-400 text-xs font-medium">Hiện không có ngoại khách nào bên trong Tiên Khiếu.</p>
                  <p className="text-slate-500 text-[11px]">Khi Hạ Khiếu và mở Môn Hộ, cổ sư khác có thể bước vào thăm quan hoặc trợ trận độ kiếp.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                      <tr>
                        <th className="p-3">Cổ Sư</th>
                        <th className="p-3">Chuyển Số (Rank)</th>
                        <th className="p-3">Vai Trò Khiếu Vực</th>
                        <th className="p-3">Áp Lực Đạo Ngân</th>
                        <th className="p-3 text-right">Thao Tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {guests.map((g) => {
                        const guestRank = g.rank || 1;
                        const rankDiff = guestRank - rank;
                        const hasStress = rankDiff > 0;
                        const stressDamage = rankDiff * 250;

                        return (
                          <tr key={g.player_id} className="hover:bg-slate-850/40 transition">
                            <td className="p-3 font-bold text-slate-100 flex items-center gap-2">
                              <span>{guestRank >= 6 ? "🌟" : "👤"}</span>
                              <span>{g.username || g.player_id.substring(0, 8)}</span>
                            </td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                guestRank >= 6 ? "bg-amber-950 border border-amber-500/40 text-amber-300" : "bg-slate-800 text-slate-300"
                              }`}>
                                Rank {guestRank}
                              </span>
                            </td>
                            <td className="p-3">
                              <select
                                value={g.role}
                                onChange={async (e) => {
                                  await setGuestRole(g.player_id, e.target.value);
                                }}
                                className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer"
                              >
                                <option value="VISITOR">Khách Thường (VISITOR)</option>
                                <option value="ASSISTANT">Hộ Pháp Trợ Kiếp (ASSISTANT)</option>
                                <option value="PRISONER">Tù Nhân Phong Ấn (PRISONER)</option>
                              </select>
                            </td>
                            <td className="p-3">
                              {hasStress ? (
                                <span className="text-rose-400 font-semibold flex items-center gap-1" title="Cần yêu cầu khách áp chế khí tức hoặc ký Minh Ước">
                                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                                  <span>+{stressDamage} HP/s</span>
                                </span>
                              ) : (
                                <span className="text-emerald-400 font-medium">Bình Thường</span>
                              )}
                            </td>
                            <td className="p-3 text-right space-x-2">
                              <button
                                onClick={() => setContractGuest(g)}
                                className="px-2.5 py-1 bg-purple-900/50 hover:bg-purple-800/60 border border-purple-500/40 text-purple-300 rounded-lg text-[11px] font-semibold transition cursor-pointer"
                              >
                                Minh Ước
                              </button>
                              <button
                                onClick={async () => {
                                  await evictGuest(g.player_id);
                                }}
                                className="px-2.5 py-1 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 rounded-lg text-[11px] font-semibold transition cursor-pointer"
                              >
                                Trục Xuất
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: RESOURCE GRID MAP */}
        {activeTab === "map" && !aperture && (
          <div className="flex flex-col items-center justify-center p-12 bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl text-center space-y-4">
            <RefreshCw className="w-8 h-8 text-amber-400 animate-spin" />
            <p className="text-slate-300 font-medium">Đang tải bản đồ Tiên Khiếu...</p>
            <button
              onClick={() => fetchAperture(true)}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-sm font-semibold transition"
            >
              Tải lại
            </button>
          </div>
        )}
        {activeTab === "map" && aperture && (
          <div className="space-y-6">
            {/* Aperture Stability Card */}
            <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 relative z-50">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex-1 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-400 font-medium flex items-center gap-1.5">
                      <Shield className="w-4 h-4 text-emerald-400" />
                      Độ Ổn Định Linh Khiếu
                    </span>
                    <span className="text-slate-200 font-bold">
                      {aperture.aperture_hp} / {aperture.max_aperture_hp}
                    </span>
                  </div>
                  <div className="w-full bg-slate-950/80 h-3 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-gradient-to-r from-rose-500 to-emerald-500 transition-[width] duration-500"
                      style={{ width: `${(aperture.aperture_hp / aperture.max_aperture_hp) * 100}%` }}
                    />
                  </div>
                </div>

                {/* Healing Button */}
                {aperture.aperture_hp < aperture.max_aperture_hp && (() => {
                  const healingItems = Object.entries(player.materials_inventory || {})
                    .filter(([, qty]) => qty > 0)
                    .map(([itemId, qty]) => ({
                      itemId,
                      qty,
                      spec: itemDictionary[itemId],
                    }))
                    .filter(item => item.spec && operationsBy(item.spec.effects, { code: "HEAL_APERTURE" }).length > 0);

                  if (healingItems.length === 0) return null;

                  return (
                    <div className="relative shrink-0">
                      {healingItems.length === 1 ? (
                        <button
                          onClick={() => handleUseHealingItem(healingItems[0].itemId)}
                          disabled={actionLoading}
                          className="px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-slate-950 font-bold text-xs rounded-lg transition flex items-center gap-2 shadow-lg shadow-emerald-950/20"
                        >
                          <Heart className="w-3.5 h-3.5 fill-current text-slate-950" />
                          Hồi Phục ({healingItems[0].spec.name})
                        </button>
                      ) : (
                        <div>
                          <button
                            onClick={() => setShowHealMenu(!showHealMenu)}
                            disabled={actionLoading}
                            className="px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-slate-950 font-bold text-xs rounded-lg transition flex items-center gap-2 shadow-lg shadow-emerald-950/20"
                          >
                            <Heart className="w-3.5 h-3.5 fill-current text-slate-950" />
                            Hồi Phục Linh Khiếu
                          </button>
                          {showHealMenu && (
                            <div className="absolute right-0 mt-2 w-64 bg-slate-900 border border-slate-750 rounded-xl shadow-2xl p-2 z-20 space-y-1">
                              <div className="text-[10px] text-slate-500 font-semibold px-2 py-1 uppercase tracking-wider">Chọn dược phẩm</div>
                              {healingItems.map(item => (
                                <button
                                  key={item.itemId}
                                  onClick={() => handleUseHealingItem(item.itemId)}
                                  disabled={actionLoading}
                                  className="w-full text-left px-2 py-2 hover:bg-slate-800 rounded-lg text-xs flex justify-between items-center transition text-slate-200"
                                >
                                  <div>
                                    <div className="font-bold">{item.spec.name}</div>
                                    <div className="text-[10px] text-slate-400">Số lượng: {item.qty}</div>
                                  </div>
                                  <div className="text-emerald-400 font-bold">+{operationsBy(item.spec.effects, { code: "HEAL_APERTURE" })[0]?.value || 0} HP</div>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="flex flex-col gap-6">
            {/* Lưới Grid Bản Đồ */}
            <div className="w-full bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 flex flex-col items-center">
              <h2 className="text-xl font-bold text-slate-100 border-b border-slate-800 pb-3 w-full mb-4 flex items-center gap-2">
                <MapIcon className="w-5 h-5 text-amber-400" />
                Lưới Địa Hình Tiên Khiếu
              </h2>

              {/* Bulk actions */}
              {isApertureOwner && <div className="w-full flex flex-col sm:flex-row gap-2 mb-4">
                <button
                  onClick={() => void collectAllAperturePoints()}
                  disabled={actionLoading || readyPointCount === 0}
                  className="flex-1 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 text-white font-bold text-xs rounded-lg transition"
                  title="Thu hoạch mọi điểm tài nguyên đang có tồn kho (Nhân Khí +2/điểm)"
                >
                  {actionLoading ? "Đang xử lý..." : `Thu Hoạch Tất Cả (${readyPointCount} điểm)`}
                </button>
                <button
                  onClick={handleRepairAll}
                  disabled={actionLoading || bulkRepairCount === 0 || !canAffordBulkRepair}
                  className="flex-1 py-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 text-white font-bold text-xs rounded-lg transition"
                  title="Sửa chữa mọi công trình hư tổn (phí +30%)"
                >
                  {actionLoading ? "Đang xử lý..." : `Sửa Chữa Tất Cả (${bulkRepairCount} công trình, ${bulkRepairCost.toLocaleString()} Đá)`}
                </button>
              </div>}

              {isApertureOwner && <div className="w-full mb-4">
                <button
                  type="button"
                  onClick={() => {
                    setMultiSelectMode(current => !current);
                    setSelectedNodeIds([]);
                    setSelectedNode(null);
                    setSelectedCell(null);
                    setPendingBuildZone(null);
                    setBuildCells([]);
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${multiSelectMode ? "border-violet-400/60 bg-violet-500/15 text-violet-200" : "border-slate-700 bg-slate-950/50 text-slate-300 hover:bg-slate-800"}`}
                >
                  {multiSelectMode ? "✓ Đang chọn nhiều node" : "☑ Chọn nhiều node"}
                </button>
                {multiSelectMode && (
                  <div className="mt-2 rounded-xl border border-violet-500/30 bg-violet-950/20 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-violet-100">Đã chọn {selectedNodes.length} node · {selectedNodes.reduce((sum, node) => sum + (node.cells?.length || 1), 0)} ô</span>
                      <span className="text-slate-400">Bấm node trên bản đồ để thêm hoặc bỏ chọn</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => handleBatchNodeAction("repair")} disabled={actionLoading || repairableSelectedNodes.length === 0 || player.immortal_stones < selectedRepairCost} className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-bold text-white disabled:bg-slate-800 disabled:text-slate-500">
                        Sửa ({repairableSelectedNodes.length}) · {selectedRepairCost} đá
                      </button>
                      <button type="button" onClick={() => handleBatchNodeAction("upgrade")} disabled={actionLoading || upgradeableSelectedNodes.length === 0 || player.immortal_stones < selectedUpgradeCost} className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white disabled:bg-slate-800 disabled:text-slate-500">
                        Nâng cấp ({upgradeableSelectedNodes.length}) · {selectedUpgradeCost} đá
                      </button>
                      <button type="button" onClick={() => handleBatchNodeAction("delete")} disabled={actionLoading || selectedNodes.length === 0} className="rounded-lg border border-rose-700 bg-rose-950/60 px-3 py-2 text-xs font-bold text-rose-200 disabled:opacity-40">
                        San phẳng ({selectedNodes.length})
                      </button>
                      <button type="button" onClick={() => setSelectedNodeIds([])} disabled={selectedNodeIds.length === 0} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 disabled:opacity-40">
                        Bỏ chọn
                      </button>
                    </div>
                  </div>
                )}
              </div>}

              {/* Grid 20x20 container */}
              <div
                className="bg-slate-950/90 p-3 rounded-2xl border border-slate-800/60 overflow-auto max-w-full shadow-[inset_0_4px_20px_rgba(0,0,0,0.6)] relative"
                style={{
                  backgroundImage: "radial-gradient(circle at center, rgba(16, 185, 129, 0.08) 0%, rgba(30, 41, 59, 0.15) 50%, rgba(15, 23, 42, 0.9) 100%)",
                }}
              >
                <div
                  className="grid gap-1 select-none mx-auto"
                  style={{
                    gridTemplateColumns: "repeat(20, minmax(28px, 1fr))",
                    width: "fit-content",
                  }}
                >
                  {Array.from({ length: 20 }).map((_, y) =>
                    Array.from({ length: 20 }).map((_, x) => {
                      const coordKey = `${x},${y}`;
                      const node = nodeMap.get(coordKey);
                      const enemy = enemyMap.get(coordKey);
                      const pointsHere = pointsMap.get(coordKey);
                      const playersHere = playersByCell.get(coordKey) || [];
                      const dropsHere = dropsByCell.get(coordKey) || [];
                      const worldMonsterHere = worldMonsters.find((monster) => Math.round(monster.x) === x && Math.round(monster.y) === y);
                      const isOwnerHere = player?.x === x && player?.y === y;
                      const hasPoint = !!pointsHere?.length;
                      const readyPointHere = pointsHere?.some(pointIsReady) ?? false;
                      const isSelected = selectedCell?.x === x && selectedCell?.y === y;
                      const isBuildSelected = buildCells.some(cell => cell.x === x && cell.y === y);
                      const isMultiSelected = !!node && selectedNodeIds.includes(node.id);

                      // Determine cell contents / look
                      let cellIcon = null;
                      let cellColor = "bg-slate-900/60 hover:bg-slate-800 border-slate-800/80";

                      const hasConflict = node ? getDaoConflictMultiplier(node) < 0.999 : false;
                      const isPlant = node ? ["MOON_ORCHID_FIELD", "GREEN_BAMBOO_GROVE", "SWORD_LEAF_GRASS"].includes(node.node_type) : false;
                      const isHerb = node ? node.node_type === "SPIRIT_DEER_PASTURE" : false;
                      const isCarn = node ? node.node_type === "SILVER_WOLF_DEN" : false;

                      const pCount = apertureNodes.filter(n => !n.is_destroyed && ["MOON_ORCHID_FIELD", "GREEN_BAMBOO_GROVE", "SWORD_LEAF_GRASS"].includes(n.node_type)).length;
                      const hCount = apertureNodes.filter(n => !n.is_destroyed && n.node_type === "SPIRIT_DEER_PASTURE").length;
                      const cCount = apertureNodes.filter(n => !n.is_destroyed && n.node_type === "SILVER_WOLF_DEN").length;

                      const overgrazed = isPlant && hCount > pCount && cCount === 0;
                      const starvingHerb = isHerb && pCount === 0;
                      const starvingCarn = isCarn && hCount === 0;
                      const isEcosystemStressed = overgrazed || starvingHerb || starvingCarn;

                      const spoilHere = activeTribulation?.spoils?.find(s => s.x === x && s.y === y && !s.claimed);
                      const contamHere = activeTribulation?.contaminations?.find(c => c.x === x && c.y === y);
                      const hazardCellHere = activeTribulation?.event?.hazard_metadata?.cells?.find(c => c.x === x && c.y === y && !c.extinguished);

                      if (spoilHere) {
                        cellIcon = "✨";
                        cellColor = "bg-amber-950/70 border-amber-400 animate-pulse cursor-pointer shadow-[0_0_10px_rgba(245,158,11,0.6)]";
                      } else if (contamHere) {
                        cellIcon = contamHere.contam_type === "fire" ? "🌋" : contamHere.contam_type === "ice" ? "❄️" : "☠️";
                        cellColor = "bg-purple-950/70 border-purple-500/50 cursor-pointer shadow-[0_0_8px_rgba(168,85,247,0.4)]";
                      } else if (hazardCellHere) {
                        cellIcon = "🔥";
                        cellColor = "bg-red-950/70 border-red-500/60 animate-pulse cursor-pointer shadow-[0_0_8px_rgba(239,68,68,0.5)]";
                      } else if (enemy) {
                        cellIcon = "💀";
                        cellColor = "bg-rose-950/60 border-rose-500/40 animate-pulse cursor-pointer shadow-[0_0_8px_rgba(239,68,68,0.2)]";
                      } else if (!node && hasPoint && pointsHere) {
                        cellIcon = pointGlyph(pointsHere[0]);
                        cellColor = "bg-emerald-950/50 hover:bg-emerald-900/60 border-emerald-500/40 cursor-pointer shadow-[0_0_6px_rgba(16,185,129,0.25)]";
                      } else if (node) {
                        if (node.is_destroyed) {
                          cellIcon = "🪦";
                          cellColor = "bg-slate-950 border-slate-900 opacity-60";
                        } else {
                          const res = getPathIconAndColor(node.path, node.node_type);
                          cellIcon = res.icon;
                          cellColor = res.color;

                          if (hasConflict) {
                            cellColor += " border-red-500 animate-pulse shadow-[0_0_6px_rgba(239,68,68,0.5)]";
                          } else if (isEcosystemStressed) {
                            cellColor += " border-amber-500 shadow-[0_0_6px_rgba(245,158,11,0.5)]";
                          }
                        }
                      }

                      if (isSelected) {
                        cellColor += " ring-2 ring-amber-500 border-transparent scale-110 z-10";
                      }
                      if (isBuildSelected) {
                        cellColor += " ring-2 ring-cyan-400 border-cyan-300 bg-cyan-500/30 scale-105 z-10";
                      }
                      if (isMultiSelected) {
                        cellColor += " ring-2 ring-violet-400 border-violet-300 brightness-125 z-10";
                      }

                      return (
                        <div
                          key={coordKey}
                          onPointerDown={(event) => {
                            if (isApertureOwner && pendingBuildZone && event.button === 0) {
                              event.preventDefault();
                              handleCellClick(x, y);
                            }
                          }}
                          onPointerEnter={(event) => {
                            if (isApertureOwner && pendingBuildZone && event.buttons === 1) handleCellClick(x, y);
                          }}
                          onClick={() => {
                            if (isApertureOwner && !pendingBuildZone) handleCellClick(x, y);
                            else if (!isApertureOwner) {
                              const target = playersHere.find((nearby) => nearby.id !== player.id);
                              void movePlayer(x, y, target?.id).then((result) => {
                                if (result && hasPoint && Math.max(Math.abs(result.player.x - x), Math.abs(result.player.y - y)) <= 6) {
                                  setActiveTab("points");
                                  void fetchAperturePoints(true);
                                }
                              });
                            }
                          }}
                          className={`w-full aspect-square flex items-center justify-center text-sm font-bold rounded cursor-pointer border transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] ${cellColor} ${isOwnerHere ? "ring-2 ring-emerald-300" : ""}`}
                          title={`${node ? `${node.name} · ${node.cells?.length || 1} ô · ` : hasPoint ? `${pointsHere?.[0]?.name} · ` : ""}Tọa độ: (${x}, ${y})${isOwnerHere ? " · Chủ khiếu" : ""}${worldMonsterHere ? ` · Quái: ${worldMonsterHere.monster_template_id}` : ""}${playersHere.length ? ` · ${playersHere.map((p) => p.username).join(", ")}` : ""}${dropsHere.length ? ` · ${dropsHere.length} chiến lợi phẩm` : ""}${hasPoint && !node ? " · bấm để mở Điểm Tài Nguyên" : ""}`}
                          style={{ minWidth: "28px" }}
                        >
                          <span className="relative flex h-full w-full items-center justify-center">
                            {cellIcon}
                            {isOwnerHere && <span className="absolute left-0.5 top-0.5 z-10 rounded border border-emerald-300/80 bg-emerald-950/90 px-0.5 text-[7px] leading-3 text-emerald-100">Ta</span>}
                            {playersHere.length > 0 && <span className="absolute right-0.5 top-0.5 z-10 rounded border border-violet-300/80 bg-violet-950/90 px-0.5 text-[7px] leading-3 text-violet-100" title={playersHere.map((p) => p.username).join(", ")}>{playersHere.length}</span>}
                            {dropsHere.length > 0 && <Package className="absolute bottom-0.5 left-0.5 z-10 h-2.5 w-2.5 text-amber-300" />}
                            {worldMonsterHere && <MonsterSprite templateId={worldMonsterHere.monster_template_id} alt="Quái" className="absolute bottom-0.5 right-0.5 z-10 h-3 w-3 object-contain" />}
                            {hasPoint && (
                              <span className={`absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full ${readyPointHere ? "bg-emerald-400" : "bg-emerald-700"}`} />
                            )}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Dynamic Map Legend */}
              <div className="flex gap-3 mt-4 text-xs text-slate-400 flex-wrap justify-center">
                <div className="flex items-center gap-1"><span className="rounded border border-emerald-300/80 bg-emerald-950/90 px-1 text-[8px] text-emerald-100">Ta</span><span>Chủ khiếu</span></div>
                <div className="flex items-center gap-1"><span className="rounded border border-violet-300/80 bg-violet-950/90 px-1 text-[8px] text-violet-100">n</span><span>Khách</span></div>
                <div className="flex items-center gap-1"><Package className="h-3 w-3 text-amber-300" /><span>Chiến lợi phẩm</span></div>
                {(() => {
                  const activePaths = Array.from(
                    new Set(apertureNodes.filter(n => !n.is_destroyed && n.node_category !== "DEFENSE" && n.path).map(n => n.path))
                  );

                  const defaultLegendPaths = [
                    "Wood Path", "Fire Path", "Earth Path", "Metal Path", "Water Path",
                    "Wind Path", "Wisdom Path", "Sword Path", "Blood Path", "Poison Path"
                  ];

                  const displayPaths = activePaths.length > 0 ? activePaths : defaultLegendPaths;

                  return (
                    <>
                      {displayPaths.map(p => {
                        const res = getPathIconAndColor(p, undefined);
                        return (
                          <div key={p} className="flex items-center gap-1">
                            <span>{res.icon}</span>
                            <span>{translatePath(p)}</span>
                          </div>
                        );
                      })}
                      <div className="flex items-center gap-1 text-rose-400">💀 Quái Tai Kiếp</div>
                      <div className="flex items-center gap-1 text-orange-400">🧱 Tường Thành</div>
                      <div className="flex items-center gap-1 text-blue-400">🗼 Tháp Canh</div>
                      <div className="flex items-center gap-1 text-emerald-400">🗿 Tượng Hộ Mệnh</div>
                    </>
                  );
                })()}
              </div>
            </div>

            {/* Chi tiết ô chọn / Xây dựng HOẶC Vượt Kiếp */}
            <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 flex flex-col justify-between space-y-6">
              {isApertureOwner ? <>
              {activeTribulation ? (
                // COMBAT AND RESOLVE CONTROLS FOR TRIBULATION
                <div className="space-y-6">
                  {/* Calamity general info / combat actions */}
                  <div className="space-y-4">
                    <h3 className="text-md font-bold text-slate-200 border-b border-slate-800 pb-2 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-400" />
                      Chi Tiết Tai Kiếp
                    </h3>

                    {/* Stage & Calamity general info */}
                    <div className="p-4 bg-rose-950/20 border border-rose-500/20 rounded-xl space-y-2 text-xs">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-rose-300 text-sm">
                          {getRankName(rank)} - {getTribulationTypeName(activeTribulation.event.tribulation_type)}
                        </span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          (activeTribulation.event.stage || "ORDEAL_ACTIVE") === "HARBINGER"
                            ? "bg-amber-900/80 text-amber-300 border border-amber-500/40"
                            : (activeTribulation.event.stage || "ORDEAL_ACTIVE") === "AFTERMATH"
                            ? "bg-emerald-900/80 text-emerald-300 border border-emerald-500/40"
                            : "bg-rose-900/80 text-rose-300 border border-rose-500/40"
                        }`}>
                          {activeTribulation.event.stage || "ORDEAL_ACTIVE"}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-slate-200 uppercase tracking-wide">
                          {activeTribulation.event.path.toUpperCase()} PATH · {activeTribulation.event.archetype || "ANOMALOUS_COMBAT"}
                        </span>
                      </div>
                      <div className="text-yellow-400 font-extrabold flex items-center gap-1 pt-1 border-t border-rose-950/50">
                        Phần thưởng: +{activeTribulation.event.reward_dao_marks} Đạo Ngân
                      </div>
                    </div>

                    {/* STAGE 1: HARBINGER */}
                    {(activeTribulation.event.stage === "HARBINGER") && (
                      <div className="space-y-3 p-3.5 bg-amber-950/30 border border-amber-500/40 rounded-xl text-xs">
                        <div className="flex items-center gap-2 font-bold text-amber-300">
                          <Sparkles className="w-4 h-4 text-amber-400 animate-spin" />
                          <span>⚡ Điềm Báo Tai Kiếp Đang Tụ Nguyên Khí</span>
                        </div>
                        <p className="text-slate-300 text-[11px] leading-relaxed">
                          Thiên Đạo đang cân bằng nguyên khí giáng phạt. Cổ Tiên có thời gian gia cố trận pháp phòng thủ, bố trí tài nguyên và điều chỉnh sát chiêu trước khi kiếp nạn chính thức bùng nổ.
                        </p>
                        <button
                          onClick={() => startTribulationStage(activeTribulation.event.id)}
                          disabled={actionLoading}
                          className="w-full py-2.5 bg-gradient-to-r from-amber-600 to-rose-600 hover:from-amber-500 hover:to-rose-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 shadow-lg"
                        >
                          <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
                          ⚡ Nghênh kiếp sớm
                        </button>
                      </div>
                    )}

                    {/* STAGE 2: ORDEAL_ACTIVE */}
                    {((!activeTribulation.event.stage || activeTribulation.event.stage === "ORDEAL_ACTIVE") && (
                      <div className="space-y-3">
                        {/* Environmental Hazards */}
                        {activeTribulation.event.archetype === "ENVIRONMENTAL" && (
                          <div className="space-y-2 p-3 bg-cyan-950/20 border border-cyan-500/30 rounded-xl">
                            <span className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5" />
                              Vùng Hiểm Họa Thiên Tai Trên Bản Đồ:
                            </span>
                            <div className="space-y-1.5 max-h-36 overflow-y-auto">
                              {activeTribulation.event.hazard_metadata?.cells?.map((cell, idx) => (
                                <div key={idx} className="p-2 rounded-lg text-xs flex justify-between items-center bg-slate-900 border border-slate-800">
                                  <div>
                                    <span className="font-bold text-rose-300 flex items-center gap-1.5">
                                      <span>{cell.extinguished ? "✅" : "🔥"}</span>
                                      <span>Tọa độ ({cell.x}, {cell.y}) · Cấp {cell.severity}</span>
                                    </span>
                                    <span className="text-[10px] text-slate-500">{cell.extinguished ? "Đã dập tắt" : "Đang thiêu đốt vách khiếu"}</span>
                                  </div>
                                  {!cell.extinguished && (
                                    <button
                                      onClick={() => mitigateHazard(activeTribulation.event.id, cell.x, cell.y)}
                                      disabled={actionLoading}
                                      className="px-2.5 py-1 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-[10px] rounded-lg transition"
                                    >
                                      Dập Tắt (Sát Chiêu)
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Enemies summary + engage */}
                        <div className="text-xs font-bold text-slate-300 flex justify-between items-center">
                          <span>Quái Tai Kiếp</span>
                          <span className="text-slate-500 font-normal">
                            Đã diệt: {activeTribulation.defeated_enemies ?? Math.max(0, (activeTribulation.total_enemies ?? activeTribulation.enemies.length) - activeTribulation.enemies.length)}
                            /{activeTribulation.total_enemies ?? activeTribulation.enemies.length} · Còn lại: {activeTribulation.remaining_enemies ?? activeTribulation.enemies.length} quái
                          </span>
                        </div>

                        <div className="space-y-2 max-h-40 overflow-y-auto border border-slate-800 rounded-xl p-2 bg-slate-950/50">
                          {activeTribulation.enemies.map((enemy) => (
                            <div
                              key={enemy.id}
                              className="p-2 rounded-lg text-xs flex justify-between items-center bg-slate-900 border border-transparent text-slate-400"
                            >
                              <div>
                                <div className="font-bold flex items-center gap-1.5">
                                  <span>{enemy.is_boss ? "👑" : "👾"}</span>
                                  <span>{enemy.name}</span>
                                  {enemy.rank && (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-rose-950/80 border border-rose-500/30 text-rose-300 font-semibold">
                                      {getRankName(enemy.rank)}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-500 flex items-center gap-2 flex-wrap mt-0.5">
                                  <span>Tọa độ: ({enemy.x}, {enemy.y})</span>
                                  <span className="text-rose-400 font-semibold">⚔️ Công: <Num value={enemy.attack} /></span>
                                  <span className="text-emerald-400 font-semibold">🛡️ Thủ: <Num value={enemy.defense} /></span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="font-bold text-rose-400"><Num value={enemy.hp} /> HP</div>
                                {enemy.hp <= enemy.max_hp * 0.3 && !enemy.is_dead && (
                                  <button
                                    onClick={() => captureBeast(activeTribulation.event.id, enemy.id)}
                                    disabled={actionLoading}
                                    className="px-2 py-1 bg-purple-600 hover:bg-purple-500 text-white font-bold text-[10px] rounded transition shadow"
                                  >
                                    🪤 Thu Phục
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Co-op Tribulation Assistance Details */}
                        {guests.length > 0 && (() => {
                          const assistants = guests.filter((g) => g.role === "ASSISTANT");
                          let coopMult = 1.0;
                          for (const g of assistants) {
                            const deltaR = Math.max(0, (g.rank || 1) - rank);
                            coopMult += 0.4 + 0.3 * deltaR;
                          }

                          return (
                            <div className="p-3 rounded-xl bg-purple-950/40 border border-purple-500/40 text-[11px] text-purple-200 leading-relaxed space-y-2">
                              <div className="flex justify-between items-center">
                                <span className="font-bold text-purple-300 flex items-center gap-1.5">
                                  <Users className="w-4 h-4 text-purple-400" />
                                  Trợ Trận Độ Kiếp ({assistants.length} Hộ Pháp)
                                </span>
                                <span className="px-2 py-0.5 rounded bg-purple-900/60 border border-purple-400/30 text-amber-300 font-bold font-mono text-[10px]">
                                  Kiếp Lực ×{coopMult.toFixed(1)}
                                </span>
                              </div>
                              <p className="text-slate-300">
                                Hộ pháp hỗ trợ chống đỡ tai kiếp. Toàn bộ <strong>100% Đạo Ngân</strong> ({activeTribulation.event.reward_dao_marks} Đạo Ngân) thuộc về Chủ Khiếu; Hộ pháp nhận Tiên Nguyên Thạch theo thù lao thỏa thuận.
                              </p>
                            </div>
                          );
                        })()}

                        <div className="grid grid-cols-1 gap-3">
                          <button
                            onClick={handleStartTribulation}
                            disabled={actionLoading}
                            className="w-full py-3.5 bg-gradient-to-r from-amber-600 via-rose-600 to-indigo-600 hover:from-amber-500 hover:to-indigo-500 disabled:from-slate-850 disabled:to-slate-900 disabled:text-slate-500 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 shadow-lg ring-1 ring-amber-400/40"
                          >
                            <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
                            <span>Nghênh chiến tai kiếp</span>
                            <span className="rounded-md border border-white/20 bg-black/20 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-100/80">Theo lượt</span>
                          </button>
                        </div>
                      </div>
                    ))}

                    {/* STAGE 3: AFTERMATH */}
                    {(activeTribulation.event.stage === "AFTERMATH") && (
                      <div className="space-y-4 p-3.5 bg-emerald-950/20 border border-emerald-500/40 rounded-xl text-xs">
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                            <Sparkles className="w-4 h-4 text-emerald-400" />
                            🌾 Kết Toán Dư Ba & Thu Hoạch Kiếp Tài
                          </span>
                          <button
                            onClick={() => claimAllTribulationSpoils(activeTribulation.event.id)}
                            disabled={actionLoading || !activeTribulation.spoils?.some(s => !s.claimed)}
                            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white font-bold text-[10px] rounded-lg transition"
                          >
                            ⚡ Dị Nhân Gom Tất Cả
                          </button>
                        </div>

                        {/* Spoils Drops */}
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {activeTribulation.spoils?.map((spoil) => (
                            <div key={spoil.id} className="p-2 rounded-lg text-xs flex justify-between items-center bg-slate-900 border border-amber-900/40">
                              <div>
                                <span className="font-bold text-amber-200">✨ {spoil.item_name} x{spoil.quantity}</span>
                                <span className="text-[10px] text-slate-500 block">Tọa độ: ({spoil.x}, {spoil.y})</span>
                              </div>
                              {spoil.claimed ? (
                                <span className="text-[10px] text-emerald-400 font-semibold">Đã thu</span>
                              ) : (
                                <button
                                  onClick={() => claimTribulationSpoil(activeTribulation.event.id, spoil.id)}
                                  disabled={actionLoading}
                                  className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white font-bold text-[10px] rounded transition"
                                >
                                  Thu Hoạch
                                </button>
                              )}
                            </div>
                          ))}
                        </div>

                        {/* Contaminations */}
                        {activeTribulation.contaminations && activeTribulation.contaminations.length > 0 && (
                          <div className="space-y-2 pt-2 border-t border-slate-800">
                            <span className="text-xs font-bold text-purple-300">⚠️ Ô Đất Bị Nhiễm Đạo Ngân:</span>
                            <div className="space-y-1.5 max-h-36 overflow-y-auto">
                              {activeTribulation.contaminations.map((ct, idx) => (
                                <div key={idx} className="p-2 rounded-lg text-xs flex justify-between items-center bg-slate-900 border border-purple-900/40">
                                  <div>
                                    <span className="font-bold text-purple-200">({ct.x}, {ct.y}) · Hệ {ct.path.toUpperCase()}</span>
                                    <span className="text-[10px] text-slate-500 block">Loại: {ct.contam_type} (Cấp {ct.severity})</span>
                                  </div>
                                  <div className="flex gap-1.5">
                                    <button
                                      onClick={() => cleanseSoil(ct.x, ct.y)}
                                      disabled={actionLoading}
                                      className="px-2 py-1 bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-[10px] rounded transition"
                                    >
                                      🌿 Thanh Tẩy
                                    </button>
                                    <button
                                      onClick={() => pivotSoil(ct.x, ct.y)}
                                      disabled={actionLoading}
                                      className="px-2 py-1 bg-purple-700 hover:bg-purple-600 text-white font-bold text-[10px] rounded transition"
                                    >
                                      ✨ Khai Mỏ
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <button
                          onClick={() => finalizeTribulationAftermath(activeTribulation.event.id)}
                          disabled={actionLoading}
                          className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition flex items-center justify-center gap-2 shadow-lg"
                        >
                          <Shield className="w-4 h-4 text-emerald-300" />
                          🏆 Hoàn tất độ kiếp
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Turn-based settlement panel */}
                  <div className="space-y-3 pt-4 border-t border-slate-800">
                    <h3 className="text-md font-bold text-slate-200 flex items-center gap-2">
                      <Shield className="w-4 h-4 text-emerald-400" />
                      Kết Toán Tai Kiếp
                    </h3>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Trận chiến được kết toán theo lượt. Tai kiếp hoàn tất khi toàn bộ đối thủ bị đánh bại hoặc nhân vật rút lui.
                    </p>
                    <p className="text-[11px] text-cyan-400 font-semibold leading-relaxed">
                      Đột phá tu vi được xét khi tai kiếp hoàn tất, dựa trên tiến trình Đạo Ngân và cảnh giới lưu phái.
                    </p>
                  </div>
                </div>
              ) : (
                // STANDARD LAND ACTION PANEL
                <div>
                  <h2 className="text-sm font-bold text-slate-100 border-b border-slate-800/80 pb-1.5 mb-2.5 flex items-center gap-1.5">
                    <Plus className="w-4 h-4 text-cyan-400" />
                    Hành Động Ô Đất
                  </h2>

                {selectedCell ? (
                  <div className="space-y-3">
                    <div className="bg-slate-950/60 px-3 py-1.5 rounded-lg border border-slate-850 flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-medium">Tọa độ đang chọn:</span>
                      <span className="font-bold text-amber-300">X: {selectedCell.x}, Y: {selectedCell.y}</span>
                    </div>

                    {selectedNode ? (
                      // Node Interaction details
                      <div className="space-y-4">
                        <div className="p-4 bg-slate-950/50 rounded-xl border border-slate-800 space-y-3">
                          <div className="flex justify-between items-center">
                            <h3 className="font-bold text-slate-200">{selectedNode.name}</h3>
                            <span className="text-xs px-2 py-0.5 bg-slate-800 text-slate-400 rounded">Lv. {selectedNode.level}</span>
                          </div>

                          <div className="flex items-center gap-2 text-xs text-slate-400">
                            <span>Đại đạo: </span>
                            <span className="text-slate-300 font-medium">{translatePath(selectedNode.path)}</span>
                            <span className="text-slate-500">|</span>
                            <span>Loại: </span>
                            <span className="text-slate-300 font-medium">{selectedNode.node_category === "DEFENSE" ? "Công trình phòng thủ" : selectedNode.node_type}</span>
                          </div>

                          <div className="flex justify-between text-xs text-slate-400">
                            <span>{selectedNode.cells?.length || 1} ô · Độ bền: {selectedNode.hp}/{selectedNode.max_hp}</span>
                            {selectedNode.is_destroyed && <span className="text-rose-500 font-bold">Bị phá hủy</span>}
                          </div>

                          {/* Defense Structure Details */}
                          {!selectedNode.is_destroyed && selectedNode.node_category === "DEFENSE" && (() => {
                            return (
                              <details className="rounded-lg border border-slate-800 bg-slate-900/40">
                                <summary className="cursor-pointer list-none px-3 py-2 text-[10px] font-bold text-slate-300">Thông tin công trình phòng thủ</summary>
                                <div className="px-3 pb-3 text-[10px] space-y-1 text-slate-400">
                                {selectedNode.blocks_movement && (
                                  <div>• <span className="text-amber-400 font-medium">Tường Thành</span>: Chặn kẻ thù di chuyển qua ô này</div>
                                )}
                                {selectedNode.defense_power > 0 && (
                                  <div>• <span className="text-cyan-400 font-medium">Tháp Canh</span>: Gây {selectedNode.defense_power} sát thương/kẻ thù trong phạm vi {selectedNode.attack_range} ô</div>
                                )}
                                {selectedNode.hp_bonus > 0 && (
                                  <div>• <span className="text-emerald-400 font-medium">Tượng Hộ Mệnh</span>: Tăng +{selectedNode.hp_bonus} HP cho công trình trong phạm vi {selectedNode.attack_range} ô</div>
                                )}
                                {selectedNode.damage_reduction > 0 && selectedNode.attack_range === 0 && (
                                  <div>• <span className="text-blue-400 font-medium">Doanh Trại</span>: Giảm {selectedNode.damage_reduction}% sát thương cho TẤT CẢ công trình</div>
                                )}
                                {selectedNode.damage_reduction > 0 && selectedNode.attack_range > 0 && (
                                  <div>• <span className="text-purple-400 font-medium">Trường Lực</span>: Giảm {selectedNode.damage_reduction}% sát thương cho công trình trong phạm vi {selectedNode.attack_range} ô</div>
                                )}
                                {selectedNode.required_gu_id && (
                                  <div>• Cổ trùng đã hy sinh: <span className="text-rose-400 font-medium">{selectedNode.required_gu_id}</span> (rank {selectedNode.required_gu_rank}+)</div>
                                )}
                                </div>
                              </details>
                            );
                          })()}

                          {/* Repair Node Section */}
                          {!selectedNode.is_destroyed && selectedNode.hp < selectedNode.max_hp && (() => {
                            const repairCost = Math.ceil((selectedNode.max_hp - selectedNode.hp) / 50);
                            const canRepair = player.immortal_stones >= repairCost;
                            return (
                              <div className="pt-2 border-t border-slate-800">
                                <button
                                  onClick={() => handleRepair(selectedNode.id)}
                                  disabled={actionLoading || !canRepair}
                                  className="w-full py-2 bg-gradient-to-r from-cyan-600 to-blue-600 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 text-white font-bold text-xs rounded-lg transition"
                                >
                                  {actionLoading ? "Đang sửa..." : `Sửa chữa độ bền (${repairCost} Tiên Nguyên Thạch)`}
                                </button>
                              </div>
                            );
                          })()}

                          {/* Upgrade Node Section */}
                          {!selectedNode.is_destroyed && (() => {
                            const MAX_LEVEL = 5;
                            const isMaxLevel = selectedNode.level >= MAX_LEVEL;
                            const template = (() => {
                              const costs: Record<string, number> = {
                                FARMING_ZONE: 10, BREEDING_ZONE: 24, MINING_ZONE: 20,
                                WALL: 16, WATCHTOWER: 24, GUARDIAN_STATUE: 30, BARRACKS: 40, FORCE_FIELD: 50,
                              };
                              return costs[selectedNode.node_type] || 10;
                            })();
                            const upgradeCost = Math.max(5, Math.floor(template * selectedNode.level * 1.5));
                            const canUpgrade = player.immortal_stones >= upgradeCost;

                            return (
                              <div className="pt-2 border-t border-slate-800">
                                {isMaxLevel ? (
                                  <div className="text-center text-xs text-emerald-400 font-semibold py-2">
                                    ⭐ Đã đạt cấp tối đa (Lv.{MAX_LEVEL})
                                  </div>
                                ) : (
                                  <div className="space-y-1">
                                    <div className="text-[10px] text-slate-400 flex justify-between">
                                      <span>Nâng cấp lên Lv.{selectedNode.level + 1}:</span>
                                      <span className={canUpgrade ? "text-amber-400" : "text-rose-400"}>
                                        {upgradeCost} Tiên Nguyên Thạch
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-slate-500">
                                      {selectedNode.node_category === "RESOURCE"
                                        ? `+50% sản lượng, +500 HP`
                                        : `+25% hiệu ứng phòng thủ, +500 HP`}
                                    </div>
                                    <button
                                      onClick={() => handleUpgrade(selectedNode.id)}
                                      disabled={actionLoading || !canUpgrade}
                                      className="w-full py-2 bg-gradient-to-r from-amber-600 to-yellow-600 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 text-white font-bold text-xs rounded-lg transition"
                                    >
                                      {actionLoading ? "Đang nâng cấp..." : `Nâng Cấp (Lv.${selectedNode.level} → ${selectedNode.level + 1})`}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* Action Buttons: Uninstall and Bulldoze */}
                          <div className="pt-2 border-t border-slate-800 space-y-2">
                            {!selectedNode.is_destroyed && (
                              <button
                                onClick={handleUninstall}
                                disabled={actionLoading}
                                className="w-full py-1.5 bg-slate-805 hover:bg-slate-800 text-slate-300 font-semibold text-xs rounded-lg border border-slate-700 transition"
                                title="Tháo dỡ mỏ tài nguyên về dạng mô hình vật phẩm cất vào túi đồ"
                              >
                                {actionLoading ? "Đang xử lý..." : "Tháo Dỡ (Thu hồi mỏ)"}
                              </button>
                            )}
                            <button
                              onClick={handleDelete}
                              disabled={actionLoading}
                              className="w-full py-1.5 bg-rose-950/40 hover:bg-rose-900/40 text-rose-300 border border-rose-800/50 font-semibold text-xs rounded-lg transition"
                              title="Xóa vĩnh viễn mỏ tài nguyên (không hoàn trả)"
                            >
                              {actionLoading ? "Đang xử lý..." : selectedNode.is_destroyed ? "Dọn phế tích (San phẳng)" : "San Phẳng (Xóa vĩnh viễn)"}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (() => {
                      // Build Node menu
                      const isAtLimit = occupiedCells >= 400;

                      const qtyWall = player.materials_inventory?.["node_wall"] || 0;
                      const qtyWatchtower = player.materials_inventory?.["node_watchtower"] || 0;
                      const qtyGuardianStatue = player.materials_inventory?.["node_guardian_statue"] || 0;
                      const qtyBarracks = player.materials_inventory?.["node_barracks"] || 0;
                      const qtyForceField = player.materials_inventory?.["node_force_field"] || 0;

                      type NodeOption = {
                        id: string;
                        name: string;
                        desc: string;
                        cost: number;
                        qty: number;
                        zone: string;
                      };

                      const categoryData: Record<"khu_trong" | "khu_nuoi" | "khu_khai_thac" | "defense", NodeOption[]> = {
                        khu_trong: [],
                        khu_nuoi: [],
                        khu_khai_thac: [],
                        defense: [
                          { id: "WALL", name: "🧱 Tường Thành", desc: "Chặn kẻ thù di chuyển. HP: 3000. Chi phí: 16 Tiên Nguyên Thạch + 2 Cổ trùng (Thú Bì, Thạch Bì).", cost: 16, qty: qtyWall, zone: "defense" },
                          { id: "WATCHTOWER", name: "🗼 Tháp Canh", desc: "Bắn kẻ thù phạm vi 3 ô. HP: 2000. Chi phí: 24 Tiên Nguyên Thạch + 2 Cổ trùng (Thiết Bì, Bán Thạch).", cost: 24, qty: qtyWatchtower, zone: "defense" },
                          { id: "GUARDIAN_STATUE", name: "🗿 Tượng Hộ Mệnh", desc: "Tăng 500 HP node lân cận (phạm vi 2 ô). HP: 2500. Chi phí: 30 Tiên Nguyên Thạch + 2 Cổ trùng (Bạch Ngọc, Nguyệt Nghê).", cost: 30, qty: qtyGuardianStatue, zone: "defense" },
                          { id: "BARRACKS", name: "⚔️ Doanh Trại", desc: "Giảm 15% sát thương toàn bộ Tiên Khiếu. HP: 4000. Chi phí: 40 Tiên Nguyên Thạch + 2 Cổ trùng (Kim Chung, Tượng Nha).", cost: 40, qty: qtyBarracks, zone: "defense" },
                          { id: "FORCE_FIELD", name: "🔮 Trường Lực", desc: "Giảm 30% sát thương phạm vi 2 ô. HP: 1500. Chi phí: 50 Tiên Nguyên Thạch + 2 Cổ trùng (Chí Tôn, Kim Chung).", cost: 50, qty: qtyForceField, zone: "defense" },
                        ],
                      };

                      return (
                        <div className="space-y-2.5">
                          <div className="bg-slate-950/60 px-3 py-1.5 rounded-lg border border-slate-850 flex justify-between items-center text-xs">
                            <span className="text-slate-400 font-medium">Diện tích đã sử dụng:</span>
                            <span className={`${isAtLimit ? 'text-rose-400' : 'text-amber-400'} font-bold`}>
                              {occupiedCells} / 400 ô
                            </span>
                          </div>

                          {isAtLimit && (
                            <div className="p-2 bg-rose-500/10 border border-rose-500/20 rounded-lg text-center text-xs text-rose-300">
                              Toàn bộ diện tích Tiên Khiếu đã được sử dụng.
                            </div>
                          )}

                          {/* Production zones moved to the Điểm Tài Nguyên tab; the
                              grid now only hosts DEFENSE structures. */}
                          <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-[10px]">
                            <span className="font-bold text-amber-400">🛡️ Công Trình Phòng Thủ</span>
                            <button
                              type="button"
                              onClick={() => setActiveTab("points")}
                              className="text-cyan-300 underline"
                            >
                              Điểm tài nguyên →
                            </button>
                          </div>

                          <div className="space-y-3 pt-1">
                            {
                              categoryData[buildCategory]?.map((option) => {
                                const nodeItemID = "node_" + option.id.toLowerCase();
                                const hasModel = option.qty > 0;
                                const canBuild = hasModel || player.immortal_stones >= option.cost;

                                return (
                                  <div key={option.id} className="flex items-center justify-between p-3 bg-slate-950/60 hover:bg-slate-950 border border-slate-850 hover:border-slate-800 rounded-xl transition gap-2">
                                    <div className="flex-grow min-w-0">
                                      <div className="text-xs font-bold text-slate-200 truncate">{option.name}</div>
                                      <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">{option.desc}</div>
                                      {hasModel && (
                                        <div className="text-[9px] text-emerald-400 font-semibold mt-0.5">Sẵn có mô hình ({option.qty}x) | Miễn phí đặt</div>
                                      )}
                                    </div>
                                    <button
                                      onClick={() => {
                                        if (["FARMING_ZONE", "BREEDING_ZONE", "MINING_ZONE"].includes(option.id)) {
                                          setPendingBuildZone(option.id);
                                          const selectedKey = selectedCell ? `${selectedCell.x},${selectedCell.y}` : "";
                                          const startCell = selectedCell && !nodeMap.has(selectedKey) ? selectedCell : null;
                                          setBuildCells(startCell ? [startCell] : []);
                                          setSelectedNode(null);
                                          if (!startCell) setSelectedCell(null);
                                        } else {
                                          handleBuildNode(option.id);
                                        }
                                      }}
                                      disabled={actionLoading || isAtLimit || !canBuild}
                                      className="px-3 py-1.5 bg-gradient-to-r from-amber-500 to-yellow-600 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 hover:brightness-110 text-slate-950 font-bold text-[10px] rounded-lg transition whitespace-nowrap shrink-0"
                                    >
                                      {hasModel ? "Đặt" : "Xây"}
                                    </button>
                                  </div>
                                );
                              })
                            }
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-500 text-center">
                    <Plus className="w-12 h-12 text-slate-700 mb-2" />
                    <p className="text-sm">Click vào một ô trên bản đồ để xây công trình phòng thủ, hoặc mở tab Điểm Tài Nguyên để thu hoạch.</p>
                  </div>
                )}
              </div>
              )}

              {!activeTribulation && selectedCell && (
                <button
                  onClick={() => { setSelectedCell(null); setSelectedNode(null); }}
                  className="mt-6 w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-sm transition"
                >
                  Đóng
                </button>
              )}
              </> : (
                <div className="flex h-full flex-col justify-center gap-3 text-center">
                  <MapIcon className="mx-auto h-10 w-10 text-emerald-400" />
                  <h2 className="text-lg font-bold text-emerald-200">Tiên Khiếu công cộng</h2>
                  <p className="text-sm leading-6 text-slate-300">
                    {aperture?.public_state === "RUIN"
                      ? `Tàn tích đang mở để thăm dò, giao tranh và thu hoạch lượng tồn kho đến ${aperture.public_ruin_expires_at ? new Date(aperture.public_ruin_expires_at).toLocaleString() : "khi bị dọn khỏi thế giới"}.`
                      : "Khám phá địa hình, giao tranh với người chơi khác và thu hoạch stock mỏ chung."}
                    {aperture?.public_state === "RUIN"
                      ? " Mỏ và tài nguyên không còn sản xuất."
                      : " Tai kiếp tự nhiên có thể làm suy giảm vách Tiên Khiếu."}
                  </p>
                  {aperture && (
                    <div className="mx-auto w-full max-w-sm space-y-1 text-left">
                      <div className="flex justify-between text-xs text-slate-300">
                        <span>Độ bền vách</span>
                        <span>{Math.max(0, aperture.aperture_hp).toLocaleString()} / {aperture.max_aperture_hp.toLocaleString()}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-700">
                        <div
                          className={`h-full rounded-full ${aperture.public_state === "RUIN" ? "bg-red-500" : "bg-emerald-400"}`}
                          style={{ width: `${Math.max(0, Math.min(100, (aperture.aperture_hp / Math.max(1, aperture.max_aperture_hp)) * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}
                  {publicAperture && landSpirit && (
                    <div className="mx-auto max-w-md rounded-xl border border-indigo-500/30 bg-indigo-950/30 p-3 text-left text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-indigo-200">{landSpirit.spirit_name}</span>
                        <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${landSpirit.is_claimed ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-200"}`}>
                          {landSpirit.is_claimed ? (landSpirit.claimed_by === player?.id ? "Đã nhận chủ (Bạn)" : "Đã có chủ") : "Chưa nhận chủ"}
                        </span>
                      </div>
                      <p className="text-slate-300">{landSpirit.obsession_desc}</p>
                      {!landSpirit.is_claimed && (
                        <button
                          onClick={() => void fulfillLandSpirit(aperture?.id || "")}
                          disabled={Boolean(actionLoading)}
                          className="w-full rounded-lg border border-indigo-400/40 bg-indigo-500/20 px-3 py-1.5 font-semibold text-indigo-100 transition hover:bg-indigo-500/30 disabled:opacity-50"
                        >
                          Hoàn thành chấp niệm · Thu phục Địa Linh
                        </button>
                      )}
                      {landSpirit.is_claimed && landSpirit.claimed_by === player?.id && (
                        <div className="flex gap-2 pt-1">
                          <button
                            onClick={() => setActiveTab("points")}
                            className="flex-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                          >
                            Quản lý & Khai thác
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {publicAperture && (
                    apertureAbsorption?.in_progress ? (
                      <p className="text-xs text-amber-200">
                        {apertureAbsorption.is_mine ? "Nghi thức của đạo hữu" : "Có người đang hấp thụ Tiên Khiếu này"}
                        {apertureAbsorption.finishes_at ? ` · dự kiến ${new Date(apertureAbsorption.finishes_at).toLocaleString()}` : ""}
                      </p>
                    ) : (
                      <button
                        onClick={() => void startApertureAbsorption(aperture?.id || "").then((started) => {
                          if (started && aperture?.id) void fetchApertureAbsorptionStatus(aperture.id);
                        })}
                        disabled={Boolean(actionLoading)}
                        className="mx-auto rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
                      >
                        {landSpirit?.is_claimed && landSpirit.claimed_by === player?.id ? "Sát nhập Tiên Khiếu (-50% chi phí & thời gian)" : "Bắt đầu hấp thụ"}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

        {/* TAB 3: RESOURCE POINTS (canon blessed-land mines) */}
        {activeTab === "points" && <AperturePointsPanel />}

        {/* TAB 4: DAO MARKS & DAO COMBAT PROFILE */}
        {activeTab === "dao" && (
          <div className="space-y-6">
            {/* Header & Controls Panel */}
            <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
                    <Layers className="w-5 h-5 text-amber-400" />
                    Bảng Đạo Ngân & Uy Lực Tiên Khiếu
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Cơ chế tính toán toàn diện theo hệ thống Đạo Ngân, Xung Đột Lưu Phái, Cảnh Giới Chân Ý và Màng Kháng Bản Nguyên.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowDaoGuide(!showDaoGuide)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 border border-amber-500/30 rounded-lg text-xs font-semibold transition"
                  >
                    <BookOpen className="w-4 h-4" />
                    {showDaoGuide ? "Ẩn Cơ Chế" : "Cơ Chế Đạo Ngân"}
                  </button>
                  <button
                    onClick={() => {
                      fetchDaoMarks(true);
                      fetchDaoNgan(true);
                    }}
                    disabled={actionLoading || isReloading}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs transition"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isReloading ? "animate-spin" : ""}`} />
                    Làm Mới
                  </button>
                </div>
              </div>

              {/* Explainer Box if showDaoGuide is open */}
              {showDaoGuide && (
                <div className="p-4 bg-slate-950/80 border border-amber-500/20 rounded-xl space-y-3 text-xs text-slate-300">
                  <div className="font-bold text-amber-300 flex items-center gap-2 text-sm">
                    <Info className="w-4 h-4 text-amber-400" />
                    Quy Tắc Vận Hành Đạo Ngân (Dao Combat Mechanics)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                    <div className="p-3 bg-slate-900/80 border border-slate-800 rounded-lg space-y-1">
                      <div className="font-bold text-slate-100 flex items-center gap-1.5">
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                        1. Tăng Phúc Uy Lực
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        Mỗi <strong className="text-amber-400">100 Đạo Ngân</strong> tăng +100% (+1.0x) sát thương và phòng thủ tương ứng khi thi triển cổ chiêu cùng hệ.
                      </p>
                    </div>

                    <div className="p-3 bg-slate-900/80 border border-slate-800 rounded-lg space-y-1">
                      <div className="font-bold text-slate-100 flex items-center gap-1.5">
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
                        2. Xung Đột & Ngưỡng An Toàn
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        Ngưỡng an toàn ngoại hệ là <strong className="text-cyan-400">{daoNgan?.grace_threshold ? daoNgan.grace_threshold.toLocaleString() : "1.000"} Đạo Ngân</strong>. Vượt qua ngưỡng này sẽ gây xung đột nội thể làm suy giảm bội số công kích.
                      </p>
                      <p className="text-slate-400 leading-relaxed">
                        Khi <strong className="text-amber-300">tổng Đạo Ngân ≤ {(daoNgan?.conflict_floor ?? 10000).toLocaleString()}</strong>, tiên khiếu được xem là <strong className="text-emerald-400">miễn toàn bộ xung đột</strong> (không suy giảm sát thương, không tán loạn, không phản phệ, không kháng đạo tự nhiên và không kích hoạt Kiếp Nạn Hỗn Loạn).
                      </p>
                    </div>

                    <div className="p-3 bg-slate-900/80 border border-slate-800 rounded-lg space-y-1">
                      <div className="font-bold text-slate-100 flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-purple-400" />
                        3. Cảnh Giới Chân Ý
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        Cảnh giới lưu phái (Đại Sư, Tông Sư, Đại Tông Sư) giúp <strong className="text-purple-300">điều hòa xung đột</strong> (+10%~50%) và <strong className="text-purple-300">nhân bội hiệu suất</strong> (1.05x ~ 1.30x).
                      </p>
                    </div>

                    <div className="p-3 bg-slate-900/80 border border-slate-800 rounded-lg space-y-1">
                      <div className="font-bold text-slate-100 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
                        4. Màng Kháng Tự Nhiên
                      </div>
                      <p className="text-slate-400 leading-relaxed">
                        Đạo Ngân hình thành lớp màng bảo hộ tự nhiên, giúp <strong className="text-blue-300">giảm trực tiếp sát thương</strong> nhận vào khi bị kẻ địch tấn công bằng chiêu thức cùng hệ.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* 3 Top Summary KPI Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Total Marks & Power */}
                <div className="p-4 bg-gradient-to-br from-amber-950/40 to-slate-950/80 border border-amber-500/30 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Tổng Đạo Ngân Tích Lũy</span>
                    <Layers className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-black text-amber-400">
                      <Num value={daoNgan?.total_marks ?? daoMarks.reduce((acc, m) => acc + m.amount, 0)} />
                    </span>
                    <span className="text-xs text-slate-400">Đạo Ngân</span>
                  </div>
                  <div className="pt-1 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                    <span>Điểm Uy Lực Tổng:</span>
                    <span className="font-bold text-amber-300">
                      <Num value={daoNgan?.total_dao_ngan ?? 0} />
                    </span>
                  </div>
                </div>

                {/* Dominant Path */}
                <div className="p-4 bg-gradient-to-br from-purple-950/40 to-slate-950/80 border border-purple-500/30 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Lưu Phái Chủ Tu</span>
                    <Star className="w-4 h-4 text-yellow-400 fill-yellow-400" />
                  </div>
                  <div className="flex items-center gap-2">
                    {daoNgan?.dominant_path ? (
                      <>
                        <span className="text-xl font-black text-purple-200">
                          {translatePath(daoNgan.dominant_path)}
                        </span>
                        <span className="text-xs text-purple-400/80 font-mono">
                          ({daoNgan.dominant_path})
                        </span>
                      </>
                    ) : (
                      <span className="text-sm font-semibold text-slate-500">Chưa xác định</span>
                    )}
                  </div>
                  <div className="pt-1 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                    <span>Tỷ trọng Đạo Ngân chủ đạo:</span>
                    <span className="font-bold text-purple-300">
                      {daoNgan?.paths?.find(p => p.path === daoNgan?.dominant_path)?.purity_pct.toFixed(1) ?? "0"}%
                    </span>
                  </div>
                  <div className={`rounded-lg px-2.5 py-2 text-[11px] font-semibold border ${purityTier === "safe" ? "bg-blue-950/40 border-blue-500/40 text-blue-300" : purityTier === "warn" ? "bg-amber-950/40 border-amber-500/40 text-amber-300" : "bg-rose-950/40 border-rose-500/50 text-rose-300"}`}>
                    {purityTier === "safe" && "🔹 Đạo Ngân tập trung ở lưu phái chủ đạo. Tỷ lệ này không bảo đảm an toàn cho kỹ năng thuộc lưu phái khác; xung đột được tính riêng theo từng kỹ năng."}
                    {purityTier === "warn" && "🟡 Đạo Ngân bắt đầu phân tán. Mức xung đột và hao phí Chân Nguyên phụ thuộc lưu phái của kỹ năng được sử dụng."}
                    {purityTier === "danger" && "🔴 Đạo Ngân phân tán mạnh. Kỹ năng có thể thất bại hoặc phản phệ nếu lưu phái thi triển xung đột; xem log chiến đấu để biết lưu phái và hệ số cụ thể."}
                  </div>
                  <button
                    onClick={() => {
                      if (foreignDaoPaths.length > 0) {
                        setCleansePath(foreignDaoPaths[0].path);
                        setCleanseMarks(foreignDaoPaths[0].amount);
                        setShowCleanseModal(true);
                      } else {
                        addToast("Tiên Khiếu đã thuần khiết, không có Đạo Ngân ngoại hệ để tẩy.", "info");
                      }
                    }}
                    className="w-full mt-1 px-3 py-2 bg-purple-900/40 hover:bg-purple-800/60 text-purple-200 border border-purple-500/40 rounded-lg text-xs font-bold transition"
                  >
                    ✨ Thanh Đạo Tẩy Thể
                  </button>
                </div>

                {/* Thanh Đạo Tẩy Thể Modal */}
                {showCleanseModal && typeof document !== "undefined" && createPortal(
                  <div className="mmo-paper-theme fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                    <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Thanh Đạo Tẩy Thể" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-purple-700/50 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl">
                      <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                        <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                          <Sparkles className="w-5 h-5 text-purple-400" />
                          Thanh Đạo Tẩy Thể
                        </h3>
                        <button type="button" onClick={() => setShowCleanseModal(false)} aria-label="Đóng tẩy thể" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200">✕</button>
                      </div>

                      <div className="space-y-4 text-xs">
                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Lưu Phái Dị Chủng Cần Bóc Tách</label>
                          <select
                            value={cleanseTarget?.path ?? ""}
                            onChange={(e) => {
                              setCleansePath(e.target.value);
                              const t = foreignDaoPaths.find((p) => p.path === e.target.value);
                              setCleanseMarks(t?.amount ?? 0);
                            }}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-purple-500"
                          >
                            {foreignDaoPaths.map((p) => (
                              <option key={p.path} value={p.path}>
                                {translatePath(p.path)} — {p.amount.toLocaleString()} Đạo Ngân
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex justify-between">
                            <label className="text-slate-300 font-bold">Số Đạo Ngân Bóc Tách</label>
                            <span className="font-mono text-purple-300">{cleanseEffective.toLocaleString()} / {cleanseAvailable.toLocaleString()}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={cleanseAvailable}
                            step={100}
                            value={cleanseEffective}
                            onChange={(e) => setCleanseMarks(Number(e.target.value))}
                            className="w-full accent-purple-500"
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2">
                            <div className="text-[10px] text-slate-500 uppercase">Chi Phí</div>
                            <div className="font-bold text-amber-300">{formatNumber(cleanseStoneCost, 0)} TNT</div>
                          </div>
                          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2">
                            <div className="text-[10px] text-slate-500 uppercase">Đạo Tài Thu Hồi</div>
                            <div className="font-bold text-emerald-300">{formatNumber(cleanseRefundQty, 0)} món</div>
                            <div className="text-[10px] text-emerald-500/80">+{formatNumber(cleanseRefundMarks, 0)} Đạo Ngân</div>
                          </div>
                          <div className="bg-slate-950/60 border border-slate-800 rounded-lg p-2">
                            <div className="text-[10px] text-slate-500 uppercase">Độ Thuần Khiết</div>
                            <div className="font-bold text-purple-300">
                              {dominantPurity.toFixed(1)}% → {purityAfter.toFixed(1)}%
                            </div>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          Tiêu hao <b>1 Tiên Nguyên Thạch / 100 Đạo Ngân tạp</b>. Hoàn trả 30% giá trị dưới dạng <b>Đạo Tài</b> của lưu phái tương ứng ({cleanseRefundQty.toLocaleString()} món
                          {cleanseTarget ? ` ${translatePath(cleanseTarget.path)}` : ""}, mỗi món bổ sung 1.000 Đạo Ngân khi sử dụng).
                          Bế quan hồi phục 1 giờ giữa mỗi lần đại tẩy thể.
                        </p>
                      </div>

                      <div className="flex gap-3">
                        <button
                          onClick={() => setShowCleanseModal(false)}
                          className="flex-1 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-sm font-semibold transition"
                        >
                          Hủy
                        </button>
                        <button
                          disabled={!cleanseTarget || cleanseEffective <= 0 || (player?.immortal_stones ?? 0) < cleanseStoneCost}
                          onClick={async () => {
                            if (!cleanseTarget) return;
                            const ok = await cleanseDaoMarks(cleanseTarget.path, cleanseEffective);
                            if (ok) setShowCleanseModal(false);
                          }}
                          className="flex-1 px-4 py-2.5 bg-purple-700 hover:bg-purple-600 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-sm font-bold transition"
                        >
                          Xác Nhận Tẩy Thể
                        </button>
                      </div>
                    </div>
                  </div>,
                  document.body
                )}

                {/* Dao Body & Grace Threshold */}
                <div className="p-4 bg-gradient-to-br from-cyan-950/40 to-slate-950/80 border border-cyan-500/30 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Đặc Tính Đạo Thể</span>
                    <Sparkles className="w-4 h-4 text-cyan-400" />
                  </div>
                  <div className="text-sm font-bold">
                    {daoNgan?.has_non_conflicting_dao ? (
                      <span className="text-cyan-300 flex items-center gap-1.5">
                        ✨ Tiên Thể Chí Tôn — miễn xung đột 100%
                      </span>
                    ) : (
                      <span className="text-slate-300">
                        Giảm xung đột từ Cổ: {(daoNgan?.dao_conflict_reduction_pct ?? 0).toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <div className="pt-1 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                    <span>Ngưỡng An Toàn Ngoại Hệ:</span>
                    <span className={`font-bold ${daoNgan?.below_conflict_floor ? "text-emerald-400" : "text-cyan-300"}`}>
                      {daoNgan?.below_conflict_floor
                        ? `Miễn xung đột (tổng ≤ ${(daoNgan?.conflict_floor ?? 10000).toLocaleString()})`
                        : `${daoNgan?.grace_threshold ? daoNgan.grace_threshold.toLocaleString() : "1.000"} Đạo`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Group Filter & Search */}
              <div className="space-y-3 pt-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full scrollbar-thin">
                    {DAO_GROUPS.map((grp) => {
                      const count = grp.id === "ALL"
                        ? (daoNgan?.paths?.length ?? daoMarks.length)
                        : (daoNgan?.paths ?? []).filter(p => (PATH_TO_DAO_GROUP[p.path.toLowerCase()] || "ELEMENTAL") === grp.id).length;

                      
                      const isSelected = daoGroupFilter === grp.id;
                      return (
                        <button
                          key={grp.id}
                          onClick={() => setDaoGroupFilter(grp.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition flex items-center gap-1.5 border ${
                            isSelected
                              ? `${grp.color} border-current shadow-lg shadow-black/40`
                              : "bg-slate-950/50 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-200"
                          }`}
                        >
                          <span>{grp.icon}</span>
                          <span>{grp.name}</span>
                          {count > 0 && (
                            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                              isSelected ? "bg-white/20 text-white" : "bg-slate-800 text-slate-400"
                            }`}>
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative shrink-0 w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                    <input
                      type="text"
                      placeholder="Tìm lưu phái..."
                      value={daoSearch}
                      onChange={(e) => setDaoSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 bg-slate-950/70 border border-slate-800 focus:border-amber-500/50 rounded-lg text-xs text-slate-200 placeholder:text-slate-600 outline-none transition"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* List of Path Cards */}
            {(() => {
              const pathsList = daoNgan?.paths && daoNgan.paths.length > 0
                ? daoNgan.paths
                : daoMarks.map(m => ({
                    path: m.path,
                    amount: m.amount,
                    multiplier: 1.0 + m.amount / 100.0,
                    base_multiplier: 1.0 + m.amount / 100.0,
                    power: m.amount * (1.0 + m.amount / 100.0),
                    attainment_level: 0,
                    attainment_name: "Phổ Thông",
                    realm_control_pct: 0,
                    realm_efficiency: 1.0,
                    internal_conflict_penalty_pct: 0,
                    natural_resistance_pct: 0,
                    purity_pct: daoMarks.length > 0 ? (m.amount / daoMarks.reduce((a, b) => a + b.amount, 0)) * 100 : 100,
                  }));

              const filteredPaths = pathsList.filter(p => {
                const group = PATH_TO_DAO_GROUP[p.path.toLowerCase()] || "ELEMENTAL";
                if (daoGroupFilter !== "ALL" && group !== daoGroupFilter) return false;
                if (daoSearch.trim()) {
                  const query = daoSearch.toLowerCase();
                  const vnName = translatePath(p.path).toLowerCase();
                  const enName = p.path.toLowerCase();
                  if (!vnName.includes(query) && !enName.includes(query)) return false;
                }
                return true;
              });

              if (filteredPaths.length === 0) {
                return (
                  <div className="p-12 text-center text-slate-500 border border-slate-800/60 rounded-2xl bg-slate-900/30">
                    <Layers className="w-10 h-10 mx-auto text-slate-600 mb-3 opacity-50" />
                    <p className="text-sm font-medium text-slate-400">Không tìm thấy Đạo Ngân phù hợp bộ lọc.</p>
                    <p className="text-xs text-slate-600 mt-1">Hãy thử đổi nhóm Đạo hoặc phòng thủ vượt qua kiếp nạn để nhận thêm Đạo Ngân!</p>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {filteredPaths.map((detail) => {
                    const isDominant = (daoNgan?.dominant_path || "").toLowerCase() === detail.path.toLowerCase();
                    const groupKey = PATH_TO_DAO_GROUP[detail.path.toLowerCase()] || "ELEMENTAL";
                    const groupDef = DAO_GROUPS.find(g => g.id === groupKey) || DAO_GROUPS[1];
                    const attainmentBadge = getAttainmentBadge(detail.attainment_name, detail.attainment_level);
                    const pathIconColor = getPathIconAndColor(detail.path, undefined);

                    return (
                      <div
                        key={detail.path}
                        className={`p-5 bg-slate-950/70 border rounded-2xl transition hover:border-slate-700 space-y-4 relative overflow-hidden ${
                          isDominant
                            ? "border-amber-500/40 shadow-lg shadow-amber-500/5 ring-1 ring-amber-500/20"
                            : "border-slate-800/80"
                        }`}
                      >
                        {/* Background subtle accent */}
                        <div className="absolute -top-12 -right-12 w-32 h-32 bg-amber-500/5 rounded-full blur-2xl pointer-events-none" />

                        {/* Card Header */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl border ${pathIconColor.color}`}>
                              {pathIconColor.icon}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-extrabold text-base text-slate-100">
                                  {translatePath(detail.path)}
                                </span>
                                {isDominant && (
                                  <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-gradient-to-r from-amber-500/30 to-yellow-500/30 text-amber-300 border border-amber-400/40 flex items-center gap-1 shadow-sm">
                                    <Star className="w-3 h-3 fill-amber-300 text-amber-300" />
                                    CHỦ TU
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-[11px] text-slate-500 font-mono uppercase">{detail.path} Path</span>
                                <span className="text-slate-700">•</span>
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${groupDef.badgeBg}`}>
                                  {groupDef.icon} {groupDef.name}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className={`inline-block px-2.5 py-1 rounded-lg text-xs font-bold border ${attainmentBadge.bg} ${attainmentBadge.textCol} ${attainmentBadge.border}`}>
                              {attainmentBadge.text}
                            </span>
                          </div>
                        </div>

                        {/* Marks & Purity Progress */}
                        <div className="space-y-1.5 p-3 bg-slate-900/60 rounded-xl border border-slate-850">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-400">Tích lũy Đạo Ngân:</span>
                            <span className="font-bold text-amber-400">
                              <Num value={detail.amount} /> Đạo Ngân
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>Tỷ lệ tinh thuần:</span>
                            <span className="text-purple-300 font-medium">{detail.purity_pct.toFixed(1)}%</span>
                          </div>
                          <div className="w-full bg-slate-950 rounded-full h-1.5 overflow-hidden border border-slate-800">
                            <div
                              className="bg-gradient-to-r from-amber-500 to-purple-500 h-full rounded-full transition-[width] duration-500"
                              style={{ width: `${Math.min(100, Math.max(0, detail.purity_pct))}%` }}
                            />
                          </div>
                        </div>

                        {/* Combat Modifiers Grid (4 Tiles) */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                          {/* Multiplier */}
                          <div className="p-2.5 bg-slate-900/40 border border-slate-800/80 rounded-xl space-y-1">
                            <div className="text-[10px] text-slate-500 font-medium">Khuếch Đại Thực Chiến</div>
                            <div className="text-sm font-black text-emerald-400 flex items-center gap-0.5">
                              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                              x{detail.multiplier >= 10000 ? formatNumber(detail.multiplier) : detail.multiplier.toFixed(2)}
                            </div>
                            <div className="text-[9px] text-slate-500" title={`Gốc: x${(detail.base_multiplier || (1 + detail.amount / 100)).toFixed(1)}`}>
                              Gốc: x{formatNumber(detail.base_multiplier || (1 + detail.amount / 100))}
                            </div>
                          </div>

                          {/* Attainment Efficiency */}
                          <div className="p-2.5 bg-slate-900/40 border border-slate-800/80 rounded-xl space-y-1">
                            <div className="text-[10px] text-slate-500 font-medium">Hiệu Suất Chân Ý</div>
                            <div className="text-sm font-black text-purple-300">
                              x{(detail.realm_efficiency || 1.0).toFixed(2)}
                            </div>
                            <div className="text-[9px] text-slate-500">
                              Điều hòa: +{(detail.realm_control_pct || 0).toFixed(0)}%
                            </div>
                          </div>

                          {/* Conflict Penalty */}
                          <div className="p-2.5 bg-slate-900/40 border border-slate-800/80 rounded-xl space-y-1">
                            <div className="text-[10px] text-slate-500 font-medium">Phạt Xung Đột</div>
                            <div className={`text-sm font-black ${detail.internal_conflict_penalty_pct > 0 ? "text-rose-400" : "text-emerald-400"}`}>
                              {detail.internal_conflict_penalty_pct > 0 ? `-${detail.internal_conflict_penalty_pct.toFixed(1)}%` : "0%"}
                            </div>
                            <div className="text-[9px] text-slate-600">
                              {detail.internal_conflict_penalty_pct > 0 ? "Suy giảm do ngoại hệ" : "Hoàn toàn an toàn"}
                            </div>
                          </div>

                          {/* Natural Resistance */}
                          <div className="p-2.5 bg-slate-900/40 border border-slate-800/80 rounded-xl space-y-1">
                            <div className="text-[10px] text-slate-500 font-medium">Kháng Tự Nhiên</div>
                            <div className="text-sm font-black text-cyan-400">
                              +{(detail.natural_resistance_pct || 0).toFixed(1)}%
                            </div>
                            <div className="text-[9px] text-slate-600">Giảm sát thương nhận</div>
                          </div>
                        </div>

                        {/* Power Contribution Footer */}
                        <div className="pt-2 border-t border-slate-850 flex items-center justify-between text-xs text-slate-400">
                          <span>Uy lực đóng góp:</span>
                          <span className="font-bold text-amber-400">
                            <Num value={detail.power} /> Điểm
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )}


        {/* TAB 5: VARIANT HUMANS — Dinh Nhan Tien Khieu */}
        {activeTab === "variant_humans" && (
          <div className="space-y-6">
            {/* Sub-tab Navigation */}
            <GameTabs
              items={[
                { id: "overview", label: "Tổng Quan", icon: <Users className="w-4 h-4 shrink-0" /> },
                { id: "settlements", label: "Thành Trì", icon: <MapIcon className="w-4 h-4 shrink-0" /> },
                { id: "npcs", label: "Cổ Sư", icon: <Sparkles className="w-4 h-4 shrink-0" /> },
                { id: "refine", label: "Luyện Cổ Tự Động", icon: <Flame className="w-4 h-4 shrink-0" /> },
              ]}
              activeId={variantSubTab}
              onChange={(id) => setVariantSubTab(id as ApiResponseData)}
              variant="pills"
              size="sm"
              scrollable={true}
            />

            {/* SUB-TAB: OVERVIEW — Race Cards */}
            {variantSubTab === "overview" && (
              <div className="space-y-6">
                <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-6">
                  <div>
                    <h2 className="text-xl font-bold text-slate-100 border-b border-slate-800 pb-3 flex items-center gap-2">
                      <Users className="w-5 h-5 text-amber-400" />
                      Bảng Điều Khiển Bộ Tộc Dị Nhân
                    </h2>
                    <p className="text-sm text-slate-400 mt-2 leading-relaxed">
                      Nuôi dưỡng, cai quản các tộc Dị nhân định cư trong Tiên Khiếu. Thiết lập cường độ lao động để gia tăng sản xuất hoặc ổn định hạnh phúc của bộ tộc nhằm triệt tiêu nguy cơ nổi loạn.
                    </p>
                  </div>

                  {/* Active Variant Events Alert */}
                  {variantEvents.filter((ev) => !ev.resolved).length > 0 && (
                    <div className="space-y-2 mb-4">
                      {variantEvents.filter((ev) => !ev.resolved).map((ev) => (
                        <div key={ev.id} className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <div>
                            <span className="font-bold text-rose-300">[{ev.event_type}] {ev.race}: </span>
                            <span className="text-slate-200">{ev.description}</span>
                          </div>
                          <div className="flex gap-2">
                            <button onClick={() => resolveVariantEvent(ev.id, "PACIFY")} disabled={actionLoading}
                              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-[11px]">
                              An dân (300 Thạch)
                            </button>
                            <button onClick={() => resolveVariantEvent(ev.id, "SUPPRESS")} disabled={actionLoading}
                              className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px]">
                              Trấn áp (20 Tiên Nguyên)
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Variant Humans List (All 9 Races) */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {(() => {
                      const racesList: {
                        race: string;
                        name: string;
                        desc: string;
                        icon: string;
                        buffLabel: string;
                      }[] = [
                        { race: "HAIRY_MAN", name: "Mao Dân", desc: "Tinh thông Luyện Đạo, sở trường Luyện Cổ Tự Động và mỏ Luyện Đạo.", icon: "🧔", buffLabel: "Luyện Cổ & Mỏ Luyện" },
                        { race: "ROCKMAN", name: "Thạch Nhân", desc: "Chuyên khai khoáng Thổ/Kim, sức chịu đựng cao khi lao động nặng.", icon: "🗿", buffLabel: "Khoáng Thạch & Chịu Đựng" },
                        { race: "FEATHERMAN", name: "Vũ Dân", desc: "Sở trường Phong/Không Gian, giúp giảm 20% tiêu hao Thiên Địa Khí.", icon: "🦅", buffLabel: "Tiết Kiệm Thiên Địa Khí" },
                        { race: "SNOWMAN", name: "Tuyết Nhân", desc: "Sống ở vùng Băng/Tuyết, tăng tỉ lệ thu hoạch vật phẩm hiếm.", icon: "❄️", buffLabel: "Băng Tuyết & Tài Nguyên Hiếm" },
                        { race: "INKMAN", name: "Mặc Nhân", desc: "Sở trường Trí/Luật/Trận Đạo, giỏi quản trị và ổn định áp bức.", icon: "📜", buffLabel: "Quản Trị & Trận Pháp" },
                        { race: "MINIMAN", name: "Tiểu Nhân", desc: "Sinh sản rất nhanh, chuyên canh tác Mộc/Thực Đạo tạo lương thực.", icon: "🌱", buffLabel: "Canh Tác & Lương Thực" },
                        { race: "MERMAN", name: "Giao Nhân", desc: "Thủy/Huyết Đạo, sở trường nuôi trồng thủy sản và Long Ngư.", icon: "🧜", buffLabel: "Thủy Sản & Long Ngư" },
                        { race: "MUSHROOMMAN", name: "Nấm Nhân", desc: "Độc/Hắc Ám, thích nghi hoàn hảo với các điểm tài nguyên độc hại.", icon: "🍄", buffLabel: "Độc Địa & Hắc Ám" },
                        { race: "DRAGONMAN", name: "Long Nhân", desc: "Biến Hóa/Nô Đạo, tỉ lệ xuất hiện Cổ Sư & Cổ Tiên chiến đấu rất cao.", icon: "🐉", buffLabel: "Chiến Đấu & Cổ Tiên" },
                      ];

                      return racesList.map((raceInfo) => {
                        const record = variantHumans.find((v) => v.race === raceInfo.race);
                        const settlement = settlements.find((s) => s.race === raceInfo.race);
                        const population = record ? record.population : 0;
                        const happiness = record ? record.happiness : 70;
                        const oppression = record ? record.oppression : 0;
                        const laborIntensity = record ? record.labor_intensity : "NORMAL";
                        const prosperity = record ? record.prosperity : 50;
                        const guMasters = record ? record.gu_master_count : 0;
                        const guImmortals = record ? record.gu_immortal_count : 0;
                        const foodStored = record ? record.food_stored : 0;
                        const starving = Boolean(record?.starving);
                        const autoRelief = Boolean(record?.auto_essence_relief);
                        const maxPop = settlement ? settlement.population_capacity : 0;
                        const rebellionRate = record ? record.rebellion_rate : 0;
                        const showRebellionAlert = rebellionRate >= 40 || happiness < 30 || oppression > 70;

                        const laborLabels: Record<string, string> = {
                          LOW: "Nhàn Hạ (0.7x)",
                          NORMAL: "Bình Thường (1.0x)",
                          HIGH: "Lao Dịch (1.4x)",
                          EXPLOIT: "Bóc Lột (1.8x)"
                        };

                        const handleLaborChange = async (intensity: string) => {
                          let confirmText = `Đạo hữu muốn đổi cường độ lao động của tộc ${raceInfo.name} thành ${laborLabels[intensity]}?`;
                          if (intensity === "HIGH") {
                            confirmText = `⚠️ CẢNH BÁO: 'Lao Dịch' (1.4x sản lượng) sẽ tăng 25% hao sinh khí điểm tài nguyên, tăng 15% tiêu hao lương thực và giảm 2.0 Hạnh phúc mỗi chu kỳ 5 phút.`;
                          } else if (intensity === "EXPLOIT") {
                            confirmText = `💥 CẢNH BÁO NGUY HIỂM: 'Bóc Lột' (1.8x sản lượng) sẽ tăng 60% hao sinh khí mỏ, giảm 5.0 Hạnh phúc và tăng Áp bức/Nổi loạn mỗi chu kỳ 5 phút!`;
                          }

                          if (await showConfirm(confirmText)) {
                            await handleSetLabor(raceInfo.race, intensity);
                          }
                        };

                        return (
                          <div key={raceInfo.race} className="bg-slate-950/60 border border-slate-850 hover:border-slate-800 rounded-2xl p-4 flex flex-col justify-between space-y-4">
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5">
                                  <span className="text-2xl select-none">{raceInfo.icon}</span>
                                  <div>
                                    <h3 className="font-extrabold text-sm text-slate-100">{raceInfo.name}</h3>
                                    <span className="text-[10px] text-slate-500">
                                      {settlement ? `${settlement.settlement_type} (${settlement.pos_x ?? 0},${settlement.pos_y ?? 0})` : "Chưa có Thành Trì"}
                                    </span>
                                  </div>
                                </div>
                                {starving && <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[9px] font-bold">ĐÓI KÉM</span>}
                              </div>
                              <p className="text-[10px] text-slate-400 leading-relaxed min-h-[32px]">{raceInfo.desc}</p>

                              <div className="space-y-1">
                                <div className="flex justify-between text-xs">
                                  <span className="text-slate-400">Dân số:</span>
                                  <span className="font-bold text-slate-200">{formatNumber(population, 0)} / {formatNumber(maxPop, 0)}</span>
                                </div>
                                <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden border border-slate-800">
                                  <div className="h-full bg-cyan-500" style={{ width: `${maxPop > 0 ? Math.min(100, (population / maxPop) * 100) : 0}%` }} />
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-2 text-[10px]">
                                <div className="p-1.5 bg-slate-900/60 rounded-lg flex justify-between">
                                  <span className="text-slate-400">Hạnh phúc</span>
                                  <span className={`font-bold ${happiness < 30 ? "text-rose-400" : "text-emerald-400"}`}>{happiness.toFixed(0)}%</span>
                                </div>
                                <div className="p-1.5 bg-slate-900/60 rounded-lg flex justify-between">
                                  <span className="text-slate-400">Nổi loạn</span>
                                  <span className={`font-bold ${showRebellionAlert ? "text-rose-400" : "text-emerald-400"}`}>{rebellionRate.toFixed(0)}%</span>
                                </div>
                                <div className="p-1.5 bg-slate-900/60 rounded-lg flex justify-between">
                                  <span className="text-slate-400">Lương thực</span>
                                  <span className="font-bold text-amber-300">{formatNumber(Math.floor(foodStored), 0)}</span>
                                </div>
                                <div className="p-1.5 bg-slate-900/60 rounded-lg flex justify-between">
                                  <span className="text-slate-400">Sư / Tiên</span>
                                  <span className="font-bold text-purple-300">{guMasters} / {guImmortals}</span>
                                </div>
                              </div>
                            </div>

                            <div className="space-y-2.5 pt-2 border-t border-slate-850">
                              <div className="grid grid-cols-2 gap-1 text-[9px] font-bold">
                                {["LOW", "NORMAL", "HIGH", "EXPLOIT"].map((mode) => (
                                  <button key={mode} onClick={() => handleLaborChange(mode)} disabled={actionLoading || !settlement}
                                    className={`py-1 px-1 rounded transition border disabled:opacity-40 ${laborIntensity === mode ? "bg-amber-500/20 border-amber-500/40 text-amber-300" : "bg-slate-900 border-transparent text-slate-400 hover:text-slate-200"}`}>
                                    {mode === "LOW" ? "Nhàn Nhã" : mode === "NORMAL" ? "Thường" : mode === "HIGH" ? "Lao Dịch" : "Bóc Lột"}
                                  </button>
                                ))}
                              </div>
                              {settlement && (
                                <div className="flex flex-wrap gap-1.5 text-[9px]">
                                  <button onClick={() => recruitVariantHumans(raceInfo.race, 500)} disabled={actionLoading}
                                    className="flex-1 py-1 px-2 rounded bg-cyan-600/20 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-600/30 font-semibold">
                                    +500 Dân
                                  </button>
                                  <button onClick={() => feedVariantHumans(raceInfo.race, 1)} disabled={actionLoading}
                                    className="flex-1 py-1 px-2 rounded bg-emerald-600/20 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-600/30 font-semibold">
                                    Nạp Lương
                                  </button>
                                  <button onClick={() => toggleEssenceRelief(raceInfo.race, !autoRelief)} disabled={actionLoading}
                                    className={`w-full py-1 px-2 rounded border font-semibold ${autoRelief ? "bg-amber-500/20 border-amber-500/40 text-amber-200" : "bg-slate-900 border-slate-800 text-slate-400"}`}>
                                    Cứu trợ Tiên Nguyên: {autoRelief ? "BẬT" : "TẮT"}
                                  </button>
                                </div>
                              )}
                              <div className="text-[9px] text-emerald-400/90 font-semibold flex justify-between">
                                <span className="text-slate-400">{raceInfo.buffLabel}</span>
                                <span>Thịnh vượng: {prosperity.toFixed(0)}</span>
                              </div>
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB: SETTLEMENTS */}
            {variantSubTab === "settlements" && (
              <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
                      <MapIcon className="w-5 h-5 text-cyan-400" />
                      Quản Lý Thành Trì & Định Cư Dị Nhân
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Xây dựng và nâng cấp các cơ sở định cư cho từng chủng tộc để mở rộng sức chứa dân số, nhà ở và kho lương thực.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowBuildSettlementModal(true)}
                    disabled={actionLoading}
                    className="px-4 py-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold rounded-xl shadow-lg transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center gap-2 shrink-0 self-start sm:self-auto"
                  >
                    <Plus className="w-4 h-4" />
                    Xây Thành Trì Mới
                  </button>
                </div>

                {/* Summary Header */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
                    <div className="text-slate-400">Tổng Thành Trì</div>
                    <div className="text-base font-bold text-cyan-400 mt-0.5">{settlements.length} Cơ sở</div>
                  </div>
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
                    <div className="text-slate-400">Tổng Sức Chứa Dân Số</div>
                    <div className="text-base font-bold text-emerald-400 mt-0.5">
                      {formatNumber(settlements.reduce((acc, s) => acc + s.population_capacity, 0), 0)}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
                    <div className="text-slate-400">Tổng Mức Nhà Ở</div>
                    <div className="text-base font-bold text-amber-400 mt-0.5">
                      {formatNumber(settlements.reduce((acc, s) => acc + s.housing, 0), 0)}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
                    <div className="text-slate-400">Kho Lương Thực</div>
                    <div className="text-base font-bold text-purple-400 mt-0.5">
                      {formatNumber(settlements.reduce((acc, s) => acc + s.food_storage, 0), 0)}
                    </div>
                  </div>
                </div>

                {/* Settlements Grid */}
                {settlements.length === 0 ? (
                  <div className="text-center text-xs text-slate-500 py-12 bg-slate-950/40 rounded-xl border border-dashed border-slate-800">
                    Chưa có thành trì nào được xây dựng. Nhấn "Xây Thành Trì Mới" để tạo nơi định cư cho bộ tộc dị nhân.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {settlements.map((s) => {
                      const raceIcons: Record<string, string> = {
                        HAIRY_MAN: "🧔",
                        ROCKMAN: "🗿",
                        FEATHERMAN: "🦅",
                        SNOWMAN: "❄️",
                        INKMAN: "📜",
                        MINIMAN: "🌱",
                        MERMAN: "🧜",
                        MUSHROOMMAN: "🍄",
                        DRAGONMAN: "🐉",
                      };
                      const raceNames: Record<string, string> = {
                        HAIRY_MAN: "Tộc Người Lông",
                        ROCKMAN: "Tộc Người Đá",
                        FEATHERMAN: "Tộc Người Lông Vũ",
                        SNOWMAN: "Tộc Người Tuyết",
                        INKMAN: "Tộc Mặc Nhân",
                        MINIMAN: "Tộc Tiểu Nhân",
                        MERMAN: "Tộc Giao Nhân",
                        MUSHROOMMAN: "Tộc Cô Nhân",
                        DRAGONMAN: "Tộc Long Nhân",
                      };
                      const typeLabels: Record<string, { label: string; color: string; nextType?: string; nextLabel?: string }> = {
                        VILLAGE: { label: "Bản Làng (Cấp 1)", color: "text-slate-300 bg-slate-800", nextType: "TOWN", nextLabel: "Thị Trấn (50k)" },
                        TOWN: { label: "Thị Trấn (Cấp 2)", color: "text-cyan-300 bg-cyan-950/80 border-cyan-800", nextType: "CITY", nextLabel: "Thành Thị (250k)" },
                        CITY: { label: "Thành Thị (Cấp 3)", color: "text-amber-300 bg-amber-950/80 border-amber-800", nextType: "FORTRESS", nextLabel: "Pháo Đài (1M)" },
                        FORTRESS: { label: "Đại Pháo Đài (Tối Đa)", color: "text-rose-300 bg-rose-950/80 border-rose-800" },
                      };

                      const typeInfo = typeLabels[s.settlement_type] || { label: s.settlement_type, color: "text-slate-300 bg-slate-800" };

                      const handleUpgrade = async () => {
                        if (!typeInfo.nextType) {
                          addToast("Thành trì đã đạt cấp tối đa!", "info");
                          return;
                        }
                        const confirmed = await showConfirm(`Xác nhận nâng cấp ${s.name || raceNames[s.race]} lên ${typeInfo.nextLabel}?`);
                        if (confirmed) {
                          await upgradeSettlement(s.id, { settlement_type: typeInfo.nextType });
                        }
                      };

                      return (
                        <div key={s.id} className="bg-slate-950/80 border border-slate-800 hover:border-cyan-800/60 rounded-xl p-4 space-y-4 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex flex-col justify-between">
                          <div className="space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span className="text-3xl">{raceIcons[s.race] || "🏘️"}</span>
                                <div>
                                  <h3 className="font-bold text-sm text-slate-100">{s.name || raceNames[s.race]}</h3>
                                  <span className="text-[10px] text-slate-400">{raceNames[s.race] || s.race}</span>
                                </div>
                              </div>
                              <span className={`text-[9px] font-bold px-2 py-0.5 rounded border ${typeInfo.color}`}>
                                {typeInfo.label}
                              </span>
                            </div>

                            <div className="space-y-2 text-xs bg-slate-900/60 p-3 rounded-lg border border-slate-850">
                              <div className="flex justify-between items-center">
                                <span className="text-slate-400">Sức chứa dân số:</span>
                                <span className="text-cyan-400 font-bold">{formatNumber(s.population_capacity, 0)}</span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-slate-400">Nhà ở (Housing):</span>
                                <span className="text-amber-400 font-bold">{formatNumber(s.housing, 0)}</span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-slate-400">Kho lương thực:</span>
                                <span className="text-purple-400 font-bold">{formatNumber(s.food_storage, 0)}</span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-slate-400">Chỉ số an ninh:</span>
                                <span className="text-emerald-400 font-bold">{s.security.toFixed(0)}%</span>
                              </div>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-850">
                            {typeInfo.nextType ? (
                              <button
                                onClick={handleUpgrade}
                                disabled={actionLoading}
                                className="w-full py-2 bg-slate-900 hover:bg-cyan-950/60 border border-slate-700 hover:border-cyan-600 text-cyan-300 text-xs font-bold rounded-lg transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center justify-center gap-1.5"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                                Nâng cấp lên {typeInfo.nextLabel}
                              </button>
                            ) : (
                              <div className="w-full py-2 text-center text-[10px] font-bold text-amber-400 bg-amber-950/30 border border-amber-900/40 rounded-lg">
                                ⭐ Cấp độ thành trì tối đa
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Build Settlement Modal */}
                {showBuildSettlementModal && (
                  <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                    <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Xây dựng cơ sở định cư mới" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
                      <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                        <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                          <MapIcon className="w-5 h-5 text-cyan-400" />
                          Xây Dựng Cơ Sở Định Cư Mới
                        </h3>
                        <button type="button" onClick={() => setShowBuildSettlementModal(false)} aria-label="Đóng xây dựng cơ sở" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200">
                          ✕
                        </button>
                      </div>

                      <div className="space-y-4 text-xs">
                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Chọn Bộ Tộc Dị Nhân</label>
                          <select
                            value={buildRace}
                            onChange={(e) => setBuildRace(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-cyan-500"
                          >
                            <option value="HAIRY_MAN">🧔 Tộc Người Lông (Luyện Cổ)</option>
                            <option value="ROCKMAN">🗿 Tộc Người Đá (Khai Khoáng)</option>
                            <option value="FEATHERMAN">🦅 Tộc Người Lông Vũ (Vận Chuyển & Kiếp Nạn)</option>
                            <option value="SNOWMAN">❄️ Tộc Người Tuyết (Băng Tuyết)</option>
                            <option value="INKMAN">📜 Tộc Mặc Nhân (Nghiên Cứu)</option>
                            <option value="MINIMAN">🌱 Tộc Tiểu Nhân (Trồng Trọt)</option>
                            <option value="MERMAN">🧜 Tộc Giao Nhân (Thủy Vực)</option>
                            <option value="MUSHROOMMAN">🍄 Tộc Cô Nhân (Độc Thảo)</option>
                            <option value="DRAGONMAN">🐉 Tộc Long Nhân (Quân Sự)</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Loại Định Cư Ban Đầu</label>
                          <select
                            value={buildType}
                            onChange={(e) => setBuildType(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-cyan-500"
                          >
                            <option value="VILLAGE">🏠 Bản Làng (Sức chứa: 10,000 người)</option>
                            <option value="TOWN">🏘️ Thị Trấn (Sức chứa: 50,000 người)</option>
                            <option value="CITY">🏰 Thành Thị (Sức chứa: 250,000 người)</option>
                            <option value="FORTRESS">🛡️ Pháo Đài (Sức chứa: 1,000,000 người)</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Tên Thành Trì (Tùy chọn)</label>
                          <input
                            type="text"
                            placeholder="VD: Mao Gia Thôn, Thạch Sấm Động..."
                            value={buildName}
                            onChange={(e) => setBuildName(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-cyan-500"
                          />
                        </div>
                      </div>

                      <div className="flex gap-3 pt-2">
                        <button
                          onClick={() => setShowBuildSettlementModal(false)}
                          className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                        >
                          Hủy Bỏ
                        </button>
                        <button
                          onClick={async () => {
                            const success = await buildSettlement(buildRace, buildName, buildType);
                            if (success) {
                              setShowBuildSettlementModal(false);
                              setBuildName("");
                            }
                          }}
                          disabled={actionLoading}
                          className="flex-1 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-xl text-xs transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                        >
                          Xác Nhận Xây Dựng
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB: NPCs */}
            {variantSubTab === "npcs" && (
              <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-4">
                <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-purple-400" />
                  Cổ Sư Dị Nhân
                </h2>
                <p className="text-xs text-slate-400">Quản lý các Cổ Sư được sinh ra từ dân số dị nhân. Phân công vai trò để tối ưu hiệu suất.</p>
                {variantNPCs.length === 0 ? (
                  <div className="text-center text-xs text-slate-500 py-8">Chưa có Cổ Sư nào. Dân số đủ lớn sẽ tự sinh ra Cổ Sư.</div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {variantNPCs.map((npc) => {
                      const raceIcons: Record<string, string> = { HAIRY_MAN: "🧔", ROCKMAN: "🗿", FEATHERMAN: "🦅", SNOWMAN: "❄️", INKMAN: "📜", MINIMAN: "🌱", MERMAN: "🧜", MUSHROOMMAN: "🍄", DRAGONMAN: "🐉" };
                      const rankLabels: Record<number, string> = { 1: "Sơ Giai", 2: "Trung Giai", 3: "Hậu Giai", 4: "Đỉnh Phong", 5: "Siêu Việt" };
                      return (
                        <div key={npc.id} className="bg-slate-950/60 border border-slate-850 rounded-xl p-3 space-y-3">
                          <div className="flex items-center gap-3">
                          <span className="text-2xl">{raceIcons[npc.race] || "👤"}</span>
                          <div className="flex-1 min-w-0">
                            <div className="font-bold text-xs text-slate-100 truncate">{npc.name}</div>
                            <div className="text-[9px] text-slate-500">Rank {npc.rank} · {rankLabels[npc.sub_rank] || "?"} · {npc.path}</div>
                            <div className="text-[9px] text-slate-500">Loyal: {npc.loyalty.toFixed(0)} · Talent: {npc.talent.toFixed(0)}</div>
                            <div className="text-[9px] text-slate-500">HP {formatNumber(npc.hp, 0)}/{formatNumber(npc.max_hp, 0)} · Tu vi {formatNumber(npc.experience, 0)} · Slot {npc.formation_slot || "—"}</div>
                          </div>
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${npc.status === "IDLE" ? "bg-slate-800 text-slate-400" : "bg-amber-500/20 text-amber-400"}`}>
                            {npc.role}
                          </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <select value={npc.role} onChange={(e) => assignNPCRole(npc.id, e.target.value)} className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[10px] text-slate-200">
                              {['NONE','REFINER','MINER','FARMER','STEWARD'].map(role => <option key={role}>{role}</option>)}
                            </select>
                            <select value={npc.formation_slot} onChange={(e) => setNPCFormation(npc.id, Number(e.target.value))} disabled={npc.role !== 'NONE'} className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[10px] text-slate-200 disabled:opacity-40">
                              <option value={0}>Không chiến đấu</option>{[1,2,3,4,5,6,7,8].map(slot => <option key={slot} value={slot}>Đội hình {slot}</option>)}
                            </select>
                            {npc.rank >= 5 && npc.sub_rank >= 4 && npc.rank < 6 ? (
                              <button onClick={() => ascendVariantNPC(npc.id)} className="rounded bg-purple-600 hover:bg-purple-500 px-2 py-1 text-[10px] font-bold text-white">Hộ pháp Thăng Tiên</button>
                            ) : npc.rank >= 6 ? (
                              <button onClick={() => toggleNPCDefense(npc.id, !npc.defense_stationed)} className={`rounded border px-2 py-1 text-[10px] ${npc.defense_stationed ? "bg-emerald-600/30 border-emerald-500/40 text-emerald-200" : "bg-slate-900 border-slate-700 text-slate-300"}`}>
                                {npc.defense_stationed ? "Đang thủ khiếu" : "Thủ khiếu"}
                              </button>
                            ) : (
                              <button onClick={() => cultivateNPC(npc.id)} disabled={npc.role !== 'NONE'} className="rounded bg-purple-600/30 border border-purple-500/40 px-2 py-1 text-[10px] text-purple-200 disabled:opacity-40">Tu luyện</button>
                            )}
                            <button onClick={() => {
                              const available = player?.gu_inventory?.find((gu) => !gu.equipped && !gu.is_vital && gu.status === 'ACTIVE' && gu.rank <= npc.rank);
                              if (available) equipNPCGu(npc.id, available.instance_id, 0);
                              else addToast("Không có Cổ phù hợp trong túi", "error");
                            }} className="rounded bg-amber-600/30 border border-amber-500/40 px-2 py-1 text-[10px] text-amber-200">Giao Cổ khả dụng</button>
                          </div>
                          {(npc.equipped_gu || []).map(gu => <button key={gu.instance_id} onClick={() => unequipNPCGu(npc.id, gu.instance_id)} className="mr-1 rounded bg-slate-800 px-2 py-1 text-[9px] text-slate-300">{gu.gu_id} R{gu.rank} ×</button>)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* SUB-TAB: REFINEMENT QUEUE */}
            {variantSubTab === "refine" && (
              <div className="bg-slate-900/60 backdrop-blur-md border border-slate-700/40 rounded-2xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-100 flex items-center gap-2">
                      <Flame className="w-5 h-5 text-orange-400" />
                      Luyện Cổ Tự Động (Mao Dân)
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Mao Dân sẽ tự động luyện Cổ theo hàng chờ. Hãy chuẩn bị nguyên liệu vào kho Tiên Khiếu để bắt đầu.
                    </p>
                  </div>
                  <button
                    onClick={() => setShowBuildRefineModal(true)}
                    disabled={actionLoading}
                    className="px-4 py-2 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-500 hover:to-amber-500 text-white text-xs font-bold rounded-xl shadow-lg transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center gap-2 shrink-0 self-start sm:self-auto"
                  >
                    <Plus className="w-4 h-4" />
                    Tạo Lệnh Mới
                  </button>
                </div>

                {refinementQueue.length === 0 ? (
                  <div className="text-center text-xs text-slate-500 py-12 bg-slate-950/40 rounded-xl border border-dashed border-slate-800 space-y-3">
                    <Flame className="w-10 h-10 mx-auto text-orange-500/30" />
                    <div>Chưa có lệnh luyện Cổ nào trong hàng đợi.</div>
                    <button
                      onClick={() => setShowBuildRefineModal(true)}
                      className="px-4 py-1.5 bg-orange-600/20 border border-orange-500/40 text-orange-300 font-bold rounded-lg text-xs hover:bg-orange-600/40 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                    >
                      Tạo Lệnh Luyện Cổ Mới
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {refinementQueue.map((job) => {
                      const cleanGuId = job.recipe_id.replace(/^recipe_/, '').replace(/_\d+_\d+$/, '');
                      const guInfo = guDictionary?.[job.recipe_id] || guDictionary?.[cleanGuId];
                      const guName = guInfo?.name || cleanGuId || job.recipe_id;

                      const modeLabels: Record<string, { label: string; color: string }> = {
                        FIXED_COUNT: { label: "Số lượng cố định", color: "text-slate-300 bg-slate-800 border-slate-700" },
                        MAINTAIN_STOCK: { label: "Duy trì số lượng", color: "text-cyan-300 bg-cyan-950/80 border-cyan-800" },
                        UNTIL_SUCCESS: { label: "Luyện đến khi thành công", color: "text-emerald-300 bg-emerald-950/80 border-emerald-800" },
                        UNTIL_MATERIAL_EMPTY: { label: "Luyện hết nguyên liệu", color: "text-amber-300 bg-amber-950/80 border-amber-800" },
                      };

                      const modeInfo = modeLabels[job.mode] || { label: job.mode, color: "text-slate-300 bg-slate-800 border-slate-700" };
                      const progressPct = job.target_quantity > 0 ? Math.min(100, (job.current_quantity / job.target_quantity) * 100) : 0;

                      return (
                        <div key={job.id} className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-3 flex flex-col justify-between">
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <div className="p-2 bg-orange-950/50 border border-orange-800/60 rounded-lg text-orange-400">
                                  <Flame className="w-5 h-5" />
                                </div>
                                <div>
                                  <div className="text-sm font-bold text-slate-100">{guName}</div>
                                  <div className="text-[10px] text-slate-400">Recipe: {job.recipe_id}</div>
                                </div>
                              </div>
                              <span className={`text-[9px] font-bold px-2 py-0.5 rounded border ${modeInfo.color}`}>
                                {modeInfo.label}
                              </span>
                            </div>

                            <div className="space-y-1.5 pt-1">
                              <div className="flex justify-between text-xs text-slate-400">
                                <span>Tiến độ luyện:</span>
                                <span className="font-bold text-amber-300">{job.current_quantity} / {job.target_quantity}</span>
                              </div>
                              <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden border border-slate-800">
                                <div className="h-full bg-gradient-to-r from-orange-500 to-amber-500 transition-[width] duration-500" style={{ width: `${progressPct}%` }} />
                              </div>
                            </div>
                          </div>

                          <div className="flex justify-between items-center pt-2 border-t border-slate-850">
                            <span className={`text-[10px] font-bold flex items-center gap-1 ${job.enabled ? "text-emerald-400" : "text-slate-500"}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${job.enabled ? "bg-emerald-400 animate-pulse" : "bg-slate-500"}`} />
                              {job.enabled ? "Đang luyện..." : "Tạm dừng"}
                            </span>
                            <button
                              onClick={async () => {
                                const confirmed = await showConfirm(`Xóa lệnh luyện Cổ ${guName}?`);
                                if (confirmed) {
                                  await deleteRefinementJob(job.id);
                                }
                              }}
                              disabled={actionLoading}
                              className="px-2.5 py-1 text-[10px] font-bold text-rose-400 hover:text-rose-300 bg-rose-950/40 border border-rose-900/60 hover:bg-rose-900/60 rounded-lg transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                            >
                              Xóa Lệnh
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Create Refinement Job Modal */}
                {showBuildRefineModal && (
                  <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
                    <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Tạo lệnh luyện cổ tự động" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl">
                      <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                        <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                          <Flame className="w-5 h-5 text-orange-400" />
                          Tạo Lệnh Luyện Cổ Tự Động
                        </h3>
                        <button type="button" onClick={() => setShowBuildRefineModal(false)} aria-label="Đóng lệnh luyện cổ" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200">
                          ✕
                        </button>
                      </div>

                      <div className="space-y-4 text-xs">
                        {(() => {
                          const completedRecipes = (recipes || []).filter(
                            (r) => (r.completion_rate ?? 0) >= 100 || (r as { is_unlocked?: boolean }).is_unlocked
                          );

                          if (completedRecipes.length === 0) {
                            return (
                              <div className="p-3 bg-amber-950/40 border border-amber-800/60 rounded-xl text-amber-300 text-xs leading-relaxed space-y-1">
                                <div className="font-bold flex items-center gap-1.5 text-amber-200">
                                  <span>⚠️</span> Chưa có Bí Phương Hoàn Thiện
                                </div>
                                <div>
                                  Mao Dân chỉ có thể nhận luyện tự động các Cổ trùng mà đạo hữu đã <strong>hoàn thiện bí phương (đạt 100% tiến độ suy diễn)</strong>. Hãy vào mục Luyện Cổ để khai mở và hoàn thiện bí phương trước.
                                </div>
                              </div>
                            );
                          }

                          const currentSelectedId = completedRecipes.some((r) => r.id === refineRecipeId || r.target_gu_id === refineRecipeId)
                            ? (completedRecipes.find((r) => r.id === refineRecipeId || r.target_gu_id === refineRecipeId)?.id || refineRecipeId)
                            : (completedRecipes[0]?.id || completedRecipes[0]?.target_gu_id);

                          const recipeOptions = completedRecipes.map((r) => {
                            const guName = guDictionary?.[r.target_gu_id]?.name || r.target_gu_id || r.id;
                            const rank = r.target_rank || guDictionary?.[r.target_gu_id]?.rank || 1;
                            return {
                              value: r.id,
                              label: `[${rank} Chuyển] Bí phương ${guName}`,
                              badge: "100%",
                              badgeColor: "bg-emerald-950 text-emerald-300 border-emerald-800",
                            };
                          });

                          return (
                            <div className="space-y-1.5">
                              <label className="text-slate-300 font-bold">Chọn Bí Phương Hoàn Thiện</label>
                              <SearchableSelect
                                options={recipeOptions}
                                value={currentSelectedId}
                                onChange={setRefineRecipeId}
                                placeholder="Chọn bí phương..."
                                searchPlaceholder="Tìm bí phương hoàn thiện..."
                              />
                            </div>
                          );
                        })()}

                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Chế Độ Luyện</label>
                          <select
                            value={refineMode}
                            onChange={(e) => setRefineMode(e.target.value)}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-orange-500"
                          >
                            <option value="FIXED_COUNT">🔢 Số Lượng Cố Định (Luyện N lần)</option>
                            <option value="MAINTAIN_STOCK">📦 Duy Trì Số Lượng Trong Kho (Tự bổ sung khi thiếu)</option>
                            <option value="UNTIL_SUCCESS">🎯 Luyện Đến Khi Thành Công N Con</option>
                            <option value="UNTIL_MATERIAL_EMPTY">⚡ Luyện Hết Nguyên Liệu Trong Kho</option>
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-slate-300 font-bold">Số Lượng Mục Tiêu</label>
                          <input
                            type="number"
                            min={1}
                            max={10000}
                            value={refineTargetQty}
                            onChange={(e) => setRefineTargetQty(Math.max(1, parseInt(e.target.value) || 1))}
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-orange-500"
                          />
                        </div>
                      </div>

                      <div className="flex gap-3 pt-2">
                        <button
                          onClick={() => setShowBuildRefineModal(false)}
                          className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                        >
                          Hủy Bỏ
                        </button>
                        <button
                          onClick={async () => {
                            const completedRecipes = (recipes || []).filter(
                              (r) => (r.completion_rate ?? 0) >= 100 || (r as { is_unlocked?: boolean }).is_unlocked
                            );
                            const selectedRecipe = completedRecipes.find(r => r.id === refineRecipeId || r.target_gu_id === refineRecipeId) || completedRecipes[0];
                            const selectedId = selectedRecipe?.id || selectedRecipe?.target_gu_id || refineRecipeId;
                            if (!selectedId) {
                              addToast("Cần có bí phương hoàn thiện để tạo lệnh!", "error");
                              return;
                            }
                            const success = await createRefinementJob(selectedId, refineMode, refineTargetQty);
                            if (success) {
                              setShowBuildRefineModal(false);
                            }
                          }}
                          disabled={actionLoading}
                          className="flex-1 py-2.5 bg-orange-600 hover:bg-orange-500 text-white font-bold rounded-xl text-xs transition-[color,background-color,border-color,box-shadow,opacity,transform,filter]"
                        >
                          Xác Nhận Tạo Lệnh
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

          </div>
        )}
      </div>
      {/* MODAL 1: HẠ KHIẾU (ANCHOR APERTURE) */}
      {showAnchorModal && typeof document !== "undefined" && createPortal(
        <div className="mmo-paper-theme fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Hạ Khiếu — Mở Môn Hộ Thế Giới" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-emerald-500/50 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <span className="text-lg">⛩️</span>
                Hạ Khiếu — Mở Môn Hộ Thế Giới
              </h3>
              <button type="button" onClick={() => setShowAnchorModal(false)} aria-label="Đóng hạ khiếu" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="text-slate-300 font-bold">Tên Môn Hộ</label>
                <input
                  type="text"
                  value={anchorPortalName}
                  onChange={(e) => setAnchorPortalName(e.target.value)}
                  placeholder="Ví dụ: Môn Hộ Tiên Khiếu [Tên]"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-bold">Chính Sách Ra Vào Môn Hộ</label>
                <select
                  value={anchorAccessPolicy}
                  onChange={(e) => setAnchorAccessPolicy(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  <option value="OPEN">🌐 Tự Do (Mọi Cổ sư đều có thể bước qua Môn Hộ)</option>
                  <option value="PARTY">🛡️ Tổ Đội (Chỉ đồng đội trong nhóm của Chủ Khiếu)</option>
                  <option value="SECT">🏛️ Tông Môn (Chỉ đồng môn cùng Tông Môn)</option>
                  <option value="HIDDEN">👁️ Ẩn Mật (Giấu khỏi danh bạ bản đồ thế giới)</option>
                </select>
              </div>

              <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800 space-y-2 text-[11px] text-slate-300 leading-relaxed">
                <p className="font-bold text-amber-300 flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-amber-400" />
                  Quy Tắc Hạ Khiếu (Cổ Chân Nhân):
                </p>
                <ul className="list-disc list-inside space-y-1 text-slate-400">
                  <li>Neo Tiên Khiếu vào địa mạch khu vực hiện tại, sinh ra Môn Hộ thế giới.</li>
                  <li><strong>Nhục thân Cổ Tiên sẽ tiến vào trong Tiên Khiếu</strong> để tọa trấn và không thể chu du ngoại giới cho đến khi Thu Khiếu.</li>
                  <li>Sông Quang Âm tạm hoãn về <strong>1.0x</strong> (đồng bộ ngoại giới), nạp lại +1% Thiên Khí và Địa Khí mỗi phút.</li>
                </ul>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAnchorModal(false)}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl transition cursor-pointer"
                >
                  Hủy Bỏ
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await anchorAperture(anchorPortalName, anchorAccessPolicy);
                    if (ok) setShowAnchorModal(false);
                  }}
                  disabled={actionLoading}
                  className="flex-1 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold rounded-xl shadow-lg transition cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? "Đang Hạ Khiếu..." : "Xác Nhận Hạ Khiếu"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL 2: CẤU HÌNH MÔN HỘ (PORTAL MANAGE) */}
      {showPortalManageModal && typeof document !== "undefined" && createPortal(
        <div className="mmo-paper-theme fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Cấu hình Môn Hộ Thế Giới" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-amber-500/50 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <Settings2 className="w-5 h-5 text-amber-400" />
                Cấu Hình Môn Hộ Thế Giới
              </h3>
              <button type="button" onClick={() => setShowPortalManageModal(false)} aria-label="Đóng cấu hình Môn Hộ" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="text-slate-300 font-bold">Tên Môn Hộ</label>
                <input
                  type="text"
                  value={portalManageName}
                  onChange={(e) => setPortalManageName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-bold">Chính Sách Ra Vào</label>
                <select
                  value={portalManagePolicy}
                  onChange={(e) => setPortalManagePolicy(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer"
                >
                  <option value="OPEN">🌐 Tự Do (Mở cho tất cả)</option>
                  <option value="PARTY">🛡️ Tổ Đội (Chỉ thành viên nhóm)</option>
                  <option value="SECT">🏛️ Tông Môn (Chỉ đệ tử cùng môn)</option>
                  <option value="HIDDEN">👁️ Ẩn Mật (Giấu khỏi radar)</option>
                </select>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPortalManageModal(false)}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl transition cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await managePortal(portalManageName, portalManagePolicy);
                    if (ok) setShowPortalManageModal(false);
                  }}
                  disabled={actionLoading}
                  className="flex-1 py-2.5 bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 text-white font-bold rounded-xl shadow-lg transition cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? "Đang lưu..." : "Lưu Cấu Hình"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL 3: THU KHIẾU (UNANCHOR APERTURE) */}
      {showUnanchorModal && typeof document !== "undefined" && createPortal(
        <div className="mmo-paper-theme fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Thu Khiếu Về Thể" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-rose-500/50 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <span className="text-lg">⛩️</span>
                Thu Khiếu Về Thể
              </h3>
              <button type="button" onClick={() => setShowUnanchorModal(false)} aria-label="Đóng thu khiếu" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              {guests.length > 0 && (
                <div className="p-3 bg-rose-950/60 border border-rose-500/50 rounded-xl text-rose-200 space-y-1">
                  <p className="font-bold flex items-center gap-1.5 text-rose-300">
                    <AlertTriangle className="w-4 h-4 text-rose-400" />
                    Không Thể Thu Khiếu Khi Còn Ngoại Khách ({guests.length} người):
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    Đạo Ngân của khách có thể xé rách vách ngăn Tiên Khiếu nếu thu hồi đột ngột. Hãy yêu cầu khách bước qua Môn Hộ ra ngoài hoặc thực hiện Trục Xuất trước khi thu khiếu.
                  </p>
                </div>
              )}

              {aperture?.state === "TRIBULATION_ACTIVE" && (
                <div className="p-3 bg-rose-950/60 border border-rose-500/50 rounded-xl text-rose-200">
                  <p className="font-bold flex items-center gap-1.5 text-rose-300">
                    <AlertTriangle className="w-4 h-4 text-rose-400" />
                    Đang Trong Quá Trình Độ Kiếp:
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    Không thể thu hồi Tiên Khiếu khi tai kiếp chưa tiêu tán hoàn toàn.
                  </p>
                </div>
              )}

              <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800 space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
                <p className="font-bold text-amber-300">Kết Quả Thu Khiếu:</p>
                <ul className="list-disc list-inside space-y-1 text-slate-400">
                  <li>Môn Hộ thế giới sẽ khép lại ngay lập tức.</li>
                  <li>Tiên Khiếu thu hồi an toàn vào nhục thân Cổ Tiên.</li>
                  <li>Sông Quang Âm khôi phục tốc độ chảy xiết ban đầu (<strong>x{aperture?.time_rate ?? 10}</strong>).</li>
                  <li>Thân thể Cổ Tiên trở lại tọa độ đặt khiếu ngoại giới: <strong>{portal?.region_id || aperture?.placed_region || "Ngoại Giới"} ({portal?.x ?? aperture?.placed_x ?? 500}, {portal?.y ?? aperture?.placed_y ?? 500})</strong>.</li>
                </ul>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUnanchorModal(false)}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl transition cursor-pointer"
                >
                  Hủy Bỏ
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await unanchorAperture();
                    if (ok) setShowUnanchorModal(false);
                  }}
                  disabled={actionLoading || guests.length > 0 || aperture?.state === "TRIBULATION_ACTIVE"}
                  className="flex-1 py-2.5 bg-gradient-to-r from-rose-700 to-amber-700 hover:from-rose-600 hover:to-amber-600 disabled:opacity-50 text-white font-bold rounded-xl shadow-lg transition cursor-pointer"
                >
                  {actionLoading ? "Đang Thu Khiếu..." : "Xác Nhận Thu Khiếu"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL 4: QUẢN LÝ NGOẠI KHÁCH (GUEST MATRIX MODAL) */}
      {showGuestModal && typeof document !== "undefined" && createPortal(
        <div className="mmo-paper-theme fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div ref={apertureDialogRef} role="dialog" aria-modal={contractGuest ? undefined : "true"} aria-label="Danh sách ngoại khách trong Tiên Khiếu" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="bg-slate-900 border border-purple-500/50 rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95 max-h-[90dvh] flex flex-col">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <Users className="w-5 h-5 text-purple-400" />
                Danh Sách Ngoại Khách Trong Tiên Khiếu ({guests.length})
              </h3>
              <button type="button" onClick={() => setShowGuestModal(false)} aria-label="Đóng danh sách ngoại khách" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer">✕</button>
            </div>

            <div className="space-y-4 text-xs overflow-y-auto flex-1 pr-1">
              {guests.length === 0 ? (
                <div className="p-8 bg-slate-950/60 rounded-xl border border-slate-800 text-center space-y-2">
                  <p className="text-slate-400 font-medium">Hiện không có ngoại khách nào trong Tiên Khiếu.</p>
                  <p className="text-slate-500 text-[11px]">Cổ sư bước qua Môn Hộ sẽ hiển thị tại danh sách này.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {guests.map((g) => {
                    const guestRank = g.rank || 1;
                    const rankDiff = guestRank - rank;
                    const hasStress = rankDiff > 0;
                    const stressDamage = rankDiff * 250;

                    return (
                      <div key={g.player_id} className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-slate-100">{g.username || g.player_id.substring(0, 8)}</span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              guestRank >= 6 ? "bg-amber-950 border border-amber-500/40 text-amber-300" : "bg-slate-800 text-slate-300"
                            }`}>
                              Rank {guestRank}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-2">
                            <span>Vào lúc: {new Date(g.entered_at).toLocaleTimeString()}</span>
                            {hasStress && (
                              <span className="text-rose-400 font-bold flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 text-rose-400" />
                                Áp lực Đạo Ngân: +{stressDamage} HP/s
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={g.role}
                            onChange={async (e) => {
                              await setGuestRole(g.player_id, e.target.value);
                            }}
                            className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer"
                          >
                            <option value="VISITOR">Khách Thường</option>
                            <option value="ASSISTANT">Hộ Pháp Trợ Kiếp</option>
                            <option value="PRISONER">Tù Nhân Phong Ấn</option>
                          </select>

                          <button
                            onClick={() => setContractGuest(g)}
                            className="px-3 py-1.5 bg-purple-900/60 hover:bg-purple-800/70 border border-purple-500/40 text-purple-300 rounded-lg text-xs font-semibold transition cursor-pointer"
                          >
                            Minh Ước
                          </button>

                          <button
                            onClick={async () => {
                              await evictGuest(g.player_id);
                            }}
                            className="px-3 py-1.5 bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 rounded-lg text-xs font-semibold transition cursor-pointer"
                          >
                            Trục Xuất
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => setShowGuestModal(false)}
                className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl text-xs transition cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL 5: MINH ƯỚC TÍN ĐẠO (SIGN CONTRACT MODAL) */}
      {contractGuest && typeof document !== "undefined" && createPortal(
        <div className="mmo-paper-theme fixed inset-0 z-[110] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div ref={apertureDialogRef} role="dialog" aria-modal="true" aria-label="Lập Minh Ước Tín Đạo" tabIndex={-1} onKeyDown={apertureDialogKeyDown} className="max-h-[90dvh] overflow-y-auto overscroll-contain bg-slate-900 border border-purple-500/60 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-purple-400" />
                Lập Minh Ước Tín Đạo
              </h3>
              <button type="button" onClick={() => setContractGuest(null)} aria-label="Đóng minh ước tín đạo" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              <p className="text-slate-300 leading-relaxed">
                Thiết lập khế ước Tín Đạo với <strong>{contractGuest.username || contractGuest.player_id.substring(0, 8)}</strong> để ngăn chặn tạo phản và bảo hộ Tiên Khiếu.
              </p>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-bold">Cấp Độ Minh Ước</label>
                <select
                  value={contractTier}
                  onChange={(e) => setContractTier(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-slate-200 focus:outline-none focus:border-purple-500 cursor-pointer"
                >
                  <option value="MINOR">Tiểu Minh Ước (Ngăn ngừa xung đột cơ bản)</option>
                  <option value="MAJOR">Đại Minh Ước (Phản phệ 30% Đạo Ngân nếu làm loạn)</option>
                  <option value="ABSOLUTE">Tử Sinh Huyết Thệ (Tiêu diệt 100% tu vi nếu phản bội)</option>
                </select>
              </div>

              <div className="p-3 bg-purple-950/30 border border-purple-900/50 rounded-xl text-[11px] text-purple-200/90 leading-relaxed">
                Minh ước Tín Đạo được bảo hộ bởi đại đạo thiên địa. Nếu đối phương có hành vi tổn hại đến phúc địa hoặc tấn công Chủ Khiếu, khế ước sẽ lập tức kích hoạt phản phệ tàn khốc!
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setContractGuest(null)}
                  className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl transition cursor-pointer"
                >
                  Hủy Bỏ
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await signAllianceContract(contractGuest.player_id, contractTier);
                    if (ok) setContractGuest(null);
                  }}
                  disabled={actionLoading}
                  className="flex-1 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold rounded-xl shadow-lg transition cursor-pointer disabled:opacity-50"
                >
                  {actionLoading ? "Đang Lập Ước..." : "Ký Minh Ước"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </GamePanel>
  );
};

// Simple spinning loader
const Loader: React.FC = () => (
  <svg
    className="animate-spin -ml-1 mr-3 h-10 w-10 text-amber-500"
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
  >
    <circle
      className="opacity-25"
      cx="12"
      cy="12"
      r="10"
      stroke="currentColor"
      strokeWidth="4"
    />
    <path
      className="opacity-75"
      fill="currentColor"
      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
    />
  </svg>
);
