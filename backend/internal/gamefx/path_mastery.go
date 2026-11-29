package gamefx

import (
	"math"
)

// CalculatePathMasteryGain calculates the Chân Ý (path mastery) points earned
// when refining or using Gu skills / killer moves of a given rank, scaled down by
// the player's current attainment level (level 0-8) in that path. High attainment
// levels receive reduced efficiency when using lower rank Gu, and 0 points when
// exceeding the rank's cap limit.
func CalculatePathMasteryGain(guRank int, pathLevel int, baseGain int) int {
	if baseGain <= 0 {
		return 0
	}
	if guRank < 1 {
		guRank = 1
	}
	// Rank 1: only gives gain up to the Grandmaster milestone (stops at level 4 / Tông Sư).
	if guRank == 1 && pathLevel >= 4 {
		return 0
	}
	// Rank 2-4 cannot cross the level 6 -> 7 milestone (Đại Tông Sư).
	if guRank <= 4 && pathLevel >= 6 {
		return 0
	}
	// Rank 5 cannot advance beyond level 8; Rank 6+ is required at level 8+.
	if guRank == 5 && pathLevel >= 8 {
		return 0
	}

	factor := 1.0 - PathMasteryEfficiencyLossPerLevel*float64(pathLevel)
	if factor < 0.0 {
		factor = 0.0
	}

	gain := int(math.Round(float64(baseGain) * factor))
	if gain < 1 && baseGain > 0 {
		gain = 1 // guarantee at least 1 point if not capped by level
	}
	return gain
}

// Path mastery (Cảnh Giới Lưu Phái) is stored like Dao Marks: a JSONB map of
// path -> accumulated points (players.path_masteries). The attained realm
// (level 0-8) is derived purely from point milestones:
//
//	Level 0: Ordinary                (Phàm nhân (Phổ thông))   points <  5.000
//	Level 1: Quasi-Master            (Chuẩn Đại Sư)            points >= 5.000
//	Level 2: Master                  (Đại Sư)                  points >= 10.000
//	Level 3: Quasi-Grandmaster       (Chuẩn Tông Sư)           points >= 50.000
//	Level 4: Grandmaster             (Tông Sư)                 points >= 100.000
//	Level 5: Quasi-Great Grandmaster (Chuẩn Đại Tông Sư)       points >= 500.000
//	Level 6: Great Grandmaster       (Đại Tông Sư)             points >= 1.000.000
//	Level 7: Quasi-Supreme Grandmaster (Chuẩn Vô Thượng)       points >= 5.000.000
//	Level 8: Supreme Grandmaster     (Vô Thượng Đại Tông Sư)   points >= 10.000.000
//
// The realm is a requirement for rank advancement, not gated by rank: to
// advance to Rank 7 a player must own at least one path at Grandmaster
// (Tông Sư, level 4), Rank 8 requires one at Great Grandmaster (level 6),
// Rank 9 requires one at Supreme Grandmaster (level 8)
// (see PathMasteryLevelRequiredForRank / HasPathMasteryAtLeast).
//
// Points are earned by casting path killer moves, refining Gu, instance
// attainment rewards, etc.

// Attainment milestones and level multipliers are centralized in balance.go.
var pathMasteryLevelMultipliers = PathMasteryLevelMultipliers

// PathMasteryLevel returns the attained realm level (0-8) for a given point
// count. Level is a pure function of points (rank gates are enforced at
// rank-up time, not here).
func PathMasteryLevel(points int) int {
	switch {
	case points >= PathMasterySupremeGrandmasterPoints:
		return 8
	case points >= PathMasteryQuasiSupremeGrandmasterPoints:
		return 7
	case points >= PathMasteryGreatGrandmasterPoints:
		return 6
	case points >= PathMasteryQuasiGreatGrandmasterPoints:
		return 5
	case points >= PathMasteryGrandmasterPoints:
		return 4
	case points >= PathMasteryQuasiGrandmasterPoints:
		return 3
	case points >= PathMasteryMasterPoints:
		return 2
	case points >= PathMasteryQuasiMasterPoints:
		return 1
	}
	return 0
}

// PathMasteryLevelName returns the canonical English level name for a level
// index (0-8). Used for logging / display.
func PathMasteryLevelName(level int) string {
	names := [9]string{
		"Ordinary",
		"Quasi-Master",
		"Master",
		"Quasi-Grandmaster",
		"Grandmaster",
		"Quasi-Great Grandmaster",
		"Great Grandmaster",
		"Quasi-Supreme Grandmaster",
		"Supreme Grandmaster",
	}
	if level < 0 || level > 8 {
		return "Ordinary"
	}
	return names[level]
}

// PathMasteryLevelMultiplier returns the combat multiplier for an attainment
// level (0-8). Level 0 = 1.0, Master = 1.1, ..., Supreme = 1.5.
func PathMasteryLevelMultiplier(level int) float64 {
	if level < 0 || level > 8 {
		return 1.0
	}
	return pathMasteryLevelMultipliers[level]
}

// PathMasteryMultiplier returns the highest path-mastery multiplier across the
// given paths for a point-based path_masteries map. 1.0 means no mastery bonus.
func PathMasteryMultiplier(pathMasteries map[string]int, paths []string) float64 {
	masteryMultiplier := 1.0
	if pathMasteries == nil {
		return masteryMultiplier
	}
	for _, path := range paths {
		cleanPath := CleanPath(path)
		points, ok := pathMasteries[cleanPath]
		if !ok {
			points, ok = pathMasteries[path]
		}
		if !ok && cleanPath == "killing" {
			points, ok = pathMasteries["kill"]
		}
		if !ok {
			continue
		}
		mult := PathMasteryLevelMultiplier(PathMasteryLevel(points))
		if mult > masteryMultiplier {
			masteryMultiplier = mult
		}
	}
	return masteryMultiplier
}

// PathMasteryLevelRequiredForRank returns the minimum path-mastery level
// required to advance to the given rank:
//
//	Rank 7 -> level 4 (Tông Sư / Grandmaster)
//	Rank 8 -> level 6 (Đại Tông Sư / Great Grandmaster)
//	Rank 9 -> level 8 (Vô Thượng Đại Tông Sư / Supreme Grandmaster)
//
// Returns 0 for ranks below 7 (no path mastery requirement).
func PathMasteryLevelRequiredForRank(rank int) int {
	switch rank {
	case 7:
		return 4
	case 8:
		return 6
	case 9:
		return 8
	}
	return 0
}

// PathMasteryBattleGainLimit returns the per-battle cap for turn-based combat
// settlement.
func PathMasteryBattleGainLimit(rank int) int {
	if rank < 1 {
		rank = 1
	}
	return rank * 10
}

// HasPathMasteryAtLeast reports whether the player owns at least one path whose
// attained level is >= minLevel. Used as the rank-up requirement.
func HasPathMasteryAtLeast(pathMasteries map[string]int, minLevel int) bool {
	if minLevel <= 0 {
		return true
	}
	if len(pathMasteries) == 0 {
		return false
	}
	for _, points := range pathMasteries {
		if PathMasteryLevel(points) >= minLevel {
			return true
		}
	}
	return false
}

// PathMasteryPointsForLevel returns the minimum points milestone for a given
// level (0-8). Level 0 returns 0.
func PathMasteryPointsForLevel(level int) int {
	switch level {
	case 1:
		return PathMasteryQuasiMasterPoints
	case 2:
		return PathMasteryMasterPoints
	case 3:
		return PathMasteryQuasiGrandmasterPoints
	case 4:
		return PathMasteryGrandmasterPoints
	case 5:
		return PathMasteryQuasiGreatGrandmasterPoints
	case 6:
		return PathMasteryGreatGrandmasterPoints
	case 7:
		return PathMasteryQuasiSupremeGrandmasterPoints
	case 8:
		return PathMasterySupremeGrandmasterPoints
	}
	return 0
}
