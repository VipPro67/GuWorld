package gamefx

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"

	"github.com/vippro67/GuWorld/backend/internal/effectcatalog"
	"github.com/vippro67/GuWorld/backend/internal/gameplay/composition"
	gameplayeffects "github.com/vippro67/GuWorld/backend/internal/gameplay/effects"
	"github.com/vippro67/GuWorld/backend/internal/models"
)

// CustomGuMinRealmForRank returns the minimum 9-tier path attainment level (0-8)
// required to create a Custom Gu of the given rank (1-9).
func CustomGuMinRealmForRank(rank int) int {
	switch rank {
	case 1, 2:
		return 2 // Đại Sư
	case 3:
		return 3 // Chuẩn Tông Sư
	case 4, 5:
		return 4 // Tông Sư
	case 6:
		return 5 // Chuẩn Đại Tông Sư
	case 7:
		return 6 // Đại Tông Sư
	case 8:
		return 7 // Chuẩn Vô Thượng
	case 9:
		return 8 // Vô Thượng Đại Tông Sư
	default:
		if rank > 9 {
			return 8
		}
		return 2
	}
}

// CustomGuConceiveCosts returns the Niệm Lực, Nguyên Thạch, and Tiên Nguyên Thạch
// required for one Custom Gu conception attempt (1.5x standard recipe conception).
func CustomGuConceiveCosts(rank int) (thought float64, primevalStones float64, immortalStones float64) {
	return ConceiveThoughtCost(rank) * 1.5, ConceiveStoneCost(rank) * 1.5, ConceiveImmortalStoneCost(rank) * 1.5
}

// CustomGuAllowedTriggers lists Block v2 combat triggers permitted in player-authored Gu.
var CustomGuAllowedTriggers = map[string]bool{
	"ON_ACTION":           true,
	"ON_HIT":              true,
	"BEFORE_HIT":          true,
	"ON_TURN_START":       true,
	"ON_DEATH":            true,
	"COMBAT_PASSIVE":      true,
	"ON_BATTLE_START":     true,
	"BEFORE_ENEMY_ATTACK": true,
	"ON_CAST":             true,
}

// CustomGuAllowedOps lists Block v2 combat operations permitted in player-authored Gu.
// Explicitly excludes UNIQUE (Native Hooks), NON_COMBAT/CAPABILITY mutators, and rule-breaking grief ops.
var CustomGuAllowedOps = map[string]bool{
	"DAMAGE":                 true,
	"SHIELD":                 true,
	"BARRIER":                true,
	"HEAL":                   true,
	"DIRECT_HP":              true,
	"STAT_MOD":               true,
	"HP_COST":                true,
	"BONUS_STRIKE":           true,
	"CHAIN_DAMAGE":           true,
	"DAMAGE_MODIFIER":        true,
	"DEFENSE_PENETRATION":    true,
	"TARGET_DAMAGE_MODIFIER": true,
	"MITIGATE_DAMAGE":        true,
	"DETONATE_STATUS":        true,
	"TRANSFER_RESOURCE":      true,
	"RESOURCE_CONVERSION":    true,
	"TENACITY_MODIFIER":      true,
	"STATUS":                 true,
	"CLEANSE":                true,
	"DISPEL":                 true,
	"THRESHOLD_RECOVERY":     true,
	"STATUS_IMMUNITY":        true,
	"HIT_RULE":               true,
	"DISPLACE":               true,
}

// CustomGuAllowedCombatStats restricts STAT_MOD to combat stats only.
var CustomGuAllowedCombatStats = map[string]bool{
	"ATTACK":            true,
	"DEFENSE":           true,
	"HP":                true,
	"SPEED":             true,
	"DAMAGE_DEALT":      true,
	"TENACITY":          true,
	"CC_RESIST":         true,
	"CRIT_RATE":         true,
	"ALL":               true,
	"MANA":              true,
	"HP_REGEN":          true,
	"HEALING_RECEIVED":  true,
	"MAX_MANA":          true,
	"MANA_REGEN":        true,
	"SOUL_REGEN":        true,
	"SOUL_DEFENSE":      true,
	"MENTAL_RESISTANCE": true,
	"PATH_DAMAGE":       true,
	"PATH_RESISTANCE":   true,
}

// FragmentKeyForTrigger returns the canonical fragment key for a trigger.
func FragmentKeyForTrigger(trigger string) string {
	return "TRG:" + strings.ToUpper(strings.TrimSpace(trigger))
}

// FragmentKeyForOperation returns the canonical fragment key for a Block v2 operation.
func FragmentKeyForOperation(op gameplayeffects.Operation) string {
	opName := strings.ToUpper(strings.TrimSpace(string(op.Op)))
	if opName == "STATUS" && strings.TrimSpace(op.StatusID) != "" {
		return "OP:STATUS:" + strings.ToUpper(strings.TrimSpace(op.StatusID))
	}
	if sub := strings.ToUpper(strings.TrimSpace(op.SubType)); sub != "" {
		return "OP:" + opName + ":" + sub
	}
	return "OP:" + opName
}

// BaseUnlockedFragmentsForRealm returns the baseline combat fragments unlocked
// automatically by reaching a given path attainment realm (0-8).
func BaseUnlockedFragmentsForRealm(realm int) []string {
	out := []string{}
	if realm >= 2 {
		out = append(out,
			"TRG:ON_ACTION", "TRG:ON_TURN_START",
			"OP:DAMAGE:FLAT", "OP:SHIELD:FLAT", "OP:HEAL:FLAT", "OP:STAT_MOD:ADD_FLAT",
		)
	}
	if realm >= 3 {
		out = append(out,
			"TRG:ON_HIT",
			"OP:DAMAGE:MULTIPLIER", "OP:SHIELD:PERCENT", "OP:CLEANSE:DEBUFF",
		)
	}
	if realm >= 4 {
		out = append(out,
			"TRG:BEFORE_HIT", "TRG:COMBAT_PASSIVE",
			"OP:HP_COST:CURRENT_HP_PERCENT", "OP:DAMAGE_MODIFIER:MISSING_HP",
		)
	}
	if realm >= 5 {
		out = append(out, "TRG:ON_CAST", "TRG:ON_BATTLE_START")
	}
	return out
}

// ExtractCombatFragments inspects a sample Gu's effects and separates valid
// combat fragments from non-combat/capability/consumable/unique effects.
func ExtractCombatFragments(effects models.GuEffects) (unlocked []string, ignored []string) {
	seenUnlocked := map[string]bool{}
	seenIgnored := map[string]bool{}
	for _, blk := range effects.Blocks {
		trg := strings.ToUpper(strings.TrimSpace(string(blk.Trigger)))
		if !CustomGuAllowedTriggers[trg] {
			msg := "Trigger không hợp lệ: " + trg
			if !seenIgnored[msg] {
				seenIgnored[msg] = true
				ignored = append(ignored, msg)
			}
			continue
		}
		blkHasValidOp := false
		for _, op := range blk.Operations {
			opName := strings.ToUpper(strings.TrimSpace(string(op.Op)))
			if !CustomGuAllowedOps[opName] {
				msg := "Op bị lọc: " + opName
				if !seenIgnored[msg] {
					seenIgnored[msg] = true
					ignored = append(ignored, msg)
				}
				continue
			}
			if opName == "STAT_MOD" && !CustomGuAllowedCombatStats[strings.ToUpper(strings.TrimSpace(op.Stat))] {
				msg := "Stat phi chiến đấu bị lọc: " + op.Stat
				if !seenIgnored[msg] {
					seenIgnored[msg] = true
					ignored = append(ignored, msg)
				}
				continue
			}
			fk := FragmentKeyForOperation(op)
			if !seenUnlocked[fk] {
				seenUnlocked[fk] = true
				unlocked = append(unlocked, fk)
			}
			blkHasValidOp = true
		}
		if blkHasValidOp {
			tk := FragmentKeyForTrigger(trg)
			if !seenUnlocked[tk] {
				seenUnlocked[tk] = true
				unlocked = append(unlocked, tk)
			}
		}
	}
	sort.Strings(unlocked)
	sort.Strings(ignored)
	return unlocked, ignored
}

// CustomGuEvaluation holds the validated PowerBudget report and server-derived stats.
type CustomGuEvaluation struct {
	PowerBudget               float64                        `json:"power_budget"`
	PowerLoad                 float64                        `json:"power_load"`
	OpCount                   int                            `json:"op_count"`
	OpCap                     int                            `json:"op_cap"`
	LoadRatio                 float64                        `json:"load_ratio"`
	BaseManaCost              float64                        `json:"base_mana_cost"`
	Cooldown                  int                            `json:"cooldown"`
	GuType                    string                         `json:"gu_type"`
	PrimaryRole               string                         `json:"primary_role"`
	CombatRoles               []string                       `json:"combat_roles"`
	TargetType                string                         `json:"target_type"`
	RecipeSuccessRate         float64                        `json:"recipe_success_rate"`
	RequiredMaterials         map[string]int                 `json:"required_materials"`
	RequiredGus               []string                       `json:"required_gus"`
	PrimevalStonesCost        float64                        `json:"primeval_stones_cost"`
	ImmortalEssenceStonesCost float64                        `json:"immortal_essence_stones_cost"`
	StructureHash             string                         `json:"structure_hash"`
	Violations                []effectcatalog.PowerViolation `json:"violations,omitempty"`
}

// EvaluateAndDeriveCustomGu validates a player-authored Block v2 Gu design
// against allowlists, unlocked fragments, rank caps, and PowerBudget, and
// derives balanced runtime & recipe attributes.
func EvaluateAndDeriveCustomGu(
	rank int,
	path string,
	blocks []gameplayeffects.Block,
	unlockedFragments map[string]bool,
) (CustomGuEvaluation, error) {
	if rank < 1 || rank > 9 {
		return CustomGuEvaluation{}, fmt.Errorf("Rank mục tiêu không hợp lệ (%d)", rank)
	}
	if len(blocks) == 0 {
		return CustomGuEvaluation{}, fmt.Errorf("Bản thiết kế cần ít nhất 1 Block effect")
	}

	// Validate each block & operation against Custom Gu allowlist and anti-exploit caps
	isPassiveOnly := true
	hasTacticalOrAoE := false
	hasHitRule := false
	dominantOp := ""
	dominantWeight := -1.0
	primaryTarget := "TARGET"

	for bi, blk := range blocks {
		if strings.TrimSpace(blk.ID) == "" {
			blocks[bi].ID = fmt.Sprintf("CUSTOM_BLK_%d", bi+1)
		}
		trg := strings.ToUpper(strings.TrimSpace(string(blk.Trigger)))
		if !CustomGuAllowedTriggers[trg] {
			return CustomGuEvaluation{}, fmt.Errorf("Block %d: Trigger %q không được phép trong Cổ Tự Sáng Tạo", bi+1, trg)
		}
		if unlockedFragments != nil && !unlockedFragments[FragmentKeyForTrigger(trg)] {
			return CustomGuEvaluation{}, fmt.Errorf("Chưa mở khóa mảnh Trigger %s", trg)
		}
		if trg != "COMBAT_PASSIVE" {
			isPassiveOnly = false
		}
		tgt := strings.ToUpper(strings.TrimSpace(string(blk.Target.Selector)))
		if tgt == "ROW" || tgt == "COL" || tgt == "ALL_ENEMIES" || tgt == "ALL_ALLIES" || tgt == "ALL" {
			hasTacticalOrAoE = true
		}
		if bi == 0 && tgt != "" {
			primaryTarget = tgt
		}
		if len(blk.Operations) == 0 {
			return CustomGuEvaluation{}, fmt.Errorf("Block %d: cần ít nhất 1 Operation", bi+1)
		}
		for _, op := range blk.Operations {
			opName := strings.ToUpper(strings.TrimSpace(string(op.Op)))
			if !CustomGuAllowedOps[opName] {
				return CustomGuEvaluation{}, fmt.Errorf("Operation %q không được phép trong Cổ Tự Sáng Tạo", opName)
			}
			if unlockedFragments != nil && !unlockedFragments[FragmentKeyForOperation(op)] {
				return CustomGuEvaluation{}, fmt.Errorf("Chưa mở khóa mảnh Effect %s", FragmentKeyForOperation(op))
			}
			if opName == "STAT_MOD" && !CustomGuAllowedCombatStats[strings.ToUpper(strings.TrimSpace(op.Stat))] {
				return CustomGuEvaluation{}, fmt.Errorf("Chỉ số %q không thuộc nhóm chiến đấu", op.Stat)
			}
			if op.Turns < 0 || op.Turns > 10 {
				return CustomGuEvaluation{}, fmt.Errorf("Thời hạn turns của %s phải nằm trong khoảng 0..10", opName)
			}
			if err := validateCustomOpCaps(rank, opName, op); err != nil {
				return CustomGuEvaluation{}, err
			}
			if opName == "CHAIN_DAMAGE" || opName == "DETONATE_STATUS" || opName == "DEFENSE_PENETRATION" ||
				opName == "MITIGATE_DAMAGE" || opName == "BONUS_STRIKE" || opName == "DISPLACE" {
				hasTacticalOrAoE = true
			}
			if opName == "HIT_RULE" || opName == "STATUS_IMMUNITY" {
				hasHitRule = true
			}
			w := math.Abs(op.Value) + 1.0
			if opName == "DAMAGE" || opName == "SHIELD" || opName == "HEAL" || opName == "STATUS" {
				w += 100.0
			}
			if w > dominantWeight {
				dominantWeight = w
				dominantOp = opName
			}
		}
	}

	// Build canonical Block v2 JSON and run effectcatalog.ValidateBlockV2
	envelope := map[string]any{
		"schema_version": 2,
		"blocks":         blocks,
	}
	rawJSON, err := json.Marshal(envelope)
	if err != nil {
		return CustomGuEvaluation{}, fmt.Errorf("không thể tuần tự hóa cấu trúc effect: %w", err)
	}
	if err := effectcatalog.ValidateBlockV2Definition(rawJSON, effectcatalog.Location{Source: "custom_gu"}); err != nil {
		return CustomGuEvaluation{}, err
	}

	budget := effectcatalog.PowerBudget(rank)
	opCap := effectcatalog.MaxOpsForRank(rank)
	powerReport := effectcatalog.EvaluatePowerBudgetWithLimits(rank, budget, opCap, composition.ToPowerBlockInputs(blocks))
	if len(powerReport.Violations) > 0 {
		return CustomGuEvaluation{
			PowerBudget: budget,
			PowerLoad:   powerReport.PowerCost,
			OpCount:     powerReport.OpCount,
			OpCap:       opCap,
			Violations:  powerReport.Violations,
		}, fmt.Errorf("%s", powerReport.Violations[0].Message)
	}

	loadRatio := 0.0
	if budget > 0 {
		loadRatio = powerReport.PowerCost / budget
	}
	guType := "ACTIVE"
	baseMana := 0.0
	cooldown := 0
	if isPassiveOnly {
		guType = "PASSIVE"
	} else {
		baseRankMana := 12.0 * float64(rank)
		if rank >= 6 {
			baseRankMana = 80.0 * math.Pow(2.0, float64(rank-6))
		}
		baseMana = math.Round(baseRankMana * (0.6 + 0.4*math.Min(1.0, loadRatio)))
		if hasHitRule || (hasTacticalOrAoE && loadRatio > 0.75) {
			cooldown = 2
		} else if hasTacticalOrAoE {
			cooldown = 1
		}
	}

	primaryRole := inferRoleFromOp(dominantOp)
	recipeRate := baseRecipeSuccessRateForRank(rank)
	if loadRatio > 0.70 {
		recipeRate = math.Max(0.10, recipeRate-(loadRatio-0.70)*0.30)
	}

	clean := CleanPath(path)
	if clean == "" {
		clean = "fire"
	}
	materials, reqGus, pStones, iStones := deriveCustomRecipeCosts(rank, clean, loadRatio)

	hashInput, _ := json.Marshal(struct {
		Rank   int                     `json:"rank"`
		Path   string                  `json:"path"`
		Blocks []gameplayeffects.Block `json:"blocks"`
	}{Rank: rank, Path: clean, Blocks: blocks})
	sum := sha256.Sum256(hashInput)

	return CustomGuEvaluation{
		PowerBudget:               budget,
		PowerLoad:                 math.Round(powerReport.PowerCost*100) / 100,
		OpCount:                   powerReport.OpCount,
		OpCap:                     opCap,
		LoadRatio:                 math.Round(loadRatio*1000) / 1000,
		BaseManaCost:              baseMana,
		Cooldown:                  cooldown,
		GuType:                    guType,
		PrimaryRole:               primaryRole,
		CombatRoles:               []string{primaryRole},
		TargetType:                primaryTarget,
		RecipeSuccessRate:         math.Round(recipeRate*1000) / 1000,
		RequiredMaterials:         materials,
		RequiredGus:               reqGus,
		PrimevalStonesCost:        pStones,
		ImmortalEssenceStonesCost: iStones,
		StructureHash:             hex.EncodeToString(sum[:]),
	}, nil
}

func validateCustomOpCaps(rank int, opName string, op gameplayeffects.Operation) error {
	sub := strings.ToUpper(strings.TrimSpace(op.SubType))
	switch {
	case opName == "DAMAGE" && sub == "MULTIPLIER":
		maxMult := 1.0 + 0.35*float64(rank)
		if op.Value <= 0 || op.Value > maxMult {
			return fmt.Errorf("DAMAGE MULTIPLIER ở Rank %d tối đa %.2fx", rank, maxMult)
		}
	case (opName == "DAMAGE" || opName == "DIRECT_HP") && sub == "MAX_HP_PERCENT":
		maxPct := 8.0 + 2.5*float64(rank)
		if op.Value <= 0 || op.Value > maxPct {
			return fmt.Errorf("%s MAX_HP_PERCENT ở Rank %d tối đa %.1f%%", opName, rank, maxPct)
		}
	case opName == "HEAL" && sub == "LIFESTEAL":
		maxLS := 25.0 + 5.0*float64(rank)
		if op.Value <= 0 || op.Value > maxLS {
			return fmt.Errorf("HEAL LIFESTEAL ở Rank %d tối đa %.1f%%", rank, maxLS)
		}
	case opName == "DEFENSE_PENETRATION":
		maxPen := 15.0 + 5.0*float64(rank)
		if op.Value <= 0 || op.Value > maxPen {
			return fmt.Errorf("DEFENSE_PENETRATION ở Rank %d tối đa %.1f%%", rank, maxPen)
		}
	case opName == "MITIGATE_DAMAGE":
		maxMit := 15.0 + 4.0*float64(rank)
		if op.Value <= 0 || op.Value > maxMit {
			return fmt.Errorf("MITIGATE_DAMAGE ở Rank %d tối đa %.1f%%", rank, maxMit)
		}
	}
	return nil
}

func inferRoleFromOp(opName string) string {
	switch opName {
	case "SHIELD", "BARRIER", "MITIGATE_DAMAGE", "TENACITY_MODIFIER":
		return "DEFENSE"
	case "HEAL", "CLEANSE", "THRESHOLD_RECOVERY":
		return "SUPPORT"
	case "STATUS", "DISPLACE", "DISPEL":
		return "CONTROL"
	case "STAT_MOD":
		return "BUFF"
	default:
		return "ATTACK"
	}
}

func baseRecipeSuccessRateForRank(rank int) float64 {
	switch rank {
	case 1:
		return 0.85
	case 2:
		return 0.78
	case 3:
		return 0.70
	case 4:
		return 0.62
	case 5:
		return 0.55
	case 6:
		return 0.35
	case 7:
		return 0.25
	case 8:
		return 0.18
	case 9:
		return 0.12
	default:
		return 0.50
	}
}

func deriveCustomRecipeCosts(rank int, cleanPath string, loadRatio float64) (map[string]int, []string, float64, float64) {
	qty := max(2, int(math.Round(3.0+float64(rank)*1.5+loadRatio*4.0)))
	matID := fmt.Sprintf("essence_%s_rank%d", cleanPath, rank)
	materials := map[string]int{matID: qty}
	reqGus := []string{}
	pStones := 0.0
	iStones := 0.0
	if rank <= 5 {
		pStones = ConceivePrimevalStoneCosts[rank] * (1.0 + loadRatio*0.5)
	} else {
		iStones = ConceiveImmortalStoneCosts[rank] * (1.0 + loadRatio*0.5)
	}
	return materials, reqGus, math.Round(pStones), math.Round(iStones)
}
