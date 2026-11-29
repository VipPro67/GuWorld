# Audit Report: Mô hình dữ liệu Cổ Trùng, Bí Phương và Lò Luyện hiện hành

> Ticket: [[Research] Đối chiếu mô hình dữ liệu Cổ Trùng, Bí Phương và Lò Luyện hiện hành](../tickets/02-audit-gu-recipe-refinement-model.md)

## 1. Current DB Schemas & In-Memory Registries

### 1.1 Database Schemas (`backend/internal/db/`)
- **`gu_dictionary`** (`backend/internal/db/schema_dictionaries.go:29-73`): Composite PK `(id, rank)`. Stores static master-data specs (`name`, `path`, `gu_type`, `base_mana_cost`, `player_atk_coefficient`, `effects` JSONB Block v2, `composition_contributions`, `hunger_rate`, `food_types`, `max_hunger`, `target_type`, `rarity`, `primary_role`, `combat_roles/tags`, `support_tags`, `base_price`, `image_url`).
- **`refining_recipes`** (`backend/internal/db/schema_dictionaries.go:119-133`): Composite PK `(target_gu_id, target_rank, variant)`. **Hard FK** `(target_gu_id, target_rank) REFERENCES gu_dictionary(id, rank)`.
- **`player_gu`** (`backend/internal/db/schema_player_items.go:98-174`): PK `id VARCHAR(80)`. **Hard FK** `(gu_id, gu_rank) REFERENCES gu_dictionary(id, rank)`. Immortal uniqueness index `uq_player_gu_immortal` on `(gu_id) WHERE gu_rank >= 6 OR rank >= 6`. (`aperture_gu_swarms` also has FK to `gu_dictionary`).
- **`player_recipe_progress`** (`backend/internal/db/schema_player_items.go:464-485`): PK `(player_id, recipe_id VARCHAR(100))`, no FK to `refining_recipes`.
- **`player_killer_moves`** (`backend/internal/db/schema_player_items.go:8-55`): Existing precedent for player-authored combat definitions (`compiled_effects`, `combat_profile`, `power_budget`, `power_load`, `harmony`, `complexity`).
- **`refine_sessions`** (`backend/internal/db/schema_refine.go:8-43`): Historical snapshot table with no FK to `refining_recipes` or `gu_dictionary`.

### 1.2 Models & In-Memory Registries
- **`models.GuRegistry`** (`models/gu.go:1093`): `map[string]map[int]GuDictionaryItem`, populated at startup & Admin CSV import (`LoadGuRegistry`), lookup via `GetGu(id, rank)`.
- **`models.GuInstance`** (`models/player.go:18-31`): Lightweight instance struct without inline spec/effects.
- **`models.RecipeRegistry`** (`models/recipe.go:204-280`): Keyed by `recipe_<target_gu_id>_<target_rank>_<variant>`, parsed via `ParseRecipeID`.

---

## 2. Critical Assumptions Where `GuID` / `RecipeID` Must Be Static

1. **Database Foreign Keys**: `player_gu.(gu_id, gu_rank)`, `refining_recipes.(target_gu_id, target_rank)`, and `aperture_gu_swarms.(gu_id, gu_rank)` all reference `gu_dictionary(id, rank)`.
2. **Derived `RecipeID` Format (`recipe_<GU_ID>_<RANK>_<VARIANT>`)**: `models.ParseRecipeID`, `handlers.ParseRecipeID`, `fetchRefiningRecipe` (`refine_core.go:312-335`), `refine_conceive.go:130,272`, `recipe_catalog.go:98-147`, and frontend `useGameStore.ts:1439-1441` assume this format and look up `gu_dictionary` / `GuRegistry`.
3. **Refinement Handlers**: `GetConceiveCandidates`, `ConceiveRecipe`, `computeRefineRate` (`refine_core.go:167`), `GetRecipes`, `refine_gu.go`, `refine_session_resolve.go` query `gu_dictionary` / `models.GetGu` directly.
4. **Killer Moves (`handlers/killer_moves.go`)**: Resolves component Gu specs/paths/mana via `models.GetGu` at lines `362, 467, 568, 1378, 1385`.
5. **Inventory, Stats & `gamefx`**: `models.GuCapability`, `gamefx/fx.go`, `gamefx/energy.go`, `gamefx/scouting_engine.go` call `models.GetGu`. Meanwhile `dictionary.go`, `gacha.go`, `exploration_cells.go`, `combat_result_loot.go` iterate `models.GuRegistry` assuming only global CSV Gu exist.
6. **Combat & Simulator**: `backend/internal/simulator/` has **zero** imports of `models` or `GuRegistry`. All resolution happens in the handler bridge (`combat_sim_build.go`, `combat_auto.go`, `combat_effects.go`, `combat_steal.go`, `combat_state.go`, `combat_ai.go`, `combat_finalize.go`).
7. **Frontend Sync**: `useGameStore.ts` populates `guDictionary` / `guByRank` from `/api/dictionary`. Custom Gu specs must be merged locally from player/custom-catalog state.

---

## 3. Architectural Options

### Option A: Separate `custom_gu_definitions` & `custom_recipes` Tables + Scoped `GuResolver` (Recommended)
- **Storage**: `custom_gu_definitions` (`id` e.g. `CGU_<short_uuid>`, `rank`, `creator_player_id`, `visibility`, `effects`, `base_mana_cost`, etc.) + `custom_refining_recipes` (`id` e.g. `crecipe_<uuid>`). Relax `player_gu` FK on `gu_dictionary`.
- **Resolution**: Keep `models.GuRegistry` strictly for static CSV data. Introduce `GuSpecResolver` (`GetGu` fast path -> bounded LRU/Redis/DB lookup in `custom_gu_definitions`). Union `RecipeRegistry` + `custom_refining_recipes`.
- **Pros**: Zero bloat to `GuRegistry`, gacha, wild spawns, or Admin CSV import; supports future trading/sharing by ID.
- **Cons**: Requires replacing direct `models.GetGu` calls in handlers/`gamefx` with `GuSpecResolver` and adapting `player_gu` FK.

### Option B: Snapshot Definition Directly on `player_gu` (`custom_spec JSONB`)
- **Pros**: Zero extra DB queries once `player_gu` is loaded; no FK needed.
- **Cons**: Duplicates JSONB across multiple mortal instances; cannot reference a custom Gu before an instance exists (recipes, previews).

### Option C: Insert into `gu_dictionary` with `is_custom` Flag + Mutate `GuRegistry`
- **Cons**: **High risk** — `GuRegistry` has no `sync.RWMutex` (concurrent map panic); pollutes global dictionary, gacha, wild spawns, and Redis dictionary cache.
