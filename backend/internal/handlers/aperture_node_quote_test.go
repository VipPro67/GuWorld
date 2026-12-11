package handlers

import "testing"

func TestQuoteNodeRepair(t *testing.T) {
	cases := []struct {
		name      string
		hp, maxHP int
		destroyed bool
		wantCost  int
		wantOk    bool
	}{
		{name: "damaged", hp: 750, maxHP: 1000, wantCost: 5, wantOk: true},
		{name: "one point", hp: 999, maxHP: 1000, wantCost: 1, wantOk: true},
		{name: "full hp", hp: 1000, maxHP: 1000, wantOk: false},
		{name: "destroyed", hp: 0, maxHP: 1000, destroyed: true, wantOk: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			quote := quoteNodeRepair(tc.hp, tc.maxHP, tc.destroyed)
			if quote.Ok != tc.wantOk {
				t.Fatalf("Ok = %v, want %v", quote.Ok, tc.wantOk)
			}
			if quote.Cost != tc.wantCost {
				t.Fatalf("Cost = %d, want %d", quote.Cost, tc.wantCost)
			}
		})
	}
}

func TestQuoteNodeUpgradeResourceLeavesProductionAlone(t *testing.T) {
	quote, ok := quoteNodeUpgrade(nodeQuoteInput{
		Level:            2,
		MaxHP:            1000,
		Category:         "RESOURCE",
		ProductionAmount: 42,
		DefensePower:     10,
		HPBonus:          3,
	}, 30, MaxNodeLevel)
	if !ok {
		t.Fatal("expected a quote below the level cap")
	}
	if quote.Cost != 90 {
		t.Fatalf("Cost = %d, want 90", quote.Cost)
	}
	if quote.NewLevel != 3 || quote.NewMaxHP != 1500 || quote.HPGain != 500 {
		t.Fatalf("level/maxHP/gain = %d/%d/%d, want 3/1500/500", quote.NewLevel, quote.NewMaxHP, quote.HPGain)
	}
	if quote.NewProduction != 42 {
		t.Fatalf("production = %d, want unchanged 42", quote.NewProduction)
	}
	if quote.NewDefensePower != 10 || quote.NewHPBonus != 3 {
		t.Fatalf("resource node scaled defense/hp bonus to %d/%d, want 10/3", quote.NewDefensePower, quote.NewHPBonus)
	}
}

func TestQuoteNodeUpgradeDefenseScalesWithFloorOfOne(t *testing.T) {
	quote, ok := quoteNodeUpgrade(nodeQuoteInput{
		Level:        1,
		MaxHP:        800,
		Category:     "DEFENSE",
		DefensePower: 100,
		HPBonus:      3,
	}, 10, MaxNodeLevel)
	if !ok {
		t.Fatal("expected a quote")
	}
	if quote.NewDefensePower != 125 {
		t.Fatalf("defense = %d, want 125", quote.NewDefensePower)
	}
	// 3 * 1.25 truncates to 3, so the floor-of-one rule must bump it to 4.
	if quote.NewHPBonus != 4 {
		t.Fatalf("hp bonus = %d, want 4", quote.NewHPBonus)
	}
}

func TestQuoteNodeUpgradeMinimumCost(t *testing.T) {
	quote, ok := quoteNodeUpgrade(nodeQuoteInput{Level: 1, MaxHP: 1000, Category: "RESOURCE"}, 1, MaxNodeLevel)
	if !ok {
		t.Fatal("expected a quote")
	}
	if quote.Cost != 5 {
		t.Fatalf("Cost = %d, want the 5-stone floor", quote.Cost)
	}
}

func TestQuoteNodeUpgradeRejectsLevelCap(t *testing.T) {
	if _, ok := quoteNodeUpgrade(nodeQuoteInput{Level: MaxNodeLevel}, 30, MaxNodeLevel); ok {
		t.Fatal("expected ok=false at the level cap")
	}
}
