import type { StateCreator } from "zustand";
import { authFetch } from "@/lib/auth";
import { BACKEND_URL } from "@/lib/config";
import { createAperturePort } from "@/store/slices/aperturePort";
import { createManaSnapshotFromPlayer } from "@/store/useGameStore";
import type {
  ImmortalAperture,
  ApertureGuSwarmView,
  DaoMark,
  DaoNganResult,
  ApertureResourceNode,
  ApertureResourcePoint,
  AperturePointWorker,
  ApertureVariantHuman,
  ApertureVariantEvent,
  ApertureRefinementJob,
  ApertureSettlement,
  ApertureVariantNPC,
  TribulationEvent,
  TribulationEnemy,
  ApertureTribulationSpoil,
  ApertureSoilContamination,
  AperturePortal,
  ApertureGuest,
} from "@/store/useGameStore";

let fetchAperturePromise: Promise<void> | null = null;
let lastAperturePlayerId: string | null = null;
let lastApertureFetchTime = 0;
const APERTURE_TTL_MS = 20000;

let fetchApertureNodesPromise: Promise<void> | null = null;
let lastApertureNodesPlayerId: string | null = null;
let lastApertureNodesFetchTime = 0;
const APERTURE_NODES_TTL_MS = 10000;

let fetchAperturePointsPromise: Promise<void> | null = null;
let fetchAperturePointsPromiseKey: string | null = null;
let lastAperturePointsPlayerId: string | null = null;
let lastAperturePointsFetchTime = 0;
const APERTURE_POINTS_TTL_MS = 10000;

let fetchVariantHumansPromise: Promise<void> | null = null;

let fetchDaoMarksPromise: Promise<void> | null = null;
let lastDaoMarksPlayerId: string | null = null;
let lastDaoMarksFetchTime = 0;
const DAO_MARKS_TTL_MS = 30000;

let fetchDaoNganPromise: Promise<void> | null = null;
let lastDaoNganPlayerId: string | null = null;
let lastDaoNganFetchTime = 0;

let fetchActiveTribulationPromise: Promise<void> | null = null;
let lastActiveTribulationPlayerId: string | null = null;
let lastActiveTribulationFetchTime = 0;
const ACTIVE_TRIBULATION_TTL_MS = 15000;

let fetchApertureSwarmsPromise: Promise<void> | null = null;
let lastApertureSwarmsPlayerId: string | null = null;
let lastApertureSwarmsFetchTime = 0;
const APERTURE_SWARMS_TTL_MS = 15000;

export function resetApertureSliceModuleState() {
  fetchAperturePromise = null;
  lastAperturePlayerId = null;
  lastApertureFetchTime = 0;
  fetchApertureNodesPromise = null;
  lastApertureNodesPlayerId = null;
  lastApertureNodesFetchTime = 0;
  fetchAperturePointsPromise = null;
  fetchAperturePointsPromiseKey = null;
  lastAperturePointsPlayerId = null;
  lastAperturePointsFetchTime = 0;
  fetchVariantHumansPromise = null;
  fetchDaoMarksPromise = null;
  lastDaoMarksPlayerId = null;
  lastDaoMarksFetchTime = 0;
  fetchDaoNganPromise = null;
  lastDaoNganPlayerId = null;
  lastDaoNganFetchTime = 0;
  fetchActiveTribulationPromise = null;
  lastActiveTribulationPlayerId = null;
  lastActiveTribulationFetchTime = 0;
  fetchApertureSwarmsPromise = null;
  lastApertureSwarmsPlayerId = null;
  lastApertureSwarmsFetchTime = 0;
}

export interface ActiveTribulation {
  event: TribulationEvent;
  enemies: TribulationEnemy[];
  spoils?: ApertureTribulationSpoil[];
  contaminations?: ApertureSoilContamination[];
  total_enemies?: number;
  defeated_enemies?: number;
  remaining_enemies?: number;
}

export interface ApertureSlice {
  aperture: ImmortalAperture | null;
  apertureAbsorption: { in_progress: boolean; is_mine?: boolean; finishes_at?: string } | null;
  landSpirit: {
    aperture_id: string;
    spirit_name: string;
    obsession_type: string;
    obsession_desc: string;
    is_claimed: boolean;
    claimed_by?: string;
  } | null;
  daoMarks: DaoMark[];
  daoNgan: DaoNganResult | null;
  apertureNodes: ApertureResourceNode[];
  aperturePoints: ApertureResourcePoint[];
  pointWorkers: Record<string, AperturePointWorker[]>;
  variantHumans: ApertureVariantHuman[];
  activeTribulation: ActiveTribulation | null;
  fetchAperture: (forceRefresh?: boolean) => Promise<void>;
  fetchApertureAbsorptionStatus: (apertureId: string) => Promise<void>;
  startApertureAbsorption: (apertureId: string) => Promise<boolean>;
  fetchLandSpirit: (apertureId: string) => Promise<void>;
  fulfillLandSpirit: (apertureId: string) => Promise<boolean>;
  fetchDaoMarks: (forceRefresh?: boolean) => Promise<void>;
  fetchDaoNgan: (forceRefresh?: boolean) => Promise<void>;
  cleanseDaoMarks: (path: string, marks: number) => Promise<boolean>;
  fetchApertureNodes: (forceRefresh?: boolean) => Promise<void>;
  fetchVariantHumans: () => Promise<void>;
  placeApertureNode: (nodeType: string, x: number, y: number, path?: string, prodKey?: string, cells?: { x: number; y: number }[]) => Promise<boolean>;
  fetchAperturePoints: (forceRefresh?: boolean) => Promise<void>;
  collectAperturePoint: (pointId: string) => Promise<boolean>;
  collectAllAperturePoints: () => Promise<boolean>;
  revitalizeAperturePoint: (pointId: string) => Promise<boolean>;
  upgradeAperturePoint: (pointId: string) => Promise<boolean>;
  fetchPointWorkers: (pointId: string) => Promise<void>;
  assignWorkerToPoint: (pointId: string, variantHumanId: string, population: number) => Promise<boolean>;
  removeWorkerFromPoint: (pointId: string, workerId: string) => Promise<boolean>;
  uninstallApertureNode: (nodeId: string) => Promise<boolean>;
  deleteApertureNode: (nodeId: string) => Promise<boolean>;
  setApertureTimeRate: (rate: number) => Promise<boolean>;
  setApertureLabor: (race: string, intensity: string) => Promise<boolean>;
  repairApertureNode: (nodeId: string) => Promise<boolean>;
  repairAllApertureNodes: () => Promise<boolean>;
  upgradeApertureNode: (nodeId: string) => Promise<boolean>;
  manageApertureNodesBatch: (action: "repair" | "upgrade" | "delete", nodeIds: string[]) => Promise<boolean>;
  fetchActiveTribulation: (forceRefresh?: boolean) => Promise<void>;
  engageTribulation: (eventId: string) => Promise<boolean>;
  startTribulationStage: (eventId: string) => Promise<boolean>;
  mitigateHazard: (eventId: string, x: number, y: number) => Promise<boolean>;
  captureBeast: (eventId: string, enemyId: string) => Promise<boolean>;
  claimTribulationSpoil: (eventId: string, spoilId: string) => Promise<boolean>;
  claimAllTribulationSpoils: (eventId: string) => Promise<boolean>;
  cleanseSoil: (x: number, y: number) => Promise<boolean>;
  pivotSoil: (x: number, y: number) => Promise<boolean>;
  finalizeTribulationAftermath: (eventId: string) => Promise<boolean>;
  variantEvents: ApertureVariantEvent[];
  refinementQueue: ApertureRefinementJob[];
  settlements: ApertureSettlement[];
  variantNPCs: ApertureVariantNPC[];
  fetchVariantEvents: () => Promise<void>;
  resolveVariantEvent: (eventId: string, mode: "PACIFY" | "SUPPRESS") => Promise<boolean>;
  recruitVariantHumans: (race: string, count: number) => Promise<boolean>;
  feedVariantHumans: (race: string, quantity: number, itemId?: string) => Promise<boolean>;
  toggleEssenceRelief: (race: string, enabled: boolean) => Promise<boolean>;
  ascendVariantNPC: (npcId: string) => Promise<boolean>;
  toggleNPCDefense: (npcId: string, stationed: boolean) => Promise<boolean>;
  fetchRefinementQueue: () => Promise<void>;
  createRefinementJob: (recipeId: string, mode: string, targetQuantity: number) => Promise<boolean>;
  deleteRefinementJob: (jobId: string) => Promise<boolean>;
  fetchSettlements: () => Promise<void>;
  buildSettlement: (race: string, name?: string, settlementType?: string, posX?: number, posY?: number) => Promise<boolean>;
  upgradeSettlement: (settlementId: string, data: { name?: string; settlement_type?: string; population_capacity?: number; housing?: number; food_storage?: number }) => Promise<boolean>;
  fetchNPCs: () => Promise<void>;
  assignNPCRole: (npcId: string, role: string) => Promise<boolean>;
  setNPCFormation: (npcId: string, slot: number) => Promise<boolean>;
  cultivateNPC: (npcId: string) => Promise<boolean>;
  equipNPCGu: (npcId: string, guInstanceId: string, slot: number) => Promise<boolean>;
  unequipNPCGu: (npcId: string, guInstanceId: string) => Promise<boolean>;
  dismissNPC: (npcId: string) => Promise<boolean>;
  useGutsGu: () => Promise<boolean>;
  refineSoul: () => Promise<boolean>;
  portal: AperturePortal | null;
  guests: ApertureGuest[];
  fetchPortal: (forceRefresh?: boolean) => Promise<void>;
  managePortal: (name: string, accessPolicy: string) => Promise<boolean>;
  anchorAperture: (portalName?: string, accessPolicy?: string) => Promise<boolean>;
  unanchorAperture: () => Promise<boolean>;
  enterPortal: (portalId: string) => Promise<boolean>;
  leaveAperture: () => Promise<boolean>;
  fetchGuests: () => Promise<void>;
  setGuestRole: (guestId: string, role: string) => Promise<boolean>;
  evictGuest: (guestId: string) => Promise<boolean>;
  signAllianceContract: (guestId: string, tier?: string) => Promise<boolean>;
  apertureSwarms: ApertureGuSwarmView[];
  fetchApertureSwarms: (forceRefresh?: boolean) => Promise<void>;
  materializeGuFromSwarm: (guId: string, guRank: number, equip?: boolean) => Promise<boolean>;
  dematerializeGuToSwarm: (instanceId: string) => Promise<boolean>;
  depositAllHealthyGus: () => Promise<boolean>;
}

export const createApertureSlice: StateCreator<ApiResponseData, ApiResponseData, ApiResponseData, ApertureSlice> = (set, get) => {
  const port = createAperturePort({
    fetch: authFetch,
    backendUrl: BACKEND_URL,
    hasToken: () => Boolean(get().token),
    beginAction: (key) => get().beginAction(key),
    endAction: (key) => get().endAction(key),
    setError: (message) => set({ error: message }),
    toast: (message, type) => get().addToast(message, type),
    log: (message) => get().addLog(message),
    applyInventory: (data) => get().applyInventoryFromResponse(data),
  });

  return {
  aperture: null,
  apertureAbsorption: null,
  landSpirit: null,
  portal: null,
  apertureSwarms: [],
  guests: [],
  daoMarks: [],
  daoNgan: null,
  apertureNodes: [],
  aperturePoints: [],
  pointWorkers: {},
  variantHumans: [],
  variantEvents: [],
  refinementQueue: [],
  settlements: [],
  variantNPCs: [],
  activeTribulation: null,

  fetchAperture: async (forceRefresh = false) => {
    const currentPlayer = get().player;
    const currentPlayerId = `${currentPlayer?.id || ""}:${currentPlayer?.current_region || ""}:${currentPlayer?.map_instance_id || ""}`;
    const now = Date.now();
    if (
      !forceRefresh &&
      lastAperturePlayerId === currentPlayerId &&
      now - lastApertureFetchTime < APERTURE_TTL_MS &&
      get().aperture !== null
    ) {
      return;
    }
    if (fetchAperturePromise) return fetchAperturePromise;
    const executeFetch = async () => {
      const { token } = get();
      if (!token) return;
      try {
        const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture`);
        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          const errMsg = errData.error || "Lỗi tải Tiên Khiếu.";
          get().addToast(errMsg, "error");
          set({ aperture: null });
          return;
        }
        const data = await response.json();
        lastAperturePlayerId = currentPlayerId;
        lastApertureFetchTime = Date.now();
        set({ aperture: data });
        const player = get().player;
        if (player) {
          set({ manaSnapshot: createManaSnapshotFromPlayer(player, get().guDictionary, get().constitutionDictionary, data.time_rate) });
        }
      } catch (err) {
        console.error("Failed to fetch aperture:", err);
        get().addToast("Lỗi tải tiên thể.", "error");
        set({ aperture: null });
      } finally {
        fetchAperturePromise = null;
      }
    };
    fetchAperturePromise = executeFetch();
    return fetchAperturePromise;
  },

  fetchApertureAbsorptionStatus: async (apertureId) => {
    if (!get().token || !apertureId) return;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/absorption/${apertureId}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể tải trạng thái hấp thụ");
      set({ apertureAbsorption: data });
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
    }
  },

  startApertureAbsorption: async (apertureId) => {
    return port.run({
      path: `/api/immortal-aperture/absorption/${apertureId}/start`,
      fallbackError: "Không thể bắt đầu hấp thụ Tiên Khiếu",
      success: { toast: (data) => data.message || "Nghi thức hấp thụ đã bắt đầu" },
      onSuccess: (data) =>
        set({ apertureAbsorption: { in_progress: true, is_mine: true, finishes_at: data.finishes_at } }),
    });
  },

  fetchLandSpirit: async (apertureId) => {
    if (!get().token || !apertureId) return;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/${apertureId}/land-spirit`);
      const data = await response.json();
      if (response.ok) {
        set({ landSpirit: data.land_spirit ?? null });
      }
    } catch {
      // Non-critical UI enrichment
    }
  },

  fulfillLandSpirit: async (apertureId) => {
    return port.run({
      path: `/api/immortal-aperture/${apertureId}/land-spirit/fulfill`,
      fallbackError: "Chưa thể thu phục Địa Linh",
      errorPolicy: "preserve",
      success: { toast: (data) => data.message || "Thu phục Địa Linh thành công!" },
      onSuccess: (data) => {
        set({ landSpirit: data.land_spirit ?? null });
        void get().refreshPlayerSummary();
      },
    });
  },

  fetchDaoMarks: async (forceRefresh = false) => {
    const currentPlayerId = get().player?.id || "";
    const now = Date.now();
    // Fire fetchDaoNgan in parallel
    get().fetchDaoNgan(forceRefresh).catch(() => {});
    if (
      !forceRefresh &&
      lastDaoMarksPlayerId === currentPlayerId &&
      now - lastDaoMarksFetchTime < DAO_MARKS_TTL_MS &&
      get().daoMarks.length > 0
    ) {
      return;
    }
    if (fetchDaoMarksPromise) return fetchDaoMarksPromise;
    const executeFetch = async () => {
      const { token } = get();
      if (!token) return;
      try {
        const response = await authFetch(`${BACKEND_URL}/api/dao-marks`);
        if (response.ok) {
          const data = await response.json();
          lastDaoMarksPlayerId = currentPlayerId;
          lastDaoMarksFetchTime = Date.now();
          set({ daoMarks: Array.isArray(data) ? data : [] });
        }
      } catch (err) {
        console.error("Failed to fetch Dao Marks:", err);
        get().addToast("Lỗi tải dấu đạo.", "error");
      } finally {
        fetchDaoMarksPromise = null;
      }
    };
    fetchDaoMarksPromise = executeFetch();
    return fetchDaoMarksPromise;
  },

  fetchDaoNgan: async (forceRefresh = false) => {
    const currentPlayerId = get().player?.id || "";
    const now = Date.now();
    if (
      !forceRefresh &&
      lastDaoNganPlayerId === currentPlayerId &&
      now - lastDaoNganFetchTime < DAO_MARKS_TTL_MS &&
      get().daoNgan !== null
    ) {
      return;
    }
    if (fetchDaoNganPromise) return fetchDaoNganPromise;
    const executeFetch = async () => {
      const { token } = get();
      if (!token) return;
      try {
        const response = await authFetch(`${BACKEND_URL}/api/dao-marks/dao-ngan`);
        if (response.ok) {
          const data = await response.json();
          lastDaoNganPlayerId = currentPlayerId;
          lastDaoNganFetchTime = Date.now();
          set({ daoNgan: data });
        }
      } catch (err) {
        console.error("Failed to fetch Dao Ngan:", err);
      } finally {
        fetchDaoNganPromise = null;
      }
    };
    fetchDaoNganPromise = executeFetch();
    return fetchDaoNganPromise;
  },

  cleanseDaoMarks: async (path: string, marks: number) => {
    return port.run({
      path: "/api/immortal-aperture/cleanse-dao-marks",
      body: { path, marks },
      fallbackError: "Thanh Đạo Tẩy Thể thất bại",
      success: {
        toast: (data) => data.message || "Thanh Đạo Tẩy Thể thành công!",
        log: (data) => data.message || "Thanh Đạo Tẩy Thể thành công.",
        inventory: true,
      },
      refresh: async () => {
        await get().fetchDaoMarks(true);
        await get().fetchDaoNgan(true);
      },
    });
  },

  fetchApertureNodes: async (forceRefresh = false) => {
    const currentPlayerId = get().player?.id || "";
    const now = Date.now();
    if (
      !forceRefresh &&
      lastApertureNodesPlayerId === currentPlayerId &&
      now - lastApertureNodesFetchTime < APERTURE_NODES_TTL_MS &&
      get().apertureNodes.length > 0
    ) {
      return;
    }
    if (fetchApertureNodesPromise) return fetchApertureNodesPromise;
    const executeFetch = async () => {
      const { token } = get();
      if (!token) return;
      try {
        const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/nodes`);
        if (response.ok) {
          const data = await response.json();
          lastApertureNodesPlayerId = currentPlayerId;
          lastApertureNodesFetchTime = Date.now();
          set({ apertureNodes: Array.isArray(data) ? data : [] });
        }
      } catch (err) {
        console.error("Failed to fetch aperture nodes:", err);
        get().addToast("Lỗi tải tiên thể.", "error");
      } finally {
        fetchApertureNodesPromise = null;
      }
    };
    fetchApertureNodesPromise = executeFetch();
    return fetchApertureNodesPromise;
  },

  placeApertureNode: async (nodeType: string, x: number, y: number, path?: string, prodKey?: string, cells?: { x: number; y: number }[]) => {
    return port.run({
      path: "/api/immortal-aperture/nodes",
      body: { node_type: nodeType, x, y, path, prod_key: prodKey, cells },
      fallbackError: "Không thể xây dựng điểm tài nguyên",
      success: {
        toast: (data) => data.message || "Xây dựng mỏ tài nguyên thành công!",
        log: (data) => data.message || "Đã đặt điểm tài nguyên mới.",
        inventory: true,
      },
      refresh: async () => {
        await get().fetchApertureNodes(true);
        await get().fetchGuInventory();
        await get().fetchVariantHumans();
      },
    });
  },

  fetchAperturePoints: async (forceRefresh = false) => {
    const currentPlayer = get().player;
    const currentPlayerId = `${currentPlayer?.id || ""}:${currentPlayer?.current_region || ""}:${currentPlayer?.map_instance_id || ""}`;
    const now = Date.now();
    if (
      !forceRefresh &&
      lastAperturePointsPlayerId === currentPlayerId &&
      now - lastAperturePointsFetchTime < APERTURE_POINTS_TTL_MS &&
      get().aperturePoints.length > 0
    ) {
      return;
    }
    if (fetchAperturePointsPromise && fetchAperturePointsPromiseKey === currentPlayerId) return fetchAperturePointsPromise;
    const executeFetch = async () => {
      const { token } = get();
      try {
        if (!token) return;
        const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/points`);
        if (response.ok) {
          const data = await response.json();
          const player = get().player;
          const activeKey = `${player?.id || ""}:${player?.current_region || ""}:${player?.map_instance_id || ""}`;
          if (activeKey !== currentPlayerId) return;
          lastAperturePointsPlayerId = currentPlayerId;
          lastAperturePointsFetchTime = Date.now();
          set({ aperturePoints: Array.isArray(data) ? data : [] });
        }
      } catch (err) {
        console.error("Failed to fetch aperture points:", err);
        get().addToast("Lỗi tải điểm tài nguyên.", "error");
      } finally {
        if (fetchAperturePointsPromiseKey === currentPlayerId) {
          fetchAperturePointsPromise = null;
          fetchAperturePointsPromiseKey = null;
        }
      }
    };
    fetchAperturePointsPromise = executeFetch();
    fetchAperturePointsPromiseKey = currentPlayerId;
    return fetchAperturePointsPromise;
  },

  collectAperturePoint: async (pointId: string) => {
    return port.run({
      path: `/api/immortal-aperture/points/${pointId}/collect`,
      fallbackError: "Không thể thu hoạch điểm tài nguyên",
      success: {
        toast: (data) => data.message || "Thu hoạch thành công!",
        log: (data) => data.message || "Thu hoạch điểm tài nguyên thành công.",
        inventory: true,
      },
      refresh: () => get().fetchAperturePoints(true),
    });
  },

  collectAllAperturePoints: async () => {
    return port.run({
      path: "/api/immortal-aperture/points/collect-all",
      fallbackError: "Không thể thu hoạch điểm tài nguyên",
      success: {
        toast: (data) => data.message || "Thu hoạch hàng loạt thành công!",
        toastType: "info",
        log: (data) => data.message || "Thu hoạch hàng loạt điểm tài nguyên.",
        inventory: true,
      },
      refresh: () => get().fetchAperturePoints(true),
    });
  },

  revitalizeAperturePoint: async (pointId: string) => {
    return port.run({
      path: `/api/immortal-aperture/points/${pointId}/revitalize`,
      fallbackError: "Không thể bồi dưỡng điểm tài nguyên",
      success: {
        toast: (data) => data.message || "Bồi dưỡng thành công!",
        log: (data) => data.message || "Đã bồi dưỡng điểm tài nguyên.",
        inventory: true,
      },
      refresh: () => get().fetchAperturePoints(true),
    });
  },

  upgradeAperturePoint: async (pointId: string) => {
    return port.run({
      path: `/api/immortal-aperture/points/${pointId}/upgrade`,
      fallbackError: "Không thể nâng cấp điểm tài nguyên",
      success: {
        toast: (data) => data.message || "Nâng cấp thành công!",
        log: (data) => data.message || "Đã nâng cấp điểm tài nguyên.",
        inventory: true,
      },
      refresh: () => get().fetchAperturePoints(true),
    });
  },

  fetchPointWorkers: async (pointId: string) => {
    const { token } = get();
    if (!token) return;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/points/${pointId}/workers`);
      if (response.ok) {
        const data = await response.json();
        set({ pointWorkers: { ...get().pointWorkers, [pointId]: Array.isArray(data) ? data : [] } });
      }
    } catch (err) {
      console.error("Failed to fetch point workers:", err);
    }
  },

  assignWorkerToPoint: async (pointId: string, variantHumanId: string, population: number) => {
    const { token } = get();
    if (!token) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/points/${pointId}/workers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variant_human_id: variantHumanId, assigned_population: population }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể phân công lao động");
      }
      get().addToast(data.message || "Phân công lao động thành công", "success");
      await get().fetchPointWorkers(pointId);
      await get().fetchAperturePoints(true);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      get().addToast(err.message, "error");
      return false;
    }
  },

  removeWorkerFromPoint: async (pointId: string, workerId: string) => {
    const { token } = get();
    if (!token) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/points/${pointId}/workers/${workerId}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể xóa phân công lao động");
      }
      get().addToast(data.message || "Đã xóa phân công lao động", "info");
      await get().fetchPointWorkers(pointId);
      await get().fetchAperturePoints(true);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      get().addToast(err.message, "error");
      return false;
    }
  },

  uninstallApertureNode: async (nodeId: string) => {
    return port.run({
      path: `/api/immortal-aperture/nodes/${nodeId}/uninstall`,
      fallbackError: "Không thể tháo dỡ mỏ tài nguyên",
      success: {
        toast: (data) => data.message || "Tháo dỡ thành công!",
        log: (data) => data.message || "Đã tháo dỡ mỏ tài nguyên.",
        inventory: true,
      },
      refresh: async () => {
        await get().fetchApertureNodes(true);
        await get().fetchVariantHumans();
      },
    });
  },

  deleteApertureNode: async (nodeId: string) => {
    return port.run({
      path: `/api/immortal-aperture/nodes/${nodeId}`,
      method: "DELETE",
      fallbackError: "Không thể san phẳng mỏ tài nguyên",
      success: {
        toast: (data) => data.message || "San phẳng thành công!",
        log: (data) => data.message || "Đã san phẳng mỏ tài nguyên.",
        inventory: true,
      },
      refresh: async () => {
        await get().fetchApertureNodes(true);
        await get().fetchVariantHumans();
      },
    });
  },

  fetchVariantHumans: async () => {
    if (fetchVariantHumansPromise) return fetchVariantHumansPromise;
    const executeFetch = async () => {
      const { token } = get();
      if (!token) return;
      try {
        const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/variant-humans`);
        if (response.ok) {
          const data = await response.json();
          set({ variantHumans: data });
        }
      } catch (err) {
        console.error("Failed to fetch variant humans:", err);
        get().addToast("Lỗi tải tiên thể.", "error");
      } finally {
        fetchVariantHumansPromise = null;
      }
    };
    fetchVariantHumansPromise = executeFetch();
    return fetchVariantHumansPromise;
  },

  // --- Variant Events, Recruitment, Food & Immortals ---
  fetchVariantEvents: async () => {
    const { token } = get();
    if (!token) return;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/events`);
      if (response.ok) {
        const data = await response.json();
        set({ variantEvents: data.events || [] });
      }
    } catch (err) {
      console.error("Failed to fetch variant events:", err);
    }
  },

  resolveVariantEvent: async (eventId: string, mode: "PACIFY" | "SUPPRESS") => {
    return port.run({
      path: `/api/immortal-aperture/events/${eventId}/resolve`,
      body: { mode },
      fallbackError: "Không thể xử lý sự kiện",
      errorPolicy: "preserve",
      networkError: "Lỗi hệ thống",
      success: { toast: (data) => data.message || "Đã xử lý sự kiện" },
      refresh: () =>
        Promise.all([get().fetchVariantEvents(), get().fetchVariantHumans(true), get().fetchAperture(true)]),
    });
  },

  recruitVariantHumans: async (race: string, count: number) => {
    return port.run({
      path: "/api/immortal-aperture/variant-humans/recruit",
      body: { race, count },
      fallbackError: "Không thể chiêu mộ",
      errorPolicy: "preserve",
      networkError: "Lỗi hệ thống",
      success: { toast: (data) => data.message || "Chiêu mộ thành công" },
      refresh: () => Promise.all([get().fetchVariantHumans(true), get().fetchPlayer(true)]),
    });
  },

  feedVariantHumans: async (race: string, quantity: number, itemId = "food_essence_rank1") => {
    return port.run({
      path: "/api/immortal-aperture/variant-humans/feed",
      body: { race, quantity, item_id: itemId },
      fallbackError: "Không thể nạp lương thực",
      errorPolicy: "preserve",
      networkError: "Lỗi hệ thống",
      success: { toast: (data) => data.message || "Nạp lương thực thành công" },
      refresh: () => Promise.all([get().fetchVariantHumans(true), get().fetchPlayer(true)]),
    });
  },

  toggleEssenceRelief: async (race: string, enabled: boolean) => {
    return port.run({
      path: "/api/immortal-aperture/variant-humans/relief",
      body: { race, enabled },
      fallbackError: "Không thể cập nhật cứu trợ",
      errorPolicy: "preserve",
      networkError: "Lỗi hệ thống",
      success: { toast: `Đã ${enabled ? "bật" : "tắt"} cứu trợ Tiên Nguyên cho ${race}` },
      refresh: () => get().fetchVariantHumans(true),
    });
  },

  ascendVariantNPC: async (npcId: string) => {
    return port.run({
      path: `/api/immortal-aperture/npcs/${npcId}/ascend`,
      fallbackError: "Không thể thăng tiên",
      errorPolicy: "preserve",
      networkError: "Lỗi hệ thống",
      success: { toast: (data) => data.message || "Hộ pháp Thăng Tiên thành công!" },
      refresh: () =>
        Promise.all([get().fetchNPCs(), get().fetchVariantHumans(true), get().fetchAperture(true)]),
    });
  },

  toggleNPCDefense: async (npcId: string, stationed: boolean) => {
    return port.run({
      path: `/api/immortal-aperture/npcs/${npcId}/defense`,
      body: { stationed },
      fallbackError: "Không thể cập nhật phòng thủ",
      errorPolicy: "preserve",
      networkError: "Lỗi hệ thống",
      success: { toast: stationed ? "Đã điều động bảo vệ Tiên Khiếu" : "Đã rút khỏi vị trí phòng thủ" },
      refresh: () => get().fetchNPCs(),
    });
  },

  // --- Refinement Queue ---
  fetchRefinementQueue: async () => {
    const { token } = get();
    if (!token) return;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/refinement-queue`);
      if (response.ok) {
        const data = await response.json();
        set({ refinementQueue: data.queue || [] });
      }
    } catch (err) {
      console.error("Failed to fetch refinement queue:", err);
    }
  },

  createRefinementJob: async (recipeId: string, mode: string, targetQuantity: number) => {
    return port.run({
      path: "/api/immortal-aperture/refinement-queue",
      body: { recipe_id: recipeId, mode, target_quantity: targetQuantity },
      fallbackError: "Lỗi tạo lệnh",
      errorPolicy: "toast-only",
      networkError: "Lỗi hệ thống",
      success: { toast: "Tạo lệnh luyện cổ thành công" },
      refresh: () => {
        get().fetchRefinementQueue();
      },
    });
  },

  deleteRefinementJob: async (jobId: string) => {
    return port.run({
      path: `/api/immortal-aperture/refinement-queue/${jobId}`,
      method: "DELETE",
      fallbackError: "Lỗi xóa lệnh",
      errorPolicy: "toast-only",
      networkError: "Lỗi hệ thống",
      silentResponseFailure: true,
      success: { toast: "Đã xóa lệnh luyện cổ" },
      refresh: () => {
        get().fetchRefinementQueue();
      },
    });
  },

  // --- Settlements ---
  fetchSettlements: async () => {
    const { token } = get();
    if (!token) return;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/settlements`);
      if (response.ok) {
        const data = await response.json();
        set({ settlements: data.settlements || [] });
      }
    } catch (err) {
      console.error("Failed to fetch settlements:", err);
    }
  },

  buildSettlement: async (race: string, name?: string, settlementType?: string) => {
    return port.run({
      path: "/api/immortal-aperture/settlements",
      body: { race, name, settlement_type: settlementType },
      fallbackError: "Lỗi tạo thành trì",
      errorPolicy: "toast-only",
      networkError: "Lỗi hệ thống",
      success: { toast: (data) => data.message || "Xây dựng cơ sở định cư thành công!" },
      refresh: () => {
        get().fetchSettlements();
        get().fetchVariantHumans();
      },
    });
  },

  upgradeSettlement: async (settlementId: string, data: { name?: string; population_capacity?: number; housing?: number; food_storage?: number }) => {
    return port.run({
      path: `/api/immortal-aperture/settlements/${settlementId}/upgrade`,
      body: data,
      fallbackError: "Lỗi cập nhật",
      errorPolicy: "toast-only",
      networkError: "Lỗi hệ thống",
      success: { toast: "Cập nhật settlement thành công" },
      refresh: () => {
        get().fetchSettlements();
      },
    });
  },

  // --- Variant NPCs ---
  fetchNPCs: async () => {
    const { token } = get();
    if (!token) return;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/npcs`);
      if (response.ok) {
        const data = await response.json();
        set({ variantNPCs: data.npcs || [] });
      }
    } catch (err) {
      console.error("Failed to fetch NPCs:", err);
    }
  },

  assignNPCRole: async (npcId: string, role: string) => {
    return port.run({
      path: `/api/immortal-aperture/npcs/${npcId}/role`,
      body: { role },
      fallbackError: "Không thể phân công vai trò",
      errorPolicy: "toast-only",
      networkError: "Lỗi hệ thống",
      silentResponseFailure: true,
      success: { toast: "Phân công vai trò thành công" },
      refresh: () => {
        get().fetchNPCs();
      },
    });
  },

  setNPCFormation: async (npcId, slot) => {
    const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/npcs/${npcId}/formation`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slot }) });
    if (response.ok) { get().addToast("Đã cập nhật đội hình NPC", "success"); await get().fetchNPCs(); return true; }
    get().addToast((await response.json().catch(() => ({}))).error || "Không thể cập nhật đội hình", "error"); return false;
  },

  cultivateNPC: async (npcId) => {
    const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/npcs/${npcId}/cultivate`, { method: "POST" });
    const data = await response.json().catch(() => ({}));
    if (response.ok) { get().addToast(`Tu luyện +${data.gained} tiến độ`, "success"); await Promise.all([get().fetchNPCs(), get().refreshPlayerSummary()]); return true; }
    get().addToast(data.error || "Không thể tu luyện", "error"); return false;
  },

  equipNPCGu: async (npcId, guInstanceId, slot) => {
    const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/npcs/${npcId}/gu/equip`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gu_instance_id: guInstanceId, slot }) });
    const data = await response.json().catch(() => ({}));
    if (response.ok) { get().addToast("Đã giao Cổ cho NPC", "success"); await Promise.all([get().fetchNPCs(), get().fetchGuInventory()]); return true; }
    get().addToast(data.error || "Không thể trang bị Cổ", "error"); return false;
  },

  unequipNPCGu: async (npcId, guInstanceId) => {
    const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/npcs/${npcId}/gu/${guInstanceId}`, { method: "DELETE" });
    if (response.ok) { get().addToast("Đã thu hồi Cổ", "success"); await Promise.all([get().fetchNPCs(), get().fetchGuInventory()]); return true; }
    return false;
  },

  dismissNPC: async (npcId: string) => {
    return port.run({
      path: `/api/immortal-aperture/npcs/${npcId}`,
      method: "DELETE",
      fallbackError: "Không thể sa thải NPC",
      errorPolicy: "toast-only",
      networkError: "Lỗi hệ thống",
      silentResponseFailure: true,
      success: { toast: "Đã sa thải NPC" },
      refresh: () => {
        get().fetchNPCs();
      },
    });
  },

  setApertureTimeRate: async (rate: number) => {
    return port.run({
      path: "/api/immortal-aperture/time-rate",
      body: { time_rate: rate },
      fallbackError: "Không thể điều chỉnh dòng thời gian",
      success: {
        toast: (data) => data.message || "Điều chỉnh dòng thời gian thành công!",
        log: (data) => data.message || "Đã điều chỉnh dòng thời gian Tiên Khiếu.",
      },
      refresh: () => get().fetchAperture(),
    });
  },

  setApertureLabor: async (race: string, intensity: string) => {
    return port.run({
      path: "/api/immortal-aperture/labor",
      body: { race, labor_intensity: intensity },
      fallbackError: "Không thể điều chỉnh cường độ lao động",
      success: {
        toast: (data) => data.message || "Điều chỉnh cường độ lao động thành công!",
        log: (data) => data.message || "Đã điều chỉnh cường độ lao động của dị nhân.",
      },
      refresh: () => get().fetchVariantHumans(),
    });
  },

  repairApertureNode: async (nodeId: string) => {
    return port.run({
      path: `/api/immortal-aperture/nodes/${nodeId}/repair`,
      fallbackError: "Không thể sửa chữa điểm tài nguyên",
      success: {
        toast: (data) => data.message || "Sửa chữa thành công!",
        log: (data) => data.message || "Đã sửa chữa điểm tài nguyên.",
        inventory: true,
      },
      refresh: async () => {
        await get().fetchApertureNodes(true);
        await get().fetchVariantHumans();
      },
    });
  },

  repairAllApertureNodes: async () => {
    return port.run({
      path: "/api/immortal-aperture/nodes/repair-all",
      fallbackError: "Không thể sửa chữa công trình",
      success: {
        toast: (data) => data.message || "Sửa chữa hàng loạt thành công!",
        log: (data) => data.message || "Đã sửa chữa hàng loạt công trình.",
        inventory: true,
      },
      refresh: async () => {
        await get().fetchApertureNodes(true);
        await get().fetchVariantHumans();
      },
    });
  },

  upgradeApertureNode: async (nodeId: string) => {
    return port.run({
      path: `/api/immortal-aperture/nodes/${nodeId}/upgrade`,
      fallbackError: "Không thể nâng cấp công trình",
      success: {
        toast: (data) => data.message || "Nâng cấp thành công!",
        log: (data) => data.message || "Đã nâng cấp công trình.",
        inventory: true,
      },
      refresh: () => get().fetchApertureNodes(true),
    });
  },

  manageApertureNodesBatch: async (action: "repair" | "upgrade" | "delete", nodeIds: string[]) => {
    return port.run({
      path: "/api/immortal-aperture/nodes/batch",
      body: { action, node_ids: nodeIds },
      guard: () => nodeIds.length > 0,
      fallbackError: "Không thể thao tác các node đã chọn",
      success: {
        toast: (data) => data.message || "Đã thao tác các node đã chọn.",
        log: (data) => data.message || "Đã thao tác hàng loạt node Tiên Khiếu.",
        inventory: true,
      },
      refresh: async () => {
        await get().fetchApertureNodes(true);
        await get().fetchVariantHumans();
      },
    });
  },

  fetchActiveTribulation: async (forceRefresh = false) => {
    const currentPlayerId = get().player?.id || "";
    const now = Date.now();
    if (
      !forceRefresh &&
      lastActiveTribulationPlayerId === currentPlayerId &&
      now - lastActiveTribulationFetchTime < ACTIVE_TRIBULATION_TTL_MS
    ) {
      return;
    }
    if (fetchActiveTribulationPromise) return fetchActiveTribulationPromise;
    const executeFetch = async () => {
      const { token } = get();
      if (!token) return;
      try {
        const response = await authFetch(`${BACKEND_URL}/api/tribulations/active`);
        if (response.ok) {
          const data = await response.json();
          lastActiveTribulationPlayerId = currentPlayerId;
          lastActiveTribulationFetchTime = Date.now();
          set({ activeTribulation: data });
          // A turn-based tribulation may finish on the server while the
          // player is disconnected. Combat completion clears active_combat,
          // so the combat screen cannot deliver its normal resolve request
          // after reconnect. Recover that completed victory when the active
          // event snapshot confirms every enemy is dead.
          if (
            data?.event?.id &&
            Number(data.total_enemies) > 0 &&
            Number(data.remaining_enemies) === 0 &&
            data.event.stage !== "AFTERMATH" &&
            data.event.stage !== "RESOLVED"
          ) {
            await get().resolveTribulation(data.event.id);
          }
        }
      } catch (err) {
        console.error("Failed to fetch active tribulation:", err);
        get().addToast("Lỗi tải thiên kiếp.", "error");
      } finally {
        fetchActiveTribulationPromise = null;
      }
    };
    fetchActiveTribulationPromise = executeFetch();
    return fetchActiveTribulationPromise;
  },

  engageTribulation: async (eventId: string) => {
    const { player } = get();
    return port.run({
      path: `/api/tribulations/${eventId}/engage`,
      guard: () => Boolean(player),
      fallbackError: "Xuất trận nghênh chiến thất bại.",
      success: { log: (data) => data.message || "Đã bắt đầu chiến đấu tai kiếp." },
      onSuccess: (data) => get().setPlayerFromServer(data.player || data),
      refresh: async () => {
        if (!get().player?.active_combat) await get().fetchPlayerStatus(player.id, true);
      },
    });
  },

  startTribulationStage: async (eventId: string) => {
    const { player } = get();
    return port.run({
      path: `/api/tribulations/${eventId}/start`,
      guard: () => Boolean(player),
      fallbackError: "Xuất trận nghênh kiếp thất bại.",
      errorPolicy: "preserve",
      success: { toast: (data) => data.message || "Đã xuất trận nghênh chiến!" },
      refresh: () => get().fetchActiveTribulation(true),
    });
  },

  mitigateHazard: async (eventId: string, x: number, y: number) => {
    const { player } = get();
    return port.run({
      path: `/api/tribulations/${eventId}/mitigate-hazard`,
      body: { x, y },
      guard: () => Boolean(player),
      fallbackError: "Hóa giải hiểm họa thất bại.",
      errorPolicy: "preserve",
      success: { toast: (data) => data.message || "Đã hóa giải thành công!" },
      refresh: () => get().fetchActiveTribulation(true),
    });
  },

  captureBeast: async (eventId: string, enemyId: string) => {
    const { player } = get();
    return port.run({
      path: `/api/tribulations/${eventId}/capture-beast`,
      body: { enemy_id: enemyId },
      guard: () => Boolean(player),
      fallbackError: "Thu phục quái thú thất bại.",
      errorPolicy: "preserve",
      success: { toast: (data) => data.message || "Đã thu phục quái thú!" },
      refresh: () => get().fetchActiveTribulation(true),
    });
  },

  claimTribulationSpoil: async (eventId: string, spoilId: string) => {
    const { player } = get();
    return port.run({
      path: `/api/tribulations/${eventId}/claim-spoil`,
      body: { spoil_id: spoilId },
      guard: () => Boolean(player),
      fallbackError: "Thu hoạch kiếp tài thất bại.",
      errorPolicy: "preserve",
      success: { toast: (data) => data.message || "Đã thu hoạch kiếp tài!" },
      refresh: () => get().fetchActiveTribulation(true),
    });
  },

  claimAllTribulationSpoils: async (eventId: string) => {
    const { player } = get();
    return port.run({
      path: `/api/tribulations/${eventId}/claim-all-spoils`,
      guard: () => Boolean(player),
      fallbackError: "Thu gom kiếp tài thất bại.",
      errorPolicy: "preserve",
      success: { toast: (data) => data.message || "Đã phái dị nhân thu gom toàn bộ!" },
      refresh: () => get().fetchActiveTribulation(true),
    });
  },

  cleanseSoil: async (x: number, y: number) => {
    const { player } = get();
    return port.run({
      path: "/api/immortal-aperture/soil/cleanse",
      body: { x, y },
      guard: () => Boolean(player),
      fallbackError: "Thanh tẩy ô đất thất bại.",
      errorPolicy: "preserve",
      success: { toast: (data) => data.message || "Đã thanh tẩy ô đất!" },
      refresh: async () => {
        await get().fetchActiveTribulation(true);
        await get().fetchAperture(true);
      },
    });
  },

  pivotSoil: async (x: number, y: number) => {
    const { player } = get();
    return port.run({
      path: "/api/immortal-aperture/soil/pivot",
      body: { x, y },
      guard: () => Boolean(player),
      fallbackError: "Biến nguy thành cơ thất bại.",
      errorPolicy: "preserve",
      success: { toast: (data) => data.message || "Đã mở mỏ tài nguyên mới!" },
      refresh: async () => {
        await get().fetchActiveTribulation(true);
        await get().fetchAperture(true);
        await get().fetchAperturePoints(true);
      },
    });
  },

  finalizeTribulationAftermath: async (eventId: string) => {
    const { player } = get();
    return port.run({
      path: `/api/tribulations/${eventId}/finalize-aftermath`,
      guard: () => Boolean(player),
      fallbackError: "Kết toán hoàn tất thất bại.",
      errorPolicy: "preserve",
      success: { toast: (data) => data.message || "Đã hoàn tất kết toán độ kiếp!" },
      refresh: async () => {
        await get().fetchActiveTribulation(true);
        await get().fetchAperture(true);
        await get().fetchDaoMarks(true);
      },
    });
  },

  useGutsGu: async () => {
    return port.run({
      path: "/api/soul/use-guts",
      fallbackError: "Sử dụng Cổ trùng Can Đảm thất bại.",
      success: {
        toast: (data) => data.message || "Tráng hồn thành công!",
        log: (data) => data.message || "Đã sử dụng 1x Can Đảm Cổ để tráng đại linh hồn.",
        inventory: true,
      },
    });
  },

  refineSoul: async () => {
    return port.run({
      path: "/api/soul/refine",
      fallbackError: "Luyện hồn thất bại.",
      success: {
        toast: (data) => data.message || "Luyện hồn thành công!",
        log: (data) => data.message || "Đã luyện hồn tại Lạc Phách Cốc, nén ép linh hồn ngưng thực.",
        inventory: true,
      },
    });
  },

  fetchPortal: async () => {
    const { token } = get();
    if (!token) return;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/portal`);
      if (response.ok) {
        const data = await response.json();
        set({ portal: data.portal || null });
      }
    } catch (err) {
      console.error("Failed to fetch aperture portal:", err);
    }
  },

  managePortal: async (name: string, accessPolicy: string) => {
    return port.run({
      path: "/api/immortal-aperture/portal",
      body: { name, access_policy: accessPolicy },
      fallbackError: "Cập nhật Môn Hộ thất bại",
      success: { toast: (data) => data.message || "Cập nhật Môn Hộ thành công!" },
      refresh: () => get().fetchPortal(),
    });
  },

  anchorAperture: async (portalName = "Môn Hộ Tiên Khiếu", accessPolicy = "OPEN") => {
    return port.run({
      path: "/api/immortal-aperture/anchor",
      body: { portal_name: portalName, access_policy: accessPolicy },
      fallbackError: "Hạ Khiếu thất bại",
      success: {
        toast: (data) => data.message || "Hạ Khiếu thành công!",
        log: (data) => data.message || "Đã hạ khiếu tiếp dẫn địa khí.",
      },
      onSuccess: (data) => {
        if (!get().player) return;
        get().setPlayerFromServer({
          current_region: data.aperture_region,
          world_zone_id: data.aperture_region,
          world_instance_id: data.aperture_instance || "",
          map_instance_id: data.aperture_instance?.replace(/^aperture:/, "") || null,
          x: 10,
          y: 10,
        });
        get().setView("aperture");
        get().requestWorldReconnect();
      },
      refresh: async () => {
        await get().fetchAperture(true);
        await get().fetchPortal();
      },
    });
  },

  unanchorAperture: async () => {
    return port.run({
      path: "/api/immortal-aperture/unanchor",
      fallbackError: "Thu Khiếu thất bại",
      success: {
        toast: (data) => data.message || "Thu Khiếu thành công!",
        log: (data) => data.message || "Đã thu hồi Tiên Khiếu vào nhục thân.",
      },
      onSuccess: (data) => {
        if (get().player) {
          get().setPlayerFromServer({
            current_region: data.current_region,
            world_zone_id: data.current_region,
            world_instance_id: "",
            map_instance_id: null,
            x: data.x,
            y: data.y,
          });
          get().requestWorldReconnect();
        }
        set({ portal: null, guests: [] });
      },
      refresh: () => get().fetchAperture(true),
    });
  },

  enterPortal: async (portalId: string) => {
    return port.run({
      path: `/api/immortal-aperture/portals/${portalId}/enter`,
      fallbackError: "Tiến vào Môn Hộ thất bại",
      success: {
        toast: (data) => data.message || "Đã bước vào Tiên Khiếu!",
        log: (data) => data.message || "Đã bước qua Môn Hộ.",
      },
      onSuccess: (data) => {
        if (!get().player) return;
        get().setPlayerFromServer({
          current_region: data.aperture_region,
          world_zone_id: data.aperture_region,
          world_instance_id: data.aperture_instance || "",
          map_instance_id: data.aperture_instance?.replace(/^aperture:/, "") || null,
          x: data.x || 10,
          y: data.y || 10,
        });
        get().requestWorldReconnect();
      },
    });
  },

  leaveAperture: async () => {
    const { aperture, player } = get();
    const isOwnerInside = Boolean(
      aperture?.player_id === player?.id && aperture?.is_placed &&
      player?.current_region === "aperture_interior" && player.map_instance_id === aperture.id
    );
    if (isOwnerInside) {
      return get().unanchorAperture();
    }
    return port.run({
      path: "/api/immortal-aperture/leave",
      fallbackError: "Rời khỏi Tiên Khiếu thất bại",
      success: {
        toast: (data) => data.message || "Đã rời Tiên Khiếu trở lại thế giới!",
        toastType: "info",
        log: (data) => data.message || "Đã bước qua Môn Hộ ra thế giới thực.",
      },
      onSuccess: (data) => {
        if (!get().player) return;
        get().setPlayerFromServer({
          current_region: data.current_region,
          world_zone_id: data.current_region,
          world_instance_id: "",
          map_instance_id: null,
          x: data.x,
          y: data.y,
        });
        get().requestWorldReconnect();
      },
    });
  },

  fetchGuests: async () => {
    const { token } = get();
    if (!token) return;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/guests`);
      if (response.ok) {
        const data = await response.json();
        set({ guests: data.guests || [] });
      }
    } catch (err) {
      console.error("Failed to fetch guests:", err);
    }
  },

  setGuestRole: async (guestId: string, role: string) => {
    return port.run({
      path: `/api/immortal-aperture/guests/${guestId}/role`,
      body: { role },
      fallbackError: "Phân quyền thất bại",
      success: { toast: (data) => data.message || "Đã cập nhật quyền hạn!" },
      refresh: () => get().fetchGuests(),
    });
  },

  evictGuest: async (guestId: string) => {
    return port.run({
      path: `/api/immortal-aperture/guests/${guestId}/evict`,
      fallbackError: "Trục xuất thất bại",
      success: { toast: (data) => data.message || "Đã trục xuất thành công!" },
      refresh: () => get().fetchGuests(),
    });
  },

  signAllianceContract: async (guestId: string, tier = "MAJOR") => {
    return port.run({
      path: `/api/immortal-aperture/guests/${guestId}/contract`,
      body: { contract_tier: tier },
      fallbackError: "Ký kết Minh Ước thất bại",
      success: { toast: (data) => data.message || "Ký kết Minh Ước thành công!" },
    });
  },

  fetchApertureSwarms: async (forceRefresh = false) => {
    const { player, token } = get();
    if (!token || !player) return;
    if (player.rank < 6) return;

    const now = Date.now();
    const isSamePlayer = lastApertureSwarmsPlayerId === player.id;
    const isFresh = isSamePlayer && now - lastApertureSwarmsFetchTime < APERTURE_SWARMS_TTL_MS;

    if (!forceRefresh && isFresh) return;
    if (!forceRefresh && isSamePlayer && fetchApertureSwarmsPromise) {
      await fetchApertureSwarmsPromise;
      return;
    }

    lastApertureSwarmsPlayerId = player.id;
    lastApertureSwarmsFetchTime = now;

    fetchApertureSwarmsPromise = (async () => {
      try {
        const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/swarms`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) return;
        const data = await response.json();
        set({ apertureSwarms: data.swarms || [] });
      } catch (err) {
        console.error("fetchApertureSwarms failed", err);
      } finally {
        fetchApertureSwarmsPromise = null;
      }
    })();

    await fetchApertureSwarmsPromise;
  },

  materializeGuFromSwarm: async (guId: string, guRank: number, equip = true) => {
    return port.run({
      path: "/api/immortal-aperture/swarms/materialize",
      body: { gu_id: guId, gu_rank: guRank, equip },
      fallbackError: "Rút Cổ trùng thất bại",
      success: { toast: (data) => data.message || "Rút Cổ trùng thành công!" },
      refresh: () => {
        const player = get().player;
        return Promise.all([
          get().fetchApertureSwarms(true),
          get().fetchGuInventory(true),
          player ? get().fetchPlayerStatus(player.id, true) : Promise.resolve(),
        ]);
      },
    });
  },

  dematerializeGuToSwarm: async (instanceId: string) => {
    return port.run({
      path: "/api/immortal-aperture/swarms/dematerialize",
      body: { instance_id: instanceId },
      fallbackError: "Thả Cổ vào Tiên Khiếu thất bại",
      success: { toast: (data) => data.message || "Thả Cổ vào Tiên Khiếu thành công!" },
      refresh: () => {
        const player = get().player;
        return Promise.all([
          get().fetchApertureSwarms(true),
          get().fetchGuInventory(true),
          player ? get().fetchPlayerStatus(player.id, true) : Promise.resolve(),
        ]);
      },
    });
  },

  depositAllHealthyGus: async () => {
    return port.run({
      path: "/api/immortal-aperture/swarms/deposit-all",
      fallbackError: "Thu hồi Cổ trùng thất bại",
      success: { toast: (data) => data.message || "Thu hồi Cổ trùng thành công!" },
      refresh: () => {
        const player = get().player;
        return Promise.all([
          get().fetchApertureSwarms(true),
          get().fetchGuInventory(true),
          player ? get().fetchPlayerStatus(player.id, true) : Promise.resolve(),
        ]);
      },
    });
  },
  };
};
