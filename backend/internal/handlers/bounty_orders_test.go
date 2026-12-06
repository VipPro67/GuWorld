package handlers

import (
	"testing"

	"github.com/google/uuid"
)

func TestBountyAliasForID(t *testing.T) {
	id := uuid.MustParse("a1b2c3d4-0000-0000-0000-000000000000")
	got := bountyAliasForID(id)
	if got != "Thần Niệm #A1B2" {
		t.Fatalf("bountyAliasForID() = %q, want %q", got, "Thần Niệm #A1B2")
	}
}

func TestComputeBountyEscrow(t *testing.T) {
	reward, fee, total := computeBountyEscrow(1000)
	if reward != 1000 || fee != 40 || total != 1040 {
		t.Fatalf("computeBountyEscrow(1000) = (%v, %v, %v), want (1000, 40, 1040)", reward, fee, total)
	}
}

func TestBountyCurrencyCol(t *testing.T) {
	if col, err := bountyCurrencyCol("primeval"); err != nil || col != "primeval_stones" {
		t.Fatalf("primeval -> (%q, %v)", col, err)
	}
	if col, err := bountyCurrencyCol("IMMORTAL"); err != nil || col != "immortal_stones" {
		t.Fatalf("IMMORTAL -> (%q, %v)", col, err)
	}
	if _, err := bountyCurrencyCol("gold"); err == nil {
		t.Fatal("expected error for unsupported currency")
	}
}

func TestCanCollectHuntBounty(t *testing.T) {
	cases := []struct {
		name            string
		hunterRank      int
		targetRank      int
		targetSatKhi    int
		sameSectOrParty bool
		want            bool
	}{
		{"equal rank allowed", 5, 5, 0, false, true},
		{"one rank higher allowed", 6, 5, 0, false, true},
		{"two ranks higher blocked", 7, 5, 0, false, false},
		{"two ranks higher allowed when high sat khi", 8, 3, 3, false, true},
		{"same sect or party always blocked", 5, 5, 5, true, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := canCollectHuntBounty(tc.hunterRank, tc.targetRank, tc.targetSatKhi, tc.sameSectOrParty)
			if got != tc.want {
				t.Fatalf("got %v, want %v", got, tc.want)
			}
		})
	}
}

func TestExtractSatKhiLevel(t *testing.T) {
	if lvl := extractSatKhiLevel(nil); lvl != 0 {
		t.Fatalf("nil statuses -> %d, want 0", lvl)
	}
	raw := []byte(`[{"id":"sat_khi","source":"pvp_kill","duration":0,"value":4}]`)
	if lvl := extractSatKhiLevel(raw); lvl != 4 {
		t.Fatalf("sat_khi=4 -> %d, want 4", lvl)
	}
}
