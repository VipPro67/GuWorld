package handlers

import (
	"testing"

	"github.com/vippro67/GuWorld/backend/internal/models"
	"github.com/vippro67/GuWorld/backend/internal/simulator"
)

func TestAutoCombatConfigNormalizeSanitizesTactics(t *testing.T) {
	cfg := models.AutoCombatConfig{
		GuPriorities: []models.GuTactic{
			{GuID: "  gu_a  ", Priority: 99, UseCondition: "always", ConditionValue: 50},
			{GuID: "gu_a", Priority: 1, UseCondition: "hp_below", ConditionValue: 40}, // duplicate
			{GuID: "", Priority: 2, UseCondition: "hp_below", ConditionValue: 20},
			{GuID: "gu_b", Priority: 0, UseCondition: "HP_BELOW", ConditionValue: 150},
			{GuID: "gu_c", Priority: 5, UseCondition: "invalid_cond", ConditionValue: 30},
			{GuID: "gu_d", Priority: 6, UseCondition: "mana_above", ConditionValue: -10},
		},
		KmPriorities: []models.GuTactic{
			{GuID: "km_1", Priority: 7, UseCondition: "enemy_hp_below", ConditionValue: 25},
		},
	}

	cfg.Normalize()

	if len(cfg.GuPriorities) != 4 {
		t.Fatalf("expected 4 sanitized gu_priorities, got %d (%+v)", len(cfg.GuPriorities), cfg.GuPriorities)
	}
	if cfg.GuPriorities[0].GuID != "gu_a" || cfg.GuPriorities[0].Priority != 1 || cfg.GuPriorities[0].UseCondition != "" || cfg.GuPriorities[0].ConditionValue != 0 {
		t.Fatalf("unexpected gu_priorities[0]: %+v", cfg.GuPriorities[0])
	}
	if cfg.GuPriorities[1].GuID != "gu_b" || cfg.GuPriorities[1].Priority != 2 || cfg.GuPriorities[1].UseCondition != "hp_below" || cfg.GuPriorities[1].ConditionValue != 100 {
		t.Fatalf("unexpected gu_priorities[1]: %+v", cfg.GuPriorities[1])
	}
	if cfg.GuPriorities[2].GuID != "gu_c" || cfg.GuPriorities[2].Priority != 3 || cfg.GuPriorities[2].UseCondition != "" || cfg.GuPriorities[2].ConditionValue != 0 {
		t.Fatalf("unexpected gu_priorities[2]: %+v", cfg.GuPriorities[2])
	}
	if cfg.GuPriorities[3].GuID != "gu_d" || cfg.GuPriorities[3].Priority != 4 || cfg.GuPriorities[3].UseCondition != "mana_above" || cfg.GuPriorities[3].ConditionValue != 0 {
		t.Fatalf("unexpected gu_priorities[3]: %+v", cfg.GuPriorities[3])
	}

	if len(cfg.KillerMovePriorities) != 1 || cfg.KillerMovePriorities[0].Priority != 1 || cfg.KillerMovePriorities[0].UseCondition != "enemy_hp_below" {
		t.Fatalf("expected synced KillerMovePriorities, got %+v", cfg.KillerMovePriorities)
	}
	if len(cfg.KmPriorities) != 1 || cfg.KmPriorities[0].GuID != "km_1" {
		t.Fatalf("expected synced KmPriorities, got %+v", cfg.KmPriorities)
	}
}

func TestResolveGuCombatTacticsPrecedence(t *testing.T) {
	saved := []models.GuTactic{
		{GuID: "gu_b", Priority: 1, UseCondition: "hp_below", ConditionValue: 55},
		{GuID: "gu_a", Priority: 2, UseCondition: "", ConditionValue: 0},
	}
	selected := []models.GuInstance{
		{InstanceID: "inst_a", GuID: "gu_a"},
		{InstanceID: "inst_b", GuID: "gu_b"},
	}

	// 1. Explicit per-battle GuPriorities overrides saved settings
	explicit := &simulator.CombatLoadout{
		GuIds: []string{"inst_a", "inst_b"},
		GuPriorities: []simulator.LoadoutTactic{
			{GuID: "gu_a", Priority: 1, UseCondition: "mana_above", ConditionValue: 40},
			{GuID: "gu_b", Priority: 2, UseCondition: "always", ConditionValue: 0},
		},
	}
	gotExplicit := resolveGuCombatTactics(explicit, selected, saved)
	if len(gotExplicit) != 2 || gotExplicit[0].GuID != "gu_a" || gotExplicit[0].UseCondition != "mana_above" || gotExplicit[0].Priority != 1 {
		t.Fatalf("explicit override failed: %+v", gotExplicit)
	}

	// 2. GuIds without GuPriorities derives priority from GuIds order while inheriting saved condition
	idsOnly := &simulator.CombatLoadout{
		GuIds: []string{"inst_a", "inst_b"},
	}
	gotIDs := resolveGuCombatTactics(idsOnly, selected, saved)
	if len(gotIDs) != 2 || gotIDs[0].GuID != "gu_a" || gotIDs[0].Priority != 1 {
		t.Fatalf("expected gu_a first from GuIds order, got %+v", gotIDs)
	}
	if gotIDs[1].GuID != "gu_b" || gotIDs[1].Priority != 2 || gotIDs[1].UseCondition != "hp_below" || gotIDs[1].ConditionValue != 55 {
		t.Fatalf("expected gu_b to inherit saved condition, got %+v", gotIDs)
	}

	// 3. Nil loadout falls back to saved settings
	gotFallback := resolveGuCombatTactics(nil, selected, saved)
	if len(gotFallback) != 2 || gotFallback[0].GuID != "gu_b" || gotFallback[1].GuID != "gu_a" {
		t.Fatalf("fallback failed: %+v", gotFallback)
	}
}
