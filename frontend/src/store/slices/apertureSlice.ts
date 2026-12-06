import type { StateCreator } from "zustand";
import { authFetch } from "@/lib/auth";
import { BACKEND_URL } from "@/lib/config";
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

export const createApertureSlice: StateCreator<ApiResponseData, ApiResponseData, ApiResponseData, ApertureSlice> = (set, get) => ({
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
    if (!get().token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/absorption/${apertureId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể bắt đầu hấp thụ Tiên Khiếu");
      set({ apertureAbsorption: { in_progress: true, is_mine: true, finishes_at: data.finishes_at } });
      get().addToast(data.message || "Nghi thức hấp thụ đã bắt đầu", "success");
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    if (!get().token || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/${apertureId}/land-spirit/fulfill`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Chưa thể thu phục Địa Linh");
      set({ landSpirit: data.land_spirit ?? null });
      get().addToast(data.message || "Thu phục Địa Linh thành công!", "success");
      void get().refreshPlayerSummary();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/cleanse-dao-marks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path, marks }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Thanh Đạo Tẩy Thể thất bại");
      get().addToast(data.message || "Thanh Đạo Tẩy Thể thành công!", "success");
      get().addLog(data.message || "Thanh Đạo Tẩy Thể thành công.");
      get().applyInventoryFromResponse(data);
      await get().fetchDaoMarks(true);
      await get().fetchDaoNgan(true);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/nodes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ node_type: nodeType, x, y, path, prod_key: prodKey, cells }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể xây dựng điểm tài nguyên");
      }
      get().addToast(data.message || "Xây dựng mỏ tài nguyên thành công!", "success");
      get().addLog(data.message || "Đã đặt điểm tài nguyên mới.");
      get().applyInventoryFromResponse(data);
      await get().fetchApertureNodes(true);
      await get().fetchGuInventory();
      await get().fetchVariantHumans();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/points/${pointId}/collect`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể thu hoạch điểm tài nguyên");
      }
      get().addToast(data.message || "Thu hoạch thành công!", "success");
      get().addLog(data.message || "Thu hoạch điểm tài nguyên thành công.");
      get().applyInventoryFromResponse(data);
      await get().fetchAperturePoints(true);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  collectAllAperturePoints: async () => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/points/collect-all`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể thu hoạch điểm tài nguyên");
      }
      get().addToast(data.message || "Thu hoạch hàng loạt thành công!", "info");
      get().addLog(data.message || "Thu hoạch hàng loạt điểm tài nguyên.");
      get().applyInventoryFromResponse(data);
      await get().fetchAperturePoints(true);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  revitalizeAperturePoint: async (pointId: string) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/points/${pointId}/revitalize`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể bồi dưỡng điểm tài nguyên");
      }
      get().addToast(data.message || "Bồi dưỡng thành công!", "success");
      get().addLog(data.message || "Đã bồi dưỡng điểm tài nguyên.");
      get().applyInventoryFromResponse(data);
      await get().fetchAperturePoints(true);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  upgradeAperturePoint: async (pointId: string) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/points/${pointId}/upgrade`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể nâng cấp điểm tài nguyên");
      }
      get().addToast(data.message || "Nâng cấp thành công!", "success");
      get().addLog(data.message || "Đã nâng cấp điểm tài nguyên.");
      get().applyInventoryFromResponse(data);
      await get().fetchAperturePoints(true);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/nodes/${nodeId}/uninstall`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể tháo dỡ mỏ tài nguyên");
      }
      get().addToast(data.message || "Tháo dỡ thành công!", "success");
      get().addLog(data.message || "Đã tháo dỡ mỏ tài nguyên.");
      get().applyInventoryFromResponse(data);
      await get().fetchApertureNodes(true);
      await get().fetchVariantHumans();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  deleteApertureNode: async (nodeId: string) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/nodes/${nodeId}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể san phẳng mỏ tài nguyên");
      }
      get().addToast(data.message || "San phẳng thành công!", "success");
      get().addLog(data.message || "Đã san phẳng mỏ tài nguyên.");
      get().applyInventoryFromResponse(data);
      await get().fetchApertureNodes(true);
      await get().fetchVariantHumans();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/events/${eventId}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await response.json();
      if (response.ok) {
        get().addToast(data.message || "Đã xử lý sự kiện", "success");
        await Promise.all([get().fetchVariantEvents(), get().fetchVariantHumans(true), get().fetchAperture(true)]);
        return true;
      }
      get().addToast(data.error || "Không thể xử lý sự kiện", "error");
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  recruitVariantHumans: async (race: string, count: number) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/variant-humans/recruit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ race, count }),
      });
      const data = await response.json();
      if (response.ok) {
        get().addToast(data.message || "Chiêu mộ thành công", "success");
        await Promise.all([get().fetchVariantHumans(true), get().fetchPlayer(true)]);
        return true;
      }
      get().addToast(data.error || "Không thể chiêu mộ", "error");
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  feedVariantHumans: async (race: string, quantity: number, itemId = "food_essence_rank1") => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/variant-humans/feed`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ race, quantity, item_id: itemId }),
      });
      const data = await response.json();
      if (response.ok) {
        get().addToast(data.message || "Nạp lương thực thành công", "success");
        await Promise.all([get().fetchVariantHumans(true), get().fetchPlayer(true)]);
        return true;
      }
      get().addToast(data.error || "Không thể nạp lương thực", "error");
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  toggleEssenceRelief: async (race: string, enabled: boolean) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/variant-humans/relief`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ race, enabled }),
      });
      const data = await response.json();
      if (response.ok) {
        get().addToast(`Đã ${enabled ? "bật" : "tắt"} cứu trợ Tiên Nguyên cho ${race}`, "success");
        await get().fetchVariantHumans(true);
        return true;
      }
      get().addToast(data.error || "Không thể cập nhật cứu trợ", "error");
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  ascendVariantNPC: async (npcId: string) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/npcs/${npcId}/ascend`, {
        method: "POST",
      });
      const data = await response.json();
      if (response.ok) {
        get().addToast(data.message || "Hộ pháp Thăng Tiên thành công!", "success");
        await Promise.all([get().fetchNPCs(), get().fetchVariantHumans(true), get().fetchAperture(true)]);
        return true;
      }
      get().addToast(data.error || "Không thể thăng tiên", "error");
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  toggleNPCDefense: async (npcId: string, stationed: boolean) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/npcs/${npcId}/defense`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stationed }),
      });
      const data = await response.json();
      if (response.ok) {
        get().addToast(stationed ? "Đã điều động bảo vệ Tiên Khiếu" : "Đã rút khỏi vị trí phòng thủ", "success");
        await get().fetchNPCs();
        return true;
      }
      get().addToast(data.error || "Không thể cập nhật phòng thủ", "error");
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/refinement-queue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipe_id: recipeId, mode, target_quantity: targetQuantity }),
      });
      if (response.ok) {
        get().addToast("Tạo lệnh luyện cổ thành công", "success");
        get().fetchRefinementQueue();
        return true;
      }
      const data = await response.json();
      get().addToast(data.error || "Lỗi tạo lệnh", "error");
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  deleteRefinementJob: async (jobId: string) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/refinement-queue/${jobId}`, {
        method: "DELETE",
      });
      if (response.ok) {
        get().addToast("Đã xóa lệnh luyện cổ", "success");
        get().fetchRefinementQueue();
        return true;
      }
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/settlements`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ race, name, settlement_type: settlementType }),
      });
      const res = await response.json();
      if (response.ok) {
        get().addToast(res.message || "Xây dựng cơ sở định cư thành công!", "success");
        get().fetchSettlements();
        get().fetchVariantHumans();
        return true;
      }
      get().addToast(res.error || "Lỗi tạo thành trì", "error");
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  upgradeSettlement: async (settlementId: string, data: { name?: string; population_capacity?: number; housing?: number; food_storage?: number }) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/settlements/${settlementId}/upgrade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (response.ok) {
        get().addToast("Cập nhật settlement thành công", "success");
        get().fetchSettlements();
        return true;
      }
      const res = await response.json();
      get().addToast(res.error || "Lỗi cập nhật", "error");
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/npcs/${npcId}/role`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (response.ok) {
        get().addToast("Phân công vai trò thành công", "success");
        get().fetchNPCs();
        return true;
      }
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/npcs/${npcId}`, {
        method: "DELETE",
      });
      if (response.ok) {
        get().addToast("Đã sa thải NPC", "success");
        get().fetchNPCs();
        return true;
      }
      return false;
    } catch {
      get().addToast("Lỗi hệ thống", "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  setApertureTimeRate: async (rate: number) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/time-rate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ time_rate: rate }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể điều chỉnh dòng thời gian");
      }
      get().addToast(data.message || "Điều chỉnh dòng thời gian thành công!", "success");
      get().addLog(data.message || "Đã điều chỉnh dòng thời gian Tiên Khiếu.");
      await get().fetchAperture();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  setApertureLabor: async (race: string, intensity: string) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/labor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ race, labor_intensity: intensity }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể điều chỉnh cường độ lao động");
      }
      get().addToast(data.message || "Điều chỉnh cường độ lao động thành công!", "success");
      get().addLog(data.message || "Đã điều chỉnh cường độ lao động của dị nhân.");
      await get().fetchVariantHumans();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  repairApertureNode: async (nodeId: string) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/nodes/${nodeId}/repair`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể sửa chữa điểm tài nguyên");
      }
      get().addToast(data.message || "Sửa chữa thành công!", "success");
      get().addLog(data.message || "Đã sửa chữa điểm tài nguyên.");
      get().applyInventoryFromResponse(data);
      await get().fetchApertureNodes(true);
      await get().fetchVariantHumans();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  repairAllApertureNodes: async () => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/nodes/repair-all`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể sửa chữa công trình");
      }
      get().addToast(data.message || "Sửa chữa hàng loạt thành công!", "success");
      get().addLog(data.message || "Đã sửa chữa hàng loạt công trình.");
      get().applyInventoryFromResponse(data);
      await get().fetchApertureNodes(true);
      await get().fetchVariantHumans();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  upgradeApertureNode: async (nodeId: string) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/nodes/${nodeId}/upgrade`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Không thể nâng cấp công trình");
      }
      get().addToast(data.message || "Nâng cấp thành công!", "success");
      get().addLog(data.message || "Đã nâng cấp công trình.");
      get().applyInventoryFromResponse(data);
      await get().fetchApertureNodes(true);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  manageApertureNodesBatch: async (action: "repair" | "upgrade" | "delete", nodeIds: string[]) => {
    const { token } = get();
    if (!token || !nodeIds.length || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/nodes/batch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, node_ids: nodeIds }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Không thể thao tác các node đã chọn");
      get().addToast(data.message || "Đã thao tác các node đã chọn.", "success");
      get().addLog(data.message || "Đã thao tác hàng loạt node Tiên Khiếu.");
      get().applyInventoryFromResponse(data);
      await get().fetchApertureNodes(true);
      await get().fetchVariantHumans();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token, player } = get();
    if (!token || !player || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/tribulations/${eventId}/engage`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Xuất trận nghênh chiến thất bại.");
      get().setPlayerFromServer(data.player || data);
      if (!get().player?.active_combat) await get().fetchPlayerStatus(player.id, true);
      get().addLog(data.message || "Đã bắt đầu chiến đấu tai kiếp.");
      return true;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Xuất trận nghênh chiến thất bại.";
      set({ error: message }); get().addToast(message, "error"); return false;
    } finally { get().endAction("aperture"); }
  },

  startTribulationStage: async (eventId: string) => {
    const { token, player } = get();
    if (!token || !player || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/tribulations/${eventId}/start`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Xuất trận nghênh kiếp thất bại.");
      get().addToast(data.message || "Đã xuất trận nghênh chiến!", "success");
      await get().fetchActiveTribulation(true);
      return true;
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : "Xuất trận nghênh kiếp thất bại.";
      get().addToast(msg, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  mitigateHazard: async (eventId: string, x: number, y: number) => {
    const { token, player } = get();
    if (!token || !player || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/tribulations/${eventId}/mitigate-hazard`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ x, y }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Hóa giải hiểm họa thất bại.");
      get().addToast(data.message || "Đã hóa giải thành công!", "success");
      await get().fetchActiveTribulation(true);
      return true;
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : "Hóa giải hiểm họa thất bại.";
      get().addToast(msg, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  captureBeast: async (eventId: string, enemyId: string) => {
    const { token, player } = get();
    if (!token || !player || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/tribulations/${eventId}/capture-beast`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enemy_id: enemyId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Thu phục quái thú thất bại.");
      get().addToast(data.message || "Đã thu phục quái thú!", "success");
      await get().fetchActiveTribulation(true);
      return true;
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : "Thu phục quái thú thất bại.";
      get().addToast(msg, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  claimTribulationSpoil: async (eventId: string, spoilId: string) => {
    const { token, player } = get();
    if (!token || !player || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/tribulations/${eventId}/claim-spoil`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spoil_id: spoilId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Thu hoạch kiếp tài thất bại.");
      get().addToast(data.message || "Đã thu hoạch kiếp tài!", "success");
      await get().fetchActiveTribulation(true);
      return true;
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : "Thu hoạch kiếp tài thất bại.";
      get().addToast(msg, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  claimAllTribulationSpoils: async (eventId: string) => {
    const { token, player } = get();
    if (!token || !player || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/tribulations/${eventId}/claim-all-spoils`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Thu gom kiếp tài thất bại.");
      get().addToast(data.message || "Đã phái dị nhân thu gom toàn bộ!", "success");
      await get().fetchActiveTribulation(true);
      return true;
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : "Thu gom kiếp tài thất bại.";
      get().addToast(msg, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  cleanseSoil: async (x: number, y: number) => {
    const { token, player } = get();
    if (!token || !player || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/soil/cleanse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ x, y }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Thanh tẩy ô đất thất bại.");
      get().addToast(data.message || "Đã thanh tẩy ô đất!", "success");
      await get().fetchActiveTribulation(true);
      await get().fetchAperture(true);
      return true;
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : "Thanh tẩy ô đất thất bại.";
      get().addToast(msg, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  pivotSoil: async (x: number, y: number) => {
    const { token, player } = get();
    if (!token || !player || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/soil/pivot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ x, y }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Biến nguy thành cơ thất bại.");
      get().addToast(data.message || "Đã mở mỏ tài nguyên mới!", "success");
      await get().fetchActiveTribulation(true);
      await get().fetchAperture(true);
      await get().fetchAperturePoints(true);
      return true;
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : "Biến nguy thành cơ thất bại.";
      get().addToast(msg, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  finalizeTribulationAftermath: async (eventId: string) => {
    const { token, player } = get();
    if (!token || !player || !get().beginAction("aperture")) return false;
    try {
      const response = await authFetch(`${BACKEND_URL}/api/tribulations/${eventId}/finalize-aftermath`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Kết toán hoàn tất thất bại.");
      get().addToast(data.message || "Đã hoàn tất kết toán độ kiếp!", "success");
      await get().fetchActiveTribulation(true);
      await get().fetchAperture(true);
      await get().fetchDaoMarks(true);
      return true;
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : "Kết toán hoàn tất thất bại.";
      get().addToast(msg, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  useGutsGu: async () => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/soul/use-guts`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Sử dụng Cổ trùng Can Đảm thất bại.");
      get().applyInventoryFromResponse(data);
      get().addToast(data.message || "Tráng hồn thành công!", "success");
      get().addLog(data.message || "Đã sử dụng 1x Can Đảm Cổ để tráng đại linh hồn.");
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally { get().endAction("aperture"); }
  },

  refineSoul: async () => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/soul/refine`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Luyện hồn thất bại.");
      get().applyInventoryFromResponse(data);
      get().addToast(data.message || "Luyện hồn thành công!", "success");
      get().addLog(data.message || "Đã luyện hồn tại Lạc Phách Cốc, nén ép linh hồn ngưng thực.");
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally { get().endAction("aperture"); }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/portal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, access_policy: accessPolicy }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Cập nhật Môn Hộ thất bại");
      get().addToast(data.message || "Cập nhật Môn Hộ thành công!", "success");
      await get().fetchPortal();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  anchorAperture: async (portalName = "Môn Hộ Tiên Khiếu", accessPolicy = "OPEN") => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/anchor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portal_name: portalName, access_policy: accessPolicy }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Hạ Khiếu thất bại");
      get().addToast(data.message || "Hạ Khiếu thành công!", "success");
      get().addLog(data.message || "Đã hạ khiếu tiếp dẫn địa khí.");
      if (get().player) {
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
      }
      await get().fetchAperture(true);
      await get().fetchPortal();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  unanchorAperture: async () => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/unanchor`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Thu Khiếu thất bại");
      get().addToast(data.message || "Thu Khiếu thành công!", "success");
      get().addLog(data.message || "Đã thu hồi Tiên Khiếu vào nhục thân.");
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
      await get().fetchAperture(true);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  enterPortal: async (portalId: string) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/portals/${portalId}/enter`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Tiến vào Môn Hộ thất bại");
      get().addToast(data.message || "Đã bước vào Tiên Khiếu!", "success");
      get().addLog(data.message || "Đã bước qua Môn Hộ.");
      if (get().player) {
        get().setPlayerFromServer({
          current_region: data.aperture_region,
          world_zone_id: data.aperture_region,
          world_instance_id: data.aperture_instance || "",
          map_instance_id: data.aperture_instance?.replace(/^aperture:/, "") || null,
          x: data.x || 10,
          y: data.y || 10,
        });
        get().requestWorldReconnect();
      }
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  leaveAperture: async () => {
    const { token, aperture, player } = get();
    const isOwnerInside = Boolean(
      aperture?.player_id === player?.id && aperture?.is_placed &&
      player?.current_region === "aperture_interior" && player.map_instance_id === aperture.id
    );
    if (isOwnerInside) {
      return get().unanchorAperture();
    }
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/leave`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Rời khỏi Tiên Khiếu thất bại");
      get().addToast(data.message || "Đã rời Tiên Khiếu trở lại thế giới!", "info");
      get().addLog(data.message || "Đã bước qua Môn Hộ ra thế giới thực.");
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
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/guests/${guestId}/role`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Phân quyền thất bại");
      get().addToast(data.message || "Đã cập nhật quyền hạn!", "success");
      await get().fetchGuests();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  evictGuest: async (guestId: string) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/guests/${guestId}/evict`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Trục xuất thất bại");
      get().addToast(data.message || "Đã trục xuất thành công!", "success");
      await get().fetchGuests();
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  signAllianceContract: async (guestId: string, tier = "MAJOR") => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/guests/${guestId}/contract`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contract_tier: tier }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Ký kết Minh Ước thất bại");
      get().addToast(data.message || "Ký kết Minh Ước thành công!", "success");
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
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
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/swarms/materialize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gu_id: guId, gu_rank: guRank, equip }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Rút Cổ trùng thất bại");
      get().addToast(data.message || "Rút Cổ trùng thành công!", "success");
      const player = get().player;
      await Promise.all([
        get().fetchApertureSwarms(true),
        get().fetchGuInventory(true),
        player ? get().fetchPlayerStatus(player.id, true) : Promise.resolve(),
      ]);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  dematerializeGuToSwarm: async (instanceId: string) => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/swarms/dematerialize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instance_id: instanceId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Thả Cổ vào Tiên Khiếu thất bại");
      get().addToast(data.message || "Thả Cổ vào Tiên Khiếu thành công!", "success");
      const player = get().player;
      await Promise.all([
        get().fetchApertureSwarms(true),
        get().fetchGuInventory(true),
        player ? get().fetchPlayerStatus(player.id, true) : Promise.resolve(),
      ]);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },

  depositAllHealthyGus: async () => {
    const { token } = get();
    if (!token || !get().beginAction("aperture")) return false;
    set({ error: null });
    try {
      const response = await authFetch(`${BACKEND_URL}/api/immortal-aperture/swarms/deposit-all`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Thu hồi Cổ trùng thất bại");
      get().addToast(data.message || "Thu hồi Cổ trùng thành công!", "success");
      const player = get().player;
      await Promise.all([
        get().fetchApertureSwarms(true),
        get().fetchGuInventory(true),
        player ? get().fetchPlayerStatus(player.id, true) : Promise.resolve(),
      ]);
      return true;
    } catch (caught: unknown) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      set({ error: err.message });
      get().addToast(err.message, "error");
      return false;
    } finally {
      get().endAction("aperture");
    }
  },
});
