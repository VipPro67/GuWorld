"use client";

import { BACKEND_URL } from "@/lib/config";
import { authFetch } from "@/lib/auth";
import { useGameStore } from "@/store/useGameStore";

export interface WorldMineSlice {
  collectWorldResourcePoint: (pointId: string) => Promise<boolean>;
  transplantWorldResourcePoint: (pointId: string) => Promise<boolean>;
  harvestVein: (veinId: string) => Promise<boolean>;
}

interface WorldMineStoreDeps {
  resourcePointsRegion: string | null;
  fetchWorldResourcePoints: (regionId: string) => Promise<boolean>;
  fetchNearbyCells: (x: number, y: number, radius: number) => Promise<boolean>;
}

export function createWorldMineActions<T extends WorldMineStoreDeps>(get: () => T): WorldMineSlice {
  return {
    collectWorldResourcePoint: async (pointId: string) => {
      const game = useGameStore.getState();
      try {
        const res = await authFetch(`${BACKEND_URL}/api/immortal-aperture/world-points/${pointId}/collect`, { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          game.addToast(data.error || "Khai thác mỏ thất bại.", "error");
          return false;
        }
        game.applyInventoryFromResponse(data);
        game.addToast(data.message || "Khai thác mỏ thành công!", "success");
        const region = game.player?.current_region || get().resourcePointsRegion || "";
        if (region) void get().fetchWorldResourcePoints(region);
        return true;
      } catch (err) {
        game.addToast(err instanceof Error ? err.message : "Khai thác mỏ thất bại.", "error");
        return false;
      }
    },

    transplantWorldResourcePoint: async (pointId: string) => {
      const game = useGameStore.getState();
      try {
        const res = await authFetch(`${BACKEND_URL}/api/immortal-aperture/world-points/${pointId}/transplant`, { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          game.addToast(data.error || "Di dời mỏ thất bại.", "error");
          return false;
        }
        // 202 = ritual started (Tiên Nguyên already burnt); 200 = mine moved in.
        game.addToast(data.message || (data.completed ? "Di dời mỏ vào Tiên Khiếu thành công!" : "Bắt đầu nghi thức di dời."), "success");
        void game.refreshPlayerSummary();
        const region = game.player?.current_region || get().resourcePointsRegion || "";
        if (region) void get().fetchWorldResourcePoints(region);
        return true;
      } catch (err) {
        game.addToast(err instanceof Error ? err.message : "Di dời mỏ thất bại.", "error");
        return false;
      }
    },

    harvestVein: async (veinId: string) => {
      try {
        const res = await authFetch(`${BACKEND_URL}/api/veins/${veinId}/harvest`, { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          useGameStore.getState().addToast(data.error || "Thu hoạch Nguyên Tuyền thất bại.", "error");
          return false;
        }
        useGameStore.getState().applyInventoryFromResponse(data);
        useGameStore.getState().addToast(data.message || "Thu hoạch Nguyên Tuyền thành công!", "success");
        const p = useGameStore.getState().player;
        if (p) void get().fetchNearbyCells(p.x, p.y, 28);
        return true;
      } catch (err) {
        useGameStore.getState().addToast(err instanceof Error ? err.message : "Thu hoạch Nguyên Tuyền thất bại.", "error");
        return false;
      }
    },
  };
}
