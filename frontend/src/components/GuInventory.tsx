"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import Link from "next/link";
import { Player, GuSpec, ItemSpec, GuInstance, useGameStore, guSpecFor } from "@/store/useGameStore";
import { Flower2, Wine, Gem, ShieldAlert, Sparkles, HelpCircle, Search, Shield, Zap, ChevronDown, ChevronUp, Lock, Unlock, BookOpen, Copy, Check, LayoutGrid, List, X, ExternalLink } from "lucide-react";
import { translateGuType, translatePath } from "@/lib/translate";
import { getPathColor as _getPathColor } from "@/lib/utils";
import { GamePanel } from "@/components/ui";
import { EffectEnvelopeView } from "@/components/EffectBlockView";
import { renderableEffectBlocks } from "@/lib/effect-presentation";
import { hasCapability, hasOperation, portalRange, usesRandomPortal } from "@/lib/effect-blocks";
import { KillerMovesPanel } from "@/components/KillerMovesPanel";
import { getItemIconUrl } from "@/lib/item-icons";
import { getGuRankColor } from "@/lib/gu-frames";
import { getGuIconUrl } from "@/lib/gu-icons";
import { useAccessibleDialog } from "@/hooks/useAccessibleDialog";

interface GuInventoryProps {
  player: Player;
  initialTab?: "gu" | "material";
  onFeed: (guInstanceId: string) => Promise<void>;
  onFeedGroup?: (guId: string, rank?: number) => Promise<void>;
  onFeedAll?: (scope?: "all" | "equipped" | "rest" | "unequipped") => Promise<void>;
  onUnequipAll?: () => Promise<void>;
  actionLoading: boolean;
  guDictionary: Record<string, GuSpec>;
  itemDictionary: Record<string, ItemSpec>;
  onEquipToggle?: (instanceId: string, equip: boolean) => Promise<void>;
  onUseItem?: (itemId: string) => Promise<void>;
  onUpdateStatus?: (instanceId: string, status: string) => Promise<void>;
  onSetVital?: (instanceId: string) => Promise<void>;
  onUseGu?: (instanceId: string, teleport?: { mode: "random" | "coordinates"; x?: number; y?: number }) => Promise<void>;
  onUseSupportGu?: (instanceId: string) => Promise<void>;
  onDropGu?: (instanceId: string) => Promise<boolean>;
  onDropGus?: (instanceIds: string[]) => Promise<boolean>;
  onSubjugateGu?: (instanceId: string) => Promise<boolean>;
  onNourishGu?: (instanceId: string) => Promise<boolean>;
  onRepairGu?: (instanceId: string) => Promise<boolean>;
  onUseItems?: (itemIds: string[]) => Promise<boolean>;
  onUseGus?: (instanceIds: string[]) => Promise<boolean>;
}

const getPathColor = (path: string): string => {
  const c = _getPathColor(path);
  return `${c.bg} ${c.text} ${c.border}`;
};

const DURABILITY_MANA_RANK_WEIGHTS = [1, 2, 5, 20, 100, 1_000, 10_000, 100_000, 1_000_000];
const durabilityManaCost = (playerRank: number, guRank: number, baseCost: number) => {
  const rankWeight = (rank: number) => DURABILITY_MANA_RANK_WEIGHTS[Math.min(Math.max(rank, 1), DURABILITY_MANA_RANK_WEIGHTS.length) - 1] || 1;
  return baseCost * rankWeight(guRank) / rankWeight(playerRank);
};

const feedResourceInfo = (foodId: string, player: Player, rank: number) => {
  switch (foodId) {
    case "primeval_stone": return { label: "Nguyên Thạch", balance: player.primeval_stones || 0, cost: 2 ** rank, preserveOne: false };
    case "immortal_stone": return { label: "Tiên Nguyên Thạch", balance: player.immortal_stones || 0, cost: rank, preserveOne: false };
    case "blood": return { label: "Máu", balance: player.hp || 0, cost: 10, preserveOne: true };
    case "thought": return { label: "Niệm Lực", balance: player.current_thought || 0, cost: 10, preserveOne: false };
    case "soul": return { label: "Linh Hồn", balance: player.soul_hp || 0, cost: 10, preserveOne: true };
    case "lifespan": return { label: "Tuổi Thọ", balance: player.lifespan || 0, cost: 1, preserveOne: true };
    default: return null;
  }
};

const canPayFeedResource = (foodId: string, player: Player, rank: number): boolean => {
  const resource = feedResourceInfo(foodId, player, rank);
  return resource !== null && (resource.preserveOne ? resource.balance > resource.cost : resource.balance >= resource.cost);
};

// A Gu is usable out of combat when it heals via an ON_ACTION block — this mirrors
// what the backend reads (UseSupportGu -> CompileCombatAction -> HEAL/FLAT). Gate by
// effect, not gu_type, so Active/Healing/Support healers all qualify.
const canUseOutOfCombat = (spec: GuSpec): boolean =>
  spec.gu_type !== "Consumable" &&
  hasOperation(spec.effects, { trigger: "ON_ACTION", op: "HEAL", subType: "FLAT" });

const FormatKey = (key: string): string => {
  switch (key) {
    case "damage":
    case "add_base_attack":
      return "Sát Thương";
    case "defense":
    case "add_base_defense":
      return "Phòng Ngự";
    case "refine_mana_tier":
      return "Tinh Luyện Chân Nguyên";
    case "cleansing_power":
      return "Thanh Tẩy";
    default:
      return key.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase());
  }
};

export const GuInventory: React.FC<GuInventoryProps> = ({
  player,
  initialTab = "gu",
  onFeed,
  onFeedGroup,
  onFeedAll,
  onUnequipAll,
  actionLoading,
  guDictionary,
  itemDictionary,
  onEquipToggle,
  onUseItem,
  onUseItems,
  onUpdateStatus,
  onSetVital,
  onUseGu,
  onUseSupportGu,
  onUseGus,
  onDropGu,
  onDropGus,
  onSubjugateGu,
  onNourishGu,
  onRepairGu,
}) => {
  const [selectedGuIds, setSelectedGuIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isBatchMode, setIsBatchMode] = useState<boolean>(false);
  // Single-item quantity use mode (Items tab)
  const [useMultipleItemId, setUseMultipleItemId] = useState<string | null>(null);
  const [useMultipleItemQty, setUseMultipleItemQty] = useState<number>(1);
  // Single-group quantity use mode (Gu tab)
  const [useMultipleGuGroupKey, setUseMultipleGuGroupKey] = useState<string | null>(null);
  const [useMultipleGuQty, setUseMultipleGuQty] = useState<number>(1);
  const [portalGuId, setPortalGuId] = useState<string | null>(null);
  const portalDialogRef = useRef<HTMLElement>(null);
  const [portalMode, setPortalMode] = useState<"random" | "coordinates">("coordinates");
  const [portalX, setPortalX] = useState(String(player.x ?? 0));
  const [portalY, setPortalY] = useState(String(player.y ?? 0));

  useEffect(() => {
    if (!portalGuId) return;
    const dialog = portalDialogRef.current;
    if (!dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const getControls = () => dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
    );
    const frame = requestAnimationFrame(() => (getControls()[0] || dialog).focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setPortalGuId(null);
        return;
      }
      if (event.key !== "Tab") return;
      const controls = getControls();
      if (!controls.length) {
        event.preventDefault();
        dialog.focus();
      } else if (event.shiftKey && document.activeElement === controls[0]) {
        event.preventDefault();
        controls[controls.length - 1].focus();
      } else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) {
        event.preventDefault();
        controls[0].focus();
      }
    };
    dialog.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      dialog.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [portalGuId]);

  const [feedingId, setFeedingId] = useState<string | null>(null);
  const [feedingGroupGuId, setFeedingGroupGuId] = useState<string | null>(null);
  const [feedingAll, setFeedingAll] = useState<boolean>(false);
  const [unequippingAll, setUnequippingAll] = useState<boolean>(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [equippingId, setEquippingId] = useState<string | null>(null);
  const [subjugatingId, setSubjugatingId] = useState<string | null>(null);
  const [nourishingId, setNourishingId] = useState<string | null>(null);
  const [repairingId, setRepairingId] = useState<string | null>(null);
  const [usingId, setUsingId] = useState<string | null>(null);
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null);
  const [usingGuId, setUsingGuId] = useState<string | null>(null);
  const [settingVitalId, setSettingVitalId] = useState<string | null>(null);
  const [droppingId, setDroppingId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState<Record<string, boolean>>({});
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [inspectedGroupKey, setInspectedGroupKey] = useState<string | null>(null);
  const [inspectedMaterialKey, setInspectedMaterialKey] = useState<string | null>(null);
  const closeInspectedEntry = () => {
    if (inspectedMaterialKey) setInspectedMaterialKey(null);
    else setInspectedGroupKey(null);
  };
  const { dialogRef: inspectedDialogRef, onKeyDown: inspectedDialogKeyDown } = useAccessibleDialog<HTMLDivElement>(
    closeInspectedEntry,
    Boolean(inspectedGroupKey || inspectedMaterialKey),
    inspectedMaterialKey ?? inspectedGroupKey
  );

  const [searchTerm, setSearchTerm] = useState("");
  const [selectedTab, setSelectedTab] = useState<"gu" | "material" | "killer-moves">(initialTab);
  const [materialFilter, setMaterialFilter] = useState<"all" | "consumable" | "material">("all");
  const [materialPath, setMaterialPath] = useState("all");
  const [materialRank, setMaterialRank] = useState("all");
  const [guSubTab, setGuSubTab] = useState<"equipped" | "rest">("equipped");
  const [selectedPath, setSelectedPath] = useState<string>("all");
  const [selectedRank, setSelectedRank] = useState<string>("all");

  useEffect(() => {
    setSelectedTab(initialTab);
  }, [initialTab]);

  // Reset batch selection when switching subtab
  const handleSubTabChange = (tab: "equipped" | "rest") => {
    setGuSubTab(tab);
    setIsBatchMode(false);
    setSelectedGuIds({});
  };

  // The player status snapshot only carries equipped/vital Gus; lazy-load the
  // full inventory when the management view is opened.
  const fetchGuInventory = useGameStore((state) => state.fetchGuInventory);
  const guInventoryLoaded = useGameStore((state) => state.guInventoryLoaded);
  const subjugateStoreFn = useGameStore((state) => state.subjugateGu);
  const nourishStoreFn = useGameStore((state) => state.nourishGu);
  const repairStoreFn = useGameStore((state) => state.repairGu);
  const subjugateFn = onSubjugateGu || subjugateStoreFn;
  const nourishFn = onNourishGu || nourishStoreFn;
  const repairFn = onRepairGu || repairStoreFn;
  useEffect(() => {
    if (!guInventoryLoaded) void fetchGuInventory();
  }, [fetchGuInventory, guInventoryLoaded]);

  const toggleGroupExpand = (guId: string) => {
    setExpandedGroups((prev) => ({ ...prev, [guId]: !prev[guId] }));
  };

  const handleFeedGroupClick = async (guId: string, rank?: number) => {
    if (!onFeedGroup) return;
    const groupKey = rank != null ? `${guId}::${rank}` : guId;
    setFeedingGroupGuId(groupKey);
    try {
      await onFeedGroup(guId, rank);
    } finally {
      setFeedingGroupGuId(null);
    }
  };

  const handleFeedAllClick = async () => {
    setFeedingAll(true);
    try {
      const activeGroups = guSubTab === "equipped" ? equippedGroups : restGroups;
      const hungryCount = activeGroups.reduce((acc, group) => {
        return acc + group.instances.filter(
          inst => inst.status !== "DEAD" && inst.status !== "SEALED" && inst.hunger < group.spec.max_hunger
        ).length;
      }, 0);

      if (hungryCount === 0) {
        useGameStore.getState().addToast(
          guSubTab === "equipped"
            ? "Không có Cổ trùng đang xuất trận nào cần cho ăn."
            : "Không có Cổ trùng trong túi nào cần cho ăn.",
          "info"
        );
        return;
      }

      const feedFn = onFeedAll || useGameStore.getState().feedAllGu;
      await feedFn(guSubTab);
    } finally {
      setFeedingAll(false);
    }
  };

  const handleUnequipAllClick = async () => {
    const unequipFn = onUnequipAll || useGameStore.getState().unequipAllGu;
    setUnequippingAll(true);
    try {
      await unequipFn();
    } finally {
      setUnequippingAll(false);
    }
  };

  const handleStatusUpdate = async (instanceId: string, status: string) => {
    if (!onUpdateStatus) return;
    setStatusUpdatingId(instanceId);
    try {
      await onUpdateStatus(instanceId, status);
    } finally {
      setStatusUpdatingId(null);
    }
  };

  const handleUseGu = async (instanceId: string) => {
    if (!onUseGu && !onUseGus) return;
    const instance = player.gu_inventory?.find((g) => g.instance_id === instanceId);
    const spec = instance ? guSpecFor(instance.gu_id, instance.rank) : undefined;
    if (onUseGu && instance && spec && (hasCapability(spec.effects, "PORTAL_CREATE") || usesRandomPortal(spec.effects))) {
      setPortalGuId(instanceId);
      setPortalMode(usesRandomPortal(spec.effects) ? "random" : "coordinates");
      setPortalX(String(player.x ?? 0));
      setPortalY(String(player.y ?? 0));
      return;
    }
    setUsingGuId(instanceId);
    try {
      if (onUseGu) {
        await onUseGu(instanceId);
      } else if (onUseGus) {
        await onUseGus([instanceId]);
      }
    } finally {
      setUsingGuId(null);
    }
  };

  const confirmPortalTravel = async () => {
    if (!portalGuId || !onUseGu) return;
    setUsingGuId(portalGuId);
    try {
      await onUseGu(portalGuId, portalMode === "random"
        ? { mode: "random" }
        : { mode: "coordinates", x: Number(portalX), y: Number(portalY) });
      setPortalGuId(null);
    } finally {
      setUsingGuId(null);
    }
  };

  const handleUseSupportGu = async (instanceId: string) => {
    if (!onUseSupportGu) return;
    setUsingGuId(instanceId);
    try {
      await onUseSupportGu(instanceId);
    } finally {
      setUsingGuId(null);
    }
  };

  const handleSetVital = async (instanceId: string, name: string) => {
    if (!onSetVital) return;
    const targetGu = player.gu_inventory?.find((g) => g.instance_id === instanceId);
    if (targetGu) {
      if ((targetGu.refinement_progress ?? 100) < 100) {
        useGameStore.getState().addToast("Cổ trùng chưa luyện hóa hoàn tất, không thể lập làm Bản Mệnh Cổ!", "error");
        return;
      }
      if ((targetGu.durability ?? 100) <= 0 || targetGu.status === "DAMAGED") {
        useGameStore.getState().addToast("Cổ trùng đã bị trọng thương hư hại, không thể lập làm Bản Mệnh Cổ!", "error");
        return;
      }
      if (targetGu.rank > player.rank) {
        useGameStore.getState().addToast(
          `Không thể thiết lập Cổ trùng Rank ${targetGu.rank} vượt quá tu vi hiện tại của đạo hữu (Rank ${player.rank}) làm Bản Mệnh Cổ!`,
          "error"
        );
        return;
      }
    }
    const hadVital = player.gu_inventory?.some((g) => g.is_vital) || false;
    const confirmMsg = hadVital
      ? `Cảnh báo: Đạo hữu đang sở hữu một Bản Mệnh Cổ. Thiết lập Cổ trùng "${name}" làm Bản Mệnh Cổ mới sẽ hủy Bản Mệnh cũ và gây phản phệ khiến đạo hữu mất 50 HP!\n\nĐạo hữu chắc chắn muốn tiếp tục?`
      : `Đạo hữu muốn chọn Cổ trùng "${name}" làm Bản Mệnh Cổ chứ?`;

    if (await useGameStore.getState().showConfirm(confirmMsg)) {
      setSettingVitalId(instanceId);
      try {
        await onSetVital(instanceId);
      } finally {
        setSettingVitalId(null);
      }
    }
  };

  const materials = player.materials_inventory || {};
  const guList = player.gu_inventory || [];

  const isConsumableItem = (spec: ItemSpec) => {
    return spec.item_type === "Consumable" || spec.type === "Consumable" || spec.type === "SoulResource";
  };

  const handleFeedClick = async (instanceId: string) => {
    setFeedingId(instanceId);
    try {
      await onFeed(instanceId);
    } finally {
      setFeedingId(null);
    }
  };

  const handleEquipClick = async (instanceId: string, equip: boolean) => {
    if (!onEquipToggle) return;
    if (equip) {
      const targetGu = (player.gu_inventory || []).find((g) => g.instance_id === instanceId);
      if (targetGu) {
        if ((targetGu.refinement_progress ?? 100) < 100) {
          useGameStore.getState().addToast(`Cổ trùng chưa luyện hóa hoàn tất (${(targetGu.refinement_progress ?? 100).toFixed(0)}%/100%), cần Luyện Hóa trước khi trang bị!`, "error");
          return;
        }
        if ((targetGu.durability ?? 100) <= 0 || targetGu.status === "DAMAGED") {
          useGameStore.getState().addToast("Cổ trùng đang bị trọng thương hư hại (độ bền 0), cần Tu Bổ trước khi trang bị!", "error");
          return;
        }
      }
    }
    setEquippingId(instanceId);
    try {
      await onEquipToggle(instanceId, equip);
    } finally {
      setEquippingId(null);
    }
  };

  const handleUseItemClick = async (itemId: string) => {
    if (!onUseItem) return;
    setUsingId(itemId);
    try {
      await onUseItem(itemId);
    } finally {
      setUsingId(null);
    }
  };

  const handleUseMultipleItem = async () => {
    if (!useMultipleItemId || useMultipleItemQty < 1) return;
    const availableQty = Math.max(0, Number(materials[useMultipleItemId]) || 0);
    if (availableQty === 0) {
      setUseMultipleItemId(null);
      setUseMultipleItemQty(1);
      return;
    }
    if (useMultipleItemQty > availableQty) {
      setUseMultipleItemQty(availableQty);
      useGameStore.getState().addToast("Số lượng muốn dùng vượt quá vật phẩm hiện có", "info");
      return;
    }
    if (useMultipleItemQty > 100) {
      useGameStore.getState().addToast("Chỉ có thể sử dụng tối đa 100 vật phẩm một lúc", "info");
      return;
    }
    if (!onUseItems) return;

    const spec = itemDictionary[useMultipleItemId];
    const itemName = spec?.name || useMultipleItemId;
    const confirmMsg = `Xác nhận sử dụng ${useMultipleItemQty}x ${itemName}?`;
    if (!(await useGameStore.getState().showConfirm(confirmMsg))) return;

    const itemIds = Array(useMultipleItemQty).fill(useMultipleItemId);
    if (await onUseItems(itemIds)) {
      setUseMultipleItemId(null);
      setUseMultipleItemQty(1);
    }
  };

  const handleBatchDrop = async () => {
    const selectedIds = Object.keys(selectedGuIds).filter((id) => selectedGuIds[id]);
    if (selectedIds.length === 0) {
      useGameStore.getState().addToast("Đạo hữu chưa chọn Cổ trùng nào để thả.", "info");
      return;
    }
    const confirmMsg = `Xác nhận phóng sinh (thả) ${selectedIds.length} Cổ trùng đã chọn? Hành động này không thể hoàn tác.`;
    if (!(await useGameStore.getState().showConfirm(confirmMsg))) return;

    setDroppingId("batch");
    try {
      if (onDropGus) {
        await onDropGus(selectedIds);
      }
      setSelectedGuIds({});
      setIsBatchMode(false);
    } finally {
      setDroppingId(null);
    }
  };

  const handleUseMultipleGus = async (groupKey: string, instances: GuInstance[]) => {
    if (useMultipleGuQty < 1) return;
    if (!onUseGus) return;

    const eligibleInstances = instances.filter(isEligibleForUse);
    const qty = Math.min(useMultipleGuQty, eligibleInstances.length);
    if (qty === 0) {
      useGameStore.getState().addToast("Không có Cổ trùng nào đủ điều kiện để sử dụng.", "info");
      return;
    }

    const spec = guSpecFor(eligibleInstances[0].gu_id, eligibleInstances[0].rank);
    const guName = spec?.name || eligibleInstances[0].gu_id;
    const confirmMsg = `Xác nhận sử dụng ${qty}x ${guName}?`;
    if (!(await useGameStore.getState().showConfirm(confirmMsg))) return;

    const selectedIds = eligibleInstances.slice(0, qty).map(g => g.instance_id);
    setUsingGuId("batch");
    try {
      await onUseGus(selectedIds);
      setUseMultipleGuGroupKey(null);
      setUseMultipleGuQty(1);
    } finally {
      setUsingGuId(null);
    }
  };

  const isEligibleForDrop = (gu: GuInstance) => {
    return !gu.is_vital && !gu.equipped;
  };

  const isEligibleForUse = (gu: GuInstance) => {
    const spec = guSpecFor(gu.gu_id, gu.rank);
    if (!spec) return false;
    return spec.gu_type === "Consumable" && gu.status !== "DEAD" && gu.status !== "SEALED";
  };

  const isEligibleForCurrentAction = (gu: GuInstance) => {
    return isEligibleForDrop(gu);
  };

  // Keep material search focused on names; item details are available in the wiki.
  // Iterate player.materials_inventory rather than itemDictionary keys so items
  // still render with a fallback spec if the dictionary is incomplete or stale.
  const ownedMaterials = useMemo(() => {
    return Object.entries(materials)
      .filter(([, rawQty]) => Math.max(0, Number(rawQty) || 0) > 0)
      .map(([key, rawQty]) => {
        const qty = Math.max(0, Number(rawQty) || 0);
        const spec: ItemSpec = itemDictionary[key] ?? {
          id: key,
          name: key,
          item_type: "Material",
          rank: 1,
          rarity: 1,
          description: "Vật phẩm chưa có trong từ điển hiện tại.",
          base_price: 0,
          path: "",
        };
        return { key, spec, qty };
      });
  }, [itemDictionary, materials]);

  const filteredMaterials = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    return ownedMaterials.filter(({ key, spec }) => (spec.name || key).toLowerCase().includes(normalizedSearch));
  }, [ownedMaterials, searchTerm]);

  const allMaterialPaths = useMemo(() => Array.from(new Set(
    ownedMaterials.map(({ spec }) => spec.path).filter((path): path is string => Boolean(path))
  )).sort((a, b) => a.localeCompare(b)), [ownedMaterials]);
  const allMaterialRanks = useMemo(() => Array.from(new Set(
    ownedMaterials.map(({ spec }) => spec.rank || spec.rarity || 1)
  )).sort((a, b) => a - b), [ownedMaterials]);
  const visibleMaterials = useMemo(() => filteredMaterials.filter(({ spec }) => {
    if (materialFilter === "consumable" && !isConsumableItem(spec)) return false;
    if (materialFilter === "material" && isConsumableItem(spec)) return false;
    if (materialPath !== "all" && spec.path !== materialPath) return false;
    if (materialRank !== "all" && (spec.rank || spec.rarity || 1) !== Number(materialRank)) return false;
    return true;
  }), [filteredMaterials, materialFilter, materialPath, materialRank]);
  const totalMaterialCount = useMemo(() => Object.values(materials).reduce((sum, qty) => sum + Math.max(0, Number(qty) || 0), 0), [materials]);
  const equippedTotal = useMemo(() => guList.filter((gu) => gu.equipped).length, [guList]);
  const hungryTotal = useMemo(() => guList.filter((gu) => {
    const spec = guSpecFor(gu.gu_id, gu.rank);
    return spec && gu.status !== "DEAD" && gu.status !== "SEALED" && gu.hunger < spec.max_hunger;
  }).length, [guList]);

  // Dynamic filters calculation
  const allPaths = useMemo(() => {
    return Array.from(
      new Set(
        guList.map((gu) => {
          const spec = guSpecFor(gu.gu_id, gu.rank);
          return spec?.path && spec.path.length > 0 ? spec.path[0] : null;
        }).filter(Boolean)
      )
    ) as string[];
  }, [guList]);

  const allRanks = useMemo(() => {
    return Array.from(
      new Set(
        guList.map((gu) => gu.rank).filter((r): r is number => r !== undefined)
      )
    ).sort((a, b) => a - b);
  }, [guList]);

  // Filter Gu bugs matching searchTerm, path, and rank
  const filteredGus = useMemo(() => {
    return guList.filter((gu) => {
      const spec = guSpecFor(gu.gu_id, gu.rank) || {
        name: gu.gu_id,
        description: "Cổ trùng chưa được giải nghĩa.",
        path: [] as string[],
        gu_type: "",
      };
      const matchesSearch =
        spec.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        spec.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (spec.path && spec.path.some(p => p.toLowerCase().includes(searchTerm.toLowerCase()))) ||
        (spec.gu_type && spec.gu_type.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesPath = selectedPath === "all" || (spec.path && spec.path.includes(selectedPath));
      const matchesRank = selectedRank === "all" || (gu.rank !== undefined && gu.rank === parseInt(selectedRank, 10));

      return matchesSearch && matchesPath && matchesRank;
    });
  }, [guList, searchTerm, selectedPath, selectedRank]);

  const eligibleGus = useMemo(() => {
    return filteredGus.filter(isEligibleForCurrentAction);
  }, [filteredGus]);

  const selectedEligibleCount = useMemo(() => {
    return eligibleGus.filter(g => selectedGuIds[g.instance_id]).length;
  }, [eligibleGus, selectedGuIds]);

  const isAllEligibleSelected = eligibleGus.length > 0 && selectedEligibleCount === eligibleGus.length;
  // Not used for Gu use mode anymore – only for batch drop

  const guGroups = useMemo(() => {
    const groupsMap: Record<string, GuInstance[]> = {};
    filteredGus.forEach((gu) => {
      const groupKey = `${gu.gu_id}::${gu.rank ?? 0}`;
      if (!groupsMap[groupKey]) {
        groupsMap[groupKey] = [];
      }
      groupsMap[groupKey].push(gu);
    });

    const statusPriority = {
      'ACTIVE': 1,
      'SLEEPING': 2,
      'SEALED': 3,
      'DYING': 4,
      'DEAD': 5
    };

    const groups = Object.entries(groupsMap).map(([groupKey, instances]) => {
      const [guId, rankStr] = groupKey.split("::");
      const groupRank = parseInt(rankStr, 10) || 0;
      const spec = (guSpecFor(guId, groupRank) || {
        id: guId,
        name: guId,
        rank: groupRank || 1,
        path: ["Unknown Path"],
        gu_type: "Phàm Cổ",
        base_mana_cost: 0,
        effects: {},
        hunger_rate: 0,
        food_types: ["unknown"],
        max_hunger: 100,
        description: "Cổ trùng chưa được giải nghĩa.",
      }) as GuSpec;

      const instancesCopy = [...instances];
      instancesCopy.sort((a, b) => {
        if (a.is_vital !== b.is_vital) return a.is_vital ? -1 : 1;
        if (a.equipped !== b.equipped) return a.equipped ? -1 : 1;
        const pA = statusPriority[a.status as keyof typeof statusPriority] || 9;
        const pB = statusPriority[b.status as keyof typeof statusPriority] || 9;
        if (pA !== pB) return pA - pB;
        return b.hunger - a.hunger;
      });

      const hasVital = instancesCopy.some(inst => inst.is_vital);
      const activeCount = instancesCopy.filter(inst => inst.status === "ACTIVE").length;
      const sleepingCount = instancesCopy.filter(inst => inst.status === "SLEEPING").length;
      const sealedCount = instancesCopy.filter(inst => inst.status === "SEALED").length;
      const dyingCount = instancesCopy.filter(inst => inst.status === "DYING").length;
      const deadCount = instancesCopy.filter(inst => inst.status === "DEAD").length;
      const equippedCount = instancesCopy.filter(inst => inst.equipped).length;

      return {
        guId,
        groupKey,
        groupRank,
        spec,
        instances: instancesCopy,
        hasVital,
        activeCount,
        sleepingCount,
        sealedCount,
        dyingCount,
        deadCount,
        equippedCount,
      };
    });

    groups.sort((a, b) => {
      if (a.hasVital !== b.hasVital) return a.hasVital ? -1 : 1;
      const aEquipped = a.equippedCount > 0;
      const bEquipped = b.equippedCount > 0;
      if (aEquipped !== bEquipped) return aEquipped ? -1 : 1;
      if (b.spec.rank !== a.spec.rank) return b.spec.rank - a.spec.rank;
      return a.spec.name.localeCompare(b.spec.name);
    });

    return groups;
  }, [filteredGus]);

  const { equippedGroups, restGroups, equippedBugCount, restBugCount } = useMemo(() => {
    const equipped = guGroups.filter(g => g.equippedCount > 0);
    const rest = guGroups.filter(g => g.instances.length > g.equippedCount);
    const eqCount = guGroups.reduce((sum, g) => sum + g.equippedCount, 0);
    const rCount = guGroups.reduce((sum, g) => sum + (g.instances.length - g.equippedCount), 0);
    return {
      equippedGroups: equipped,
      restGroups: rest,
      equippedBugCount: eqCount,
      restBugCount: rCount,
    };
  }, [guGroups]);

  const handleSelectAllToggle = () => {
    const newSelected = { ...selectedGuIds };
    if (isAllEligibleSelected) {
      eligibleGus.forEach(g => {
        newSelected[g.instance_id] = false;
      });
    } else {
      eligibleGus.forEach(g => {
        newSelected[g.instance_id] = true;
      });
    }
    setSelectedGuIds(newSelected);
  };

  const inspectedGroup = useMemo(() => {
    if (!inspectedGroupKey) return null;
    return guGroups.find((g) => g.groupKey === inspectedGroupKey) || null;
  }, [guGroups, inspectedGroupKey]);

  const showMaterials = selectedTab === "material";
  const showGus = selectedTab === "gu";

  return (
    <div className="relative glass-panel-gold rounded-3xl p-3 sm:p-6 w-full space-y-4 sm:space-y-6 overflow-hidden">
      {/* Header */}
      <div className="relative isolate flex flex-col gap-3 overflow-hidden rounded-2xl border border-amber-900/25 bg-gradient-to-r from-amber-950/35 via-zinc-950/35 to-transparent px-3 pb-4 pt-3 sm:flex-row sm:items-center sm:justify-between">
        <img src={selectedTab === "material" ? "/assets/world/spirit-herb.webp" : "/assets/world/spirit-beast.webp"} alt="" aria-hidden="true" loading="lazy" className="pointer-events-none absolute -right-4 -top-8 h-40 w-52 object-contain opacity-55 sm:h-48 sm:w-64" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-r from-zinc-950/5 via-zinc-950/10 to-zinc-950/35" />
        <div className="relative z-[1] flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/20 to-orange-950/60 shadow-[inset_0_1px_0_rgba(255,255,255,.08)]">
            <Sparkles className="w-5 h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-zinc-100 font-serif tracking-wide">Bách Bảo Nang</h3>
              <span className="hidden sm:inline rounded-full border border-zinc-700/70 bg-zinc-950/60 px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider text-zinc-500">Túi đồ</span>
            </div>
            <p className="text-[10px] text-zinc-500">Quản lý Cổ trùng, vật phẩm và tài nguyên</p>
            {hungryTotal > 0 && <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-rose-900/50 bg-rose-950/30 px-2 py-0.5 text-[9px] font-semibold text-rose-300"><Wine className="h-3 w-3" />{hungryTotal} Cổ trùng cần cho ăn</span>}
          </div>
        </div>
        <div className="relative z-[1] grid grid-cols-3 gap-1.5 sm:flex sm:gap-2">
          <div className="rounded-xl border border-amber-900/30 bg-zinc-950/55 px-2.5 py-2 text-center sm:min-w-[86px]">
            <div className="text-sm font-bold font-mono text-amber-300">{guList.length}</div>
            <div className="text-[8px] uppercase tracking-wider text-zinc-500">Cổ trùng</div>
          </div>
          <div className="rounded-xl border border-emerald-900/30 bg-zinc-950/55 px-2.5 py-2 text-center sm:min-w-[86px]">
            <div className="text-sm font-bold font-mono text-emerald-300">{equippedTotal}</div>
            <div className="text-[8px] uppercase tracking-wider text-zinc-500">Xuất trận</div>
          </div>
          <div className="rounded-xl border border-sky-900/30 bg-zinc-950/55 px-2.5 py-2 text-center sm:min-w-[86px]">
            <div className="text-sm font-bold font-mono text-sky-300">{totalMaterialCount}</div>
            <div className="text-[8px] uppercase tracking-wider text-zinc-500">Vật phẩm</div>
          </div>
        </div>
      </div>

      {/* Filter and Search controls */}
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 bg-zinc-950/80 p-1.5 rounded-2xl border border-zinc-900">
          <button
            onClick={() => setSelectedTab("gu")}
            className={`flex items-center justify-center gap-1 sm:gap-2 text-[11px] sm:text-xs min-h-11 py-2 px-1.5 sm:px-3 rounded-xl font-mono font-semibold whitespace-nowrap transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] ${selectedTab === "gu"
                ? "bg-gradient-to-r from-amber-500/15 to-orange-500/5 text-amber-300 border border-amber-500/30 shadow-inner"
                : "text-zinc-500 hover:text-zinc-300"
              }`}
          >
            <Flower2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" /> Cổ Trùng <span className="rounded-full bg-black/25 px-1.5 py-0.5 text-[9px]">{guList.length}</span>
          </button>
          <button
            onClick={() => setSelectedTab("material")}
            className={`flex items-center justify-center gap-1 sm:gap-2 text-[11px] sm:text-xs min-h-11 py-2 px-1.5 sm:px-3 rounded-xl font-mono font-semibold whitespace-nowrap transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] ${selectedTab === "material"
                ? "bg-gradient-to-r from-sky-500/15 to-cyan-500/5 text-sky-300 border border-sky-500/30 shadow-inner"
                : "text-zinc-500 hover:text-zinc-300"
              }`}
          >
            <Gem className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" /> Vật Phẩm <span className="rounded-full bg-black/25 px-1.5 py-0.5 text-[9px]">{totalMaterialCount}</span>
          </button>
          <button
            onClick={() => setSelectedTab("killer-moves")}
            className={`flex items-center justify-center text-[11px] sm:text-xs min-h-11 py-2 px-1.5 sm:px-3 rounded-xl font-mono font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] ${selectedTab === "killer-moves"
                ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                : "text-zinc-500 hover:text-zinc-300"
              }`}
          >
            Sát Chiêu
          </button>
        </div>

        {/* Search bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-zinc-650 absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder={selectedTab === "material" ? "Tìm vật phẩm theo tên..." : "Tìm kiếm theo tên hoặc mô tả..."}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full min-h-11 bg-zinc-950/40 border border-zinc-900 focus:border-amber-500/50 outline-none text-xs text-zinc-200 placeholder-zinc-650 pl-10 pr-11 py-2.5 rounded-xl transition-colors font-mono"
          />
          {searchTerm && <button type="button" onClick={() => setSearchTerm("")} aria-label="Xóa tìm kiếm" className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-white">×</button>}
        </div>

        {/* Dynamic Filters for Gu bugs */}
        {selectedTab === "gu" && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 relative">
                <select
                  value={selectedPath}
                  onChange={(e) => setSelectedPath(e.target.value)}
                  className="w-full min-h-11 bg-zinc-950/40 border border-zinc-900 focus:border-amber-500/50 outline-none text-xs text-zinc-300 px-3 py-2 rounded-xl transition-colors font-mono cursor-pointer appearance-none"
                  style={{
                    backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%23a1a1aa' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'></polyline></svg>")`,
                    backgroundRepeat: 'no-repeat',
                    backgroundPosition: 'right 12px center',
                    backgroundSize: '14px'
                  }}
                >
                  <option value="all">Tất cả Lưu Phái</option>
                  {allPaths.map(path => (
                    <option key={path} value={path}>{translatePath(path)}</option>
                  ))}
                </select>
              </div>
              <div className="flex-1 relative">
                <select
                  value={selectedRank}
                  onChange={(e) => setSelectedRank(e.target.value)}
                  className="w-full min-h-11 bg-zinc-950/40 border border-zinc-900 focus:border-amber-500/50 outline-none text-xs text-zinc-300 px-3 py-2 rounded-xl transition-colors font-mono cursor-pointer appearance-none"
                  style={{
                    backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%23a1a1aa' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'></polyline></svg>")`,
                    backgroundRepeat: 'no-repeat',
                    backgroundPosition: 'right 12px center',
                    backgroundSize: '14px'
                  }}
                >
                  <option value="all">Tất cả Bậc (Rank)</option>
                  {allRanks.map(rank => (
                    <option key={rank} value={rank}>Bậc {rank}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Sub-tab selection: Đang Trang Bị vs Còn Lại */}
            <div className="flex gap-2 bg-zinc-950/60 p-1.5 rounded-xl border border-zinc-900">
              <button
                type="button"
                onClick={() => handleSubTabChange("equipped")}
                className={`flex-1 text-xs py-2 rounded-lg font-mono font-medium transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center justify-center gap-2 cursor-pointer ${
                  guSubTab === "equipped"
                    ? "bg-emerald-950/40 text-emerald-400 border border-emerald-500/30 font-bold shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/40"
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Đang Trang Bị</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-950/80 text-emerald-300 border border-emerald-800/40 font-mono">
                  {equippedBugCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSubTabChange("rest")}
                className={`flex-1 text-xs py-2 rounded-lg font-mono font-medium transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center justify-center gap-2 cursor-pointer ${
                  guSubTab === "rest"
                    ? "bg-amber-950/40 text-amber-400 border border-amber-500/30 font-bold shadow-sm"
                    : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/40"
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>Rảnh Rỗi</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-950/80 text-amber-300 border border-amber-800/40 font-mono">
                  {restBugCount}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Materials Inventory section */}
      {showMaterials && (
        <div className="space-y-2 text-left">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest block font-bold">Kho vật phẩm</span>
              <span className="text-[10px] text-zinc-400">{visibleMaterials.length} loại · {totalMaterialCount} món</span>
            </div>
            {/* View Mode Toggle */}
            <div className="flex items-center gap-0.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 p-2 sm:p-1.5 rounded-lg text-xs font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center justify-center gap-1 cursor-pointer ${
                  viewMode === "grid"
                    ? "bg-sky-500/20 text-sky-300 border border-sky-500/40 shadow-sm"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
                title="Dạng Ô Lưới RPG"
              >
                <LayoutGrid className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="text-[10px] hidden sm:inline">Ô Lưới</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 p-2 sm:p-1.5 rounded-lg text-xs font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center justify-center gap-1 cursor-pointer ${
                  viewMode === "list"
                    ? "bg-sky-500/20 text-sky-300 border border-sky-500/40 shadow-sm"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
                title="Dạng Danh Sách"
              >
                <List className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                <span className="text-[10px] hidden sm:inline">Danh Sách</span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={materialPath}
                onChange={(e) => setMaterialPath(e.target.value)}
                aria-label="Lọc vật phẩm theo lưu phái"
                className="min-h-9 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 text-[10px] font-mono text-zinc-300 outline-none focus:border-sky-500/50"
              >
                <option value="all">Mọi Lưu Phái</option>
                {allMaterialPaths.map(path => <option key={path} value={path}>{translatePath(path)}</option>)}
              </select>
              <select
                value={materialRank}
                onChange={(e) => setMaterialRank(e.target.value)}
                aria-label="Lọc vật phẩm theo rank"
                className="min-h-9 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2.5 text-[10px] font-mono text-zinc-300 outline-none focus:border-sky-500/50"
              >
                <option value="all">Tất cả rank</option>
                {allMaterialRanks.map(rank => <option key={rank} value={rank}>Rank {rank}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950/60 p-1">
              {([["all", "Tất cả"], ["consumable", "Tiêu hao"], ["material", "Khác"]] as const).map(([filter, label]) => (
                <button key={filter} type="button" onClick={() => setMaterialFilter(filter)} className={`min-h-9 rounded-lg px-2.5 text-[9px] font-mono font-semibold transition-colors ${materialFilter === filter ? "border border-sky-500/30 bg-sky-500/10 text-sky-300" : "text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200"}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {visibleMaterials.length === 0 ? (
            <div className="flex min-h-36 flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-950/35 px-4 text-center">
              <Gem className="mb-2 h-6 w-6 text-zinc-700" />
              <span className="text-xs font-semibold text-zinc-400">{filteredMaterials.length === 0 ? "Kho đồ đang trống" : "Không có vật phẩm trong mục này"}</span>
              <span className="mt-1 text-[10px] text-zinc-600">Vật phẩm thu thập được sẽ xuất hiện tại đây.</span>
            </div>
          ) : viewMode === "grid" ? (
            /* RPG Grid Mode for Materials */
            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2 sm:gap-2.5">
              {visibleMaterials.map(({ key, spec, qty }) => {
                const isConsumable = isConsumableItem(spec);
                const rarity = spec.rank || spec.rarity || 1;
                const rarityBorder = rarity >= 5 ? "border-fuchsia-500/50 bg-fuchsia-950/20 hover:border-fuchsia-400" :
                  rarity >= 4 ? "border-amber-500/50 bg-amber-950/20 hover:border-amber-400" :
                  rarity >= 3 ? "border-sky-500/50 bg-sky-950/20 hover:border-sky-400" :
                  rarity >= 2 ? "border-emerald-500/50 bg-emerald-950/20 hover:border-emerald-400" :
                  "border-zinc-800 bg-zinc-900/60 hover:border-zinc-700";

                return (
                  <div
                    key={key}
                    onClick={() => setInspectedMaterialKey(key)}
                    className={`aspect-square rounded-2xl border flex flex-col items-center justify-center relative p-1 cursor-pointer select-none group hover:-translate-y-0.5 hover:shadow-lg transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] ${rarityBorder}`}
                  >
                    <div className="absolute top-1 left-1.5 flex items-center gap-0.5">
                      <span className="text-[8px] font-mono font-bold text-zinc-400">
                        R{rarity}
                      </span>
                    </div>

                    {isConsumable && (
                      <span className="absolute top-1 right-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" title="Tiêu hao" />
                    )}

                    <img
                      src={getItemIconUrl(spec)}
                      alt={spec.name}
                      loading="lazy"
                      decoding="async"
                      className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow group-hover:scale-105 transition-transform"
                    />

                    <span className="text-[9px] font-mono text-zinc-300 truncate w-full px-1 text-center mt-0.5">
                      {spec.name}
                    </span>

                    <span className="absolute bottom-1 right-1 text-[9px] font-mono font-bold px-1 py-0.2 rounded-md bg-zinc-950/90 text-amber-300 border border-zinc-800 shadow-sm">
                      ×{qty}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid items-start gap-2.5 sm:gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 12rem), 1fr))" }}>
              {visibleMaterials.map(({ key, spec, qty }) => {
                const isConsumable = isConsumableItem(spec);
                const isUsing = usingId === key;
                const rarity = spec.rank || spec.rarity || 1;
                const rarityStyle = rarity >= 5 ? "border-fuchsia-500/40 bg-fuchsia-950/20 text-fuchsia-200" : rarity >= 4 ? "border-amber-500/35 bg-amber-950/20 text-amber-200" : rarity >= 3 ? "border-sky-500/35 bg-sky-950/20 text-sky-200" : rarity >= 2 ? "border-emerald-500/30 bg-emerald-950/20 text-emerald-200" : "border-zinc-700 bg-zinc-900/60 text-zinc-200";
                return (
                  <div
                    key={key}
                    className={`group flex min-w-0 flex-col overflow-hidden rounded-xl border transition-colors ${rarityStyle}`}
                  >
                    <div className="flex min-h-[4.25rem] w-full items-start gap-2 px-3 py-2 text-left">
                      <img src={getItemIconUrl(spec)} alt="" loading="lazy" decoding="async" className="h-10 w-10 shrink-0 rounded-lg bg-black/25 object-contain p-0.5" />
                      <div className="min-w-0 flex-1">
                        <span className="block whitespace-normal break-words text-[11px] font-semibold leading-snug">{spec.name}</span>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="rounded-md bg-black/20 px-1.5 py-0.5 text-[10px] font-bold">×{qty}</span>
                          {isConsumable && <span className="text-[9px] font-medium text-emerald-300/80">Tiêu hao</span>}
                        </div>
                      </div>
                    </div>
                    {isConsumable && useMultipleItemId !== key && (onUseItem || (onUseItems && qty > 1)) && (
                      <div className="grid grid-cols-2 gap-1.5 px-2 pb-2">
                        {onUseItem && (
                          <button
                            type="button"
                            onClick={() => handleUseItemClick(key)}
                            disabled={actionLoading || isUsing}
                            aria-label={"Dùng 1 " + spec.name}
                            className={`min-h-9 rounded-lg border border-emerald-700/40 bg-emerald-600/90 px-2 text-[10px] font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 ${qty === 1 || !onUseItems ? "col-span-2" : ""}`}
                          >
                            {isUsing ? "Đang dùng…" : qty > 1 ? "Dùng 1" : "Dùng"}
                          </button>
                        )}
                        {onUseItems && qty > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setUseMultipleItemId(key);
                              setUseMultipleItemQty(1);
                            }}
                            disabled={actionLoading}
                            aria-label={"Dùng nhiều " + spec.name}
                            className={`min-h-9 rounded-lg border border-amber-800/40 bg-amber-950/30 px-2 text-[9px] font-bold text-amber-300 transition-colors hover:bg-amber-900/40 disabled:opacity-50 ${!onUseItem ? "col-span-2" : ""}`}
                          >
                            Dùng nhiều
                          </button>
                        )}
                      </div>
                    )}
                    {/* Quantity picker for multi-use */}
                    {useMultipleItemId === key && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-emerald-900/30 bg-emerald-950/10 p-2">
                        <span className="text-[9px] text-emerald-400 font-mono font-bold whitespace-nowrap">SL</span>
                        <input
                          type="number"
                          aria-label={"Số lượng " + spec.name + " muốn dùng"}
                          min={1}
                          max={Math.min(qty, 100)}
                          value={useMultipleItemQty}
                          onChange={(e) => setUseMultipleItemQty(Math.max(1, Math.min(qty, 100, parseInt(e.target.value) || 1)))}
                          className="w-12 bg-zinc-950 border border-emerald-900/50 text-emerald-300 text-xs font-mono text-center py-1 rounded-lg outline-none focus:border-emerald-500/60"
                        />
                        <span className="text-[9px] text-zinc-500 font-mono">/ {qty}</span>
                        <button
                          type="button"
                          onClick={() => setUseMultipleItemQty(Math.min(qty, 100))}
                          className="text-[9px] py-1 px-1.5 bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200 rounded font-mono cursor-pointer"
                        >
                          Tất cả
                        </button>
                        <button
                          type="button"
                          onClick={handleUseMultipleItem}
                          disabled={actionLoading}
                          className="text-[9px] font-bold py-1 px-2 bg-emerald-600 text-white hover:bg-emerald-500 rounded font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer shadow-[0_0_8px_rgba(16,185,129,0.2)]"
                        >
                          Xác nhận
                        </button>
                        <button
                          type="button"
                          onClick={() => { setUseMultipleItemId(null); setUseMultipleItemQty(1); }}
                          className="text-[9px] py-1 px-2 bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200 rounded font-mono cursor-pointer"
                        >
                          Hủy
                        </button>
                      </div>
                    )}

                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Gu Bug list section */}
      {showGus && (
        <div className="space-y-6 text-left">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-900 pb-3">
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest block font-bold">
                Cổ Trùng Sở Hữu ({filteredGus.length} / {guList.length} con)
              </span>
              <div className="flex items-center gap-0.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`p-1.5 rounded-lg text-xs font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center gap-1 cursor-pointer ${
                    viewMode === "grid"
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm"
                      : "text-zinc-500 hover:text-zinc-300"
                  }`}
                  title="Dạng Ô Lưới RPG"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline text-[10px] font-bold">Ô Lưới</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={`p-1.5 rounded-lg text-xs font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center gap-1 cursor-pointer ${
                    viewMode === "list"
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm"
                      : "text-zinc-500 hover:text-zinc-300"
                  }`}
                  title="Dạng Danh Sách"
                >
                  <List className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline text-[10px] font-bold">Danh Sách</span>
                </button>
              </div>
            </div>

            {(onDropGus || onUseGus) && filteredGus.length > 0 && (
              <div className="flex items-center gap-2">
                {isBatchMode ? (
                  <>
                    <label className="flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer font-mono select-none">
                      <input
                        type="checkbox"
                        checked={isAllEligibleSelected}
                        onChange={handleSelectAllToggle}
                        className="rounded border-zinc-850 bg-zinc-950 text-amber-550 focus:ring-amber-500/50"
                      />
                      Chọn tất cả ({eligibleGus.length})
                    </label>

                    <button
                      type="button"
                      disabled={selectedEligibleCount === 0 || droppingId === "batch"}
                      onClick={handleBatchDrop}
                      className={`text-[10px] font-bold py-1 px-3 rounded-lg font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] ${
                        selectedEligibleCount > 0
                          ? "bg-rose-600 text-white hover:bg-rose-500 cursor-pointer shadow-[0_0_8px_rgba(239,68,68,0.2)]"
                          : "bg-zinc-900 text-zinc-600 border border-zinc-850 cursor-not-allowed"
                      }`}
                    >
                      {droppingId === "batch"
                        ? "Đang thả..."
                        : `Thả Đã Chọn (${selectedEligibleCount})`}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGuIds({});
                        setIsBatchMode(false);
                      }}
                      className="text-[10px] font-medium py-1 px-2.5 bg-zinc-900 hover:bg-zinc-850 text-zinc-400 hover:text-zinc-200 border border-zinc-800 rounded-lg font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                    >
                      Hủy
                    </button>
                  </>
                ) : (
                  <>
                    {(onFeedAll || onFeedGroup) && (
                      <button
                        type="button"
                        disabled={actionLoading || feedingAll}
                        onClick={handleFeedAllClick}
                        className="text-[10px] font-bold py-1 px-2.5 bg-emerald-950/20 text-emerald-400 border border-emerald-900 hover:bg-emerald-950/40 rounded-lg font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer disabled:opacity-50"
                      >
                        {feedingAll ? "🌱 Đang Cho Ăn..." : "🌱 Cho Ăn Tất Cả"}
                      </button>
                    )}
                    {guSubTab === "equipped" && (
                      <button
                        type="button"
                        disabled={actionLoading || unequippingAll || equippedBugCount === 0}
                        onClick={handleUnequipAllClick}
                        className="text-[10px] font-bold py-1 px-2.5 bg-amber-950/20 text-amber-400 border border-amber-900 hover:bg-amber-950/40 rounded-lg font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer disabled:opacity-50"
                      >
                        {unequippingAll ? "🛡️ Đang Tháo..." : "🛡️ Tháo Tất Cả"}
                      </button>
                    )}
                    {player.rank >= 6 && guSubTab === "rest" && (
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={async () => {
                          await useGameStore.getState().depositAllHealthyGus();
                        }}
                        className="text-[10px] font-bold py-1 px-2.5 bg-amber-950/20 text-amber-400 border border-amber-900 hover:bg-amber-950/40 rounded-lg font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer disabled:opacity-50"
                        title="Chuyển tất cả phàm cổ lành lặn không trang bị vào đàn nuôi dưỡng Tiên Khiếu"
                      >
                        📥 Thả Vào Đàn
                      </button>
                    )}
                    {onDropGus && guSubTab === "rest" && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsBatchMode(true);
                        }}
                        className="text-[10px] font-bold py-1 px-2.5 bg-rose-950/20 text-rose-400 border border-rose-900 hover:bg-rose-950/40 rounded-lg font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                      >
                        🗑️ Thả Hàng Loạt
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {filteredGus.length === 0 ? (
            <div className="text-center py-6 border border-dashed border-zinc-900 rounded-2xl text-[10px] text-zinc-600 italic">
              Không tìm thấy Cổ trùng nào khớp.
            </div>
          ) : (
            (() => {
              const renderGuSlot = (group: typeof guGroups[number]) => {
                const { spec, instances, hasVital, equippedCount } = group;
                const totalCount = instances.length;
                const isSelected = inspectedGroupKey === group.groupKey;
                const rankColors = getGuRankColor(spec.rank);
                const iconUrl = getGuIconUrl(spec.id, spec.name, spec.image_url);

                const hasHunger = spec.gu_type !== "Consumable" || (spec.max_hunger && spec.max_hunger > 0);
                const minHunger = Math.min(...instances.map((i) => i.hunger));
                const maxHunger = spec.max_hunger || 100;
                const hungerPercent = hasHunger
                  ? Math.min(100, Math.max(0, (minHunger / maxHunger) * 100))
                  : 0;

                const minRefinement = Math.min(...instances.map((i) => i.refinement_progress ?? 100));
                const minDurability = Math.min(...instances.map((i) => i.durability ?? 100));
                const hasUnrefined = spec.gu_type !== "Consumable" && minRefinement < 100;
                const isDamaged = spec.gu_type !== "Consumable" && (minDurability < 100 || instances.some((i) => i.status === "DAMAGED"));
                const isCriticallyDamaged = spec.gu_type !== "Consumable" && (minDurability < 20 || instances.some((i) => i.status === "DAMAGED"));

                const sleepingCount = instances.filter((i) => i.status === "SLEEPING").length;
                const sealedCount = instances.filter((i) => i.status === "SEALED").length;
                const dyingCount = instances.filter((i) => i.status === "DYING").length;
                const deadCount = instances.filter((i) => i.status === "DEAD").length;

                const eligibleGrpGus = instances.filter(isEligibleForCurrentAction);
                const grpSelectedCount = eligibleGrpGus.filter((g) => selectedGuIds[g.instance_id]).length;
                const isAllGrpSelected = eligibleGrpGus.length > 0 && grpSelectedCount === eligibleGrpGus.length;

                const handleGroupSelectToggle = () => {
                  const newSelected = { ...selectedGuIds };
                  if (isAllGrpSelected) {
                    eligibleGrpGus.forEach((g) => {
                      newSelected[g.instance_id] = false;
                    });
                  } else {
                    eligibleGrpGus.forEach((g) => {
                      newSelected[g.instance_id] = true;
                    });
                  }
                  setSelectedGuIds(newSelected);
                };

                return (
                  <button
                    key={group.groupKey}
                    type="button"
                    onClick={() => {
                      if (isBatchMode) {
                        handleGroupSelectToggle();
                      } else {
                        setInspectedGroupKey(group.groupKey);
                      }
                    }}
                    className={`group relative aspect-square w-full rounded-2xl border-2 p-1.5 flex flex-col items-center justify-center transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer select-none overflow-hidden ${
                      isSelected
                        ? "border-amber-400 ring-2 ring-amber-400/90 bg-amber-950/40 shadow-[0_0_18px_rgba(251,191,36,0.5)] scale-[1.04]"
                        : isCriticallyDamaged
                        ? "border-rose-500/80 shadow-[0_0_12px_rgba(244,63,94,0.35)] bg-rose-950/20"
                        : hasUnrefined
                        ? "border-purple-500/70 shadow-[0_0_10px_rgba(168,85,247,0.25)] bg-purple-950/20"
                        : `${rankColors.border} ${rankColors.glow} ${rankColors.bgGradient} hover:scale-[1.03] hover:border-amber-400/80`
                    } ${hasVital ? "ring-2 ring-amber-400/80 shadow-[0_0_12px_rgba(245,158,11,0.35)]" : ""}`}
                    title={`${spec.name} (Bậc ${spec.rank})
Độ no: ${minHunger}/${maxHunger} (${Math.round(hungerPercent)}%)
${spec.gu_type !== "Consumable" ? `Độ bền: ${Math.round(minDurability)}/100\n` : ""}${hasUnrefined ? `Luyện hóa: ${minRefinement.toFixed(1)}% (Chưa hoàn tất)\n` : ""}Bấm xem thông tin & thao tác`}
                  >
                    {/* Inner subtle glow/border */}
                    <div className="pointer-events-none absolute inset-0 rounded-2xl border border-white/5 z-0" />

                    {/* Gu Icon */}
                    <img
                      src={iconUrl}
                      alt={spec.name}
                      className="h-10 w-10 sm:h-12 sm:w-12 object-contain z-10 drop-shadow-[0_4px_8px_rgba(0,0,0,0.9)] group-hover:scale-110 transition-transform mb-1"
                    />

                    {/* Top Left Badges */}
                    {isBatchMode && eligibleGrpGus.length > 0 ? (
                      <div className="absolute top-1.5 left-1.5 z-20">
                        <input
                          type="checkbox"
                          checked={isAllGrpSelected}
                          readOnly
                          className="rounded border-zinc-800 bg-zinc-950 text-amber-500 focus:ring-amber-500/50 cursor-pointer pointer-events-none"
                        />
                      </div>
                    ) : (
                      <div className="absolute top-1 left-1 z-20 flex items-center gap-1">
                        {hasVital && (
                          <div
                            className="flex items-center justify-center rounded-full bg-amber-500 text-zinc-950 p-0.5 shadow-sm"
                            title="Bản Mệnh Cổ"
                          >
                            <Sparkles className="w-2.5 h-2.5 text-zinc-950" />
                          </div>
                        )}
                        {equippedCount > 0 && !hasVital && (
                          <div
                            className="rounded bg-emerald-950/90 text-emerald-400 border border-emerald-500/50 px-1 py-0.2 text-[8px] font-mono font-bold leading-none"
                            title={`Đang Xuất Trận (${equippedCount})`}
                          >
                            ⚔️
                          </div>
                        )}
                        {hasUnrefined && (
                          <div
                            className="rounded bg-purple-950/90 text-purple-300 border border-purple-500/60 px-1 py-0.2 text-[8px] font-mono font-bold leading-none shadow"
                            title={`Tiến độ Luyện Hóa: ${minRefinement.toFixed(0)}% (chưa thuần phục)`}
                          >
                            🔥 {Math.floor(minRefinement)}%
                          </div>
                        )}
                      </div>
                    )}

                    {/* Top Right Badges (Rank & Damage Alert) */}
                    <div className="absolute top-1 right-1 z-20 flex items-center gap-1">
                      {isCriticallyDamaged && (
                        <span className="text-[9px] leading-none animate-pulse" title="Cổ trùng bị trọng thương hư hại!">
                          🩹
                        </span>
                      )}
                      <span className="text-[8px] font-mono font-bold px-1 py-0.2 rounded bg-black/80 text-amber-300 border border-amber-500/30 leading-none">
                        B.{spec.rank}
                      </span>
                    </div>

                    {/* Status Emojis & Quantity (above progress bars) */}
                    <div className="absolute bottom-3.5 inset-x-2 z-20 flex items-center justify-between leading-none pointer-events-none">
                      <div className="flex items-center gap-0.5">
                        {sleepingCount > 0 && <span className="text-[9px]" title="Ngủ đông">💤</span>}
                        {sealedCount > 0 && <span className="text-[9px]" title="Phong ấn">🔒</span>}
                        {dyingCount > 0 && <span className="text-[9px] animate-pulse" title="Hấp hối">💀</span>}
                        {deadCount > 0 && <span className="text-[9px]" title="Đã chết">🪦</span>}
                      </div>
                      {totalCount > 1 && (
                        <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-black/85 text-zinc-200 border border-zinc-800 leading-none shadow">
                          x{totalCount}
                        </span>
                      )}
                    </div>

                    {/* Bottom Progress Bars Container */}
                    <div className="absolute bottom-1.5 inset-x-2 z-20 flex flex-col gap-0.5 pointer-events-none">
                      {/* Hunger Bar - Clear, visible, inset from corners */}
                      {hasHunger && (
                        <div
                          className="h-1.5 w-full bg-black/90 rounded-full overflow-hidden border border-zinc-800 shadow-sm"
                          title={`Độ no: ${Math.round(minHunger)}/${maxHunger} (${Math.round(hungerPercent)}%)`}
                        >
                          <div
                            className={`h-full rounded-full transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] duration-300 ${
                              hungerPercent < 20
                                ? "bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.8)] animate-pulse"
                                : hungerPercent < 50
                                ? "bg-amber-400 shadow-[0_0_4px_rgba(251,191,36,0.5)]"
                                : "bg-emerald-400"
                            }`}
                            style={{ width: `${Math.max(4, hungerPercent)}%` }}
                          />
                        </div>
                      )}

                      {/* Durability Bar (shows when damaged < 100) */}
                      {isDamaged && (
                        <div
                          className="h-1 w-full bg-black/90 rounded-full overflow-hidden border border-zinc-800 shadow-sm"
                          title={`Độ bền: ${Math.round(minDurability)}/100`}
                        >
                          <div
                            className={`h-full rounded-full transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] duration-300 ${
                              minDurability < 20
                                ? "bg-rose-600 animate-pulse shadow-[0_0_6px_rgba(225,29,72,0.8)]"
                                : minDurability < 50
                                ? "bg-amber-400"
                                : "bg-cyan-400"
                            }`}
                            style={{ width: `${Math.max(4, Math.min(100, minDurability))}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </button>
                );
              };

              const renderEmptySlots = (currentCount: number, minSlots = 16) => {
                const needed = Math.max(0, minSlots - currentCount);
                if (needed <= 0) return null;
                return Array.from({ length: needed }).map((_, idx) => (
                  <div
                    key={`empty-slot-${idx}`}
                    className="aspect-square w-full rounded-2xl border border-dashed border-zinc-900/60 bg-zinc-950/20 flex items-center justify-center text-zinc-800/60 select-none"
                  >
                    <span className="text-zinc-800/50 text-xs">❖</span>
                  </div>
                ));
              };

              const renderGroup = ({
                guId,
                groupKey,
                spec,
                instances,
                hasVital,
                activeCount,
                sleepingCount,
                sealedCount,
                dyingCount,
                deadCount,
                equippedCount,
              }: typeof guGroups[number]) => {
                    const isExpanded = !!expandedGroups[groupKey];
                    const totalCount = instances.length;
                    const singleGu = totalCount === 1 ? instances[0] : undefined;
                    const guImageStyle = spec.image_url ? { backgroundImage: `linear-gradient(180deg, rgba(9,9,11,.02), rgba(9,9,11,.45)), url("${spec.image_url.replace(/"/g, "")}")` } : undefined;

                    // Food info
                    const preferredFoodId = spec.food_types[0] || "unknown";
                    const preferredResource = feedResourceInfo(preferredFoodId, player, spec.rank);
                    const preferredFoodName = preferredResource?.label || itemDictionary[preferredFoodId]?.name || preferredFoodId;

                    const availableFoodId = spec.food_types.find(
                      foodId => (materials[foodId] || 0) > 0
                    );
                    const foodName = availableFoodId
                      ? itemDictionary[availableFoodId]?.name || availableFoodId
                      : preferredFoodName;
                    const availableFood = availableFoodId
                      ? materials[availableFoodId]
                      : 0;
                    const availableResourceId = spec.food_types.find(foodId => canPayFeedResource(foodId, player, spec.rank));
                    const availableResource = availableResourceId ? feedResourceInfo(availableResourceId, player, spec.rank) : null;
                    const canFeedWithResource = availableResource !== null;

                    // Group feed status: are there hungry alive bugs that aren't sealed?
                    const hungryBugsCount = instances.filter(
                      inst => inst.status !== "DEAD" && inst.status !== "SEALED" && inst.hunger < spec.max_hunger
                    ).length;
                    const canFeedGroup = onFeedGroup && hungryBugsCount > 0 &&
                      (availableFood > 0 || canFeedWithResource);
                    const isCurrentlyFeedingGroup = feedingGroupGuId === groupKey;

                    // Color each Gu card by rank, while keeping the vital Gu highlight.
                    const rankStyle = spec.rank >= 5
                      ? { card: "border-fuchsia-500/35 bg-fuchsia-950/15 hover:border-fuchsia-400/60", text: "text-fuchsia-200", icon: "border-fuchsia-500/30 bg-fuchsia-950/40 text-fuchsia-300" }
                      : spec.rank >= 4
                        ? { card: "border-amber-500/30 bg-amber-950/10 hover:border-amber-400/55", text: "text-amber-200", icon: "border-amber-500/30 bg-amber-950/35 text-amber-300" }
                        : spec.rank >= 3
                          ? { card: "border-sky-500/30 bg-sky-950/10 hover:border-sky-400/55", text: "text-sky-200", icon: "border-sky-500/30 bg-sky-950/35 text-sky-300" }
                          : spec.rank >= 2
                            ? { card: "border-emerald-500/30 bg-emerald-950/10 hover:border-emerald-400/55", text: "text-emerald-200", icon: "border-emerald-500/30 bg-emerald-950/35 text-emerald-300" }
                            : { card: "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700", text: "text-zinc-200", icon: "border-zinc-700 bg-zinc-900 text-zinc-400" };
                    const cardStyle = `${rankStyle.card} ${hasVital ? "shadow-[0_0_15px_rgba(245,158,11,0.1)] ring-1 ring-amber-400/25" : ""}`;

                    // Tóm tắt trạng thái
                    const statusTextParts: string[] = [];
                    if (equippedCount > 0) statusTextParts.push(`${equippedCount} Xuất Trận`);
                    const idleCount = totalCount - equippedCount - sleepingCount - sealedCount - deadCount - dyingCount;
                    if (idleCount > 0) statusTextParts.push(`${idleCount} Chờ Lệnh`);
                    if (sleepingCount > 0) statusTextParts.push(`${sleepingCount} Ngủ Đông`);
                    if (sealedCount > 0) statusTextParts.push(`${sealedCount} Phong Ấn`);
                    if (dyingCount > 0) statusTextParts.push(`${dyingCount} Hấp Hối`);
                    if (deadCount > 0) statusTextParts.push(`${deadCount} Đã Chết`);
                    const statusSummary = statusTextParts.join(", ");

                    const eligibleGrpGus = instances.filter(isEligibleForCurrentAction);
                    const grpSelectedCount = eligibleGrpGus.filter(g => selectedGuIds[g.instance_id]).length;
                    const isAllGrpSelected = eligibleGrpGus.length > 0 && grpSelectedCount === eligibleGrpGus.length;

                    const handleGroupSelectToggle = () => {
                      const newSelected = { ...selectedGuIds };
                      if (isAllGrpSelected) {
                        eligibleGrpGus.forEach(g => {
                          newSelected[g.instance_id] = false;
                        });
                      } else {
                        eligibleGrpGus.forEach(g => {
                          newSelected[g.instance_id] = true;
                        });
                      }
                      setSelectedGuIds(newSelected);
                    };

                    return (
                      <div
                        key={groupKey}
                        className={`p-3 sm:p-5 rounded-2xl border transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] ${cardStyle}`}
                      >
                        {/* Summary Header */}
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                          <div className="flex min-w-0 items-center gap-2.5 flex-wrap">
                            {isBatchMode && eligibleGrpGus.length > 0 && (
                              <input
                                type="checkbox"
                                checked={isAllGrpSelected}
                                onChange={handleGroupSelectToggle}
                                className="rounded border-zinc-800 bg-zinc-950 text-amber-550 focus:ring-amber-500/50 cursor-pointer mr-1"
                                title="Chọn cả nhóm"
                              />
                            )}
                            {(() => {
                              const rColor = getGuRankColor(spec.rank);
                              return (
                                <div
                                  className={`relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 ${rColor.border} ${rColor.glow} ${rColor.bgGradient} shadow-inner`}
                                  style={guImageStyle}
                                >
                                  <img
                                    src={getGuIconUrl(spec.id, spec.name, spec.image_url)}
                                    alt={spec.name}
                                    className="h-9 w-9 object-contain z-10 drop-shadow"
                                  />
                                  {hasVital && (
                                    <span className="absolute bottom-0.5 right-0.5 rounded-full bg-amber-500 p-0.5 z-20">
                                      <Sparkles className="h-2 w-2 text-zinc-950" />
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                            <h4 className={`text-sm font-bold ${rankStyle.text} font-serif flex items-center gap-2`}>
                              {spec.name}
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400">
                                x{totalCount}
                              </span>
                            </h4>
                            {hasVital && (
                              <span className="text-[7px] font-bold text-amber-300 bg-amber-950/60 border border-amber-500/60 px-1 py-0.2 rounded uppercase tracking-wider animate-pulse shadow-[0_0_5px_rgba(245,158,11,0.3)]">
                                ⚡ Bản Mệnh
                              </span>
                            )}
                            <span className="text-[8px] font-mono font-bold text-amber-600 dark:text-amber-400 border border-amber-500/20 px-1 py-0.5 rounded uppercase">
                              Bậc {spec.rank}
                            </span>
                            {spec.path && spec.path.map(p => (
                              <span key={p} className={`text-[8px] font-mono px-1 rounded border leading-normal ${getPathColor(p)}`}>
                                {translatePath(p)}
                              </span>
                            ))}

                            {/* Status & Hunger display when totalCount === 1 */}
                            {totalCount === 1 ? (() => {
                              const single = instances[0];
                              const status = single.status || "ACTIVE";
                              const hasHunger = spec.gu_type !== "Consumable" || (spec.max_hunger && spec.max_hunger > 0);
                              const hungerPercent = hasHunger
                                ? Math.min(100, Math.max(0, (single.hunger / (spec.max_hunger || 1)) * 100))
                                : 0;

                              return (
                                <div className="flex items-center gap-2 flex-wrap">
                                  {single.equipped && (
                                    <span className="text-[8px] font-mono font-bold text-emerald-400 bg-emerald-950/40 border border-emerald-800/60 px-1.5 py-0.5 rounded uppercase">
                                      Xuất Trận
                                    </span>
                                  )}
                                  <span className={`text-[9px] font-mono font-medium ${
                                    status === "ACTIVE" ? "text-emerald-400" :
                                    status === "SLEEPING" ? "text-amber-400" :
                                    status === "SEALED" ? "text-cyan-400" :
                                    status === "DYING" ? "text-rose-400 animate-pulse font-bold" :
                                    "text-zinc-500"
                                  }`}>
                                    {status === "ACTIVE" && "☀️ Hoạt Động"}
                                    {status === "SLEEPING" && "💤 Ngủ Đông"}
                                    {status === "SEALED" && "🔒 Phong Ấn"}
                                    {status === "DYING" && "💀 Hấp Hối"}
                                    {status === "DEAD" && "🪦 Đã Chết"}
                                    {status === "DAMAGED" && "🩹 Trọng Thương"}
                                  </span>

                                  {spec.gu_type !== "Consumable" && (single.refinement_progress ?? 100) < 100 && (
                                    <span className="text-[9px] font-mono font-bold text-purple-300 bg-purple-950/60 border border-purple-800/60 px-2 py-0.5 rounded-xl shadow-sm">
                                      🔥 Luyện: {(single.refinement_progress ?? 100).toFixed(0)}%
                                    </span>
                                  )}

                                  {spec.gu_type !== "Consumable" && (single.durability ?? 100) < 100 && (
                                    <span className={`text-[9px] font-mono font-bold px-2 py-0.5 rounded-xl border shadow-sm ${
                                      (single.durability ?? 100) < 20 || status === "DAMAGED"
                                        ? "text-rose-400 bg-rose-950/60 border-rose-800/60 animate-pulse"
                                        : "text-cyan-300 bg-cyan-950/60 border-cyan-800/60"
                                    }`}>
                                      🛡️ Bền: {(single.durability ?? 100).toFixed(0)}/100
                                    </span>
                                  )}

                                  {hasHunger && (
                                    <div className="flex items-center gap-1.5 bg-zinc-900/80 px-2.5 py-1 rounded-xl border border-zinc-800/80">
                                      <span className="text-[10px] text-zinc-400 font-mono font-medium">Độ no:</span>
                                      <div className="w-16 sm:w-24 h-2 bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
                                        <div
                                          className={`h-full rounded-full transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] duration-300 ${
                                            hungerPercent < 20
                                              ? "bg-rose-500 animate-pulse"
                                              : hungerPercent < 50
                                              ? "bg-amber-500"
                                              : "bg-emerald-500"
                                          }`}
                                          style={{ width: `${hungerPercent}%` }}
                                        />
                                      </div>
                                      <span className="text-[10px] font-mono text-zinc-200 font-bold">
                                        {single.hunger}/{spec.max_hunger}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })() : statusSummary ? (
                              <span className="text-[9px] text-zinc-400 font-mono bg-zinc-900/50 px-2 py-0.5 rounded border border-zinc-850">
                                {statusSummary}
                              </span>
                            ) : null}
                          </div>

                          {/* Group actions */}
                          <div className="flex items-center gap-2 self-stretch sm:self-auto justify-end flex-wrap">
                            {canUseOutOfCombat(spec) && onUseSupportGu && totalCount > 1 && (
                              <button
                                type="button"
                                disabled={actionLoading || !instances.some((gu) => gu.status !== "DEAD" && gu.status !== "SEALED" && gu.hunger > 0)}
                                onClick={() => {
                                  const usableGu = instances.find((gu) => gu.status !== "DEAD" && gu.status !== "SEALED" && gu.hunger > 0);
                                  if (usableGu) void handleUseSupportGu(usableGu.instance_id);
                                }}
                                className="text-[9px] font-bold py-1.5 px-3 rounded-xl bg-emerald-950/30 text-emerald-300 border border-emerald-900/40 hover:bg-emerald-950/50 font-mono disabled:opacity-50"
                              >
                                Dùng ngoài combat
                              </button>
                            )}
                            {(spec.gu_type !== "Consumable" || (spec.max_hunger && spec.max_hunger > 0)) && onFeedGroup && (
                              <button
                                type="button"
                                disabled={actionLoading || isCurrentlyFeedingGroup}
                                onClick={() => {
                                  if (hungryBugsCount === 0) {
                                    useGameStore.getState().addToast("Không có Cổ trùng nào trong nhóm này đang đói.", "info");
                                    return;
                                  }
                                  if (availableFood === 0 && !canFeedWithResource) {
                                    useGameStore.getState().addToast(`Đạo hữu không có thức ăn phù hợp (${foodName}) để cho ăn!`, "error");
                                    return;
                                  }
                                  handleFeedGroupClick(guId, spec.rank);
                                }}
                                title={hungryBugsCount === 0
                                  ? "Không có con nào đói"
                                  : availableResource
                                    ? `Cho ăn tất cả con đang đói. Mỗi lần cần: ${availableResource.cost} ${availableResource.label} (Sở hữu: ${Math.floor(availableResource.balance)})`
                                    : `Cho ăn tất cả con đang đói. Cần: ${foodName} (Sở hữu: ${availableFood})`}
                                className={`text-[9px] font-bold py-1.5 px-3 rounded-xl flex items-center gap-1 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer font-mono ${
                                  canFeedGroup
                                    ? "bg-emerald-600 text-white hover:bg-emerald-500 active:scale-[0.96] shadow-[0_0_8px_rgba(16,185,129,0.2)]"
                                    : "bg-zinc-900 text-zinc-650 border border-zinc-850"
                                }`}
                              >
                                {isCurrentlyFeedingGroup ? "..." : totalCount === 1 ? "Cho Ăn" : `Cho Ăn Nhóm (${hungryBugsCount} con)`}
                              </button>
                            )}

                            {/* Per-group "Use Multiple" button for Consumable Gu */}
                            {spec.gu_type === "Consumable" && !hasCapability(spec.effects, "PORTAL_CREATE") && !usesRandomPortal(spec.effects) && (onUseGus || onUseGu) && instances.filter(isEligibleForUse).length > 1 && useMultipleGuGroupKey !== groupKey && (
                              <button
                                type="button"
                                onClick={() => {
                                  setUseMultipleGuGroupKey(groupKey);
                                  setUseMultipleGuQty(1);
                                }}
                                className="text-[9px] font-bold py-1.5 px-3 rounded-xl bg-amber-950/20 text-amber-400 border border-amber-900 hover:bg-amber-950/40 font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                              >
                                ✨ Sử dụng nhiều
                              </button>
                            )}

                            {/* Group has multiple items but only 1 eligible to use */}
                            {spec.gu_type === "Consumable" && (onUseGu || onUseGus) && totalCount > 1 && instances.filter(isEligibleForUse).length === 1 && (
                              <button
                                type="button"
                                disabled={actionLoading || (usingGuId !== null && instances.some(g => g.instance_id === usingGuId))}
                                onClick={() => {
                                  const eligible = instances.find(isEligibleForUse);
                                  if (eligible) void handleUseGu(eligible.instance_id);
                                }}
                                className="text-[9px] font-bold py-1.5 px-3 rounded-xl bg-amber-950/30 text-amber-300 border border-amber-900/40 hover:bg-amber-950/50 font-mono disabled:opacity-50"
                              >
                                {usingGuId && instances.some(g => g.instance_id === usingGuId) ? "..." : "Sử Dụng"}
                              </button>
                            )}

                            {singleGu && (() => {
                              const status = singleGu.status || "ACTIVE";
                              const isDead = status === "DEAD";
                              const canAct = !isDead && status !== "SEALED";
                              return (
                                <>
                                  {spec.gu_type !== "Consumable" && canAct && onEquipToggle && (
                                    <button
                                      type="button"
                                      disabled={actionLoading || equippingId === singleGu.instance_id}
                                      onClick={() => handleEquipClick(singleGu.instance_id, !singleGu.equipped)}
                                      className="text-[9px] font-bold py-1.5 px-3 rounded-xl bg-indigo-950/30 text-indigo-300 border border-indigo-900/40 hover:bg-indigo-950/50 font-mono disabled:opacity-50"
                                    >
                                      {equippingId === singleGu.instance_id ? "..." : singleGu.equipped ? "Tháo" : "Trang Bị"}
                                    </button>
                                  )}
                                  {spec.gu_type === "Consumable" && (onUseGu || onUseGus) && (
                                    <button
                                      type="button"
                                      disabled={actionLoading || usingGuId === singleGu.instance_id || !canAct}
                                      onClick={() => handleUseGu(singleGu.instance_id)}
                                      className="text-[9px] font-bold py-1.5 px-3 rounded-xl bg-amber-950/30 text-amber-300 border border-amber-900/40 hover:bg-amber-950/50 font-mono disabled:opacity-50"
                                    >
                                      {usingGuId === singleGu.instance_id ? "..." : "Sử Dụng"}
                                    </button>
                                  )}
                                  {canUseOutOfCombat(spec) && onUseSupportGu && (
                                    <button
                                      type="button"
                                      disabled={actionLoading || !canAct || usingGuId === singleGu.instance_id}
                                      onClick={() => handleUseSupportGu(singleGu.instance_id)}
                                      className="text-[9px] font-bold py-1.5 px-3 rounded-xl bg-emerald-950/30 text-emerald-300 border border-emerald-900/40 hover:bg-emerald-950/50 font-mono disabled:opacity-50"
                                    >
                                      {usingGuId === singleGu.instance_id ? "..." : "Dùng ngoài combat"}
                                    </button>
                                  )}
                                  {onSetVital && !isDead && !singleGu.is_vital && spec.gu_type !== "Consumable" && (
                                    <button
                                      type="button"
                                      disabled={actionLoading || settingVitalId === singleGu.instance_id || singleGu.rank > player.rank}
                                      onClick={() => handleSetVital(singleGu.instance_id, spec.name)}
                                      title={singleGu.rank > player.rank ? `Yêu cầu tu vi Rank ${singleGu.rank} (Hiện tại: Rank ${player.rank})` : ""}
                                      className="text-[9px] font-bold py-1.5 px-3 rounded-xl bg-amber-950/30 text-amber-300 border border-amber-900/40 hover:bg-amber-950/50 font-mono disabled:opacity-50"
                                    >
                                      {settingVitalId === singleGu.instance_id ? "..." : "Đặt Bản Mệnh"}
                                    </button>
                                  )}
                                  {player.rank >= 6 && spec.rank <= 5 && !singleGu.equipped && !singleGu.is_vital && (singleGu.durability ?? 100) >= 100 && canAct && !isBatchMode && (
                                    <button
                                      type="button"
                                      disabled={actionLoading}
                                      onClick={() => useGameStore.getState().dematerializeGuToSwarm(singleGu.instance_id)}
                                      className="text-[9px] font-bold py-1.5 px-3 rounded-xl bg-cyan-950/30 text-cyan-300 border border-cyan-900/40 hover:bg-cyan-950/50 font-mono disabled:opacity-50"
                                      title="Thả Phàm Cổ này vào Đàn Cổ Tiên Khiếu"
                                    >
                                      Thả Đàn
                                    </button>
                                  )}
                                  {onDropGu && !singleGu.is_vital && !singleGu.equipped && !isBatchMode && (
                                    <button
                                      type="button"
                                      disabled={actionLoading || droppingId === singleGu.instance_id}
                                      onClick={async () => {
                                        if (!await useGameStore.getState().showConfirm("Xác nhận phóng sinh (thả) Cổ trùng này? Hành động này không thể hoàn tác.")) return;
                                        setDroppingId(singleGu.instance_id);
                                        try {
                                          await onDropGu(singleGu.instance_id);
                                        } finally {
                                          setDroppingId(null);
                                        }
                                      }}
                                      className="text-[9px] font-bold py-1.5 px-3 rounded-xl bg-rose-950/30 text-rose-300 border border-rose-900/40 hover:bg-rose-950/50 font-mono disabled:opacity-50"
                                    >
                                      {droppingId === singleGu.instance_id ? "..." : "Thả"}
                                    </button>
                                  )}
                                </>
                              );
                            })()}

                            {singleGu && (
                              <button
                                type="button"
                                onClick={() => setDetailOpen(prev => ({ ...prev, [singleGu.instance_id]: !prev[singleGu.instance_id] }))}
                                aria-expanded={!!detailOpen[singleGu.instance_id]}
                                className="text-[9px] font-bold py-1.5 px-3 rounded-xl bg-zinc-950/50 text-zinc-300 border border-zinc-800 hover:bg-zinc-900 font-mono"
                              >
                                <span className="inline-flex items-center gap-1"><BookOpen className="h-3 w-3" />{detailOpen[singleGu.instance_id] ? "Ẩn thông tin" : "Thông tin"}</span>
                              </button>
                            )}

                            {totalCount > 1 && (
                              <button
                                type="button"
                                onClick={() => toggleGroupExpand(groupKey)}
                                className="text-[9px] py-1.5 px-3 bg-zinc-900 hover:bg-zinc-850 text-zinc-350 hover:text-zinc-150 border border-zinc-800 rounded-xl font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] flex items-center gap-1 cursor-pointer"
                              >
                                <span>{isExpanded ? "Thu gọn" : "Chi tiết"}</span>
                                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              </button>
                            )}
                          </div>
                        </div>

                        {singleGu && detailOpen[singleGu.instance_id] && (
                          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-zinc-800/70 pt-3 text-[10px] sm:grid-cols-3">
                            <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/40 p-2">
                              <span className="mb-1 block font-mono text-zinc-600">Loại Cổ</span>
                              <span className="text-zinc-300">{translateGuType(spec.gu_type)}</span>
                            </div>
                            <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/40 p-2">
                              <span className="mb-1 block font-mono text-zinc-600">Thức Ăn</span>
                              <span className="text-zinc-300">{preferredFoodName}</span>
                            </div>
                            <div className="rounded-lg border border-zinc-800/70 bg-zinc-950/40 p-2">
                              <span className="mb-1 block font-mono text-zinc-600">Đói mỗi 3 giờ</span>
                              <span className="text-zinc-300">{spec.hunger_rate}/h</span>
                            </div>
                            {spec.effects && Object.keys(spec.effects).length > 0 && (
                              <div className="col-span-2 rounded-lg border border-zinc-800/70 bg-zinc-950/40 p-2 sm:col-span-3">
                                <span className="mb-1 block font-mono text-zinc-600">Hiệu Ứng</span>
                                <EffectEnvelopeView effects={spec.effects} />
                              </div>
                            )}
                            <Link
                              href={`/wiki/gu/${spec.id}?rank=${spec.rank}`}
                              className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800/70 bg-zinc-900/40 p-2 font-mono text-[10px] text-zinc-400 transition-colors hover:bg-zinc-800/60 hover:text-zinc-200 sm:col-span-3"
                            >
                              <BookOpen className="h-3.5 w-3.5" /> Xem chi tiết trên Wiki
                            </Link>
                          </div>
                        )}

                        {/* Quantity picker for multi-use Gu group */}
                        {useMultipleGuGroupKey === groupKey && (() => {
                          const eligibleCount = instances.filter(isEligibleForUse).length;
                          return (
                            <div className="flex items-center gap-2 mt-3 px-3 py-2 border border-amber-900/30 bg-amber-950/10 rounded-xl flex-wrap">
                              <span className="text-[10px] text-amber-400 font-mono font-bold whitespace-nowrap">Số lượng:</span>
                              <input
                                type="number"
                                min={1}
                                max={eligibleCount}
                                value={useMultipleGuQty}
                                onChange={(e) => setUseMultipleGuQty(Math.max(1, Math.min(eligibleCount, parseInt(e.target.value) || 1)))}
                                className="w-16 bg-zinc-950 border border-amber-900/50 text-amber-300 text-xs font-mono text-center py-1 rounded-lg outline-none focus:border-amber-500/60"
                              />
                              <span className="text-[9px] text-zinc-500 font-mono">/ {eligibleCount} đủ điều kiện</span>
                              <button
                                type="button"
                                onClick={() => setUseMultipleGuQty(eligibleCount)}
                                className="text-[9px] py-0.5 px-1.5 bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200 rounded font-mono cursor-pointer"
                              >
                                Tất cả
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUseMultipleGus(groupKey, instances)}
                                disabled={actionLoading || usingGuId === "batch"}
                                className="text-[9px] font-bold py-1 px-2.5 bg-amber-600 text-white hover:bg-amber-500 rounded font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer shadow-[0_0_8px_rgba(245,158,11,0.2)]"
                              >
                                {usingGuId === "batch" ? "Đang sử dụng..." : "Xác nhận"}
                              </button>
                              <button
                                type="button"
                                onClick={() => { setUseMultipleGuGroupKey(null); setUseMultipleGuQty(1); }}
                                className="text-[9px] py-1 px-2 bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200 rounded font-mono cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          );
                        })()}

                        {/* Expanded detail list */}
                        {totalCount > 1 && isExpanded && (
                          <div className="mt-4 pt-3 border-t border-zinc-900/80 animate-fade-in space-y-2">
                            {instances.map((gu) => {
                              const status = gu.status || "ACTIVE";
                              const isDead = status === "DEAD";
                              const hungerPercent = Math.min(100, Math.max(0, (gu.hunger / spec.max_hunger) * 100));
                              const isHungry = gu.hunger < spec.max_hunger;
                              const canFeedIndividual = isHungry && !isDead && status !== "SEALED" && (availableFood > 0 || canFeedWithResource);

                              return (
                                <div
                                  key={gu.instance_id}
                                  className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3 bg-zinc-950/40 rounded-xl border border-zinc-900/60"
                                >
                                  {/* Info */}
                                  <div className="flex items-center gap-3 flex-wrap">
                                    {isBatchMode && (
                                      <input
                                        type="checkbox"
                                        disabled={!isEligibleForCurrentAction(gu)}
                                        checked={!!selectedGuIds[gu.instance_id]}
                                        onChange={(e) => {
                                          setSelectedGuIds((prev) => ({
                                            ...prev,
                                            [gu.instance_id]: e.target.checked,
                                          }));
                                        }}
                                        className={`rounded border-zinc-800 bg-zinc-950 text-amber-550 focus:ring-amber-550/50 cursor-pointer ${
                                          !isEligibleForCurrentAction(gu) ? "opacity-30 cursor-not-allowed" : ""
                                        }`}
                                        title={
                                          !isEligibleForCurrentAction(gu)
                                            ? "Không thể thả Bản Mệnh Cổ hoặc Cổ trùng đang xuất trận"
                                            : "Chọn Cổ trùng"
                                        }
                                      />
                                    )}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        navigator.clipboard.writeText(gu.instance_id);
                                        setCopiedId(gu.instance_id);
                                        setTimeout(() => setCopiedId(null), 2000);
                                        useGameStore.getState().addToast(`Đã copy ID Cổ trùng: ${gu.instance_id}`, "success");
                                      }}
                                      className="text-[10px] font-mono text-zinc-400 hover:text-amber-400 bg-zinc-900 hover:bg-amber-950/40 px-1.5 py-0.5 rounded border border-zinc-850 hover:border-amber-500/50 cursor-pointer active:scale-95 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] inline-flex items-center gap-1 group/id"
                                      title={`Click để copy full ID: ${gu.instance_id}`}
                                    >
                                      {copiedId === gu.instance_id ? (
                                        <span className="text-emerald-400 font-bold flex items-center gap-0.5">
                                          <Check className="w-3 h-3 text-emerald-400" /> Copied
                                        </span>
                                      ) : (
                                        <>
                                          <Copy className="w-2.5 h-2.5 opacity-50 group-hover/id:opacity-100 transition-opacity" />
                                          #{gu.instance_id.slice(0, 6)}
                                        </>
                                      )}
                                    </button>
                                    {gu.is_vital && (
                                      <span className="text-[8px] font-bold text-amber-400 font-mono">👑 Bản Mệnh</span>
                                    )}
                                    {gu.equipped && (
                                      <span className="text-[8px] font-bold text-emerald-400 font-mono bg-emerald-950/30 px-1 py-0.5 rounded border border-emerald-900/30">Xuất Trận</span>
                                    )}
                                    <span className={`text-[9px] font-mono font-medium ${
                                      status === "ACTIVE" ? "text-emerald-600 dark:text-emerald-400" :
                                      status === "SLEEPING" ? "text-amber-600 dark:text-amber-400" :
                                      status === "SEALED" ? "text-cyan-600 dark:text-cyan-400" :
                                      status === "DYING" ? "text-rose-600 dark:text-rose-400 animate-pulse font-bold" :
                                      "text-zinc-650"
                                    }`}>
                                      {status === "ACTIVE" && "☀️ Hoạt Động"}
                                      {status === "SLEEPING" && "💤 Ngủ Đông"}
                                      {status === "SEALED" && "🔒 Phong Ấn"}
                                      {status === "DYING" && "💀 Hấp Hối"}
                                      {status === "DEAD" && "🪦 Đã Chết"}
                                      {status === "DAMAGED" && "🩹 Trọng Thương"}
                                    </span>
                                    {spec.gu_type !== "Consumable" && (gu.refinement_progress ?? 100) < 100 && (
                                      <span className="text-[8px] font-mono font-bold text-purple-300 bg-purple-950/40 border border-purple-800/50 px-1.5 py-0.2 rounded">
                                        🔥 Luyện: {(gu.refinement_progress ?? 100).toFixed(0)}%
                                      </span>
                                    )}
                                    {spec.gu_type !== "Consumable" && (gu.durability ?? 100) < 100 && (
                                      <span className={`text-[8px] font-mono font-bold px-1.5 py-0.2 rounded border ${
                                        (gu.durability ?? 100) < 20 || status === "DAMAGED"
                                          ? "text-rose-400 bg-rose-950/40 border-rose-800/50 animate-pulse"
                                          : "text-cyan-300 bg-cyan-950/40 border-cyan-800/50"
                                      }`}>
                                        🛡️ Bền: {(gu.durability ?? 100).toFixed(0)}/100
                                      </span>
                                    )}
                                    {(spec.gu_type !== "Consumable" || (spec.max_hunger && spec.max_hunger > 0)) && (
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-[9px] text-zinc-500 font-mono">Độ no:</span>
                                        <div className="w-16 h-1.5 bg-zinc-900 rounded-full overflow-hidden border border-zinc-850">
                                          <div
                                            className={`h-full rounded-full transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] duration-300 ${
                                              hungerPercent < 20
                                                ? "bg-rose-500 animate-pulse"
                                                : hungerPercent < 50
                                                ? "bg-amber-505"
                                                : "bg-emerald-500"
                                            }`}
                                            style={{ width: `${hungerPercent}%` }}
                                          />
                                        </div>
                                        <span className="text-[9px] font-mono text-zinc-400">
                                          {gu.hunger}/{spec.max_hunger}
                                        </span>
                                      </div>
                                    )}
                                  </div>

                                  {/* Actions */}
                                  <div className="flex items-center gap-1.5 justify-end flex-wrap">
                                    {/* Feed Individual */}
                                    {(spec.gu_type !== "Consumable" || (spec.max_hunger && spec.max_hunger > 0)) && !isDead && status !== "SEALED" && (
                                      <button
                                        type="button"
                                        disabled={actionLoading || feedingId === gu.instance_id}
                                        onClick={() => {
                                          if (!isHungry) {
                                            useGameStore.getState().addToast("Cổ trùng này đã no, không cần ăn thêm.", "info");
                                            return;
                                          }
                                          if (availableFood === 0 && !canFeedWithResource) {
                                            useGameStore.getState().addToast(`Đạo hữu không có thức ăn phù hợp (${foodName}) để cho ăn!`, "error");
                                            return;
                                          }
                                          handleFeedClick(gu.instance_id);
                                        }}
                                        className={`text-[9px] font-bold py-1 px-2.5 rounded font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer ${
                                          canFeedIndividual
                                            ? "bg-emerald-950/40 text-emerald-400 border border-emerald-900/40 hover:bg-emerald-950/60"
                                            : "bg-zinc-900/40 text-zinc-600 border border-zinc-900/60"
                                        }`}
                                      >
                                        {feedingId === gu.instance_id ? "..." : "Cho Ăn"}
                                      </button>
                                    )}

                                    {/* Luyện Hóa nếu chưa đủ 100% */}
                                    {spec.gu_type !== "Consumable" && !isDead && (gu.refinement_progress ?? 100) < 100 && (
                                      <button
                                        type="button"
                                        disabled={actionLoading || subjugatingId === gu.instance_id}
                                        onClick={async () => {
                                          setSubjugatingId(gu.instance_id);
                                          try {
                                            await subjugateFn(gu.instance_id);
                                          } finally {
                                            setSubjugatingId(null);
                                          }
                                        }}
                                        className="text-[9px] font-bold py-1 px-2.5 bg-purple-950/40 text-purple-300 border border-purple-800/50 hover:bg-purple-900/60 rounded font-mono cursor-pointer"
                                        title="Luyện hóa ý chí hoang dã"
                                      >
                                        {subjugatingId === gu.instance_id ? "..." : "Luyện"}
                                      </button>
                                    )}

                                    {/* Ôn Dưỡng nếu bị thương nhẹ */}
                                    {spec.gu_type !== "Consumable" && !isDead && (gu.durability ?? 100) >= 20 && (gu.durability ?? 100) < 100 && status !== "DAMAGED" && (
                                      <button
                                        type="button"
                                        disabled={actionLoading || nourishingId === gu.instance_id || player.current_mana < durabilityManaCost(player.rank, gu.rank, 10)}
                                        onClick={async () => {
                                          setNourishingId(gu.instance_id);
                                          try {
                                            await nourishFn(gu.instance_id);
                                          } finally {
                                            setNourishingId(null);
                                          }
                                        }}
                                        className="text-[9px] font-bold py-1 px-2.5 bg-cyan-950/40 text-cyan-300 border border-cyan-800/50 hover:bg-cyan-900/60 rounded font-mono cursor-pointer"
                                        title={`Dùng ${durabilityManaCost(player.rank, gu.rank, 10)} Chân Nguyên ôn dưỡng phục hồi độ bền`}
                                      >
                                        {nourishingId === gu.instance_id ? "..." : "Ôn Dưỡng"}
                                      </button>
                                    )}

                                    {/* Tu Bổ nếu trọng thương */}
                                    {spec.gu_type !== "Consumable" && !isDead && ((gu.durability ?? 100) < 20 || status === "DAMAGED") && (
                                      <button
                                        type="button"
                                        disabled={actionLoading || repairingId === gu.instance_id || player.current_mana < durabilityManaCost(player.rank, gu.rank, 5)}
                                        onClick={async () => {
                                          setRepairingId(gu.instance_id);
                                          try {
                                            await repairFn(gu.instance_id);
                                          } finally {
                                            setRepairingId(null);
                                          }
                                        }}
                                        className="text-[9px] font-bold py-1 px-2.5 bg-rose-950/40 text-rose-300 border border-rose-800/50 hover:bg-rose-900/60 rounded font-mono cursor-pointer"
                                        title={`Tốn ${durabilityManaCost(player.rank, gu.rank, 5)} Chân Nguyên để tu bổ khôi phục Cổ trùng trọng thương`}
                                      >
                                        {repairingId === gu.instance_id ? "..." : "Tu Bổ"}
                                      </button>
                                    )}

                                    {/* Equip/Unequip */}
                                    {spec.gu_type !== "Consumable" && !isDead && status !== "SEALED" && onEquipToggle && (
                                      <button
                                        type="button"
                                        disabled={actionLoading || equippingId === gu.instance_id}
                                        onClick={() => handleEquipClick(gu.instance_id, !gu.equipped)}
                                        className="text-[9px] font-bold py-1 px-2.5 bg-indigo-950/30 text-indigo-400 border border-indigo-900/40 hover:bg-indigo-950/50 rounded font-mono cursor-pointer"
                                      >
                                        {equippingId === gu.instance_id ? "..." : gu.equipped ? "Tháo" : "Trang Bị"}
                                      </button>
                                    )}

                                    {/* Use consumable */}
                                    {spec.gu_type === "Consumable" && (onUseGu || onUseGus) && (
                                      <button
                                        type="button"
                                        disabled={actionLoading || usingGuId === gu.instance_id || isDead || status === "SEALED"}
                                        onClick={() => handleUseGu(gu.instance_id)}
                                        className="text-[9px] font-bold py-1 px-2.5 bg-amber-950/30 text-amber-400 border border-amber-900/40 hover:bg-amber-950/50 rounded font-mono cursor-pointer disabled:opacity-50"
                                      >
                                        {usingGuId === gu.instance_id ? "..." : "Sử Dụng"}
                                      </button>
                                    )}

                                    {/* Thả Đàn Tiên Khiếu */}
                                    {player.rank >= 6 && spec.rank <= 5 && !gu.equipped && !gu.is_vital && (gu.durability ?? 100) >= 100 && !isDead && status !== "SEALED" && !isBatchMode && (
                                      <button
                                        type="button"
                                        disabled={actionLoading}
                                        onClick={() => useGameStore.getState().dematerializeGuToSwarm(gu.instance_id)}
                                        className="text-[9px] font-bold py-1 px-2.5 bg-cyan-950/30 text-cyan-400 border border-cyan-900/40 hover:bg-cyan-950/50 rounded font-mono cursor-pointer"
                                        title="Thả Phàm Cổ này vào Đàn Cổ Tiên Khiếu"
                                      >
                                        Thả Đàn
                                      </button>
                                    )}

                                    {/* Drop */}
                                    {onDropGu && !gu.is_vital && !gu.equipped && !isBatchMode && (
                                      <button
                                        type="button"
                                        disabled={actionLoading || droppingId === gu.instance_id}
                                        onClick={async () => {
                                          if (!await useGameStore.getState().showConfirm(`Xác nhận phóng sinh (thả) Cổ trùng này? Hành động này không thể hoàn tác.`)) return;
                                          setDroppingId(gu.instance_id);
                                          try {
                                            await onDropGu(gu.instance_id);
                                          } finally {
                                            setDroppingId(null);
                                          }
                                        }}
                                        className="text-[9px] font-bold py-1 px-2.5 bg-rose-950/30 text-rose-400 border border-rose-900/40 hover:bg-rose-950/50 rounded font-mono cursor-pointer"
                                      >
                                        {droppingId === gu.instance_id ? "..." : "Thả"}
                                      </button>
                                    )}

                                    {/* Hóa Bản Mệnh */}
                                    {!isDead && !gu.is_vital && spec.gu_type !== "Consumable" && onSetVital && (
                                      <button
                                        type="button"
                                        disabled={actionLoading || settingVitalId === gu.instance_id || gu.rank > player.rank}
                                        onClick={() => handleSetVital(gu.instance_id, spec.name)}
                                        className={`text-[9px] py-1 px-2.5 rounded font-mono font-bold transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer ${
                                          gu.rank > player.rank
                                            ? "bg-zinc-950/20 text-zinc-600 border border-zinc-950/40 cursor-not-allowed opacity-50"
                                            : "bg-amber-950/30 text-amber-400 border border-amber-900/40 hover:bg-amber-950/50"
                                        }`}
                                        title={gu.rank > player.rank ? `Yêu cầu tu vi Rank ${gu.rank} (Hiện tại: Rank ${player.rank})` : ""}
                                      >
                                        {settingVitalId === gu.instance_id ? "..." : "👑 Bản Mệnh"}
                                      </button>
                                    )}

                                    {/* Status Management */}
                                    {onUpdateStatus && !gu.is_vital && !isDead && (
                                      <>
                                        {/* {status === "ACTIVE" && (
                                          <>
                                            <button
                                              type="button"
                                              disabled={actionLoading || statusUpdatingId === gu.instance_id}
                                              onClick={() => handleStatusUpdate(gu.instance_id, "SLEEPING")}
                                              className="text-[9px] font-bold py-1 px-2.5 bg-zinc-950/50 text-amber-500 border border-zinc-900 hover:bg-zinc-900 rounded font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                                            >
                                              {statusUpdatingId === gu.instance_id ? "..." : "💤 Ngủ"}
                                            </button>
                                            <button
                                              type="button"
                                              disabled={actionLoading || statusUpdatingId === gu.instance_id}
                                              onClick={() => handleStatusUpdate(gu.instance_id, "SEALED")}
                                              className="text-[9px] font-bold py-1 px-2.5 bg-zinc-950/50 text-cyan-400 border border-zinc-900 hover:bg-zinc-900 rounded font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                                            >
                                              {statusUpdatingId === gu.instance_id ? "..." : "🔒 Phong Ấn"}
                                            </button>
                                          </>
                                        )}
                                        {status === "SLEEPING" && (
                                          <>
                                            <button
                                              type="button"
                                              disabled={actionLoading || statusUpdatingId === gu.instance_id}
                                              onClick={() => handleStatusUpdate(gu.instance_id, "ACTIVE")}
                                              className="text-[9px] font-bold py-1 px-2.5 bg-zinc-950/50 text-emerald-400 border border-zinc-900 hover:bg-zinc-900 rounded font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                                            >
                                              {statusUpdatingId === gu.instance_id ? "..." : "☀️ Tỉnh"}
                                            </button>
                                            <button
                                              type="button"
                                              disabled={actionLoading || statusUpdatingId === gu.instance_id}
                                              onClick={() => handleStatusUpdate(gu.instance_id, "SEALED")}
                                              className="text-[9px] font-bold py-1 px-2.5 bg-zinc-950/50 text-cyan-400 border border-zinc-900 hover:bg-zinc-900 rounded font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                                            >
                                              {statusUpdatingId === gu.instance_id ? "..." : "🔒 Phong Ấn"}
                                            </button>
                                          </>
                                        )} */}
                                      </>
                                    )}

                                    {/* Detail toggle */}
                                    <button
                                      type="button"
                                      onClick={() => setDetailOpen(prev => ({...prev, [gu.instance_id]: !prev[gu.instance_id]}))}
                                      className="text-[9px] font-bold py-1 px-2 bg-zinc-950/50 text-zinc-400 border border-zinc-800 hover:bg-zinc-900 hover:text-zinc-300 rounded font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                                      title="Xem chi tiết"
                                    >
                                      {detailOpen[gu.instance_id] ? "▲" : "▼"}
                                    </button>
                                  </div>

                                  {/* Detail panel */}
                                  {detailOpen[gu.instance_id] && (
                                    <div className="w-full mt-2 pt-2 border-t border-zinc-900/60 grid grid-cols-2 md:grid-cols-3 gap-2 text-[10px]">
                                      <div className="bg-zinc-950/40 rounded-lg p-2 border border-zinc-900/50">
                                        <span className="text-zinc-600 font-mono block mb-1">Loại Cổ</span>
                                        <span className="text-zinc-300">{translateGuType(spec.gu_type)}</span>
                                      </div>
                                      <div className="bg-zinc-950/40 rounded-lg p-2 border border-zinc-900/50">
                                        <span className="text-zinc-600 font-mono block mb-1">Đường</span>
                                        <div className="flex flex-wrap gap-1">
                                          {spec.path && spec.path.map(p => (
                                            <span key={p} className={`text-[9px] px-1.5 py-0.5 rounded-full ${getPathColor(p)}`}>
                                              {translatePath(p)}
                                            </span>
                                          ))}
                                        </div>
                                      </div>
                                      <div className="bg-zinc-950/40 rounded-lg p-2 border border-zinc-900/50">
                                        <span className="text-zinc-600 font-mono block mb-1">Độ hiếm</span>
                                        <span className="text-zinc-300">{spec.rarity || "?"}</span>
                                      </div>
                                      <div className="bg-zinc-950/40 rounded-lg p-2 border border-zinc-900/50">
                                        <span className="text-zinc-600 font-mono block mb-1">Thức Ăn</span>
                                        <span className="text-zinc-300">{preferredFoodName}</span>
                                      </div>
                                      <div className="bg-zinc-950/40 rounded-lg p-2 border border-zinc-900/50">
                                        <span className="text-zinc-600 font-mono block mb-1">Độ đói mỗi 3 giờ</span>
                                        <span className="text-zinc-300">{spec.hunger_rate}/h</span>
                                      </div>
                                      {spec.effects && Object.keys(spec.effects).length > 0 && (
                                        <div className="col-span-2 md:col-span-3 bg-zinc-950/40 rounded-lg p-2 border border-zinc-900/50">
                                          <span className="text-zinc-600 font-mono block mb-1">Hiệu Ứng</span>
                                          <EffectEnvelopeView effects={spec.effects} />
                                        </div>
                                      )}
                                      <Link
                                        href={`/wiki/gu/${spec.id}?rank=${spec.rank}`}
                                        className="col-span-2 md:col-span-3 bg-zinc-900/40 hover:bg-zinc-800/60 rounded-lg p-2 border border-zinc-800/50 text-zinc-400 hover:text-zinc-200 transition-colors flex items-center justify-center gap-1.5 font-mono text-[10px]"
                                      >
                                        <BookOpen className="w-3.5 h-3.5" />
                                        Xem Chi Tiết Trên Wiki
                                      </Link>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  };

              if (viewMode === "grid") {
                const activeGroups = guSubTab === "equipped" ? equippedGroups : restGroups;
                const count = guSubTab === "equipped" ? equippedBugCount : restBugCount;
                return (
                  <div className="space-y-4">
                    {activeGroups.length > 0 ? (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className={`text-xs font-bold font-mono flex items-center gap-2 ${
                            guSubTab === "equipped" ? "text-emerald-400" : "text-amber-400"
                          }`}>
                            <span className={`w-2 h-2 rounded-full ${
                              guSubTab === "equipped" ? "bg-emerald-400 animate-pulse" : "bg-amber-500"
                            }`} />
                            {guSubTab === "equipped" ? `Đang Xuất Trận (${count})` : `Rảnh Rỗi Trong Túi (${count})`}
                          </h3>
                          <span className="text-[10px] text-zinc-500 font-mono">
                            Bấm vào ô để xem thông tin & thao tác
                          </span>
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2 sm:gap-2.5">
                          {activeGroups.map(renderGuSlot)}
                          {renderEmptySlots(activeGroups.length, 16)}
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-12 text-xs text-zinc-500 font-mono italic border border-dashed border-zinc-900 rounded-2xl bg-zinc-950/20">
                        {guSubTab === "equipped"
                          ? "Chưa có Cổ trùng nào đang xuất trận."
                          : "Không có Cổ trùng nào khác trong túi đồ."}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <GamePanel variant="default" className="space-y-6">
                  {guSubTab === "equipped" ? (
                    equippedGroups.length > 0 ? (
                      <div>
                        <h3 className="text-xs font-bold text-emerald-400 mb-3 flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          Đang Trang Bị ({equippedBugCount})
                        </h3>
                        <div className="space-y-4">
                          {equippedGroups.map(renderGroup)}
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-8 text-xs text-zinc-500 font-mono italic border border-dashed border-zinc-900 rounded-xl">
                        Chưa có Cổ trùng nào đang xuất trận.
                      </div>
                    )
                  ) : (
                    restGroups.length > 0 ? (
                      <div>
                        <h3 className="text-xs font-bold text-amber-400/90 mb-3 flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                          Rảnh Rỗi ({restBugCount})
                        </h3>
                        <div className="space-y-4">
                          {restGroups.map(renderGroup)}
                        </div>
                      </div>
                    ) : (
                      <div className="text-center py-8 text-xs text-zinc-500 font-mono italic border border-dashed border-zinc-900 rounded-xl">
                        Không có Cổ trùng nào khác trong túi đồ.
                      </div>
                    )
                  )}
                </GamePanel>
              );
            })()
          )}
        </div>
      )}

      {/* Inspector Modal for Selected Gu */}
      {inspectedGroup && (() => {
        const { spec, instances, hasVital, equippedCount } = inspectedGroup;
        const totalCount = instances.length;
        const singleGu = totalCount === 1 ? instances[0] : undefined;
        const iconUrl = getGuIconUrl(spec.id, spec.name, spec.image_url);

        const preferredFoodId = spec.food_types[0] || "unknown";
        const preferredResource = feedResourceInfo(preferredFoodId, player, spec.rank);
        const preferredFoodName = preferredResource?.label || itemDictionary[preferredFoodId]?.name || preferredFoodId;

        const availableFoodId = spec.food_types.find((foodId) => (materials[foodId] || 0) > 0);
        const foodName = availableFoodId ? itemDictionary[availableFoodId]?.name || availableFoodId : preferredFoodName;
        const availableFood = availableFoodId ? materials[availableFoodId] : 0;
        const availableResourceId = spec.food_types.find((foodId) => canPayFeedResource(foodId, player, spec.rank));
        const availableResource = availableResourceId ? feedResourceInfo(availableResourceId, player, spec.rank) : null;
        const canFeedWithResource = availableResource !== null;

        const hungryBugsCount = instances.filter(
          (inst) => inst.status !== "DEAD" && inst.status !== "SEALED" && inst.hunger < spec.max_hunger
        ).length;
        const canFeedGroup = onFeedGroup && hungryBugsCount > 0 && (availableFood > 0 || canFeedWithResource);
        const isCurrentlyFeedingGroup = feedingGroupGuId === inspectedGroup.groupKey;

        const hasHunger = spec.gu_type !== "Consumable" || (spec.max_hunger && spec.max_hunger > 0);
        const minHunger = Math.min(...instances.map((i) => i.hunger));

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
            onClick={() => setInspectedGroupKey(null)}
          >
            <div
              ref={inspectedDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label={`Thông tin ${spec.name}`}
              tabIndex={-1}
              onKeyDown={inspectedDialogKeyDown}
              className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto overscroll-contain bg-zinc-950 border border-amber-500/35 rounded-3xl p-4 sm:p-6 shadow-[0_0_40px_rgba(245,158,11,0.2)] text-left space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-zinc-900 pb-4">
                <div className="flex items-center gap-3.5">
                  {(() => {
                    const rColor = getGuRankColor(spec.rank);
                    return (
                      <div className={`relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 ${rColor.border} ${rColor.glow} ${rColor.bgGradient} shadow-inner overflow-hidden`}>
                        <img
                          src={iconUrl}
                          alt={spec.name}
                          className="h-12 w-12 object-contain z-10 drop-shadow-[0_4px_10px_rgba(0,0,0,0.9)]"
                        />
                        {hasVital && (
                          <span className="absolute bottom-1 right-1 rounded-full bg-amber-500 p-0.5 z-20">
                            <Sparkles className="h-2.5 w-2.5 text-zinc-950" />
                          </span>
                        )}
                      </div>
                    );
                  })()}
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-zinc-100 font-serif">
                        {spec.name}
                      </h3>
                      <span className="text-xs font-mono font-bold text-zinc-400 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded-full">
                        x{totalCount}
                      </span>
                      {hasVital && (
                        <span className="text-[9px] font-bold text-amber-300 bg-amber-950/60 border border-amber-500/60 px-1.5 py-0.5 rounded uppercase tracking-wider animate-pulse">
                          👑 Bản Mệnh
                        </span>
                      )}
                      {equippedCount > 0 && (
                        <span className="text-[9px] font-bold text-emerald-300 bg-emerald-950/60 border border-emerald-500/60 px-1.5 py-0.5 rounded uppercase">
                          ⚔️ Xuất Trận ({equippedCount})
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                      <span className="text-[9px] font-mono font-bold text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded uppercase">
                        Bậc {spec.rank}
                      </span>
                      <span className="text-[9px] font-mono text-zinc-400 bg-zinc-900 px-1.5 py-0.5 rounded border border-zinc-800">
                        {translateGuType(spec.gu_type)}
                      </span>
                      {spec.path && spec.path.map((p) => (
                        <span key={p} className={`text-[9px] font-mono px-1.5 py-0.5 rounded border ${getPathColor(p)}`}>
                          {translatePath(p)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedGroupKey(null)}
                  aria-label={`Đóng thông tin ${spec.name}`}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                  title="Đóng"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Description */}
              {spec.description && (
                <p className="text-xs text-zinc-400 italic bg-zinc-900/40 p-3 rounded-xl border border-zinc-900 leading-relaxed">
                  "{spec.description}"
                </p>
              )}

              {/* Status Gauges: Hunger, Refinement, Durability */}
              <div className="bg-zinc-900/50 p-3.5 rounded-xl border border-zinc-850 space-y-3">
                {/* 1. Độ No */}
                {hasHunger && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400 font-mono flex items-center gap-1.5">
                        <Wine className="w-3.5 h-3.5 text-amber-400" /> Độ No:
                      </span>
                      <span className="font-mono font-bold text-zinc-200">
                        {singleGu ? singleGu.hunger : minHunger} / {spec.max_hunger}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
                      <div
                        className={`h-full rounded-full transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] duration-300 ${
                          (singleGu ? singleGu.hunger : minHunger) / spec.max_hunger < 0.2
                            ? "bg-rose-500 animate-pulse"
                            : (singleGu ? singleGu.hunger : minHunger) / spec.max_hunger < 0.5
                            ? "bg-amber-500"
                            : "bg-emerald-500"
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, ((singleGu ? singleGu.hunger : minHunger) / spec.max_hunger) * 100))}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500 pt-1 border-t border-zinc-800/40 font-mono">
                      <span>Thức ăn: <strong className="text-zinc-300">{preferredFoodName}</strong></span>
                      <span>Kho: <strong className="text-amber-400">{availableFood > 0 ? `${availableFood} món` : canFeedWithResource ? `${availableResource?.balance} ${availableResource?.label}` : "0"}</strong></span>
                      <span>Đói: <strong className="text-zinc-300">-{spec.hunger_rate}/3h</strong></span>
                    </div>
                  </div>
                )}

                {/* 2. Tiến Độ Luyện Hóa */}
                {spec.gu_type !== "Consumable" && (() => {
                  const currentRefine = singleGu ? (singleGu.refinement_progress ?? 100) : Math.min(...instances.map((i) => i.refinement_progress ?? 100));
                  const isFullyRefined = currentRefine >= 100;
                  return (
                    <div className="space-y-1.5 pt-2 border-t border-zinc-800/60">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-purple-300 font-mono flex items-center gap-1.5 font-bold">
                          🔥 Luyện Hóa Ý Chí:
                        </span>
                        <span className="font-mono font-bold text-purple-200">
                          {currentRefine.toFixed(1)}% / 100%
                        </span>
                      </div>
                      <div className="h-2 w-full bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
                        <div
                          className={`h-full rounded-full transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] duration-300 ${
                            isFullyRefined
                              ? "bg-purple-500 shadow-[0_0_8px_rgba(168,85,247,0.5)]"
                              : "bg-gradient-to-r from-purple-500 to-pink-500"
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, currentRefine))}%` }}
                        />
                      </div>
                      <div className="text-[10px] font-mono text-zinc-400 flex items-center justify-between">
                        {isFullyRefined ? (
                          <span className="text-emerald-400 flex items-center gap-1">✨ Đã thuần phục hoàn toàn, có thể trang bị</span>
                        ) : (
                          <span className="text-amber-400 flex items-center gap-1">⚠️ Chưa thuần phục (không thể trang bị, tụt 5%/h nếu bỏ bê)</span>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* 3. Độ Bền / Tổn Thương */}
                {spec.gu_type !== "Consumable" && (() => {
                  const currentDur = singleGu ? (singleGu.durability ?? 100) : Math.min(...instances.map((i) => i.durability ?? 100));
                  const isDamagedState = singleGu ? (singleGu.status === "DAMAGED" || currentDur <= 0) : instances.some(i => i.status === "DAMAGED" || (i.durability ?? 100) <= 0);
                  return (
                    <div className="space-y-1.5 pt-2 border-t border-zinc-800/60">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-cyan-300 font-mono flex items-center gap-1.5 font-bold">
                          🛡️ Độ Bền:
                        </span>
                        <span className="font-mono font-bold text-cyan-200">
                          {currentDur.toFixed(1)} / 100
                        </span>
                      </div>
                      <div className="h-2 w-full bg-zinc-950 rounded-full overflow-hidden border border-zinc-800">
                        <div
                          className={`h-full rounded-full transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] duration-300 ${
                            currentDur < 20 || isDamagedState
                              ? "bg-rose-500 animate-pulse shadow-[0_0_8px_rgba(244,63,94,0.6)]"
                              : currentDur < 50
                              ? "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.4)]"
                              : "bg-emerald-400"
                          }`}
                          style={{ width: `${Math.min(100, Math.max(0, currentDur))}%` }}
                        />
                      </div>
                      <div className="text-[10px] font-mono text-zinc-400">
                        {isDamagedState ? (
                          <span className="text-rose-400 font-bold flex items-center gap-1">🚨 Trọng thương hư hại (0 độ bền)! Không thể trang bị, cần Tu Bổ.</span>
                        ) : currentDur < 20 ? (
                          <span className="text-rose-400 flex items-center gap-1">⚠️ Rạn nứt nghiêm trọng (&lt; 20 độ bền)! Ngừng tự hồi, cần Tu Bổ.</span>
                        ) : currentDur < 100 ? (
                          <span className="text-amber-300 flex items-center gap-1">💧 Đang tự phục hồi (+2/h, tốn độ no) hoặc có thể dùng Chân Nguyên Ôn Dưỡng.</span>
                        ) : (
                          <span className="text-emerald-400 flex items-center gap-1">✨ Thể xác nguyên vẹn hoàn hảo (100/100).</span>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Effects View */}
              {(() => {
                const presentation = renderableEffectBlocks(spec.effects);
                if (presentation.blocks.length === 0 && presentation.unsupportedSchema === undefined) return null;
                return (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider block font-bold">
                      Kỹ Năng & Hiệu Ứng
                    </span>
                    <div className="bg-zinc-900/50 p-3 rounded-xl border border-zinc-850">
                      <EffectEnvelopeView effects={spec.effects} />
                    </div>
                  </div>
                );
              })()}

              {/* Quick Actions for Single Gu */}
              {singleGu && (() => {
                const status = singleGu.status || "ACTIVE";
                const isDead = status === "DEAD";
                const canAct = !isDead && status !== "SEALED";
                const isHungry = singleGu.hunger < spec.max_hunger;
                const canFeedIndividual = isHungry && !isDead && status !== "SEALED" && (availableFood > 0 || canFeedWithResource);

                const refineProgress = singleGu.refinement_progress ?? 100;
                const durability = singleGu.durability ?? 100;
                const isUnrefined = spec.gu_type !== "Consumable" && refineProgress < 100;
                const isDamaged = spec.gu_type !== "Consumable" && (durability < 20 || status === "DAMAGED");
                const canNourish = spec.gu_type !== "Consumable" && !isDead && !isDamaged && durability >= 20 && durability < 100;

                const vitalGu = (player.gu_inventory || []).find((g) => g.is_vital);
                const canVitalSuppress = !!vitalGu && vitalGu.rank >= singleGu.rank + 2;
                const subjugateManaCost = singleGu.rank * 25;
                const nourishManaCost = durabilityManaCost(player.rank, singleGu.rank, 10);
                const repairManaCost = durabilityManaCost(player.rank, singleGu.rank, 5);

                return (
                  <div className="space-y-2 pt-2 border-t border-zinc-900">
                    <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider block font-bold">
                      Thao Tác
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {/* Cho ăn */}
                      {hasHunger && (
                        <button
                          type="button"
                          disabled={actionLoading || feedingId === singleGu.instance_id || !isHungry || (!canFeedWithResource && availableFood === 0)}
                          onClick={() => {
                            if (!isHungry) {
                              useGameStore.getState().addToast("Cổ trùng này đã no, không cần ăn thêm.", "info");
                              return;
                            }
                            if (availableFood === 0 && !canFeedWithResource) {
                              useGameStore.getState().addToast(`Đạo hữu không có thức ăn phù hợp (${foodName}) để cho ăn!`, "error");
                              return;
                            }
                            handleFeedClick(singleGu.instance_id);
                          }}
                          className={`py-2 px-3 rounded-xl font-mono text-xs font-bold flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] ${
                            canFeedIndividual
                              ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-[0_0_10px_rgba(16,185,129,0.3)] active:scale-95 cursor-pointer"
                              : "bg-zinc-900 text-zinc-600 border border-zinc-800 cursor-not-allowed opacity-60"
                          }`}
                        >
                          {feedingId === singleGu.instance_id ? "Đang ăn..." : "🍽️ Cho Ăn"}
                        </button>
                      )}

                      {/* Luyện Hóa Ý Chí */}
                      {isUnrefined && !isDead && (
                        <button
                          type="button"
                          disabled={actionLoading || subjugatingId === singleGu.instance_id || (!canVitalSuppress && player.current_mana < subjugateManaCost)}
                          onClick={async () => {
                            setSubjugatingId(singleGu.instance_id);
                            try {
                              await subjugateFn(singleGu.instance_id);
                            } finally {
                              setSubjugatingId(null);
                            }
                          }}
                          className={`py-2 px-3 rounded-xl font-mono text-xs font-bold flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer ${
                            canVitalSuppress
                              ? "bg-gradient-to-r from-purple-700 to-amber-600 hover:from-purple-600 hover:to-amber-500 text-white shadow-[0_0_12px_rgba(245,158,11,0.4)]"
                              : player.current_mana >= subjugateManaCost
                              ? "bg-purple-700 hover:bg-purple-600 text-white shadow-[0_0_10px_rgba(168,85,247,0.3)]"
                              : "bg-zinc-900 text-zinc-600 border border-zinc-800 cursor-not-allowed opacity-60"
                          }`}
                          title={
                            canVitalSuppress
                              ? "Bản Mệnh Cổ cao hơn >= 2 bậc, áp chế hoàn toàn đạt ngay 100% (0 Mana)!"
                              : `Tiêu hao ${subjugateManaCost} Chân Nguyên để tăng +25% tiến độ`
                          }
                        >
                          {subjugatingId === singleGu.instance_id ? "Đang luyện..." : canVitalSuppress ? "👑 Áp Chế (0 Mana)" : `🔥 Luyện Hóa (-${subjugateManaCost} M)`}
                        </button>
                      )}

                      {/* Ôn Dưỡng Độ Bền */}
                      {canNourish && (
                        <button
                          type="button"
                          disabled={actionLoading || nourishingId === singleGu.instance_id || player.current_mana < nourishManaCost}
                          onClick={async () => {
                            setNourishingId(singleGu.instance_id);
                            try {
                              await nourishFn(singleGu.instance_id);
                            } finally {
                              setNourishingId(null);
                            }
                          }}
                          className={`py-2 px-3 rounded-xl font-mono text-xs font-bold flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer ${
                            player.current_mana >= nourishManaCost
                              ? "bg-cyan-700 hover:bg-cyan-600 text-white shadow-[0_0_10px_rgba(6,182,212,0.3)]"
                              : "bg-zinc-900 text-zinc-600 border border-zinc-800 cursor-not-allowed opacity-60"
                          }`}
                          title={`Dùng Chân Nguyên để hồi phục +15.0 độ bền (Tốn ${nourishManaCost} Mana)`}
                        >
                          {nourishingId === singleGu.instance_id ? "Đang ôn dưỡng..." : `💧 Ôn Dưỡng (-${nourishManaCost} M)`}
                        </button>
                      )}

                      {/* Tu Bổ Cổ Trùng */}
                      {isDamaged && !isDead && (
                        <button
                          type="button"
                          disabled={
                            actionLoading ||
                            repairingId === singleGu.instance_id ||
                            player.current_mana < repairManaCost
                          }
                          onClick={async () => {
                            setRepairingId(singleGu.instance_id);
                            try {
                              await repairFn(singleGu.instance_id);
                            } finally {
                              setRepairingId(null);
                            }
                          }}
                          className="py-2 px-3 rounded-xl font-mono text-xs font-bold flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer bg-rose-700 hover:bg-rose-600 text-white shadow-[0_0_12px_rgba(244,63,94,0.4)]"
                          title={`Tu bổ Cổ trùng trọng thương về 50.0 độ bền (Tốn ${repairManaCost} Chân Nguyên)`}
                        >
                          {repairingId === singleGu.instance_id
                            ? "Đang tu bổ..."
                            : `🔨 Tu Bổ (-${repairManaCost} M)`}
                        </button>
                      )}

                      {/* Trang bị / Tháo */}
                      {spec.gu_type !== "Consumable" && canAct && onEquipToggle && (
                        <button
                          type="button"
                          disabled={actionLoading || equippingId === singleGu.instance_id || (!singleGu.equipped && (isUnrefined || isDamaged))}
                          onClick={() => {
                            if (!singleGu.equipped) {
                              if (isUnrefined) {
                                useGameStore.getState().addToast(`Cổ trùng chưa luyện hóa hoàn tất (${refineProgress.toFixed(0)}%/100%), hãy Luyện Hóa trước khi trang bị!`, "error");
                                return;
                              }
                              if (isDamaged) {
                                useGameStore.getState().addToast("Cổ trùng đang bị trọng thương hư hại (độ bền 0), cần Tu Bổ trước khi trang bị!", "error");
                                return;
                              }
                            }
                            handleEquipClick(singleGu.instance_id, !singleGu.equipped);
                          }}
                          className={`py-2 px-3 rounded-xl font-mono text-xs font-bold flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer ${
                            singleGu.equipped
                              ? "bg-amber-950/40 text-amber-300 border border-amber-500/40 hover:bg-amber-900/50"
                              : isUnrefined || isDamaged
                              ? "bg-zinc-900 text-zinc-600 border border-zinc-800 cursor-not-allowed opacity-60"
                              : "bg-indigo-600 hover:bg-indigo-500 text-white shadow-[0_0_10px_rgba(99,102,241,0.3)]"
                          }`}
                          title={
                            singleGu.equipped
                              ? "Tháo Cổ khỏi trận"
                              : isUnrefined
                              ? "Chưa luyện hóa 100%"
                              : isDamaged
                              ? "Cổ bị trọng thương, cần tu bổ"
                              : "Trang bị Cổ xuất trận"
                          }
                        >
                          {equippingId === singleGu.instance_id ? "..." : singleGu.equipped ? "🛡️ Tháo Trang Bị" : "⚔️ Trang Bị"}
                        </button>
                      )}

                      {/* Đặt Bản Mệnh */}
                      {onSetVital && !isDead && !singleGu.is_vital && spec.gu_type !== "Consumable" && (
                        <button
                          type="button"
                          disabled={actionLoading || settingVitalId === singleGu.instance_id || singleGu.rank > player.rank || isUnrefined || isDamaged}
                          onClick={() => {
                            if (isUnrefined) {
                              useGameStore.getState().addToast("Cổ trùng chưa luyện hóa hoàn tất, không thể lập làm Bản Mệnh Cổ!", "error");
                              return;
                            }
                            if (isDamaged) {
                              useGameStore.getState().addToast("Cổ trùng bị trọng thương, cần Tu Bổ trước khi lập làm Bản Mệnh Cổ!", "error");
                              return;
                            }
                            handleSetVital(singleGu.instance_id, spec.name);
                          }}
                          title={
                            singleGu.rank > player.rank
                              ? `Yêu cầu tu vi Rank ${singleGu.rank}`
                              : isUnrefined
                              ? "Cần luyện hóa 100%"
                              : isDamaged
                              ? "Cần tu bổ trước"
                              : ""
                          }
                          className={`py-2 px-3 rounded-xl font-mono text-xs font-bold flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer ${
                            singleGu.rank > player.rank || isUnrefined || isDamaged
                              ? "bg-zinc-900 text-zinc-600 border border-zinc-800 cursor-not-allowed opacity-50"
                              : "bg-amber-600 hover:bg-amber-500 text-white shadow-[0_0_10px_rgba(245,158,11,0.3)]"
                          }`}
                        >
                          {settingVitalId === singleGu.instance_id ? "..." : "👑 Bản Mệnh"}
                        </button>
                      )}

                      {/* Sử Dụng Consumable */}
                      {spec.gu_type === "Consumable" && (onUseGu || onUseGus) && (
                        <button
                          type="button"
                          disabled={actionLoading || usingGuId === singleGu.instance_id || !canAct}
                          onClick={() => handleUseGu(singleGu.instance_id)}
                          className="py-2 px-3 rounded-xl font-mono text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer shadow-[0_0_10px_rgba(245,158,11,0.3)]"
                        >
                          {usingGuId === singleGu.instance_id ? "..." : "✨ Sử Dụng"}
                        </button>
                      )}

                      {/* Dùng ngoài combat */}
                      {canUseOutOfCombat(spec) && onUseSupportGu && (
                        <button
                          type="button"
                          disabled={actionLoading || !canAct || usingGuId === singleGu.instance_id}
                          onClick={() => handleUseSupportGu(singleGu.instance_id)}
                          className="py-2 px-3 rounded-xl font-mono text-xs font-bold bg-emerald-700 hover:bg-emerald-600 text-white flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                        >
                          {usingGuId === singleGu.instance_id ? "..." : "🌿 Dùng Hồi Máu"}
                        </button>
                      )}

                      {/* Thả */}
                      {onDropGu && !singleGu.is_vital && !singleGu.equipped && !isBatchMode && (
                        <button
                          type="button"
                          disabled={actionLoading || droppingId === singleGu.instance_id}
                          onClick={async () => {
                            if (!await useGameStore.getState().showConfirm(`Xác nhận phóng sinh (thả) "${spec.name}"? Hành động này không thể hoàn tác.`)) return;
                            setDroppingId(singleGu.instance_id);
                            try {
                              await onDropGu(singleGu.instance_id);
                              setInspectedGroupKey(null);
                            } finally {
                              setDroppingId(null);
                            }
                          }}
                          className="py-2 px-3 rounded-xl font-mono text-xs font-bold bg-rose-950/40 text-rose-300 border border-rose-900/60 hover:bg-rose-900/50 flex items-center justify-center gap-1.5 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                        >
                          {droppingId === singleGu.instance_id ? "..." : "🗑️ Thả Cổ"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Group Actions & Individual Instances list for totalCount > 1 */}
              {totalCount > 1 && (
                <div className="space-y-3 pt-2 border-t border-zinc-900">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider block font-bold">
                      Thao Tác Nhóm ({totalCount} con)
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      {hasHunger && onFeedGroup && (
                        <button
                          type="button"
                          disabled={actionLoading || isCurrentlyFeedingGroup || hungryBugsCount === 0 || (!canFeedWithResource && availableFood === 0)}
                          onClick={() => {
                            if (hungryBugsCount === 0) {
                              useGameStore.getState().addToast("Không có Cổ trùng nào trong nhóm này đang đói.", "info");
                              return;
                            }
                            if (availableFood === 0 && !canFeedWithResource) {
                              useGameStore.getState().addToast(`Đạo hữu không có thức ăn phù hợp (${foodName}) để cho ăn!`, "error");
                              return;
                            }
                            handleFeedGroupClick(inspectedGroup.guId, spec.rank);
                          }}
                          className={`py-1.5 px-3 rounded-xl font-mono text-xs font-bold flex items-center gap-1.5 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer ${
                            canFeedGroup
                              ? "bg-emerald-600 hover:bg-emerald-500 text-white shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                              : "bg-zinc-900 text-zinc-600 border border-zinc-800 cursor-not-allowed opacity-60"
                          }`}
                        >
                          {isCurrentlyFeedingGroup ? "Đang cho ăn..." : `🍽️ Cho Ăn Nhóm (${hungryBugsCount} con đói)`}
                        </button>
                      )}

                      {/* Group Consumable Use */}
                      {spec.gu_type === "Consumable" && (onUseGus || onUseGu) && (() => {
                        const eligible = instances.filter(isEligibleForUse);
                        if (eligible.length === 0) return null;
                        return (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={actionLoading || (usingGuId !== null && instances.some((g) => g.instance_id === usingGuId))}
                              onClick={() => {
                                const target = eligible[0];
                                if (target) void handleUseGu(target.instance_id);
                              }}
                              className="py-1.5 px-3 rounded-xl font-mono text-xs font-bold flex items-center gap-1.5 bg-amber-600 hover:bg-amber-500 text-white shadow-[0_0_10px_rgba(245,158,11,0.3)] transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer disabled:opacity-50"
                            >
                              {usingGuId && instances.some((g) => g.instance_id === usingGuId) ? "..." : "✨ Dùng 1 Con"}
                            </button>
                            {eligible.length > 1 && onUseGus && (
                              <button
                                type="button"
                                onClick={() => {
                                  setUseMultipleGuGroupKey(
                                    inspectedGroup.groupKey === useMultipleGuGroupKey ? null : inspectedGroup.groupKey
                                  );
                                  setUseMultipleGuQty(eligible.length);
                                }}
                                className="py-1.5 px-3 rounded-xl font-mono text-xs font-bold flex items-center gap-1.5 bg-amber-950/40 text-amber-300 border border-amber-600/40 hover:bg-amber-900/50 transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                              >
                                ✨ Dùng Nhiều
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Quantity picker for multi-use in Inspector */}
                  {useMultipleGuGroupKey === inspectedGroup.groupKey && (() => {
                    const eligibleCount = instances.filter(isEligibleForUse).length;
                    return (
                      <div className="flex items-center gap-2 p-2.5 border border-amber-900/40 bg-amber-950/20 rounded-xl flex-wrap">
                        <span className="text-[10px] text-amber-400 font-mono font-bold whitespace-nowrap">Số lượng:</span>
                        <input
                          type="number"
                          min={1}
                          max={eligibleCount}
                          value={useMultipleGuQty}
                          onChange={(e) => setUseMultipleGuQty(Math.max(1, Math.min(eligibleCount, parseInt(e.target.value) || 1)))}
                          className="w-16 bg-zinc-950 border border-amber-900/50 text-amber-300 text-xs font-mono text-center py-1 rounded-lg outline-none focus:border-amber-500/60"
                        />
                        <span className="text-[10px] text-zinc-500 font-mono">/ {eligibleCount} đủ điều kiện</span>
                        <button
                          type="button"
                          onClick={() => setUseMultipleGuQty(eligibleCount)}
                          className="text-[10px] py-1 px-2 bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200 rounded font-mono cursor-pointer"
                        >
                          Tất cả
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUseMultipleGus(inspectedGroup.groupKey, instances)}
                          disabled={actionLoading || usingGuId === "batch"}
                          className="text-[10px] font-bold py-1 px-3 bg-amber-600 text-white hover:bg-amber-500 rounded font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer shadow-[0_0_8px_rgba(245,158,11,0.2)]"
                        >
                          {usingGuId === "batch" ? "Đang sử dụng..." : "Xác nhận"}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setUseMultipleGuGroupKey(null); setUseMultipleGuQty(1); }}
                          className="text-[10px] py-1 px-2.5 bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200 rounded font-mono cursor-pointer"
                        >
                          Hủy
                        </button>
                      </div>
                    );
                  })()}

                  {/* List of individual instances */}
                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {instances.map((gu, idx) => {
                      const status = gu.status || "ACTIVE";
                      const isDead = status === "DEAD";
                      const isHungry = gu.hunger < spec.max_hunger;

                      return (
                        <div
                          key={gu.instance_id}
                          className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-zinc-900/60 rounded-xl border border-zinc-850 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-zinc-500 text-[10px]">#{idx + 1}</span>
                            {gu.is_vital && <span className="text-amber-400 font-bold text-[10px]">👑 Bản Mệnh</span>}
                            {gu.equipped && <span className="text-emerald-400 font-bold text-[10px] bg-emerald-950/60 border border-emerald-800/60 px-1 rounded">⚔️ Xuất Trận</span>}
                            <span className={`text-[10px] font-mono ${
                              status === "ACTIVE" ? "text-emerald-400" :
                              status === "SLEEPING" ? "text-amber-400" :
                              status === "SEALED" ? "text-cyan-400" :
                              status === "DYING" ? "text-rose-400" : "text-zinc-500"
                            }`}>
                              {status === "ACTIVE" ? "☀️ Hoạt động" : status === "SLEEPING" ? "💤 Ngủ" : status === "SEALED" ? "🔒 Phong ấn" : status}
                            </span>
                            {hasHunger && (
                              <span className="font-mono text-[10px] text-zinc-400">
                                {gu.hunger}/{spec.max_hunger}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {/* Consumable Use */}
                            {spec.gu_type === "Consumable" && (onUseGu || onUseGus) && !isDead && status !== "SEALED" && (
                              <button
                                type="button"
                                disabled={actionLoading || usingGuId === gu.instance_id}
                                onClick={() => handleUseGu(gu.instance_id)}
                                className="py-1 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-mono text-[10px] font-bold shadow-[0_0_8px_rgba(245,158,11,0.3)] transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer disabled:opacity-50"
                              >
                                {usingGuId === gu.instance_id ? "..." : "Sử Dụng"}
                              </button>
                            )}
                            {/* Out of combat support */}
                            {canUseOutOfCombat(spec) && !isDead && status !== "SEALED" && onUseSupportGu && (
                              <button
                                type="button"
                                disabled={actionLoading || usingGuId === gu.instance_id}
                                onClick={() => handleUseSupportGu(gu.instance_id)}
                                className="py-1 px-2 rounded-lg bg-emerald-950/40 text-emerald-300 border border-emerald-800/50 hover:bg-emerald-900/60 font-mono text-[10px] font-bold disabled:opacity-50"
                              >
                                {usingGuId === gu.instance_id ? "..." : "🌿 Dùng"}
                              </button>
                            )}
                            {hasHunger && isHungry && !isDead && (
                              <button
                                type="button"
                                disabled={actionLoading || feedingId === gu.instance_id || (!canFeedWithResource && availableFood === 0)}
                                onClick={() => handleFeedClick(gu.instance_id)}
                                className="py-1 px-2 rounded-lg bg-emerald-950/40 text-emerald-300 border border-emerald-800/50 hover:bg-emerald-900/60 font-mono text-[10px] font-bold"
                              >
                                {feedingId === gu.instance_id ? "..." : "Cho Ăn"}
                              </button>
                            )}
                            {spec.gu_type !== "Consumable" && !isDead && onEquipToggle && (
                              <button
                                type="button"
                                disabled={actionLoading || equippingId === gu.instance_id}
                                onClick={() => handleEquipClick(gu.instance_id, !gu.equipped)}
                                className="py-1 px-2 rounded-lg bg-indigo-950/40 text-indigo-300 border border-indigo-800/50 hover:bg-indigo-900/60 font-mono text-[10px] font-bold"
                              >
                                {equippingId === gu.instance_id ? "..." : gu.equipped ? "Tháo" : "Trang Bị"}
                              </button>
                            )}
                            {onSetVital && !isDead && !gu.is_vital && spec.gu_type !== "Consumable" && (
                              <button
                                type="button"
                                disabled={actionLoading || settingVitalId === gu.instance_id || gu.rank > player.rank}
                                onClick={() => handleSetVital(gu.instance_id, spec.name)}
                                className="py-1 px-2 rounded-lg bg-amber-950/40 text-amber-300 border border-amber-800/50 hover:bg-amber-900/60 font-mono text-[10px] font-bold"
                              >
                                Bản Mệnh
                              </button>
                            )}
                            {onDropGu && !gu.is_vital && !gu.equipped && !isBatchMode && (
                              <button
                                type="button"
                                disabled={actionLoading || droppingId === gu.instance_id}
                                onClick={async () => {
                                  if (!await useGameStore.getState().showConfirm("Xác nhận phóng sinh (thả) con Cổ này?")) return;
                                  setDroppingId(gu.instance_id);
                                  try {
                                    await onDropGu(gu.instance_id);
                                  } finally {
                                    setDroppingId(null);
                                  }
                                }}
                                className="py-1 px-2 rounded-lg bg-rose-950/40 text-rose-300 border border-rose-800/50 hover:bg-rose-900/60 font-mono text-[10px] font-bold"
                              >
                                Thả
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Wiki Link */}
              <div className="pt-2 border-t border-zinc-900">
                <Link
                  href={`/wiki/gu/${spec.id}?rank=${spec.rank}`}
                  className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl border border-zinc-800 bg-zinc-900/60 hover:bg-zinc-850 text-zinc-300 hover:text-amber-300 font-mono text-xs transition-colors"
                >
                  <BookOpen className="w-4 h-4" />
                  Xem Chi Tiết Cổ Trùng Trên Wiki
                </Link>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Item Inspector Modal */}
      {inspectedMaterialKey && (() => {
        const itemEntry = visibleMaterials.find((m) => m.key === inspectedMaterialKey) ||
          ownedMaterials.find((m) => m.key === inspectedMaterialKey);
        if (!itemEntry) return null;
        const { key, spec, qty } = itemEntry;
        const isConsumable = isConsumableItem(spec);
        const isUsing = usingId === key;
        const rarity = spec.rank || spec.rarity || 1;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
            onClick={() => setInspectedMaterialKey(null)}
          >
            <div
              ref={inspectedDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label={`Thông tin ${spec.name}`}
              tabIndex={-1}
              onKeyDown={inspectedDialogKeyDown}
              className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain bg-zinc-950 border border-sky-500/35 rounded-3xl p-5 sm:p-6 shadow-[0_0_40px_rgba(14,165,233,0.2)] text-left space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setInspectedMaterialKey(null)}
                aria-label={`Đóng thông tin ${spec.name}`}
                className="absolute top-4 right-4 flex min-h-11 min-w-11 items-center justify-center text-zinc-500 hover:text-zinc-200 rounded-xl hover:bg-zinc-900 cursor-pointer"
                title="Đóng"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex flex-col items-center text-center pt-2">
                <div className="w-20 h-20 rounded-2xl bg-zinc-900/80 border-2 border-sky-500/40 flex items-center justify-center p-2 shadow-inner relative">
                  <img
                    src={getItemIconUrl(spec)}
                    alt={spec.name}
                    className="w-16 h-16 object-contain drop-shadow"
                  />
                  <span className="absolute -bottom-2 -right-2 text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-sky-500 text-zinc-950 shadow-md">
                    ×{qty}
                  </span>
                </div>

                <h3 className="text-lg font-serif font-bold text-zinc-100 mt-3">
                  {spec.name}
                </h3>

                <div className="flex items-center gap-1.5 mt-2 flex-wrap justify-center font-mono">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300 border border-sky-500/30">
                    Phẩm Cấp: Rank {rarity}
                  </span>
                  {spec.path && (
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-zinc-900 text-zinc-300 border border-zinc-800">
                      {translatePath(spec.path)}
                    </span>
                  )}
                  {isConsumable ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      Tiêu Hao
                    </span>
                  ) : (
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-zinc-900 text-zinc-400 border border-zinc-800">
                      Linh Tài / Khác
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-zinc-900/60 border border-zinc-850 rounded-2xl p-3.5 space-y-1.5">
                <div className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider">
                  Mô Tả Vật Phẩm
                </div>
                <p className="text-xs text-zinc-300 font-serif leading-relaxed">
                  {spec.description || "Thiên tài địa bảo trong trời đất, hữu dụng cho Cổ sư tu luyện."}
                </p>
              </div>

              {/* Effects View for Item */}
              {(() => {
                const itemEffects = (spec.blocks && spec.blocks.length > 0) ? spec.blocks : (spec.effects || null);
                const presentation = renderableEffectBlocks(itemEffects);
                if (presentation.blocks.length === 0 && presentation.unsupportedSchema === undefined) return null;
                return (
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wider block font-bold">
                      Hiệu Ứng & Tác Dụng
                    </span>
                    <div className="bg-zinc-900/50 p-3 rounded-xl border border-zinc-850">
                      <EffectEnvelopeView effects={itemEffects} />
                    </div>
                  </div>
                );
              })()}

              {isConsumable && (onUseItem || onUseItems) ? (
                <div className="space-y-2 pt-2 border-t border-zinc-900">
                  <div className="grid grid-cols-2 gap-2">
                    {onUseItem && (
                      <button
                        type="button"
                        onClick={async () => {
                          await handleUseItemClick(key);
                          if (qty <= 1) setInspectedMaterialKey(null);
                        }}
                        disabled={actionLoading || isUsing}
                        className={`py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-mono font-bold text-xs transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] shadow-md active:scale-98 cursor-pointer disabled:opacity-50 ${qty === 1 || !onUseItems ? "col-span-2" : ""}`}
                      >
                        {isUsing ? "Đang Dùng..." : "Sử Dụng 1"}
                      </button>
                    )}

                    {onUseItems && qty > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setUseMultipleItemId(useMultipleItemId === key ? null : key);
                          setUseMultipleItemQty(1);
                        }}
                        disabled={actionLoading}
                        className="py-2.5 px-3 rounded-xl bg-amber-950/40 hover:bg-amber-900/50 border border-amber-500/40 text-amber-300 font-mono font-bold text-xs transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer"
                      >
                        {useMultipleItemId === key ? "Đóng Chọn SL" : "Dùng Nhiều..."}
                      </button>
                    )}
                  </div>

                  {useMultipleItemId === key && (
                    <div className="flex flex-wrap items-center gap-2 p-3 bg-emerald-950/20 border border-emerald-500/30 rounded-xl animate-in fade-in">
                      <span className="text-xs text-emerald-400 font-mono font-bold">Số lượng:</span>
                      <input
                        type="number"
                        min={1}
                        max={Math.min(qty, 100)}
                        value={useMultipleItemQty}
                        onChange={(e) => setUseMultipleItemQty(Math.max(1, Math.min(qty, 100, parseInt(e.target.value) || 1)))}
                        className="w-16 bg-zinc-950 border border-emerald-900/60 text-emerald-300 text-xs font-mono text-center py-1 rounded-lg outline-none focus:border-emerald-500"
                      />
                      <span className="text-[10px] text-zinc-500 font-mono">/ {qty}</span>
                      <button
                        type="button"
                        onClick={() => setUseMultipleItemQty(Math.min(qty, 100))}
                        className="text-[10px] py-1 px-2 bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200 rounded font-mono cursor-pointer"
                      >
                        Tối đa
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await handleUseMultipleItem();
                          if (qty <= useMultipleItemQty) setInspectedMaterialKey(null);
                        }}
                        disabled={actionLoading}
                        className="text-xs font-bold py-1 px-3 bg-emerald-600 text-white hover:bg-emerald-500 rounded-lg font-mono transition-[color,background-color,border-color,box-shadow,opacity,transform,filter] cursor-pointer shadow-md"
                      >
                        Xác Nhận
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3 bg-zinc-900/40 border border-zinc-850 rounded-xl text-center text-xs text-zinc-400 font-mono">
                  Sở hữu trong kho: <span className="text-amber-400 font-bold">{qty}</span> món
                </div>
              )}
            </div>
          </div>
        );
      })()}
      {selectedTab === "killer-moves" && <KillerMovesPanel />}
      {portalGuId && (() => {
        const instance = player.gu_inventory?.find((g) => g.instance_id === portalGuId);
        const spec = instance ? guSpecFor(instance.gu_id, instance.rank) : undefined;
        if (!instance || !spec) return null;
        const canRandom = usesRandomPortal(spec.effects);
        const canCoordinates = hasCapability(spec.effects, "PORTAL_CREATE");
        const range = portalRange(spec.effects, instance.rank);
        return (
          <div className="fixed inset-0 z-[100] flex items-center justify-center overscroll-contain bg-black/75 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPortalGuId(null); }}>
            <section ref={portalDialogRef} role="dialog" aria-modal="true" aria-labelledby="gu-portal-title" tabIndex={-1} className="max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-xl border border-amber-700/60 bg-zinc-950 p-5 text-zinc-100 shadow-2xl">
              <h2 id="gu-portal-title" className="text-lg font-semibold text-amber-200">Dịch chuyển bằng {spec.name}</h2>
              <p className="mt-1 text-sm text-zinc-400">Vị trí hiện tại: ({player.x}, {player.y}) · {range > 0 ? `Tầm tối đa ${range} ô` : "Không giới hạn tầm"}</p>
              {canRandom && canCoordinates && <div className="mt-4 grid grid-cols-2 gap-2">
                <button type="button" aria-pressed={portalMode === "random"} onClick={() => setPortalMode("random")} className={`min-h-11 rounded-lg border px-3 py-2 text-sm ${portalMode === "random" ? "border-cyan-400 bg-cyan-950/60 text-cyan-200" : "border-zinc-700 text-zinc-300"}`}>Ngẫu nhiên</button>
                <button type="button" aria-pressed={portalMode === "coordinates"} onClick={() => setPortalMode("coordinates")} className={`min-h-11 rounded-lg border px-3 py-2 text-sm ${portalMode === "coordinates" ? "border-cyan-400 bg-cyan-950/60 text-cyan-200" : "border-zinc-700 text-zinc-300"}`}>Chọn tọa độ</button>
              </div>}
              {portalMode === "coordinates" && canCoordinates ? <div className="mt-4 grid grid-cols-2 gap-3">
                <label className="text-xs text-zinc-400">Tọa độ X<input type="number" min="0" max="14999" value={portalX} onChange={(e) => setPortalX(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-black px-3 py-2 text-sm text-white" /></label>
                <label className="text-xs text-zinc-400">Tọa độ Y<input type="number" min="0" max="9999" value={portalY} onChange={(e) => setPortalY(e.target.value)} className="mt-1 w-full rounded-lg border border-zinc-700 bg-black px-3 py-2 text-sm text-white" /></label>
              </div> : <p className="mt-4 rounded-lg bg-zinc-900 p-3 text-sm text-zinc-300">Cổ sẽ đưa đạo hữu đến một vị trí ngẫu nhiên hợp lệ.</p>}
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setPortalGuId(null)} className="min-h-11 rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300">Hủy</button>
                <button type="button" disabled={actionLoading || usingGuId === portalGuId || (portalMode === "coordinates" && (!Number.isInteger(Number(portalX)) || !Number.isInteger(Number(portalY)) || Number(portalX) < 0 || Number(portalX) >= 15000 || Number(portalY) < 0 || Number(portalY) >= 10000))} onClick={() => void confirmPortalTravel()} className="min-h-11 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{usingGuId === portalGuId ? "Đang dịch chuyển…" : "Dịch chuyển"}</button>
              </div>
            </section>
          </div>
        );
      })()}
    </div>
  );
};
