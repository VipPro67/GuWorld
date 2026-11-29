package handlers

import (
	"testing"

	"github.com/vippro67/GuWorld/backend/internal/models"
)

func TestRefineInsightStacksPerRank(t *testing.T) {
	p := &models.Player{
		CharacterState: models.CharacterState{
			Statuses: models.StatusList{
				{ID: "refine_insight_3", Value: 5},
				{ID: "refine_insight_4", Value: 2},
			},
		},
	}
	if got := refineInsightStacks(p, 3); got != 5 {
		t.Errorf("refineInsightStacks(R3) = %d, want 5", got)
	}
	if got := refineInsightStacks(p, 4); got != 2 {
		t.Errorf("refineInsightStacks(R4) = %d, want 2", got)
	}
	if got := refineInsightStacks(p, 5); got != 0 {
		t.Errorf("refineInsightStacks(R5) = %d, want 0 (rank khác không ké)", got)
	}
	// Bonus 1%/stack, không cap.
	if bonus := float64(refineInsightStacks(p, 3)) * RefineInsightBonusPerStack; bonus != 0.05 {
		t.Errorf("insight bonus R3 = %v, want 0.05", bonus)
	}
	if RefineInsightBonusPerStack != 0.01 {
		t.Errorf("RefineInsightBonusPerStack = %v, want 0.01", RefineInsightBonusPerStack)
	}
}

func TestCalculateRefinementPathGain(t *testing.T) {
	tests := []struct {
		targetRank      int
		refinementRealm int
		want            int
	}{
		// refinementRealm = 0 (Ordinary)
		{targetRank: 1, refinementRealm: 0, want: 2},
		{targetRank: 2, refinementRealm: 0, want: 5},
		{targetRank: 3, refinementRealm: 0, want: 15},
		{targetRank: 4, refinementRealm: 0, want: 40},
		{targetRank: 5, refinementRealm: 0, want: 100},
		{targetRank: 6, refinementRealm: 0, want: 500},
		{targetRank: 7, refinementRealm: 0, want: 2500},
		{targetRank: 8, refinementRealm: 0, want: 15000},
		{targetRank: 9, refinementRealm: 0, want: 50000},

		// refinementRealm = 2 (Master)
		{targetRank: 1, refinementRealm: 2, want: 2},   // Rank 1 gives gain for realm < 4
		{targetRank: 2, refinementRealm: 2, want: 4},   // base 5 * 0.8 = 4.0 -> 4
		{targetRank: 5, refinementRealm: 2, want: 80},  // base 100 * 0.8 = 80
		{targetRank: 6, refinementRealm: 2, want: 400}, // base 500 * 0.8 = 400

		// refinementRealm = 4 (Grandmaster)
		{targetRank: 1, refinementRealm: 4, want: 0},   // Rank 1 capped at realm 4
		{targetRank: 2, refinementRealm: 4, want: 3},   // base 5 * 0.6 = 3.0 -> 3
		{targetRank: 3, refinementRealm: 4, want: 9},   // base 15 * 0.6 = 9.0 -> 9
		{targetRank: 5, refinementRealm: 4, want: 60},  // base 100 * 0.6 = 60
		{targetRank: 6, refinementRealm: 4, want: 300}, // base 500 * 0.6 = 300

		// refinementRealm = 6 (Great Grandmaster)
		{targetRank: 1, refinementRealm: 6, want: 0},
		{targetRank: 2, refinementRealm: 6, want: 0},   // Rank 2 capped at realm 6
		{targetRank: 3, refinementRealm: 6, want: 0},   // Rank 3 capped at realm 6
		{targetRank: 4, refinementRealm: 6, want: 0},   // Rank 4 capped at realm 6
		{targetRank: 5, refinementRealm: 6, want: 40},  // base 100 * 0.4 = 40
		{targetRank: 6, refinementRealm: 6, want: 200}, // base 500 * 0.4 = 200

		// refinementRealm = 8 (Supreme Grandmaster)
		{targetRank: 4, refinementRealm: 8, want: 0},
		{targetRank: 5, refinementRealm: 8, want: 0},
		{targetRank: 6, refinementRealm: 8, want: 100},
		{targetRank: 9, refinementRealm: 8, want: 10000},
	}

	for _, tt := range tests {
		got := calculateRefinementPathGain(tt.targetRank, tt.refinementRealm)
		if got != tt.want {
			t.Errorf("calculateRefinementPathGain(%d, %d) = %d, want %d", tt.targetRank, tt.refinementRealm, got, tt.want)
		}
	}
}

func TestCollectRefineSupportBonus(t *testing.T) {
	// Bonus Cổ phụ trợ đã bị loại bỏ: stub luôn trả 0 kể cả khi có Cổ success_rate_bonus.
	p := &models.Player{
		GuInventory: models.GuInventory{
			{InstanceID: "care-2", GuID: "GU_LITTLE_CARE", Rank: 2, Status: "ACTIVE", Equipped: true},
			{InstanceID: "ice-1", GuID: "GU_ICE_MUSCLE", Rank: 1, Status: "ACTIVE", Equipped: true},
		},
	}

	got := collectRefineSupportBonus(p)
	if got != 0.0 {
		t.Errorf("collectRefineSupportBonus() = %v, want 0 (bonus Cổ phụ trợ đã bỏ)", got)
	}
}
