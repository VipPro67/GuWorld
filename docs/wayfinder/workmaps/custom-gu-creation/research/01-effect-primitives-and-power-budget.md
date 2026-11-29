# Audit Report: `effectcatalog` & `gameplay/effects` (Block v2 + Power Budget)

> Ticket: [[Research] Kiểm toán thư viện Effect Primitive và Power Budget hiện có](../tickets/01-audit-effect-primitives-and-power-budget.md)

## 1. Supported Block v2 Primitives

### 1.1 Triggers (`TriggerCatalog`)
Defined in `backend/internal/effectcatalog/block_manifest.go:334,336` and `backend/internal/gameplay/effects/contract.go:9-25`:
- **Combat triggers (`combatTriggers`)**: `ON_ACTION`, `ON_HIT`, `BEFORE_HIT`, `ON_TURN_START`, `ON_DEATH`, `COMBAT_PASSIVE`, `ON_BATTLE_START`, `BEFORE_ENEMY_ATTACK`, `ON_CAST`.
- **Non-combat / General triggers**: `ALWAYS_ON`, `ON_TICK`, `CAPABILITY`, `PASSIVE`, `ON_CONSUME`, `ON_USE`.
- **Target restriction (`triggerAllowsTarget`, `block_v2.go:993-998`)**: `ALWAYS_ON`, `ON_TICK`, `CAPABILITY`, `ON_CONSUME`, `ON_USE` **must** target `SELF`.

### 1.2 Target Selectors (`TargetCatalog`)
Defined in `block_manifest.go:335` and `contract.go:29-42`:
- `SELF`, `TARGET`, `ROW`, `COL`, `ALL_ENEMIES`, `ALL_ALLIES`, `ALL`.
- Optional boolean flag: `bypass_frontline` (`block_v2.go:958`).
- *(Note: Legacy `validate.go:122` uses `SINGLE`, `COLUMN`, `CROSS` — rejected by Block v2).*

### 1.3 Conditions (`ConditionFields`, `ConditionOperators`, `ConditionsMatch`)
Defined in `block_manifest.go:1280-1328` and `backend/internal/gameplay/effects/conditions.go:18-93`:
- **Numeric fields** (operators: `EQ`, `NE`, `LT`, `LTE`, `GT`, `GTE`): `HP_PERCENT`, `ACTOR_HP_PERCENT`, `MANA_PERCENT`, `TURN`, `TARGET_HP_PERCENT`, `STACKS`, `RANK`, `MASTERY`.
- **String fields** (operators: `EQ`, `NE` only): `ACTOR_RACE`, `TARGET_RACE`.
- **Fail-closed semantics (`conditions.go:21-27`)**: Missing context field returns an error, except `ACTOR_RACE`/`TARGET_RACE` which evaluate to `false, nil`.
- **Operations that forbid conditions (`block_v2.go:356-358`, `844-885`, `runtime.go:196-376`)**: `DAMAGE_MODIFIER` (`MINION_COUNT`), `MITIGATE_DAMAGE`, `DETONATE_STATUS`, `HP_COST`, `DEDUCTION_FINISH_CHANCE`, `APPLY_STACKING_STATUS`, `COUNTER_ADD`, `THRESHOLD_CHECK`, `THRESHOLD_RECOVERY`, `TENACITY_MODIFIER`, `REVOKE_STATUS`, `SUMMON`, `SLOT_INTERACTION`, `REVIVE`, `EFFECT_IMMUNITY`, `RANK_SCALED_DEBUFF`, `GU_SEAL`, `TARGET_REDIRECTION`, `OUTCOME_ROULETTE`, `RESOURCE_CONVERSION` (`DISPEL_TO_RESOURCES`), `HIT_RULE` (`COUNTER_THRESHOLD`), `DISPLACE` (`ON_BATTLE_START`), `TRANSFER_RESOURCE` (`PERCENT_OF_MAX_HP` / `HP`).

### 1.4 Units, Stack Policies, Stats & Resources (`block_manifest.go:1269-1279`)
- **Units (`UnitCatalog`)**: `FLAT`, `PERCENT`, `RATIO`, `POINTS`.
- **Stack Policies (`StackPolicyCatalog`)**: `REPLACE`, `REFRESH`, `STACK`, `MAX`, `MIN`, `IGNORE`.
- **Resources (`ResourceCatalog`, 13)**: `HP`, `MANA`, `SOUL`, `THOUGHT`, `APTITUDE`, `LIFESPAN`, `STRESS`, `PRIMEVAL_STONE`, `IMMORTAL_STONE`, `DAO_MARK`, `HUMAN_QI`, `EARTH_QI`, `HEAVEN_QI`.
- **Stats (`StatCatalog`, 35)**: Combat (`ATTACK`, `DEFENSE`, `HP`, `SPEED`, `DAMAGE_DEALT`, `TENACITY`, `CC_RESIST`, `LUCK`, `CRIT_RATE`, `ALL`, `MANA`, `HP_REGEN`, `HEALING_RECEIVED`, `MAX_MANA`, `MANA_REGEN`, `SOUL_REGEN`, `SOUL_DEFENSE`, `MENTAL_RESISTANCE`, `PATH_DAMAGE`, `PATH_RESISTANCE`) + Non-combat/Economy (`MOVEMENT`, `INVESTIGATION`, `HEARING`, `DISGUISE`, `TIME_SPEED`, `REFINE_SUCCESS`, `REFINE_MANA_TIER`, `STORAGE`, `SOUL_REFINEMENT`, `CLEANSING_POWER`, `DAO_MARK`, `DAO_MARK_GAIN`, `CULTIVATION_EFFICIENCY`, `APERTURE_STRESS`, `PATH_CONFLICT_REDUCTION`).

### 1.5 Operations (`OperationCatalog`, `block_manifest.go:346-405`) & Min Rank Gates (`PowerCostCatalog`, `power_budget.go:82-153`)

| CostGroup | Op | SubTypes | Triggers | Targets | BaseCost / Weight (FlatNoScale) | MinRankGate (AoE) |
|---|---|---|---|---|---|---|
| `FLAT_COMBAT` | `DAMAGE` | `FLAT`, `MULTIPLIER`, `MAX_HP_PERCENT` | `combatTriggers` | `combatTargets` | `0 + 1.0*v` (`FlatNoScale: true`) | 1 |
| `FLAT_COMBAT` | `SHIELD` | `FLAT`, `PERCENT`, `MULTIPLIER` | `combatTriggers` | `combatTargets` | `0 + 0.9*v` (`FlatNoScale: true`) | 1 |
| `FLAT_COMBAT` | `BARRIER` | `FLAT`, `PERCENT` | `combatTriggers` | `combatTargets` | `0 + 0.9*v` (`FlatNoScale: true`) | 1 |
| `FLAT_COMBAT` | `HEAL` | `FLAT`, `PERCENT`, `LIFESTEAL`, `RESOURCE`, `COUNTER_PERCENT` | `anyTriggers` | `combatTargets` | `0 + 1.2*v` (`FlatNoScale: true`) | 1 |
| `FLAT_COMBAT` | `DIRECT_HP` | `FLAT`, `MAX_HP_PERCENT`, `SHIELD_STRIP` | `combatTriggers` | `combatTargets` | `0 + 1.2*v` (`FlatNoScale: true`) | 1 |
| `FLAT_COMBAT` | `STAT_MOD` | `ADD_FLAT`, `MULTIPLY_PERCENT`, `SET`, `GROWTH_CAP`, `ADD_COUNTER_DELTA` | `anyTriggers` | `combatTargets` | `0 + 1.5*v` (`FlatNoScale: true`) | 1 |
| `FLAT_COMBAT` | `HP_COST` | `CURRENT_HP_PERCENT` | `ON_ACTION` | `SELF` | Discount: `-min(30, v*0.4)*scale*0.5` | 1 |
| `PERCENT_SCALE` | `BONUS_STRIKE` | *(none)* | `ON_ACTION` | `TARGET` | `45 + 0.4*v` | 1 |
| `PERCENT_SCALE` | `CHAIN_DAMAGE` | *(none)* | `ON_ACTION` | `ALL_ENEMIES` | `35 + 0.35*v` | 1 |
| `PERCENT_SCALE` | `DAMAGE_MODIFIER` | `MISSING_HP`, `TARGET_DEBUFF_COUNT`, `TARGET_HAS_STATUS`, `MINION_COUNT`, `COUNTER_COUNT` | `ON_ACTION`, `COMBAT_PASSIVE` | `combatTargets` | `10 + 1.5*v` | 1 |
| `PERCENT_SCALE` | `DEFENSE_PENETRATION` | *(none)* | `ON_ACTION` | `combatTargets` (hostile) | `10 + 1.5*v` | 6 |
| `PERCENT_SCALE` | `TARGET_DAMAGE_MODIFIER` | `REDUCE` | `ON_ACTION` | `combatTargets` (hostile) | `10 + 1.2*v` | 1 |
| `PERCENT_SCALE` | `MITIGATE_DAMAGE` | `REDUCE`, `CONVERT_TO_SHIELD` | `BEFORE_HIT` | `SELF` | `15 + 1.4*v` | 6 |
| `PERCENT_SCALE` | `DETONATE_STATUS` | *(none)* | `ON_ACTION` | `TARGET` | `25 + 1.0*v` | 3 |
| `PERCENT_SCALE` | `TRANSFER_RESOURCE` | `PERCENT_OF_TARGET`, `PERCENT_OF_MAX_HP`, `PERCENT_OF_TARGET_SHIELD` | `ON_ACTION` | `TARGET` | `20 + 1.0*v` | 5 |
| `PERCENT_SCALE` | `RESOURCE_CONVERSION` | `CURRENT_HP_TO_SHIELD`, `DISPEL_TO_RESOURCES` | `ON_CAST`, `ON_ACTION` | `SELF` | `20 + 1.0*v` | 5 |
| `PERCENT_SCALE` | `TENACITY_MODIFIER` | *(none)* | `COMBAT_PASSIVE` | `SELF` | `15 + 1.0*v` | 5 |
| `PERCENT_SCALE` | `RANK_SCALED_DEBUFF` | `REGIONAL_WALL` | `ON_BATTLE_START` | `TARGET` | `45 + 0.5*v` | 8 |
| `STATUS_CC` | `STATUS` | *(none, uses `status_id`)* | `anyTriggers` | `combatTargets` | `statusBaseCost(15/25/35) + 0.3*v` | 1 |
| `STATUS_CC` | `APPLY_STACKING_STATUS` | *(none)* | `ON_HIT` | `TARGET` | `25 + 0.3*v` | 1 |
| `STATUS_CC` | `COUNTER_ADD` | *(none)* | `ON_ACTION`, `ON_TURN_START`, `BEFORE_HIT` | `combatTargets` (`SELF` on turn/hit) | `15 + 0.2*v` | 1 |
| `STATUS_CC` | `CLEANSE` | `ALL`, `DEBUFF`, `STATUS` | `anyTriggers` | `combatTargets` | `15` | 1 (AoE: 3) |
| `STATUS_CC` | `DISPEL` | `BUFFS`, `ALL_BUFFS`, `PROTECTION` | `ON_ACTION`, `ON_CAST` | `combatTargets` | `18` | 1 (AoE: 3) |
| `STATUS_CC` | `REVOKE_STATUS` | *(none)* | `ON_BATTLE_START` | `SELF` | `20` | 1 |
| `STATUS_CC` | `THRESHOLD_RECOVERY` | *(none)* | `BEFORE_HIT` | `SELF` | `35 + 0.5*v` | 1 |
| `STATUS_CC` | `THRESHOLD_CHECK` | *(In `PowerCostCatalog`, no runtime executor — `block_manifest.go:563-564`)* | — | — | `20 + 0.2*v` | 1 |
| `RULE_BREAKING` | `REVIVE` | `""` (`REBORN`), `NIRVANA_FIRE` | `ON_DEATH` | `SELF` | `80` | 6 |
| `RULE_BREAKING` | `END_BATTLE` | `FORCE_VICTORY` | `ON_BATTLE_START` | `ALL_ENEMIES` | `90` | 9 |
| `RULE_BREAKING` | `EFFECT_IMMUNITY` | `HOSTILE_EFFECTS` | `COMBAT_PASSIVE` | `SELF` | `70` | 9 |
| `RULE_BREAKING` | `STATUS_IMMUNITY` | `STUN`, `FREEZE` | `COMBAT_PASSIVE` | `SELF` | `50` | 6 |
| `RULE_BREAKING` | `GU_SEAL` | `REACTIVE` | `BEFORE_ENEMY_ATTACK` | `SELF` | `45` | 6 |
| `RULE_BREAKING` | `TARGET_REDIRECTION` | `CONFUSION` | `BEFORE_ENEMY_ATTACK` | `SELF` | `45` | 6 |
| `RULE_BREAKING` | `SUMMON` | *(none)* | `ON_BATTLE_START`, `ON_CAST` | `SELF` | `40` | 5 |
| `RULE_BREAKING` | `SLOT_INTERACTION` | `PERMANENT_STEAL`, `TEMPORARY_STEAL` | `ON_BATTLE_START` | `TARGET` | `45` | 8 |
| `RULE_BREAKING` | `HIT_RULE` | `BYPASS_SHIELD`, `COUNTER_THRESHOLD`, `FIRST_TURN_EVADE`, `GUARANTEED`, `LETHAL_LUCK_WARD`, `MULTI_HIT` | `BEFORE_HIT`, `ON_ACTION`, `ON_BATTLE_START` | `combatTargets` | `30` | 1 |
| `RULE_BREAKING` | `TURN_ORDER_RULE` | `SEIZE_INITIATIVE`, `SUPPRESS_ENEMY_PRIORITY` | `ON_BATTLE_START` | `SELF` | `35` | 8 |
| `RULE_BREAKING` | `DISPLACE` | `KNOCKBACK`, `PULL`, `SWAP`, `RETREAT`, `SET_ROW` | `combatTriggers` | `combatTargets` | `25 + 0.5*v` | 3 |
| `RULE_BREAKING` | `SET_RULE` | `IMMUNE_DREAM_STATUS`, `IMMORTAL`, `DISABLE_HP_REGEN`, `DISABLE_MANA_REGEN`, `DISABLE_RESOURCE_REGEN`, `DISABLE_SOUL_REGEN` | `ALWAYS_ON` | `SELF` | `35` | 1 (`IMMORTAL`: 9) |
| `RULE_BREAKING` | `OUTCOME_ROULETTE` | `LUCK`, `CHAOS` | `ON_ACTION`, `ON_CAST` | `combatTargets` | `35` | 1 |
| `NON_COMBAT` | `GRANT_RESOURCE`, `RESTORE_RESOURCE`, `MODIFY_MAX_RESOURCE`, `MODIFY_APTITUDE`, `GRANT_BODY_MOD`, `ADVANCE_PROGRESSION`, `ADVANCE_MAJOR_REALM`, `PETRIFY_APERTURE`, `MODIFY_APERTURE`, `RANDOMIZE_TRAIT`, `REPAIR_APERTURE`, `OPEN_REWARD_CONTAINER`, `PLACE_WORLD_OBJECT` | Various (`block_manifest.go:368-380`) | `ON_CONSUME` | `SELF` | `15..85` | 1 (`GRANT_BODY_MOD`, `ADVANCE_MAJOR_REALM`, `MODIFY_APERTURE`: 6) |
| `NON_COMBAT` | `GRANT_CAPABILITY` | `CapabilityCatalog` (15 codes) | `CAPABILITY` | `SELF` | `20` | 1 |
| `NON_COMBAT` | `GROWTH_DURATION`, `PERIODIC_RESOURCE`, `DEDUCTION_FINISH_CHANCE` | `REGEN_PER_HOUR`, `GENERATION_WORKER_TICK` | `ALWAYS_ON` / `ON_TICK` | `SELF` | `15..25` | 1 |
| `META` | `REQUIRE`, `NOTIFY`, `UNIQUE` | `UNIQUE` uses `NativeHooks` (`block_manifest.go:1525-1711`) | `ON_CONSUME` / `ON_USE`+combat / `anyTriggers` | `SELF` / `combatTargets` | `REQUIRE`/`NOTIFY`: `0`, `UNIQUE`: `30` | 1 |

---

## 2. PowerBudget(rank) & Cost Formulas

### 2.1 Rank Scale & Single Gu Budget (`power_budget.go:13-57`)
- `PowerBudget(rank) = 100.0 * PowerRankScaleTable[rank]`

| Rank | `RankScale` | `PowerBudget(rank)` | `MaxOpsForRank(rank)` |
|---:|---:|---:|---:|
| 1 | 1 | 100 | 2 |
| 2 | 2 | 200 | 2 |
| 3 | 5 | 500 | 3 |
| 4 | 20 | 2,000 | 3 |
| 5 | 100 | 10,000 | 4 |
| 6 | 10,000 | 1,000,000 | 5 |
| 7 | 1,000,000 | 100,000,000 | 5 |
| 8 | 100,000,000 | 10,000,000,000 | 8 |
| 9 | 10,000,000,000 | 1,000,000,000,000 | 8 |

### 2.2 Killer Move & Gu House Budgets (`gameplay/composition/math.go:20-46`, `handlers/killer_moves.go:495-497`, `handlers/gu_house.go:268-288`)
- **Killer Move**: `KillerMovePowerBudget(mainRank, supports) = PowerBudget(mainRank) + Σ PowerBudget(sup.Rank) * (0.60 / sqrt(i+1)) * affinity`, `opCap = MaxOpsForRank(mainRank) + min(4, max(0, componentCount - 1))`. Evaluated via `EvaluatePowerBudgetWithLimits`.
- **Gu House**: `GuHousePowerBudget(coreRanks, auxGuCount) = (Σ PowerBudget(r) * 0.85) * (1 + min(0.25, 0.25 * log10(1 + auxGuCount) / 5.0))`, `opCap = MaxOpsForRank(highestRank) + len(coreGuIDs)`.

### 2.3 `EvaluatePowerBudget` & `computeOpCost` (`power_budget.go:231-435`)
1. **Per-Op Cost (`computeOpCost`)**:
   - `STATUS` with `chance <= 0` → `0`.
   - `HP_COST` → `-min(30.0, |value| * 0.4) * rankScale * 0.5`.
   - **Flat ops** (`spec.FlatNoScale && !isPercentOrMultiplierOp`): `base = spec.BaseCost + |value| * spec.ValueWeight`.
   - **Scaled ops**: `base = (baseCost + |value| * spec.ValueWeight) * rankScale`.
   - Multiplied by `targetMultiplier` (`1.0`..`2.6`, `+0.25` if `bypass_frontline`), `triggerMultiplier` (`0.7`..`1.5`), `durationMultiplier` (`1.0 + 0.35*(turns-1)`), `chanceMult` (`max(0.25, min(1.0, chance))`), `conditionDiscount` (`1.0` / `0.85` / `0.75` / `0.65`).
2. **Block Discount Cap**: Negative-cost ops (`HP_COST`) discount at most **30%** of `blockPositiveCost`.
3. **Catalog vs Composition Enforcement**: `ValidateGuCatalog` (`catalog.go:109`) only emits `SeverityWarning`; Custom Gu must enforce hard errors like `killer_moves.go:498`.

---

## 3. Security & Safety Audit for Player-Authored Custom Gu

### 3.1 Safe / Data-Driven Primitives (Allowlist Candidates)
Scoped strictly to `DomainCombat` and combat-stat `DomainDerived` (`context_matrix.go:72-205`), using `CanonicalBlockV2Envelope` (`block_v2.go:147`):
- **Core Combat**: `DAMAGE` (`FLAT`, `MULTIPLIER`, `MAX_HP_PERCENT`), `SHIELD`, `BARRIER`, `HEAL` (`FLAT`, `PERCENT`, `LIFESTEAL`), `DIRECT_HP` (`FLAT`, `MAX_HP_PERCENT`, `SHIELD_STRIP`), `STAT_MOD` (`ADD_FLAT`, `MULTIPLY_PERCENT` on combat stats only), `STATUS` (from `StatusCatalog`), `CLEANSE`, `DISPEL` (`BUFFS`, `PROTECTION`).
- **Tactical Modifiers**: `DAMAGE_MODIFIER`, `TARGET_DAMAGE_MODIFIER`, `DEFENSE_PENETRATION` (R6+), `MITIGATE_DAMAGE` (R6+), `BONUS_STRIKE`, `CHAIN_DAMAGE`, `DETONATE_STATUS` (R3+), `HP_COST`, `TRANSFER_RESOURCE` (combat `HP`/`MANA` only), `RESOURCE_CONVERSION` (`CURRENT_HP_TO_SHIELD`), `DISPLACE` (`KNOCKBACK`, `PULL`, `SWAP`, `RETREAT`), `THRESHOLD_RECOVERY`, `TENACITY_MODIFIER`, `HIT_RULE` (`GUARANTEED`, `BYPASS_SHIELD`, `MULTI_HIT`).
- **Loop Protection**: `runtime.go:16` enforces `DefaultLimits{MaxEventsPerAction: 128, MaxTriggerDepth: 8, MaxRepeats: 16, MaxSummons: 16}` at evaluation time.

### 3.2 Dangerous / Legacy / Native-Only Primitives (Must Block)
1. **Arbitrary Native Hooks (`UNIQUE`)**: Hardcoded Go hooks (`INSTANT_WIN`, `TIME_REWIND`, `PERM_STEAL_GU`, `CHAOS_GAMBLE`, `SOVEREIGN_BODY_TRANSFORM`). **Block completely**.
2. **Item/World/Progression Mutators**: Block `DomainItemUse`, `DomainWorld`, `DomainGrowth`, `DomainRefinement`, `DomainCapability` ops (`GRANT_RESOURCE`, `ADVANCE_PROGRESSION`, `MODIFY_APERTURE`, `GRANT_CAPABILITY`, etc.).
3. **Rule-Breaking / Griefing / Unimplemented Ops**: Block `END_BATTLE`, `SLOT_INTERACTION`, `SET_RULE` (`IMMORTAL`, `DISABLE_*_REGEN`), `EFFECT_IMMUNITY`, `REVIVE`, `RANK_SCALED_DEBUFF`, `APPLY_STACKING_STATUS`, `REVOKE_STATUS`, `OUTCOME_ROULETTE`, `SUMMON`, `THRESHOLD_CHECK`.
4. **Validation & Formula Loopholes to Restrict**:
   - Hard-fail `PowerBudgetReport.Violations`.
   - Cap `turns` (e.g. `1..10`) for `STATUS`, `BARRIER`, `STAT_MOD`.
   - Restrict `STAT_MOD` to combat stats only (block `DAO_MARK_GAIN`, `CULTIVATION_EFFICIENCY`, `REFINE_SUCCESS`, `STORAGE`, `TIME_SPEED`, `LUCK`).
   - Restrict/namespace counter keys (`COUNTER_ADD`, `STAT_MOD ADD_COUNTER_DELTA`).
   - Block/sanitize `NOTIFY` and custom `message` fields.
   - Reject legacy non-Block-v2 envelopes.
