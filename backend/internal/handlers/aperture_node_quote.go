package handlers

import "math"

// Node repair and upgrade quotes are pure rules shared by the single-node
// endpoints (aperture_settings.go), the batch endpoint (aperture_nodes.go) and
// the bulk repair endpoint (aperture_collect.go). Keeping the arithmetic here
// means a balance change is made once and can be tested without HTTP or SQL.

const (
	nodeRepairCostDivisor = 50
	nodeUpgradeCostFactor = 1.5
	nodeUpgradeCostMin    = 5
	nodeMaxHPPerLevel     = 500
	nodeStatScaleFactor   = 1.25
)

// nodeQuoteInput is the subset of a resource node the quote functions need.
// Both models.ApertureResourceNode and the batch endpoint's local row type map
// onto it, so neither caller has to change its query shape.
type nodeQuoteInput struct {
	Level            int
	HP               int
	MaxHP            int
	Destroyed        bool
	Category         string
	ProductionAmount int64
	DefensePower     int
	HPBonus          int
}

type nodeRepairQuote struct {
	Cost int
	// Ok is false for destroyed or undamaged nodes, which cannot be repaired.
	Ok bool
}

type nodeUpgradeQuote struct {
	Cost            int
	NewLevel        int
	NewMaxHP        int
	HPGain          int
	NewProduction   int64
	NewDefensePower int
	NewHPBonus      int
}

// quoteNodeRepair returns the stone cost to restore a node to full HP.
func quoteNodeRepair(hp, maxHP int, destroyed bool) nodeRepairQuote {
	if destroyed || maxHP <= hp {
		return nodeRepairQuote{}
	}
	cost := int(math.Ceil(float64(maxHP-hp) / float64(nodeRepairCostDivisor)))
	if cost <= 0 {
		return nodeRepairQuote{}
	}
	return nodeRepairQuote{Cost: cost, Ok: true}
}

// quoteNodeUpgrade returns the stone cost and post-upgrade shape for one node.
// It reports ok=false at the level cap; callers validate the node template
// before calling it.
func quoteNodeUpgrade(n nodeQuoteInput, baseCostStones, maxLevel int) (nodeUpgradeQuote, bool) {
	if n.Level >= maxLevel {
		return nodeUpgradeQuote{}, false
	}
	cost := int(float64(baseCostStones) * float64(n.Level) * nodeUpgradeCostFactor)
	if cost < nodeUpgradeCostMin {
		cost = nodeUpgradeCostMin
	}
	newLevel := n.Level + 1
	newMaxHP := n.MaxHP + nodeMaxHPPerLevel
	quote := nodeUpgradeQuote{
		Cost:            cost,
		NewLevel:        newLevel,
		NewMaxHP:        newMaxHP,
		HPGain:          newMaxHP - n.MaxHP,
		NewProduction:   n.ProductionAmount,
		NewDefensePower: n.DefensePower,
		NewHPBonus:      n.HPBonus,
	}
	// Resource nodes gain yield from the harvest formula per level
	// (gamefx.ApertureYieldLevelStep), so production_amount is not scaled here
	// to avoid applying the level bonus twice. Defense nodes scale in place.
	if n.Category != "RESOURCE" {
		if n.DefensePower > 0 {
			quote.NewDefensePower = int(float64(n.DefensePower) * nodeStatScaleFactor)
			if quote.NewDefensePower == n.DefensePower {
				quote.NewDefensePower = n.DefensePower + 1
			}
		}
		if n.HPBonus > 0 {
			quote.NewHPBonus = int(float64(n.HPBonus) * nodeStatScaleFactor)
			if quote.NewHPBonus == n.HPBonus {
				quote.NewHPBonus = n.HPBonus + 1
			}
		}
	}
	return quote, true
}
