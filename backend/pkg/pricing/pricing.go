// Package pricing provides unified price calculation for Gu, Items, and Recipes.
// All sell/donate/vault prices are derived from a single base_price stored in DB.
//
// Price flow:
//
//	base_price (DB or rank-based fallback)
//	  × SellBackRatio  → sell price at Caravan shop
//	  × DonateRatio    → contribution points when donating to sect
//	  × 1.00           → cost in contribution points to buy from sect vault
//	                     (never below any merchant's buy-back price, so
//	                     donate → buy → resell can never profit)
package pricing

import "math"

// MaxAmount is the maximum finite currency amount supported without precision loss.
const MaxAmount = 1e15

// Quantize rounds currency to its smallest supported unit (0.001).
func Quantize(value float64) float64 {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return 0
	}
	return math.Round(value*1000) / 1000
}

// IsValidAmount checks that a value is finite, within safe precision bounds, and aligned to 0.001.
func IsValidAmount(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0) && math.Abs(value) <= MaxAmount && math.Abs(value-Quantize(value)) < 1e-9
}

// ---- Ratios ----------------------------------------------------------------

const (
	// SellBackRatio: fraction of base_price returned when selling to Caravan Shop.
	SellBackRatio = 0.10

	// DonateRatio: fraction of base_price awarded as contribution points on donation.
	DonateRatio = 0.50

	// RecipeDonateDivisor: donating a recipe awards RecipeCostByGuRank / this,
	// so buying the recipe back from the vault always costs more than the
	// donation paid out.
	RecipeDonateDivisor = 1.50

	// RecipeRankDivisor: recipe vault cost = GuBasePrice(targetRank) / RecipeRankDivisor
	RecipeRankDivisor = 10

	// RecipeCompletionFloor: minimum fraction of base price a recipe keeps when
	// sold to the system (Caravan / roaming merchant), regardless of completion
	// rate. A 0%-complete recipe still fetches this much; 100% fetches full.
	RecipeCompletionFloor = 0.10
)

// ---- Currency tiers --------------------------------------------------------

// StoneTierByRank returns the currency tier used to price an entity (item, Gu,
// recipe) of the given rank:
//
//	rank < 6 → "primeval" (Nguyên Thạch)
//	rank >= 6 → "immortal" (Tiên Nguyên Thạch)
func StoneTierByRank(rank int) string {
	if rank >= 6 {
		return "immortal"
	}
	return "primeval"
}

// ---- Base price tables -----------------------------------------------------

// guRankBasePrice maps Gu rank (1-9) to base price.
// Ranks 1-5 are in Primeval Stones (Nguyên Thạch); ranks 6-9 are Tiên Cổ and
// are in Immortal Stones (Tiên Nguyên Thạch) - see StoneTierByRank.
// Index 0 unused; index i = rank i.
var guRankBasePrice = [10]float64{
	0,        // unused
	250,      // Rank 1 - Nhat Chuyen (250 NT)
	1000,     // Rank 2 - Nhi Chuyen (1.000 NT, 4.0x)
	4000,     // Rank 3 - Tam Chuyen (4.000 NT, 4.0x)
	22000,    // Rank 4 - Tu Chuyen (22.000 NT, 5.5x)
	250000,   // Rank 5 - Ngu Chuyen (250.000 NT, 11.4x)
	3500,     // Rank 6 - Luc Chuyen (3.500 TNT, Immortal Stones)
	35000,    // Rank 7 - That Chuyen (35.000 TNT, 10.0x)
	550000,   // Rank 8 - Bat Chuyen (550.000 TNT, 15.7x)
	14000000, // Rank 9 - Cuu Chuyen (14.000.000 TNT, 25.5x)
}

// itemRankBasePrice maps Item rank (1-9) to base price.
// Ranks 1-5 are in Primeval Stones (Nguyên Thạch); ranks 6-9 are in Immortal
// Stones (Tiên Nguyên Thạch) - see StoneTierByRank.
var itemRankBasePrice = [10]float64{
	0,     // unused
	2,     // Rank 1 (2 NT)
	8,     // Rank 2 (8 NT, 4.0x)
	35,    // Rank 3 (35 NT, 4.4x)
	200,   // Rank 4 (200 NT, 5.7x)
	2000,  // Rank 5 (2.000 NT, 10.0x)
	5,     // Rank 6 (5 TNT, Hạ phẩm Tiên tài)
	50,    // Rank 7 (50 TNT, 10.0x)
	750,   // Rank 8 (750 TNT, 15.0x)
	15000, // Rank 9 (15.000 TNT, 20.0x)
}

// ---- Base price helpers ----------------------------------------------------

// GuBasePriceByRank returns the default base price for a Gu of the given rank.
func GuBasePriceByRank(rank int) float64 {
	if rank < 1 || rank > 9 {
		return guRankBasePrice[1]
	}
	return guRankBasePrice[rank]
}

// GuBasePrice resolves the effective base price for a Gu.
// If dbBasePrice is positive it is used as-is (manual override from CSV/DB).
// Otherwise falls back to the rank table.
func GuBasePrice(dbBasePrice float64, rank int) float64 {
	if dbBasePrice > 0 {
		return dbBasePrice
	}
	return GuBasePriceByRank(rank)
}

// ItemBasePriceByRank returns the default base price for an Item of the given rank.
func ItemBasePriceByRank(rank int) float64 {
	if rank < 1 || rank > 9 {
		return itemRankBasePrice[1]
	}
	return itemRankBasePrice[rank]
}

// ItemBasePrice resolves the effective base price for an Item.
func ItemBasePrice(dbBasePrice float64, rank int) float64 {
	if dbBasePrice > 0 {
		return dbBasePrice
	}
	return ItemBasePriceByRank(rank)
}

// ---- Derived prices --------------------------------------------------------

// SellPrice returns Primeval Stones refunded when selling to the Caravan Shop.
// = SellBackRatio * basePrice, minimum 1.
func SellPrice(basePrice float64) float64 {
	p := Quantize(basePrice * SellBackRatio)
	if p < 0.001 {
		return 0.001
	}
	return p
}

// DonatePoints returns contribution points earned when donating to a sect.
// = DonateRatio * basePrice, minimum 1.
func DonatePoints(basePrice float64) int64 {
	p := int64(float64(basePrice) * DonateRatio)
	if p < 1 {
		return 1
	}
	return p
}

// VaultCost returns contribution points needed to buy from the sect vault.
// = base_price exactly (1 contribution point per base-price unit), minimum 1.
// That is at or above what any merchant pays back for the same entity (village
// 0.10×, roaming up to 1.00× of base), so donating stones for points and buying
// items from the vault can never be turned into a profit loop.
func VaultCost(basePrice float64) int64 {
	p := int64(math.Round(basePrice))
	if p < 1 {
		return 1
	}
	return p
}

// RecipeCostByGuRank returns contribution points cost for a recipe in the sect
// vault, scaled by the rank of the target Gu.
func RecipeCostByGuRank(targetGuRank int) int64 {
	p := int64(GuBasePriceByRank(targetGuRank)) / RecipeRankDivisor
	if p < 20 {
		return 20 // minimum floor
	}
	return p
}

// RecipeDonatePoints returns contribution points awarded when donating a recipe
// to a sect. It mirrors the material formula: donate value = vault cost /
// RecipeDonateDivisor, ensuring buying from the vault is always more expensive
// than donating (no contribution-point farming loop).
func RecipeDonatePoints(targetGuRank int) int64 {
	p := int64(float64(RecipeCostByGuRank(targetGuRank)) / RecipeDonateDivisor)
	if p < 1 {
		return 1
	}
	return p
}

// RecipeBasePrice returns the effective base price of a recipe.
// We set it equal to GuBasePrice(targetRank) so it scales properly when selling.
func RecipeBasePrice(targetGuRank int) float64 {
	return GuBasePriceByRank(targetGuRank)
}

// RecipeCompletionFactor maps a recipe completion rate (0-100) to the fraction
// of its base price it is worth. Linear from RecipeCompletionFloor at 0% up to
// 1.0 at 100%. Values outside 0-100 are clamped.
func RecipeCompletionFactor(completionRate float64) float64 {
	if completionRate < 0 {
		completionRate = 0
	}
	if completionRate > 100 {
		completionRate = 100
	}
	frac := completionRate / 100
	if frac < RecipeCompletionFloor {
		return RecipeCompletionFloor
	}
	return frac
}

// RecipeSellPrice returns Primeval Stones refunded when selling a Recipe to the
// Caravan Shop, scaled by the recipe's completion rate.
func RecipeSellPrice(targetGuRank int, completionRate float64) float64 {
	return SellPrice(RecipeBasePrice(targetGuRank) * RecipeCompletionFactor(completionRate))
}
