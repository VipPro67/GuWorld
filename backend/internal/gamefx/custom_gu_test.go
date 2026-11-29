package gamefx

import (
	"testing"

	gameplayeffects "github.com/vippro67/GuWorld/backend/internal/gameplay/effects"
	"github.com/vippro67/GuWorld/backend/internal/models"
)

func TestCustomGuMinRealmForRank(t *testing.T) {
	cases := []struct {
		rank, want int
	}{
		{1, 2}, {2, 2}, {3, 3}, {4, 4}, {5, 4}, {6, 5}, {7, 6}, {8, 7}, {9, 8},
	}
	for _, c := range cases {
		if got := CustomGuMinRealmForRank(c.rank); got != c.want {
			t.Errorf("CustomGuMinRealmForRank(%d) = %d, want %d", c.rank, got, c.want)
		}
	}
}

func TestExtractCombatFragmentsFiltersNonCombat(t *testing.T) {
	effects := models.GuEffects{
		Blocks: []gameplayeffects.Block{
			{
				ID:      "blk_1",
				Trigger: "ON_ACTION",
				Target:  gameplayeffects.Target{Selector: "TARGET"},
				Operations: []gameplayeffects.Operation{
					{Op: "DAMAGE", SubType: "FLAT", Value: 50},
					{Op: "GRANT_CAPABILITY", Code: "STORAGE"},
					{Op: "UNIQUE", Code: "INSTANT_WIN"},
					{Op: "STAT_MOD", Stat: "DAO_MARK_GAIN", Value: 10},
				},
			},
		},
	}
	unlocked, ignored := ExtractCombatFragments(effects)
	if len(unlocked) != 2 {
		t.Fatalf("expected 2 unlocked fragments (TRG:ON_ACTION, OP:DAMAGE:FLAT), got %v", unlocked)
	}
	if len(ignored) != 3 {
		t.Fatalf("expected 3 ignored non-combat/banned entries, got %v", ignored)
	}
}

func TestEvaluateAndDeriveCustomGu(t *testing.T) {
	unlocked := map[string]bool{
		"TRG:ON_ACTION":        true,
		"OP:DAMAGE:FLAT":       true,
		"OP:DAMAGE:MULTIPLIER": true,
	}
	blocks := []gameplayeffects.Block{
		{
			ID:      "BLK_1",
			Trigger: "ON_ACTION",
			Target:  gameplayeffects.Target{Selector: "TARGET"},
			Operations: []gameplayeffects.Operation{
				{Op: "DAMAGE", SubType: "FLAT", Value: 60},
			},
		},
	}
	eval, err := EvaluateAndDeriveCustomGu(1, "fire", blocks, unlocked)
	if err != nil {
		t.Fatalf("expected valid rank 1 custom gu, got err: %v", err)
	}
	if eval.PowerBudget != 100 || eval.PowerLoad != 60 {
		t.Errorf("unexpected budget/load: %+v", eval)
	}
	if eval.PrimaryRole != "ATTACK" || eval.BaseManaCost <= 0 {
		t.Errorf("unexpected derived role/mana: %+v", eval)
	}

	// Rejects locked fragment
	lockedBlocks := []gameplayeffects.Block{
		{
			ID:      "b2",
			Trigger: "ON_ACTION",
			Target:  gameplayeffects.Target{Selector: "TARGET"},
			Operations: []gameplayeffects.Operation{
				{Op: "SHIELD", SubType: "PERCENT", Value: 15},
			},
		},
	}
	if _, err := EvaluateAndDeriveCustomGu(3, "fire", lockedBlocks, unlocked); err == nil {
		t.Errorf("expected error for unlocked fragment missing")
	}

	// Rejects exceeding PowerBudget
	overBudget := []gameplayeffects.Block{
		{
			ID:      "b3",
			Trigger: "ON_ACTION",
			Target:  gameplayeffects.Target{Selector: "TARGET"},
			Operations: []gameplayeffects.Operation{
				{Op: "DAMAGE", SubType: "FLAT", Value: 500},
			},
		},
	}
	if _, err := EvaluateAndDeriveCustomGu(1, "fire", overBudget, unlocked); err == nil {
		t.Errorf("expected error when PowerBudget exceeded")
	}
}
