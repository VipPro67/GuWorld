package gamefx

import "testing"

func TestPathMasteryLevel(t *testing.T) {
	cases := []struct {
		points, want int
	}{
		{0, 0},
		{4999, 0},
		{5000, 1},
		{9999, 1},
		{10000, 2},
		{49999, 2},
		{50000, 3},
		{99999, 3},
		{100000, 4},
		{499999, 4},
		{500000, 5},
		{999999, 5},
		{1000000, 6},
		{4999999, 6},
		{5000000, 7},
		{9999999, 7},
		{10000000, 8},
		{100000000, 8},
	}
	for _, c := range cases {
		if got := PathMasteryLevel(c.points); got != c.want {
			t.Errorf("PathMasteryLevel(%d) = %d, want %d", c.points, got, c.want)
		}
	}
}

func TestPathMasteryLevelName(t *testing.T) {
	if got := PathMasteryLevelName(0); got != "Ordinary" {
		t.Errorf("level 0 name = %q", got)
	}
	if got := PathMasteryLevelName(1); got != "Quasi-Master" {
		t.Errorf("level 1 name = %q", got)
	}
	if got := PathMasteryLevelName(2); got != "Master" {
		t.Errorf("level 2 name = %q", got)
	}
	if got := PathMasteryLevelName(4); got != "Grandmaster" {
		t.Errorf("level 4 name = %q", got)
	}
	if got := PathMasteryLevelName(8); got != "Supreme Grandmaster" {
		t.Errorf("level 8 name = %q", got)
	}
	if got := PathMasteryLevelName(99); got != "Ordinary" {
		t.Errorf("out-of-range name = %q", got)
	}
}

func TestPathMasteryLevelMultiplier(t *testing.T) {
	want := [9]float64{1.0, 1.05, 1.1, 1.17, 1.25, 1.32, 1.4, 1.45, 1.5}
	for lvl := 0; lvl <= 8; lvl++ {
		if got := PathMasteryLevelMultiplier(lvl); got != want[lvl] {
			t.Errorf("multiplier level %d = %v, want %v", lvl, got, want[lvl])
		}
	}
	if got := PathMasteryLevelMultiplier(9); got != 1.0 {
		t.Errorf("out-of-range multiplier = %v", got)
	}
}

func TestPathMasteryMultiplier(t *testing.T) {
	pm := map[string]int{"fire": 120000, "water": 20000}
	// fire=120000 -> Grandmaster (level 4) -> 1.25
	if got := PathMasteryMultiplier(pm, []string{"Fire Path", "Water Path"}); got != 1.25 {
		t.Errorf("multiplier = %v, want 1.25", got)
	}
	// water=20000 -> Master (level 2 -> 1.1)
	if got := PathMasteryMultiplier(pm, []string{"water"}); got != 1.1 {
		t.Errorf("water multiplier = %v, want 1.1", got)
	}
	// unknown path -> 1.0
	if got := PathMasteryMultiplier(pm, []string{"dream"}); got != 1.0 {
		t.Errorf("unknown path multiplier = %v, want 1.0", got)
	}
	if got := PathMasteryMultiplier(nil, []string{"fire"}); got != 1.0 {
		t.Errorf("nil map multiplier = %v, want 1.0", got)
	}
}

func TestPathMasteryLevelRequiredForRank(t *testing.T) {
	cases := []struct{ rank, want int }{
		{1, 0}, {6, 0}, {7, 4}, {8, 6}, {9, 8},
	}
	for _, c := range cases {
		if got := PathMasteryLevelRequiredForRank(c.rank); got != c.want {
			t.Errorf("PathMasteryLevelRequiredForRank(%d) = %d, want %d", c.rank, got, c.want)
		}
	}
}

func TestHasPathMasteryAtLeast(t *testing.T) {
	pm := map[string]int{"fire": 120000, "water": 4000}
	if !HasPathMasteryAtLeast(pm, 4) {
		t.Errorf("fire=120000 should reach Grandmaster (level 4)")
	}
	if HasPathMasteryAtLeast(pm, 5) {
		t.Errorf("no path reaches level 5")
	}
	if !HasPathMasteryAtLeast(pm, 0) {
		t.Errorf("minLevel 0 should always pass")
	}
	if HasPathMasteryAtLeast(nil, 1) {
		t.Errorf("nil map should fail for minLevel 1")
	}
	if !HasPathMasteryAtLeast(map[string]int{"dream": 10000000}, 8) {
		t.Errorf("dream=10000000 should reach Supreme (level 8)")
	}
}

func TestPathMasteryPointsForLevel(t *testing.T) {
	cases := []struct{ level, want int }{
		{0, 0},
		{1, 5000},
		{2, 10000},
		{3, 50000},
		{4, 100000},
		{5, 500000},
		{6, 1000000},
		{7, 5000000},
		{8, 10000000},
	}
	for _, c := range cases {
		if got := PathMasteryPointsForLevel(c.level); got != c.want {
			t.Errorf("PathMasteryPointsForLevel(%d) = %d, want %d", c.level, got, c.want)
		}
	}
}
