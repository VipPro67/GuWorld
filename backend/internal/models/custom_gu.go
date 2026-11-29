package models

import (
	"strings"
	"sync"
)

// CustomGuPrefix identifies player-authored Custom Gu IDs stored in custom_gu_definitions.
const CustomGuPrefix = "CGU_"

// CustomRecipePrefix identifies player-authored Custom Refining Recipe IDs.
const CustomRecipePrefix = "crecipe_"

// IsCustomGuID reports whether id is a player-authored Custom Gu ID.
func IsCustomGuID(id string) bool {
	return strings.HasPrefix(strings.ToUpper(strings.TrimSpace(id)), CustomGuPrefix)
}

// IsCustomRecipeID reports whether id is a player-authored Custom Recipe ID.
func IsCustomRecipeID(id string) bool {
	return strings.HasPrefix(strings.ToLower(strings.TrimSpace(id)), CustomRecipePrefix)
}

// CustomGuSummary is the API/UI representation of a player-authored Custom Gu definition.
type CustomGuSummary struct {
	ID              string    `json:"id"`
	Rank            int       `json:"rank"`
	Name            string    `json:"name"`
	Description     string    `json:"description"`
	CreatorPlayerID string    `json:"creator_player_id"`
	CreatorName     string    `json:"creator_name"`
	Path            []string  `json:"path"`
	GuType          string    `json:"gu_type"`
	BaseManaCost    float64   `json:"base_mana_cost"`
	Cooldown        int       `json:"cooldown"`
	Effects         GuEffects `json:"effects"`
	TargetType      string    `json:"target_type"`
	PrimaryRole     string    `json:"primary_role"`
	CombatRoles     []string  `json:"combat_roles"`
	PowerBudget     float64   `json:"power_budget"`
	PowerLoad       float64   `json:"power_load"`
	CreatedAt       string    `json:"created_at,omitempty"`
}

// CustomRecipeSummary is the API/UI representation of a custom_refining_recipes row.
type CustomRecipeSummary struct {
	ID                        string         `json:"id"`
	CreatorPlayerID           string         `json:"creator_player_id"`
	TargetGuID                string         `json:"target_gu_id"`
	TargetRank                int            `json:"target_rank"`
	RequiredGus               []string       `json:"required_gus"`
	RequiredMaterials         map[string]int `json:"required_materials"`
	SuccessRate               float64        `json:"success_rate"`
	PrimevalStonesCost        float64        `json:"primeval_stones_cost"`
	ImmortalEssenceStonesCost float64        `json:"immortal_essence_stones_cost"`
}

var (
	customGuMu     sync.RWMutex
	customGuCache  = make(map[string]map[int]GuDictionaryItem)
	customGuLoader func(id string, rank int) (GuDictionaryItem, bool)
)

// RegisterCustomGuLoader sets the DB/cache fallback used when resolving CGU_* definitions.
func RegisterCustomGuLoader(fn func(id string, rank int) (GuDictionaryItem, bool)) {
	customGuMu.Lock()
	defer customGuMu.Unlock()
	customGuLoader = fn
}

// CacheCustomGu stores a Custom Gu definition in the thread-safe custom cache.
func CacheCustomGu(item GuDictionaryItem) {
	if item.ID == "" {
		return
	}
	_ = item.Effects.compile()
	customGuMu.Lock()
	defer customGuMu.Unlock()
	if customGuCache[item.ID] == nil {
		customGuCache[item.ID] = make(map[int]GuDictionaryItem)
	}
	customGuCache[item.ID][item.Rank] = item
}

func lookupCustomGu(id string, rank int) (GuDictionaryItem, bool) {
	if !IsCustomGuID(id) {
		return GuDictionaryItem{}, false
	}
	customGuMu.RLock()
	if ranks, ok := customGuCache[id]; ok {
		if rank > 0 {
			if item, found := ranks[rank]; found {
				customGuMu.RUnlock()
				return item, true
			}
		} else {
			for _, item := range ranks {
				customGuMu.RUnlock()
				return item, true
			}
		}
	}
	loader := customGuLoader
	customGuMu.RUnlock()

	if loader != nil {
		if item, ok := loader(id, rank); ok {
			CacheCustomGu(item)
			return item, true
		}
	}
	return GuDictionaryItem{}, false
}
