package handlers

import (
	"database/sql"
	"fmt"
	"math"
	"math/rand"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/gamefx"
	"github.com/vippro67/GuWorld/backend/internal/httperr"
	"github.com/vippro67/GuWorld/backend/internal/middleware"
	"github.com/vippro67/GuWorld/backend/internal/models"
	"github.com/vippro67/GuWorld/backend/internal/playerstate"
	"github.com/vippro67/GuWorld/backend/pkg/auditlog"
)

// BreakWallRequest - mortals choose amount of mana and stones to attempt breaking their aperture wall
type BreakWallRequest struct {
	ManaSpend float64 `json:"mana_spend" binding:"required"`
}

// BreakWallResponse returns updated player and result
type BreakWallResponse struct {
	Player  models.Player `json:"player"`
	Success bool          `json:"success"`
	Message string        `json:"message"`
}

// UseRelicGuRequest consumes a ranked relic gu item to instantly raise a sub-rank
type UseRelicGuRequest struct {
	RelicKey string `json:"relic_key" binding:"required"` // e.g., relic_gu_rank_1
}

// BreakWall handles mortal cultivation attempts (Rank 1-5)
func BreakWall(c *gin.Context) {
	var req BreakWallRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	authID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var msg string
	var success bool
	var cracked bool
	var chance float64

	player, err := MutatePlayer(authID, PlayerMutationOptions{
		Scope:        playerstate.GuNone,
		EventDomains: []PlayerEventDomain{PlayerDomain},
	}, func(tx *sql.Tx, player *models.Player) error {
		// Statuses that block cultivation (e.g. Kiệt Sức).
		if gamefx.HasBlockedAction(player, gamefx.ActionCultivate) {
			return NewMutationError(http.StatusForbidden, statusBlockedMessage(player, gamefx.ActionCultivate))
		}
		// Không Khiếu hóa đá: không thể trùng kích để lên rank.
		if gamefx.HasBlockedAction(player, gamefx.ActionBreakthrough) {
			return NewMutationError(http.StatusForbidden, statusBlockedMessage(player, gamefx.ActionBreakthrough))
		}

		// Only mortals (rank 1-5) can use wall breaking
		if player.Rank >= 6 {
			return NewMutationError(http.StatusBadRequest, "Only Mortal cultivators can perform wall breaking")
		}

		if req.ManaSpend <= 0 || req.ManaSpend > player.CurrentMana {
			return NewMutationError(http.StatusBadRequest, "Invalid mana spend amount")
		}

		// Deduct resources immediately
		player.CurrentMana -= req.ManaSpend
		player.LastManaUpdate = time.Now()

		// Aptitude multiplier (Giáp best, Đinh worst)
		aptMul := 0.8
		switch player.AptitudeType {
		case "Giáp":
			aptMul = 1.4
		case "Ất":
			aptMul = 1.1
		case "Bính":
			aptMul = 0.85
		case "Đinh":
			aptMul = 0.6
		}

		// Base success chance and progress calculation
		manaRatio := req.ManaSpend / math.Max(1.0, gamefx.EffectiveMaxMana(player))
		progressGain := manaRatio * (0.2 + 0.3*aptMul) / (float64(player.Rank) + float64(player.SubRank)/4.0)
		effBonus := math.Max(0.0, 1.0+gamefx.Get(player).CultivationEfficiencyBonus)
		progressGain *= effBonus

		if player.ApertureStress >= 80.0 {
			progressGain *= 0.25
		}

		player.WallProgress += progressGain
		if player.WallProgress < 0.0 {
			player.WallProgress = 0.0
		} else if player.WallProgress > 1.0 {
			player.WallProgress = 1.0
		}
		isFull := player.WallProgress >= 1.0
		stressGain := math.Min(10.0, req.ManaSpend/10.0)
		stressMult := math.Max(0.0, 1.0+gamefx.Get(player).ApertureStressBonus)
		player.ApertureStress += stressGain * stressMult
		if player.ApertureStress < 0.0 {
			player.ApertureStress = 0.0
		}
		player.LastCultivateTime = time.Now()

		if player.ApertureStress >= 100.0 {
			cracked = true
			player.ApertureStress = 50.0
			player.MaxMana = math.Max(20.0, math.Round(player.MaxMana*0.95))
			if player.CurrentMana > player.MaxMana {
				player.CurrentMana = player.MaxMana
			}
			if player.SubRank > 1 {
				player.SubRank -= 1
			} else if player.Rank > 1 {
				player.Rank -= 1
				player.SubRank = 4
			} else {
				player.SubRank = 1
			}
			player.WallProgress = 0.0
		}

		msg = "Hãy tiếp tục trùng kích không khiếu của bạn!"
		if cracked {
			msg = "Cảnh báo: Áp lực Không Khiếu vượt quá giới hạn (100%), Không khiếu bị nứt vỡ! Đạo hữu bị rớt tu vi và tổn thất vĩnh viễn 5% chân nguyên tối đa!"
		} else if isFull {
			chance = GetBreakthroughChance(player.Rank, player.AptitudeType)

			if rand.Float64() > chance {
				player.CurrentMana *= 0.8                                                 // mất 20% chân nguyên
				player.WallProgress = math.Min(1.0, math.Max(0, player.WallProgress-0.1)) // mất 10% tiến độ

				msg = fmt.Sprintf(
					"Trùng kích thất bại! Xác suất %.0f%%. Vách không khiếu bị phản chấn, mất 20%% chân nguyên.",
					chance*100,
				)
				player.HumanQi = math.Min(player.HumanQi+1, MaxHumanQi)
				_ = TrackDailyMissionProgress(tx, player.ID, player.Rank, fmt.Sprintf("cultivate:%s:%d", player.ID, time.Now().UnixNano()), "cultivate", "", 1)
				_ = TrackStoryQuestProgress(tx, player.ID, fmt.Sprintf("break_wall:%s:%d", player.ID, time.Now().UnixNano()), "break_wall", "", 1)
				success = false
				return nil
			}

			if player.Rank == 5 && player.SubRank == 4 {
				player.WallProgress = 1.0
				msg = "Bạn đã mài mòn vách không khiếu đến cực hạn Ngũ Chuyển Đỉnh Phong. Muốn tiến lên Lục Chuyển cần thực hiện Thăng Tiên, không thể dùng trùng kích thường."
			} else {
				player.SubRank += 1
				if player.SubRank > 4 {
					player.SubRank = 1
					player.Rank += 1
				}
				player.WallProgress = 0.0
				if player.Rank >= 6 {
					player.MaxMana = 999999999.0
				}
				if player.HumanQi > MaxHumanQi {
					player.HumanQi = MaxHumanQi
				}
				msg = "Chúc mừng! Bạn đã trùng kích vỡ nát được một tầng khiếu, tiến lên tu vi cao hơn!"
			}
			success = true
		}

		qiGained := AddHumanQi(player, 1.0)
		msg += fmt.Sprintf(" Nhân Khí +%.0f.", qiGained)

		_ = TrackDailyMissionProgress(tx, player.ID, player.Rank, fmt.Sprintf("cultivate:%s:%d", player.ID, time.Now().UnixNano()), "cultivate", "", 1)
		_ = TrackStoryQuestProgress(tx, player.ID, fmt.Sprintf("break_wall:%s:%d", player.ID, time.Now().UnixNano()), "break_wall", "", 1)
		return nil
	})
	if err != nil {
		HandleMutationError(c, err)
		return
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID:       &authID,
		Action:         "cultivate.breakthrough",
		EntityType:     "player",
		EntityID:       player.ID.String(),
		RequestSummary: fmt.Sprintf("Trùng kích vách không khiếu (Tiêu hao Chân Nguyên: %.0f) -> %s (Tu vi: Chuyển %d, Giai đoạn %d)", req.ManaSpend, msg, player.Rank, player.SubRank),
		Metadata: map[string]interface{}{
			"mana_spend":    req.ManaSpend,
			"wall_progress": player.WallProgress,
			"rank":          player.Rank,
			"sub_rank":      player.SubRank,
			"success":       success,
		},
		IPAddress: c.ClientIP(),
		Success:   true,
	})

	c.JSON(http.StatusOK, BreakWallResponse{Player: *player, Success: success && !cracked, Message: msg})
}

func GetBreakthroughChance(rank int, aptitude string) float64 {
	// Xác suất nền theo tư chất
	var baseChance float64

	switch aptitude {
	case "A", "Giáp":
		baseChance = 1
	case "B", "Ất":
		baseChance = 0.8
	case "C", "Bính":
		baseChance = 0.7
	case "D", "Đinh":
		baseChance = 0.6
	default:
		baseChance = 0.5
	}

	// Rank càng cao càng khó
	rankPenalty := map[int]float64{
		1: 0.0,
		2: 0.1,
		3: 0.2,
		4: 0.3,
		5: 0.4,
		6: 0.8,
	}

	chance := baseChance

	if penalty, ok := rankPenalty[rank]; ok {
		chance -= penalty
	}

	// Giới hạn
	if chance > 1 {
		chance = 1
	}

	if chance < 0.05 {
		chance = 0.05
	}

	return chance
}

// UseRelicGu consumes a relic item to instantly increase sub-rank
func UseRelicGu(c *gin.Context) {
	var req UseRelicGuRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	authID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database transaction failure", err))
		return
	}
	defer tx.Rollback()

	player, err := evaluateManaTx(tx, authID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to fetch player stats", err))
		return
	}

	if gamefx.HasBlockedAction(&player, gamefx.ActionBreakthrough) {
		c.JSON(http.StatusForbidden, gin.H{"error": statusBlockedMessage(&player, gamefx.ActionBreakthrough)})
		return
	}

	// Check ownership of relic in materials inventory
	qty, err := InventorySvc.GetQuantity(tx, player.ID.String(), req.RelicKey)
	if err != nil || qty <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "You do not possess that Relic Gu"})
		return
	}

	// Instant advancement (capped at mortal peak 5.4; Rank 6+ requires Ascension)
	if player.Rank >= 6 || (player.Rank == 5 && player.SubRank >= 4) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Đã đạt đỉnh phong Ngũ Chuyển, không thể dùng Xá Lợi Cổ đột phá tiếp!"})
		return
	}
	// Consume relic
	_, cat, _ := InventorySvc.GetQuantityInAnyCategory(tx, player.ID.String(), req.RelicKey, "materials", "consumables", "other")
	if cat == "" {
		cat = "materials"
	}
	if err := InventorySvc.RemoveItem(tx, player.ID.String(), req.RelicKey, cat, 1); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "You do not possess that Relic Gu"})
		return
	}
	// Instant advancement
	player.SubRank += 1
	if player.SubRank > 4 {
		player.SubRank = 1
		player.Rank += 1
	}
	// Reset wall progress
	player.WallProgress = 0.0

	// Increase human_qi by 30 for breakthrough
	player.HumanQi += 30.0
	if player.HumanQi > MaxHumanQi {
		player.HumanQi = MaxHumanQi
	}

	updateQuery := `
        UPDATE players SET sub_rank = $1, rank = $2, wall_progress = $3, human_qi = $4
        WHERE id = $5
    `
	_, err = tx.Exec(updateQuery, player.SubRank, player.Rank, player.WallProgress, player.HumanQi, player.ID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to apply Relic Gu", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Transaction commit failure", err))
		return
	}

	ClearPendingPlayerQueues(player.ID.String())
	PublishPlayerSnapshot(&player, PlayerEventUpdated)

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID:       &authID,
		Action:         "item.use_relic",
		EntityType:     "item",
		EntityID:       req.RelicKey,
		RequestSummary: fmt.Sprintf("Sử dụng 1x Relic Cổ (%s) để đột phá: Chuyển %d - Giai đoạn %d", req.RelicKey, player.Rank, player.SubRank),
		Metadata: map[string]interface{}{
			"relic_key": req.RelicKey,
			"new_rank":  player.Rank,
			"new_sub":   player.SubRank,
		},
		IPAddress: c.ClientIP(),
		Success:   true,
	})

	respondActionGuOnly(c, http.StatusOK, player, gin.H{"message": "Relic Gu consumed. Instant advancement!"})
}

// CompleteQuestRequest defines body to complete a main quest
type CompleteQuestRequest struct {
	QuestID string `json:"quest_id" binding:"required"`
}

// ClearStress allows paying 100 Primeval Stones to reduce ApertureStress by 50%
func ClearStress(c *gin.Context) {
	authID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database transaction failure", err))
		return
	}
	defer tx.Rollback()

	player, err := evaluateManaTx(tx, authID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to fetch player stats", err))
		return
	}

	if player.PrimevalStones < 100 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không đủ Nguyên Thạch (Cần 100 Nguyên Thạch)"})
		return
	}

	// Deduct stones and reduce stress
	player.PrimevalStones -= 100
	player.ApertureStress = math.Max(0.0, player.ApertureStress-50.0)

	qiGained := AddHumanQi(&player, 5.0)

	updateQuery := `
		UPDATE players 
		SET primeval_stones = $1, aperture_stress = $2, human_qi = $3
		WHERE id = $4
	`
	_, err = tx.Exec(updateQuery, player.PrimevalStones, player.ApertureStress, player.HumanQi, player.ID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to update player stress", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Transaction commit failure", err))
		return
	}

	respondActionOnly(c, http.StatusOK, player, gin.H{
		"message": fmt.Sprintf("Không khiếu đã được tịnh hóa thành công! Giảm 50%% áp lực. Nhân Khí +%.0f.", qiGained),
	})
}
