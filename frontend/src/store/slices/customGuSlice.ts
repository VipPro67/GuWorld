import type { StateCreator } from "zustand";
import { BACKEND_URL } from "@/lib/config";
import { authFetch } from "@/lib/auth";

export interface CustomGuOperationInput {
  op: string;
  sub_type?: string;
  status_id?: string;
  stat?: string;
  unit?: string;
  value: number;
  turns?: number;
  chance?: number;
}

export interface CustomGuBlockInput {
  id: string;
  trigger: string;
  target: { selector: string; bypass_frontline?: boolean };
  conditions?: Array<{ field: string; operator: string; value: number | string }>;
  operations: CustomGuOperationInput[];
}

export interface CustomGuEvaluation {
  power_budget: number;
  power_load: number;
  op_count: number;
  op_cap: number;
  load_ratio: number;
  base_mana_cost: number;
  cooldown: number;
  gu_type: string;
  primary_role: string;
  combat_roles: string[];
  target_type: string;
  recipe_success_rate: number;
  required_materials: Record<string, number>;
  required_gus: string[];
  primeval_stones_cost: number;
  immortal_essence_stones_cost: number;
  structure_hash: string;
}

export interface CustomGuSummary {
  id: string;
  rank: number;
  name: string;
  description: string;
  creator_player_id: string;
  creator_name: string;
  path: string[];
  gu_type: string;
  base_mana_cost: number;
  cooldown: number;
  effects: Record<string, unknown>;
  target_type: string;
  primary_role: string;
  combat_roles: string[];
  power_budget: number;
  power_load: number;
  created_at?: string;
}

export interface CustomRecipeSummary {
  id: string;
  creator_player_id: string;
  target_gu_id: string;
  target_rank: number;
  required_gus: string[];
  required_materials: Record<string, number>;
  success_rate: number;
  primeval_stones_cost: number;
  immortal_essence_stones_cost: number;
}

export interface CustomGuStateResponse {
  player_rank: number;
  player_thought: number;
  primeval_stones: number;
  immortal_stones: number;
  path_masteries: Record<string, number>;
  unlocked_fragments: string[];
  custom_gus: CustomGuSummary[];
  custom_recipes: CustomRecipeSummary[];
}

export interface CustomGuPreviewResponse {
  valid: boolean;
  error?: string;
  evaluation: CustomGuEvaluation;
  accuracy: number;
  min_realm: number;
  cur_realm: number;
  conceive_cost: {
    thought: number;
    primeval_stones: number;
    immortal_stones: number;
  };
}

export interface CustomGuSlice {
  customGuState: CustomGuStateResponse | null;
  customGuLoading: boolean;
  fetchCustomGuState: () => Promise<CustomGuStateResponse | null>;
  extractCustomGuFragments: (guInstanceId: string) => Promise<{
    unlocked: string[];
    ignored: string[];
    message: string;
  } | null>;
  previewCustomGu: (payload: {
    name: string;
    description: string;
    rank: number;
    path: string;
    blocks: CustomGuBlockInput[];
  }) => Promise<CustomGuPreviewResponse | null>;
  createCustomGu: (payload: {
    name: string;
    description: string;
    rank: number;
    path: string;
    blocks: CustomGuBlockInput[];
  }) => Promise<{ success: boolean; message: string; gu_id?: string; recipe_id?: string } | null>;
  unlockCustomGuRecipe: (recipeId: string) => Promise<{ success: boolean; message: string; recipe_id?: string } | null>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createCustomGuSlice: StateCreator<any, any, any, CustomGuSlice> = (set, get) => ({
  customGuState: null,
  customGuLoading: false,

  fetchCustomGuState: async () => {
    set({ customGuLoading: true });
    try {
      const res = await authFetch(`${BACKEND_URL}/api/custom-gu/state`);
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as CustomGuStateResponse;

      // Merge shared custom Gu specs into local guDictionary so RefiningFurnace & inventory can render them
      const prevDict = { ...(get().guDictionary || {}) };
      for (const cg of data.custom_gus || []) {
        prevDict[cg.id] = {
          id: cg.id,
          name: cg.name,
          rank: cg.rank,
          path: cg.path,
          gu_type: cg.gu_type,
          base_mana_cost: cg.base_mana_cost,
          effects: cg.effects,
          description: cg.description,
          primary_role: cg.primary_role,
          combat_roles: cg.combat_roles,
          rarity: cg.rank,
          food_types: ["primeval_stone"],
          hunger_rate: 1,
          max_hunger: 100,
        };
      }
      set({ customGuState: data, guDictionary: prevDict });
      return data;
    } catch {
      return null;
    } finally {
      set({ customGuLoading: false });
    }
  },

  extractCustomGuFragments: async (guInstanceId: string) => {
    try {
      const res = await authFetch(`${BACKEND_URL}/api/custom-gu/extract`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gu_instance_id: guInstanceId }),
      });
      const data = await res.json();
      if (!res.ok) {
        get().addToast?.(data.error || "Không thể trích xuất mảnh effect", "error");
        return null;
      }
      get().addToast?.(data.message || "Đã trích xuất mảnh effect!", "success");
      await Promise.all([get().fetchCustomGuState(), get().initializeSession?.()]);
      return data;
    } catch {
      get().addToast?.("Lỗi kết nối khi nghiền Cổ mẫu", "error");
      return null;
    }
  },

  previewCustomGu: async (payload) => {
    try {
      const res = await authFetch(`${BACKEND_URL}/api/custom-gu/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      return (await res.json()) as CustomGuPreviewResponse;
    } catch {
      return null;
    }
  },

  createCustomGu: async (payload) => {
    try {
      const res = await authFetch(`${BACKEND_URL}/api/custom-gu/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        get().addToast?.(data.error || "Không thể sáng tạo Cổ Trùng", "error");
        return null;
      }
      get().addToast?.(data.message, data.success ? "success" : "info");
      await Promise.all([
        get().fetchCustomGuState(),
        get().fetchRecipes?.(),
        get().initializeSession?.(),
      ]);
      return data;
    } catch {
      get().addToast?.("Lỗi kết nối khi sáng tạo Cổ Trùng", "error");
      return null;
    }
  },

  unlockCustomGuRecipe: async (recipeId: string) => {
    try {
      const res = await authFetch(`${BACKEND_URL}/api/custom-gu/unlock-recipe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipe_id: recipeId }),
      });
      const data = await res.json();
      if (!res.ok) {
        get().addToast?.(data.error || "Không thể lĩnh ngộ Bí Phương", "error");
        return null;
      }
      get().addToast?.(data.message, "success");
      await Promise.all([get().fetchRecipes?.(), get().initializeSession?.()]);
      return data;
    } catch {
      get().addToast?.("Lỗi kết nối khi lĩnh ngộ Bí Phương", "error");
      return null;
    }
  },
});
