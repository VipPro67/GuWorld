package handlers

import "testing"

func TestAmbushRollChance(t *testing.T) {
	tests := []struct {
		name     string
		rank     int
		disguise float64
		want     int
	}{
		{name: "rank 1 no disguise", rank: 1, disguise: 0, want: 52},
		{name: "rank 0 defaults to rank 1", rank: 0, disguise: 0, want: 52},
		{name: "high disguise clamped to 5", rank: 1, disguise: 200, want: 5},
		{name: "high rank clamped to 95", rank: 30, disguise: 0, want: 95},
		{name: "rank 5 with 20 disguise", rank: 5, disguise: 20, want: 40},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := ambushRollChance(tc.rank, tc.disguise); got != tc.want {
				t.Fatalf("ambushRollChance(%d, %v) = %d; want %d", tc.rank, tc.disguise, got, tc.want)
			}
		})
	}
}
