// Package gamefx resolves gameplay modifiers granted by a player's character
// attributes (race, gender, constitution, statuses). It is shared by the
// handler and service layers to avoid an import cycle.
package gamefx

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"strings"

	"github.com/vippro67/GuWorld/backend/internal/effectcatalog"
	gameplayeffects "github.com/vippro67/GuWorld/backend/internal/gameplay/effects"
	"github.com/vippro67/GuWorld/backend/internal/models"
)

// CombineDaoConflictReduction stacks separate Gu bonuses with diminishing
// returns. Ordinary Gu effects have a soft ceiling below full immunity;
// permanent body traits provide complete immunity.
func CombineDaoConflictReduction(current, bonus float64) float64 {
	if math.IsNaN(current) || math.IsInf(current, 0) || current < 0 {
		current = 0
	}
	if current > 90 {
		current = 90
	}
	if math.IsNaN(bonus) || math.IsInf(bonus, 0) || bonus < 0 {
		bonus = 0
	}
	if bonus > 90 {
		bonus = 90
	}
	combined := 100 - (100-current)*(1-bonus/100)
	if combined > 90 {
		return 90
	}
	return combined
}

// Effects aggregates the gameplay modifiers granted by a player's
// race (chủng tộc), constitution (thể chất) and active statuses (trạng thái).
type Effects struct {
	// ConditionalBlocks are passive projections that require a consumer-owned
	// condition context. They remain on the unprojected source aggregate until
	// Get/GetWithConditions evaluates them.
	ConditionalBlocks []gameplayeffects.Block `json:"-"`
	// StatMods maps a passive stat key ("attack", "defense", "speed", ...) to a
	// percentage modifier applied on the stat total. E.g. 0.10 => +10%.
	StatMods map[string]float64 `json:"stat_mods"`
	// ScoutingInvestigationBonus and ScoutingDisguiseBonus are flat additions
	// to the existing scorer inputs, before their existing Gu-stat weights.
	ScoutingInvestigationBonus float64 `json:"scouting_investigation,omitempty"`
	ScoutingDisguiseBonus      float64 `json:"scouting_disguise,omitempty"`
	// RefineBonus is an additive success-rate bonus for luyện cổ (refining),
	// in the 0..1 range.
	RefineBonus float64 `json:"refine"`
	// DaoNganBonus maps a dao path to an additive multiplier for that path's
	// đạo ngân contribution in combat. E.g. {"ice": 0.2} => ×1.2 for ice.
	DaoNganBonus map[string]float64 `json:"dao_mark"`
	// PathDamageBonus maps a dao path to a percentage damage multiplier for
	// abilities of that path. E.g. {"dream": 0.15} => +15% dream-path damage.
	PathDamageBonus map[string]float64 `json:"path_damage"`
	// PathResistanceBonus maps a dao path to a percentage reduction of damage
	// taken from that path. E.g. {"fire": 0.10} => -10% fire damage taken.
	PathResistanceBonus map[string]float64 `json:"path_resistance"`
	// RaceDamageBonus adds damage against the exact target race key. Values are
	// additive within the target-race bucket before that bucket is multiplied.
	RaceDamageBonus map[string]float64 `json:"race_damage"`
	// RaceResistanceBonus reduces damage from the exact attacker race key.
	RaceResistanceBonus map[string]float64 `json:"race_resistance"`
	// LuckBonus is a flat increase of the luck stat.
	LuckBonus float64 `json:"luck"`
	// MaxManaBonus is a percentage increase of the mana pool capacity.
	MaxManaBonus float64 `json:"max_mana"`
	// ManaRegenBonus is a percentage increase of mana regeneration rate.
	ManaRegenBonus float64 `json:"mana_regen"`
	// CultivationEfficiencyBonus is a percentage increase of cultivation
	// gains (phá vách wall progress, ...).
	CultivationEfficiencyBonus float64 `json:"cultivation_efficiency"`
	// DaoMarkGainBonus is a percentage increase of Đạo Ngân earned.
	DaoMarkGainBonus float64 `json:"dao_mark_gain"`
	// HealingReceivedBonus is a percentage increase of healing the player
	// receives (and HP regeneration).
	HealingReceivedBonus float64 `json:"healing_received"`
	// HPRegenBonus is a flat HP-per-hour bonus added to passive out-of-combat
	// HP regeneration (before the HealingReceivedBonus multiplier).
	HPRegenBonus float64 `json:"hp_regen"`
	// MentalResistanceBonus is a percentage increase of resistance to
	// control/mental effects.
	MentalResistanceBonus float64 `json:"mental_resistance"`
	// SoulDefenseBonus is a percentage reduction of soul damage taken.
	SoulDefenseBonus float64 `json:"soul_defense"`
	// SoulRegenBonus is a percentage increase of passive soul_hp regeneration
	// (dưỡng hồn). E.g. 0.50 => +50% soul_hp recovered per hour.
	SoulRegenBonus float64 `json:"soul_regen"`
	// Tenacity is the generic self-dispel chance rolled at turn start (0..1)
	// and the CC duration reduction. Aggregated from Gu passive, race,
	// constitution and status effects — never hardcoded per Gu ID.
	Tenacity float64 `json:"tenacity"`
	// CCResist is the generic proc resist vs all debuffs (0..1). Stacks
	// multiplicatively with MentalResistanceBonus in the proc formula.
	CCResist float64 `json:"cc_resist"`
	// ApertureStressBonus is an additive multiplier on the aperture stress
	// (áp lực không khiếu) gained per trùng kích attempt. 1.0 => stress ×2.
	ApertureStressBonus float64 `json:"aperture_stress_bonus"`
	// NonConflictingDaoMarks indicates whether character has the non-conflicting dao marks trait.
	NonConflictingDaoMarks  bool    `json:"non_conflicting_dao_marks,omitempty"`
	DaoConflictReductionPct float64 `json:"dao_conflict_reduction_pct,omitempty"`
	// Immortal indicates if the character's lifespan never decreases.
	Immortal          bool `json:"immortal"`
	ImmuneDreamStatus bool `json:"immune_dream_status,omitempty"`
	// DisableHPRegen disables HP regeneration.
	DisableHPRegen bool `json:"disable_hp_regen"`
	// DisableManaRegen disables Mana regeneration.
	DisableManaRegen bool `json:"disable_mana_regen"`
	// DisableResourceRegen disables Tiên/Chân Nguyên recovery.
	DisableResourceRegen bool `json:"disable_resource_regen"`
	// DisableSoulRegen disables Soul/Thần Hồn regeneration.
	DisableSoulRegen bool `json:"disable_soul_regen"`
	// BlockedActions is the set of gameplay actions currently gated by active
	// statuses (keys: gamefx.Action* constants, e.g. "explore", "cultivate").
	// Handlers consult it via HasBlockedAction before executing a flow.
	BlockedActions map[string]bool `json:"blocked_actions,omitempty"`
	// RawBlocks preserves the original block-v2 JSON array when loaded from DB or CSV.
	RawBlocks json.RawMessage `json:"-"`
}

// ValidateEffectProjection checks whether a Block v2 definition can be
// consumed by the passive/derived projection adapter. Conditions are retained
// for consumer-owned evaluation through GetWithConditions.
func ValidateEffectProjection(raw []byte) error {
	var effects Effects
	return json.Unmarshal(raw, &effects)
}

// PassiveStatModSupported is the explicit stat-operation allowlist understood
// by the current passive/derived projection adapter.
func PassiveStatModSupported(stat, subtype, unit, path string) bool {
	stat = strings.ToUpper(strings.TrimSpace(stat))
	switch stat {
	case "ATTACK", "DEFENSE", "SPEED", "HP", "DAO_MARK", "PATH_DAMAGE", "PATH_RESISTANCE", "LUCK", "INVESTIGATION", "DISGUISE",
		"REFINE_SUCCESS", "CULTIVATION_EFFICIENCY", "DAO_MARK_GAIN", "APERTURE_STRESS",
		"HP_REGEN", "MENTAL_RESISTANCE", "PATH_CONFLICT_REDUCTION", "TENACITY", "CC_RESIST",
		"HEALING_RECEIVED", "MAX_MANA", "MANA_REGEN", "SOUL_REGEN", "SOUL_DEFENSE":
	default:
		return false
	}
	if value := strings.ToUpper(strings.TrimSpace(subtype)); value != "" && value != "ADD_FLAT" {
		return false
	}
	if value := strings.ToUpper(strings.TrimSpace(unit)); value != "" && value != "FLAT" {
		return false
	}
	if (stat == "DAO_MARK" || stat == "PATH_DAMAGE" || stat == "PATH_RESISTANCE") && strings.TrimSpace(path) == "" {
		return false
	}
	return true
}

// UnmarshalJSON unmarshals either a legacy Effects object or a pure Block v2 array [...].
func (e *Effects) UnmarshalJSON(data []byte) error {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || string(trimmed) == "null" {
		*e = Effects{}
		return nil
	}

	// 1. If it's a JSON array `[...]`, parse blocks and preserve raw bytes
	if trimmed[0] == '[' {
		err := e.unmarshalBlocks(trimmed)
		if err == nil {
			e.RawBlocks = append([]byte(nil), trimmed...)
		}
		return err
	}

	// 2. If it's a JSON object `{...}`:
	// Check if it's an envelope `{"blocks": [...]}`
	var root map[string]json.RawMessage
	if err := json.Unmarshal(trimmed, &root); err != nil {
		return err
	}
	if b, ok := root["blocks"]; ok {
		trimmedB := bytes.TrimSpace(b)
		if len(trimmedB) > 0 && trimmedB[0] == '[' {
			err := e.unmarshalBlocks(trimmedB)
			if err == nil {
				e.RawBlocks = append([]byte(nil), trimmedB...)
			}
			return err
		}
	}

	// Legacy struct fields
	type alias Effects
	var a alias
	if err := json.Unmarshal(trimmed, &a); err != nil {
		return err
	}
	*e = Effects(a)
	return nil
}

// MarshalJSON marshals Effects to Block v2 array format [...].
func (e Effects) MarshalJSON() ([]byte, error) {
	if len(e.RawBlocks) > 0 {
		trimmed := bytes.TrimSpace(e.RawBlocks)
		if len(trimmed) > 0 && (trimmed[0] == '[' || bytes.Contains(trimmed, []byte(`"blocks"`))) {
			return trimmed, nil
		}
	}
	return json.Marshal(e.ToBlocks())
}

// ToBlocks converts the struct fields into a canonical Block v2 array.
func (e Effects) ToBlocks() []any {
	type target struct {
		Selector string `json:"selector"`
	}
	type op struct {
		Op     string         `json:"op"`
		Code   string         `json:"code"`
		Params map[string]any `json:"params"`
	}
	type blockItem struct {
		ID         string `json:"id"`
		Trigger    string `json:"trigger"`
		Target     target `json:"target"`
		Operations []op   `json:"operations"`
	}

	blocks := make([]any, 0)
	addBlock := func(id, code string, val any) {
		blocks = append(blocks, blockItem{
			ID:      id,
			Trigger: "ALWAYS_ON",
			Target:  target{Selector: "SELF"},
			Operations: []op{{
				Op:     "UNIQUE",
				Code:   code,
				Params: map[string]any{"value": val},
			}},
		})
	}

	if len(e.StatMods) > 0 {
		addBlock("STAT_MODS", "STAT_MODS", e.StatMods)
	}
	if len(e.DaoNganBonus) > 0 {
		addBlock("DAO_MARK_MODIFIER", "DAO_MARK_MODIFIER", e.DaoNganBonus)
	}
	if len(e.PathDamageBonus) > 0 {
		addBlock("PATH_DAMAGE_MODIFIER", "PATH_DAMAGE_MODIFIER", e.PathDamageBonus)
	}
	if len(e.PathResistanceBonus) > 0 {
		addBlock("PATH_RESISTANCE_MODIFIER", "PATH_RESISTANCE_MODIFIER", e.PathResistanceBonus)
	}
	if len(e.RaceDamageBonus) > 0 {
		addBlock("RACE_DAMAGE_MODIFIER", "RACE_DAMAGE_MODIFIER", e.RaceDamageBonus)
	}
	if len(e.RaceResistanceBonus) > 0 {
		addBlock("RACE_RESISTANCE_MODIFIER", "RACE_RESISTANCE_MODIFIER", e.RaceResistanceBonus)
	}
	addScoutingStat := func(id, stat string, value float64) {
		if value == 0 {
			return
		}
		blocks = append(blocks, map[string]any{
			"id": id, "trigger": "ALWAYS_ON", "target": target{Selector: "SELF"},
			"operations": []any{map[string]any{"op": "STAT_MOD", "stat": stat, "sub_type": "ADD_FLAT", "value": value}},
		})
	}
	addScoutingStat("SCOUTING_INVESTIGATION", "INVESTIGATION", e.ScoutingInvestigationBonus)
	addScoutingStat("SCOUTING_DISGUISE", "DISGUISE", e.ScoutingDisguiseBonus)
	if e.RefineBonus != 0 {
		addBlock("REFINE_SUCCESS", "REFINE_SUCCESS", e.RefineBonus)
	}
	if e.LuckBonus != 0 {
		addBlock("LUCK", "LUCK", e.LuckBonus)
	}
	if e.MaxManaBonus != 0 {
		addBlock("MAX_MANA", "MAX_MANA", e.MaxManaBonus)
	}
	if e.ManaRegenBonus != 0 {
		addBlock("MANA_REGEN", "MANA_REGEN", e.ManaRegenBonus)
	}
	if e.CultivationEfficiencyBonus != 0 {
		addBlock("CULTIVATION_EFFICIENCY", "CULTIVATION_EFFICIENCY", e.CultivationEfficiencyBonus)
	}
	if e.DaoMarkGainBonus != 0 {
		addBlock("DAO_MARK_GAIN", "DAO_MARK_GAIN", e.DaoMarkGainBonus)
	}
	if e.HealingReceivedBonus != 0 {
		addBlock("HEALING_RECEIVED", "HEALING_RECEIVED", e.HealingReceivedBonus)
	}
	if e.HPRegenBonus != 0 {
		addBlock("HP_REGEN", "HP_REGEN", e.HPRegenBonus)
	}
	if e.MentalResistanceBonus != 0 {
		addBlock("MENTAL_RESISTANCE", "MENTAL_RESISTANCE", e.MentalResistanceBonus)
	}
	if e.SoulDefenseBonus != 0 {
		addBlock("SOUL_DEFENSE", "SOUL_DEFENSE", e.SoulDefenseBonus)
	}
	if e.SoulRegenBonus != 0 {
		addBlock("SOUL_REGEN", "SOUL_REGEN", e.SoulRegenBonus)
	}
	if e.Tenacity != 0 {
		addBlock("TENACITY", "TENACITY", e.Tenacity)
	}
	if e.CCResist != 0 {
		addBlock("CC_RESIST", "CC_RESIST", e.CCResist)
	}
	if e.ApertureStressBonus != 0 {
		addBlock("APERTURE_STRESS", "APERTURE_STRESS", e.ApertureStressBonus)
	}
	if e.NonConflictingDaoMarks {
		addBlock("NON_CONFLICTING_DAO_MARKS", "NON_CONFLICTING_DAO_MARKS", true)
	}
	if e.DaoConflictReductionPct > 0 {
		blocks = append(blocks, map[string]any{
			"id": "DAO_CONFLICT_REDUCTION", "trigger": "ALWAYS_ON", "target": target{Selector: "SELF"},
			"operations": []any{map[string]any{"op": "STAT_MOD", "stat": "PATH_CONFLICT_REDUCTION", "sub_type": "ADD_FLAT", "value": e.DaoConflictReductionPct}},
		})
	}
	if e.Immortal {
		addBlock("IMMORTAL", "IMMORTAL", true)
	}
	if e.DisableHPRegen {
		addBlock("DISABLE_HP_REGEN", "DISABLE_HP_REGEN", true)
	}
	if e.DisableManaRegen {
		addBlock("DISABLE_MANA_REGEN", "DISABLE_MANA_REGEN", true)
	}
	if e.DisableResourceRegen {
		addBlock("DISABLE_RESOURCE_REGEN", "DISABLE_RESOURCE_REGEN", true)
	}
	if e.DisableSoulRegen {
		addBlock("DISABLE_SOUL_REGEN", "DISABLE_SOUL_REGEN", true)
	}

	return blocks
}

func (e *Effects) unmarshalBlocks(data []byte) error {
	var effectBlocks gameplayeffects.BlockSet
	if err := json.Unmarshal(data, &effectBlocks); err != nil {
		return err
	}
	for blockIndex, block := range effectBlocks {
		if block.Trigger != gameplayeffects.TriggerAlwaysOn || block.Target.Selector != gameplayeffects.TargetSelf {
			return fmt.Errorf("gamefx effect block %q requires ALWAYS_ON SELF targeting", block.ID)
		}
		for i := range block.Conditions {
			condition := &block.Conditions[i]
			condition.Field = strings.ToUpper(strings.TrimSpace(condition.Field))
			condition.Operator = strings.ToUpper(strings.TrimSpace(condition.Operator))
			value, err := effectcatalog.NormalizeConditionValue(condition.Field, condition.Operator, condition.Value)
			if err != nil {
				return fmt.Errorf("gamefx effect block %q: %w", block.ID, err)
			}
			condition.Value = value
		}
		effectBlocks[blockIndex] = block
		for _, operation := range block.Operations {
			if operation.Target != nil && operation.Target.Selector != gameplayeffects.TargetSelf {
				return fmt.Errorf("gamefx effect block %q has an unsupported operation target", block.ID)
			}
			switch operation.Op {
			case gameplayeffects.OpStatMod:
				if !PassiveStatModSupported(operation.Stat, operation.SubType, operation.Unit, operation.Path) {
					return fmt.Errorf("gamefx effect block %q has unsupported STAT_MOD projection %q/%q/%q/%q", block.ID, operation.Stat, operation.SubType, operation.Unit, operation.Path)
				}
			case gameplayeffects.OpSetRule:
				if operation.Enabled == nil || !gameFXRuleProjection(operation.SubType) {
					return fmt.Errorf("gamefx effect block %q has unsupported SET_RULE projection %q", block.ID, operation.SubType)
				}
			case gameplayeffects.OpHeal:
				if !strings.EqualFold(operation.SubType, "MANA") && !strings.EqualFold(operation.SubType, "LIFESTEAL") {
					return fmt.Errorf("gamefx effect block %q has unsupported HEAL subtype %q", block.ID, operation.SubType)
				}
			case gameplayeffects.OpUnique:
				if !gameFXUniqueProjection(operation.Code) {
					return fmt.Errorf("gamefx effect block %q has unsupported UNIQUE code %q", block.ID, operation.Code)
				}
				if err := effectcatalog.ValidateNativeParams(strings.ToUpper(strings.TrimSpace(operation.Code)), operation.Params); err != nil {
					return fmt.Errorf("gamefx effect block %q has invalid UNIQUE params for %q: %w", block.ID, operation.Code, err)
				}
			default:
				return fmt.Errorf("gamefx effect block %q has unsupported operation %q", block.ID, operation.Op)
			}
		}
	}
	*e = Effects{
		StatMods:            map[string]float64{},
		DaoNganBonus:        map[string]float64{},
		PathDamageBonus:     map[string]float64{},
		PathResistanceBonus: map[string]float64{},
		RaceDamageBonus:     map[string]float64{},
		RaceResistanceBonus: map[string]float64{},
	}

	type blockOp struct {
		Op      string          `json:"op"`
		Code    string          `json:"code"`
		Stat    string          `json:"stat"`
		SubType string          `json:"sub_type"`
		Enabled *bool           `json:"enabled"`
		Path    string          `json:"path"`
		Unit    string          `json:"unit"`
		Value   any             `json:"value"`
		Params  json.RawMessage `json:"params"`
	}
	type blockItem struct {
		Conditions []gameplayeffects.Condition `json:"conditions"`
		Operations []blockOp                   `json:"operations"`
	}

	var blocks []blockItem
	if err := json.Unmarshal(data, &blocks); err != nil {
		return err
	}

	asFloat := func(v any) float64 {
		switch n := v.(type) {
		case float64:
			return n
		case int:
			return float64(n)
		default:
			return 0
		}
	}
	asBool := func(v any) bool {
		if b, ok := v.(bool); ok {
			return b
		}
		return false
	}
	asMap := func(v any) map[string]float64 {
		m := make(map[string]float64)
		if rawMap, ok := v.(map[string]any); ok {
			for k, val := range rawMap {
				m[k] = asFloat(val)
			}
		}
		return m
	}

	for _, block := range effectBlocks {
		if len(block.Conditions) > 0 {
			e.ConditionalBlocks = append(e.ConditionalBlocks, block)
		}
	}
	for _, b := range blocks {
		if len(b.Conditions) > 0 {
			continue
		}
		for _, op := range b.Operations {
			if strings.EqualFold(op.Op, "SET_RULE") {
				if op.Enabled == nil {
					continue
				}
				switch strings.ToUpper(op.SubType) {
				case "IMMORTAL":
					e.Immortal = *op.Enabled
				case "IMMUNE_DREAM_STATUS":
					e.ImmuneDreamStatus = *op.Enabled
				case "DISABLE_HP_REGEN":
					e.DisableHPRegen = *op.Enabled
				case "DISABLE_MANA_REGEN":
					e.DisableManaRegen = *op.Enabled
				case "DISABLE_RESOURCE_REGEN":
					e.DisableResourceRegen = *op.Enabled
				case "DISABLE_SOUL_REGEN":
					e.DisableSoulRegen = *op.Enabled
				}
				continue
			}
			var p struct {
				Value any `json:"value"`
			}
			if len(op.Params) > 0 {
				_ = json.Unmarshal(op.Params, &p)
			}
			val := p.Value
			if val == nil && op.Value != nil {
				val = op.Value
			}

			// 1. Direct STAT_MOD handling (canonical Block v2)
			if strings.EqualFold(op.Op, "STAT_MOD") && op.Stat != "" {
				statUpper := strings.ToUpper(op.Stat)
				switch statUpper {
				case "ATTACK", "DEFENSE", "SPEED", "HP":
					e.StatMods[strings.ToLower(statUpper)] += asFloat(val)
				case "INVESTIGATION":
					e.ScoutingInvestigationBonus += asFloat(val)
				case "DISGUISE":
					e.ScoutingDisguiseBonus += asFloat(val)
				case "DAO_MARK":
					if op.Path != "" {
						e.DaoNganBonus[strings.ToLower(op.Path)] += asFloat(val)
					}
				case "PATH_DAMAGE":
					if op.Path != "" {
						e.PathDamageBonus[strings.ToLower(op.Path)] += asFloat(val)
					}
				case "PATH_RESISTANCE":
					if op.Path != "" {
						e.PathResistanceBonus[strings.ToLower(op.Path)] += asFloat(val)
					}
				case "LUCK":
					e.LuckBonus += asFloat(val)
				case "REFINE_SUCCESS":
					e.RefineBonus += asFloat(val)
				case "CULTIVATION_EFFICIENCY":
					e.CultivationEfficiencyBonus += asFloat(val)
				case "DAO_MARK_GAIN":
					e.DaoMarkGainBonus += asFloat(val)
				case "HP_REGEN":
					e.HPRegenBonus += asFloat(val)
				case "HEALING_RECEIVED":
					e.HealingReceivedBonus += asFloat(val)
				case "MAX_MANA":
					e.MaxManaBonus += asFloat(val)
				case "MANA_REGEN":
					e.ManaRegenBonus += asFloat(val)
				case "SOUL_REGEN":
					e.SoulRegenBonus += asFloat(val)
				case "SOUL_DEFENSE":
					e.SoulDefenseBonus += asFloat(val)
				case "MENTAL_RESISTANCE":
					e.MentalResistanceBonus += asFloat(val)
				case "APERTURE_STRESS":
					e.ApertureStressBonus += asFloat(val)
				case "PATH_CONFLICT_REDUCTION":
					e.DaoConflictReductionPct = CombineDaoConflictReduction(e.DaoConflictReductionPct, asFloat(val))
				case "TENACITY":
					e.Tenacity += asFloat(val)
				case "CC_RESIST":
					e.CCResist += asFloat(val)
				default:
					e.StatMods[strings.ToLower(statUpper)] += asFloat(val)
				}
				continue
			}

			// 2. Direct HEAL handling
			if strings.EqualFold(op.Op, "HEAL") {
				if strings.EqualFold(op.SubType, "MANA") {
					e.ManaRegenBonus += asFloat(val)
				} else if strings.EqualFold(op.SubType, "LIFESTEAL") {
					e.HealingReceivedBonus += asFloat(val)
				}
				continue
			}

			// 3. UNIQUE op or code-based mapping (authoring format & CSV block v2)
			code := op.Code
			if code == "" && op.Op != "" && !strings.EqualFold(op.Op, "UNIQUE") {
				code = op.Op
			}

			switch strings.ToUpper(code) {
			case "STAT_MODS":
				for k, v := range asMap(val) {
					e.StatMods[k] += v
				}
			case "REFINE_SUCCESS":
				e.RefineBonus += asFloat(val)
			case "DAO_MARK_MODIFIER":
				for k, v := range asMap(val) {
					e.DaoNganBonus[k] += v
				}
			case "PATH_DAMAGE_MODIFIER":
				for k, v := range asMap(val) {
					e.PathDamageBonus[k] += v
				}
			case "PATH_RESISTANCE_MODIFIER":
				for k, v := range asMap(val) {
					e.PathResistanceBonus[k] += v
				}
			case "RACE_DAMAGE_MODIFIER":
				for k, v := range asMap(val) {
					e.RaceDamageBonus[k] += v
				}
			case "RACE_RESISTANCE_MODIFIER":
				for k, v := range asMap(val) {
					e.RaceResistanceBonus[k] += v
				}
			case "LUCK":
				e.LuckBonus += asFloat(val)
			case "MAX_MANA":
				e.MaxManaBonus += asFloat(val)
			case "MANA_REGEN":
				e.ManaRegenBonus += asFloat(val)
			case "CULTIVATION_EFFICIENCY":
				e.CultivationEfficiencyBonus += asFloat(val)
			case "DAO_MARK_GAIN":
				e.DaoMarkGainBonus += asFloat(val)
			case "HEALING_RECEIVED":
				e.HealingReceivedBonus += asFloat(val)
			case "HP_REGEN":
				e.HPRegenBonus += asFloat(val)
			case "MENTAL_RESISTANCE":
				e.MentalResistanceBonus += asFloat(val)
			case "SOUL_DEFENSE":
				e.SoulDefenseBonus += asFloat(val)
			case "SOUL_REGEN":
				e.SoulRegenBonus += asFloat(val)
			case "TENACITY":
				e.Tenacity += asFloat(val)
			case "CC_RESIST":
				e.CCResist += asFloat(val)
			case "APERTURE_STRESS":
				e.ApertureStressBonus += asFloat(val)
			case "NON_CONFLICTING_DAO_MARKS":
				e.NonConflictingDaoMarks = asBool(val)
			case "IMMORTAL":
				e.Immortal = asBool(val)
			case "DISABLE_HP_REGEN":
				e.DisableHPRegen = asBool(val)
			case "DISABLE_MANA_REGEN":
				e.DisableManaRegen = asBool(val)
			case "DISABLE_RESOURCE_REGEN":
				e.DisableResourceRegen = asBool(val)
			case "DISABLE_SOUL_REGEN":
				e.DisableSoulRegen = asBool(val)
			}
		}
	}
	return nil
}

func gameFXRuleProjection(rule string) bool {
	switch strings.ToUpper(strings.TrimSpace(rule)) {
	case "IMMUNE_DREAM_STATUS", "IMMORTAL", "DISABLE_HP_REGEN", "DISABLE_MANA_REGEN", "DISABLE_RESOURCE_REGEN", "DISABLE_SOUL_REGEN":
		return true
	default:
		return false
	}
}

func gameFXUniqueProjection(code string) bool {
	switch strings.ToUpper(strings.TrimSpace(code)) {
	case "STAT_MODS", "REFINE_SUCCESS", "DAO_MARK_MODIFIER", "PATH_DAMAGE_MODIFIER", "PATH_RESISTANCE_MODIFIER", "RACE_DAMAGE_MODIFIER", "RACE_RESISTANCE_MODIFIER",
		"LUCK", "MAX_MANA", "MANA_REGEN", "CULTIVATION_EFFICIENCY", "DAO_MARK_GAIN", "HEALING_RECEIVED",
		"HP_REGEN", "MENTAL_RESISTANCE", "SOUL_DEFENSE", "SOUL_REGEN", "TENACITY", "CC_RESIST",
		"APERTURE_STRESS", "NON_CONFLICTING_DAO_MARKS", "IMMORTAL", "DISABLE_HP_REGEN", "DISABLE_MANA_REGEN",
		"DISABLE_RESOURCE_REGEN", "DISABLE_SOUL_REGEN":
		return true
	default:
		return false
	}
}

// ValidRaces returns the set of accepted race keys.
func ValidRaces() map[string]bool {
	defs := effectiveRaces()
	out := make(map[string]bool, len(defs))
	for key := range defs {
		out[key] = true
	}
	return out
}

// ValidGenders returns the set of accepted gender keys.
func ValidGenders() map[string]bool {
	return map[string]bool{
		"male":   true,
		"female": true,
	}
}

// ValidConstitutions returns the set of accepted constitution keys.
func ValidConstitutions() map[string]bool {
	defs := effectiveConstitutions()
	out := make(map[string]bool, len(defs))
	for key := range defs {
		out[key] = true
	}
	return out
}

// Get returns all effects from a player's character fields.
func getUnconditional(p *models.Player) Effects {
	fx := Effects{
		StatMods:            map[string]float64{},
		DaoNganBonus:        map[string]float64{},
		PathDamageBonus:     map[string]float64{},
		PathResistanceBonus: map[string]float64{},
		RaceDamageBonus:     map[string]float64{},
		RaceResistanceBonus: map[string]float64{},
	}
	if p == nil {
		return fx
	}

	if def, ok := effectiveRaces()[p.Race]; ok {
		addEffects(&fx, def.Effects)
	}

	for _, status := range p.Statuses.Active() {
		if def, ok := effectiveStatuses()[status.ID]; ok {
			eff := def.EffectsForValue(status.Value)
			addEffects(&fx, eff)
			if fx.BlockedActions == nil {
				fx.BlockedActions = map[string]bool{}
			}
			for _, action := range def.BlockedActions {
				fx.BlockedActions[action] = true
			}
		}
	}

	if def, ok := effectiveConstitutions()[p.Constitution]; ok {
		addEffects(&fx, def.Effects)
	}
	if p.BodyMods.Has(models.BodyModSovereignImmortal) {
		fx.NonConflictingDaoMarks = true
		fx.DaoConflictReductionPct = 100
	}

	// Gu passive effects (equipped ACTIVE only, best rank per GuID).
	// Generic source for tenacity / cc_resist — no per-Gu-ID branching.
	bestRank := map[string]int{}
	for _, gu := range p.GuInventory {
		if !gu.Equipped || gu.Status != "ACTIVE" {
			continue
		}
		if r, ok := bestRank[gu.GuID]; !ok || gu.Rank > r {
			bestRank[gu.GuID] = gu.Rank
		}
	}
	applied := map[string]bool{}
	for _, gu := range p.GuInventory {
		if !gu.Equipped || gu.Status != "ACTIVE" {
			continue
		}
		if gu.Rank != bestRank[gu.GuID] || applied[gu.GuID] {
			continue
		}
		applied[gu.GuID] = true
		spec, ok := models.GetGu(gu.GuID, gu.Rank)
		if !ok {
			continue
		}
		for _, block := range spec.Effects.GetBlocks() {
			if block.Trigger == gameplayeffects.TriggerAlwaysOn && len(block.Conditions) > 0 && block.Target.Selector == gameplayeffects.TargetSelf {
				fx.ConditionalBlocks = append(fx.ConditionalBlocks, block)
			}
		}
		guVal := func(spec models.GuDictionaryItem, key string) float64 {
			v := models.GuStatValue(spec, key)
			if v == 0 {
				v = models.GuAlwaysOnValue(spec, key)
			}
			return v
		}
		addEffects(&fx, Effects{
			Tenacity:                guVal(spec, "TENACITY"),
			CCResist:                guVal(spec, "CC_RESIST"),
			DaoConflictReductionPct: guVal(spec, "PATH_CONFLICT_REDUCTION"),
			LuckBonus:               guVal(spec, "LUCK"),
			RefineBonus:             guVal(spec, "REFINE_SUCCESS"),
			HPRegenBonus:            guVal(spec, "HP_REGEN"),
			ManaRegenBonus:          guVal(spec, "MANA_REGEN"),
			SoulRegenBonus:          guVal(spec, "SOUL_REGEN"),
			SoulDefenseBonus:        guVal(spec, "SOUL_DEFENSE"),
			MentalResistanceBonus:   guVal(spec, "MENTAL_RESISTANCE"),
		})
	}

	// CULTIVATION_EFFICIENCY from equipped ACTIVE Gu: one count per Gu ID, only
	// when the Gu's rank matches the player's rank. Distinct Gu IDs stack.
	seenCult := map[string]bool{}
	for _, gu := range p.GuInventory {
		if !gu.Equipped || gu.Status != "ACTIVE" || seenCult[gu.GuID] {
			continue
		}
		spec, ok := models.GetGu(gu.GuID, gu.Rank)
		if !ok || spec.Rank != p.Rank {
			continue
		}
		seenCult[gu.GuID] = true
		cultivationEfficiency := models.GuStatValue(spec, "CULTIVATION_EFFICIENCY")
		if cultivationEfficiency == 0 {
			cultivationEfficiency = models.GuAlwaysOnValue(spec, "CULTIVATION_EFFICIENCY")
		}
		fx.CultivationEfficiencyBonus += cultivationEfficiency
	}

	return fx
}

// PlayerConditionValues exposes actor-local state available to ordinary
// player projections. Event consumers should add target/turn-specific values.
func PlayerConditionValues(p *models.Player) gameplayeffects.ConditionValues {
	values := gameplayeffects.ConditionValues{}
	if p == nil {
		return values
	}
	if p.Race != "" {
		values["ACTOR_RACE"] = p.Race
	}
	if p.Rank > 0 {
		values["RANK"] = float64(p.Rank)
	}
	if maxHP := EffectiveMaxHP(p); maxHP > 0 {
		percent := p.HP / maxHP
		values["HP_PERCENT"] = percent
		values["ACTOR_HP_PERCENT"] = percent
	}
	maxMana := p.MaxMana * (1 + getUnconditional(p).MaxManaBonus)
	if maxMana > 0 {
		values["MANA_PERCENT"] = p.CurrentMana / maxMana
	}
	return values
}

// Get resolves player passives against the actor-local state available on the
// player. Consumers with event targets should use GetWithConditions instead.
func Get(p *models.Player) Effects {
	base := getUnconditional(p)
	projected, err := projectEffectsWithConditions(base, PlayerConditionValues(p))
	if err != nil {
		return base
	}
	return projected
}

// GetWithConditions resolves player passives for one consumer-owned read.
// Conditions unavailable in values fail closed for that block only.
func GetWithConditions(p *models.Player, values gameplayeffects.ConditionValues) (Effects, error) {
	return projectEffectsWithConditions(getUnconditional(p), values)
}

func projectEffectsWithConditions(fx Effects, values gameplayeffects.ConditionValues) (Effects, error) {
	blocks := fx.ConditionalBlocks
	fx.ConditionalBlocks = nil
	for _, block := range blocks {
		matched, err := gameplayeffects.ConditionsMatch(block.Conditions, values)
		if err != nil {
			continue
		}
		if !matched {
			continue
		}
		block.Conditions = nil
		data, err := json.Marshal([]gameplayeffects.Block{block})
		if err != nil {
			return Effects{}, fmt.Errorf("encode passive block %q: %w", block.ID, err)
		}
		var projected Effects
		if err := projected.unmarshalBlocks(data); err != nil {
			return Effects{}, fmt.Errorf("project passive block %q: %w", block.ID, err)
		}
		addEffects(&fx, projected)
	}
	return fx, nil
}

// CombinedResist merges mental + generic CC resist multiplicatively, capped at 0.75.
func CombinedResist(mental, cc float64) float64 {
	r := 1.0 - (1.0-mental)*(1.0-cc)
	if r > 0.75 {
		r = 0.75
	}
	if r < 0 {
		r = 0
	}
	return r
}

// CappedTenacity clamps tenacity to the 0..0.75 playable range.
func CappedTenacity(t float64) float64 {
	if t > 0.75 {
		return 0.75
	}
	if t < 0 {
		return 0
	}
	return t
}

// MaxManaBonus returns the constitution percentage bonus on max mana.
func MaxManaBonus(p *models.Player) float64 {
	if p == nil {
		return 0
	}
	return Get(p).MaxManaBonus
}

// EffectiveMaxMana returns the player's mana pool capacity including the
// constitution MaxManaBonus.
func EffectiveMaxMana(p *models.Player) float64 {
	if p == nil {
		return 0
	}
	return p.MaxMana * (1.0 + MaxManaBonus(p))
}

// PassiveHPBonus returns the total flat HP granted by equipped ACTIVE Gus
// (passive.stat_base_hp). Additive Gu passive stats are never scaled by path
// mastery or dao marks — matching the "hp" key of the handlers' stat pipeline
// (GetPassiveStats) — so EffectiveMaxHP always equals the MaxHP combat uses.
func PassiveHPBonus(p *models.Player) float64 {
	if p == nil {
		return 0
	}
	total := 0.0
	bestRank := map[string]int{}
	for _, gu := range p.GuInventory {
		if !gu.Equipped || gu.Status != "ACTIVE" {
			continue
		}
		if r, ok := bestRank[gu.GuID]; !ok || gu.Rank > r {
			bestRank[gu.GuID] = gu.Rank
		}
	}
	applied := map[string]bool{}
	for _, gu := range p.GuInventory {
		if !gu.Equipped || gu.Status != "ACTIVE" {
			continue
		}
		if gu.Rank != bestRank[gu.GuID] || applied[gu.GuID] {
			continue
		}
		applied[gu.GuID] = true
		spec, ok := models.GetGu(gu.GuID, gu.Rank)
		if !ok {
			continue
		}
		baseHP := models.GuStatValue(spec, "HP")
		if baseHP <= 0 {
			continue
		}
		total += baseHP
	}
	return total
}

// EffectiveMaxHP returns the player's max HP including passive HP bonuses
// from equipped Gus. This is the authoritative max HP for HUD, regen caps and
// combat.
func EffectiveMaxHP(p *models.Player) float64 {
	if p == nil {
		return 0
	}
	base := p.BaseHP + PassiveHPBonus(p)
	for _, st := range p.Statuses.Active() {
		if st.ID == "buff_hp" {
			base += st.Value
		}
	}
	return base
}

// RaceDisplayName returns the Vietnamese label for a race key.
func RaceDisplayName(race string) string {
	if def, ok := effectiveRaces()[race]; ok {
		return def.Name
	}
	return race
}

// GenderDisplayName returns the Vietnamese label for a gender key.
func GenderDisplayName(gender string) string {
	switch gender {
	case "male":
		return "Nam"
	case "female":
		return "Nữ"
	default:
		return gender
	}
}

// ConstitutionDisplayName returns the Vietnamese label for a constitution key.
func ConstitutionDisplayName(constitution string) string {
	if def, ok := effectiveConstitutions()[constitution]; ok {
		return def.Name
	}
	return constitution
}

// StatusDisplayName returns the Vietnamese label for a status key.
func StatusDisplayName(status string) string {
	if def, ok := effectiveStatuses()[status]; ok {
		return def.Name
	}
	return status
}

// IsAgingImmune reports whether a player's lifespan is exempt from natural time decay (aging).
// Rank 10 (Vĩnh Sinh) cultivators and immortal races (Cương Thi) never age.
// Active lifespan expenditures (Gu feeding, gacha, combat penalties, item usage) still apply normally.
func IsAgingImmune(p *models.Player) bool {
	if p == nil {
		return false
	}
	// Vĩnh Sinh (Rank 10) is eternally alive: aging never depletes lifespan.
	if models.IsVinhSinhRank(p.Rank) {
		return true
	}
	dummyP := models.Player{}
	dummyP.Race = p.Race
	return Get(&dummyP).Immortal
}

// IsDeadState reports whether the player has entered Cõi Chết. Lifespan is the
// single source of truth — the immortal race never decays lifespan, so a
// zero-lifespan immortal is not dead.
func IsDeadState(p *models.Player) bool {
	if p == nil || p.Lifespan > 0 {
		return false
	}
	return !IsAgingImmune(p)
}

// HasBlockedAction reports whether any of the player's active (non-expired)
// statuses block the given action.
func HasBlockedAction(p *models.Player, action string) bool {
	if p == nil {
		return false
	}
	if IsDeadState(p) {
		return true
	}
	return Get(p).BlockedActions[action]
}

// PathDamageMultiplier returns the percentage damage multiplier for a path
// from pathDamage (e.g. PathDamageBonus). 1.0 means no bonus.
func PathDamageMultiplier(path string, pathDamage map[string]float64) float64 {
	if pathDamage == nil {
		return 1.0
	}
	cleanPath := strings.TrimSuffix(strings.ToLower(path), " path")
	return 1.0 + pathDamage[cleanPath]
}

// PathDamageMultiplierForPaths returns the multiplier for the primary path.
// Secondary paths do not participate unless an action explicitly opts into
// multi-path modifier behavior. 1.0 means no bonus.
func PathDamageMultiplierForPaths(paths []string, pathDamage map[string]float64) float64 {
	if pathDamage == nil {
		return 1.0
	}
	path := "strength"
	if len(paths) > 0 {
		path = paths[0]
	}
	return PathDamageMultiplier(path, pathDamage)
}

// RaceModifier returns a passive modifier for an exact race key. Unknown or
// missing race keys fail closed and never receive a racial factor.
func RaceModifier(race string, modifiers map[string]float64) float64 {
	if race == "" || modifiers == nil {
		return 0
	}
	return modifiers[race]
}

func (e Effects) ApplyToEnemyCombatState(combat *models.CombatState) {
	if combat == nil {
		return
	}
	combat.EnemyPathResistance = e.PathResistanceBonus
	combat.EnemyRaceResistance = e.RaceResistanceBonus
	combat.EnemyRaceDamageBonus = e.RaceDamageBonus
	combat.EnemyMentalResistance = e.MentalResistanceBonus
	combat.EnemyTenacity = e.Tenacity
	combat.EnemyCCResist = e.CCResist
	combat.EnemyDaoBonus = e.DaoNganBonus
	combat.EnemyPathDamageBonus = e.PathDamageBonus
	combat.EnemyHealingReceived = e.HealingReceivedBonus
	combat.EnemySoulDefenseBonus = e.SoulDefenseBonus
	combat.EnemyLuckBonus = e.LuckBonus
}

// ApplyEnemyEffects evaluates character effects from defender and applies them to combat.
func ApplyEnemyEffects(combat *models.CombatState, defender *models.Player) {
	if combat == nil || defender == nil {
		return
	}
	Get(defender).ApplyToEnemyCombatState(combat)
}
