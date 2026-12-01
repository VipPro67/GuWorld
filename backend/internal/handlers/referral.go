package handlers

import (
	"database/sql"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/httperr"
	"github.com/vippro67/GuWorld/backend/internal/middleware"
	"github.com/vippro67/GuWorld/backend/internal/models"
	"github.com/vippro67/GuWorld/backend/pkg/auditlog"
)

// BindReferralRequest represents the request body to bind a referral code
type BindReferralRequest struct {
	RefCode string `json:"ref_code" binding:"required"`
}

// ClaimReferralRequest represents the body of a claim request
type ClaimReferralRequest struct {
	RefereeID string `json:"referee_id" binding:"required"`
	Milestone int    `json:"milestone" binding:"required"`
}

// ClaimReferralReward handles the manual claiming of referral milestone rewards
func ClaimReferralReward(c *gin.Context) {
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var req ClaimReferralRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	refereeUUID, err := uuid.Parse(req.RefereeID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid referee ID"})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database error", err))
		return
	}
	defer tx.Rollback()

	// 1. Check if a referral relationship exists and lock it FOR UPDATE
	var refID uuid.UUID
	var hasDeposited, isSuspicious bool
	var depositAmountStones int64
	var milestone1Rewarded, milestone2Rewarded, milestone3Rewarded, milestone4Rewarded, milestone5Rewarded bool

	err = tx.QueryRow(`
		SELECT id, has_deposited, COALESCE(is_suspicious, false), deposit_amount_stones, milestone1_rewarded, milestone2_rewarded, milestone3_rewarded, milestone4_rewarded, milestone5_rewarded
		FROM referrals
		WHERE referee_id = $1 AND referrer_id = $2
		FOR UPDATE
	`, refereeUUID, playerID).Scan(&refID, &hasDeposited, &isSuspicious, &depositAmountStones, &milestone1Rewarded, &milestone2Rewarded, &milestone3Rewarded, &milestone4Rewarded, &milestone5Rewarded)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Referral relationship not found or not your referee"})
		return
	}
	if isSuspicious {
		c.JSON(http.StatusForbidden, gin.H{"error": "Mối quan hệ giới thiệu này bị đánh dấu trùng lặp IP/thiết bị, không đủ điều kiện nhận thưởng."})
		return
	}

	// 2. Fetch referee rank and verify verification
	var refereeRank int
	err = tx.QueryRow(`SELECT rank FROM players WHERE id = $1`, refereeUUID).Scan(&refereeRank)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to fetch referee stats", err))
		return
	}

	var completedCount int
	err = tx.QueryRow(`
		SELECT COUNT(*)
		FROM player_quest_progress
		WHERE player_id = $1 AND status = 'COMPLETED' AND quest_id IN ('quest_1_awaken', 'quest_2_vital_gu')
	`, refereeUUID).Scan(&completedCount)
	if err != nil && err != sql.ErrNoRows {
		httperr.Respond(c, httperr.Internal("Failed to check referee quests", err))
		return
	}
	verified := refereeRank >= 2 || completedCount >= 2
	if !verified {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Đệ tử này chưa hoàn thành nhiệm vụ tân thủ nên chưa được xác thực."})
		return
	}

	// 3. Process the milestone
	var referrerUsername string
	var referrerStones int64
	err = tx.QueryRow(`
		SELECT username, FLOOR(primeval_stones)::BIGINT
		FROM players
		WHERE id = $1
		FOR UPDATE
	`, playerID).Scan(&referrerUsername, &referrerStones)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to fetch referrer details", err))
		return
	}

	message := ""
	var stonesAdded int
	switch req.Milestone {
	case 1:
		if milestone1Rewarded {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn đã nhận mốc này rồi."})
			return
		}
		stonesAdded = 100
		milestone1Rewarded = true
		message = "Nhận thành công 100 Nguyên Thạch (Tân Thủ)!"
	case 2:
		if milestone2Rewarded {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn đã nhận mốc này rồi."})
			return
		}
		if refereeRank < 2 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Đệ tử chưa đạt Nhị Chuyển."})
			return
		}
		stonesAdded = 200
		milestone2Rewarded = true
		message = "Nhận thành công 200 Nguyên Thạch (Nhị Chuyển)!"
	case 3:
		if milestone3Rewarded {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn đã nhận mốc này rồi."})
			return
		}
		if refereeRank < 3 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Đệ tử chưa đạt Tam Chuyển."})
			return
		}
		var randomGuID string
		err = tx.QueryRow(`SELECT id FROM gu_dictionary WHERE rank = 1 ORDER BY RANDOM() LIMIT 1`).Scan(&randomGuID)
		if err != nil {
			randomGuID = "GU_MOONLIGHT"
		}
		guSpec, _ := models.GetGuAny(randomGuID)
		newGu := models.GuInstance{
			InstanceID: uuid.New().String(),
			GuID:       randomGuID,
			Rank:       guSpec.Rank,
			Hunger:     100,
			Status:     "ACTIVE",
			Equipped:   false,
			IsVital:    false,
		}
		milestone3Rewarded = true
		message = fmt.Sprintf("Nhận thành công 1 %s (Tam Chuyển)!", guSpec.Name)
		if err := db.AddPlayerGu(tx, playerID.String(), newGu); err != nil {
			httperr.Respond(c, httperr.Internal("Failed to save Gu inventory", err))
			return
		}
	case 4:
		if milestone4Rewarded {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn đã nhận mốc này rồi."})
			return
		}
		if refereeRank < 4 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Đệ tử chưa đạt Tứ Chuyển."})
			return
		}
		stonesAdded = 500
		milestone4Rewarded = true
		message = "Nhận thành công 500 Nguyên Thạch (Tứ Chuyển)!"
	case 5:
		if milestone5Rewarded {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn đã nhận mốc này rồi."})
			return
		}
		if !hasDeposited {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Đệ tử chưa nạp tiền."})
			return
		}
		commission := int(float64(depositAmountStones) * 0.05)
		if commission <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Hoa hồng không hợp lệ (số tiền nạp quá nhỏ)."})
			return
		}
		stonesAdded = commission
		milestone5Rewarded = true
		message = fmt.Sprintf("Nhận thành công %d Nguyên Thạch tiền hoa hồng nạp (5%%)!", commission)
	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mốc nhận thưởng không hợp lệ."})
		return
	}

	// Save updates
	if stonesAdded > 0 {
		_, err = tx.Exec(`UPDATE players SET primeval_stones = primeval_stones + $1 WHERE id = $2`, stonesAdded, playerID)
		if err != nil {
			httperr.Respond(c, httperr.Internal("Failed to update resources", err))
			return
		}
	}
	_, err = tx.Exec(`
		UPDATE referrals 
		SET milestone1_rewarded = $1, milestone2_rewarded = $2, milestone3_rewarded = $3, milestone4_rewarded = $4, milestone5_rewarded = $5
		WHERE id = $6
	`, milestone1Rewarded, milestone2Rewarded, milestone3Rewarded, milestone4Rewarded, milestone5Rewarded, refID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to update milestone flags", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Failed to commit transaction", err))
		return
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID: &playerID, Action: "referral.claim", EntityType: "referral",
		RequestSummary: fmt.Sprintf("nhận thưởng sư đồ mốc %d từ %s", req.Milestone, refereeUUID.String()),
		IPAddress:      c.ClientIP(), Success: true,
	})

	c.JSON(http.StatusOK, gin.H{
		"message": message,
	})
}

// SimulateDepositRequest represents the body of simulated deposit request
type SimulateDepositRequest struct {
	Stones int64 `json:"stones" binding:"required,min=100"`
}

// SimulateDeposit simulates referee purchasing Primeval Stones
func SimulateDeposit(c *gin.Context) {
	if _, ok := requireAdmin(c); !ok {
		return
	}
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var req SimulateDepositRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database error", err))
		return
	}
	defer tx.Rollback()

	// 1. Add stones to the player making the deposit
	var currentStones int64
	err = tx.QueryRow(`
		SELECT FLOOR(primeval_stones)::BIGINT 
		FROM players 
		WHERE id = $1 
		FOR UPDATE
	`, playerID).Scan(&currentStones)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to fetch player stones", err))
		return
	}

	currentStones += req.Stones
	_, err = tx.Exec(`
		UPDATE players 
		SET primeval_stones = $1 
		WHERE id = $2
	`, currentStones, playerID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to update player stones", err))
		return
	}

	// 2. Track deposit in referrals table if they were referred
	var refID uuid.UUID
	var hasDeposited bool
	var depositAmountStones int64

	err = tx.QueryRow(`
		SELECT id, has_deposited, deposit_amount_stones 
		FROM referrals 
		WHERE referee_id = $1
	`, playerID).Scan(&refID, &hasDeposited, &depositAmountStones)

	if err == nil {
		// Update referral deposit stats
		hasDeposited = true
		depositAmountStones += req.Stones

		_, err = tx.Exec(`
			UPDATE referrals 
			SET has_deposited = $1, deposit_amount_stones = $2 
			WHERE id = $3
		`, hasDeposited, depositAmountStones, refID)
		if err != nil {
			httperr.Respond(c, httperr.Internal("Failed to record referral deposit", err))
			return
		}
	} else if err != sql.ErrNoRows {
		httperr.Respond(c, httperr.Internal("Database error checking referral status", err))
		return
	}

	// 3. (Old logic for checking milestones was removed since it's now manually claimed)

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Failed to commit deposit transaction", err))
		return
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID: &playerID, Action: "deposit.simulate", EntityType: "player",
		RequestSummary: fmt.Sprintf("nạp %d Nguyên Thạch (admin simulated)", req.Stones),
		Metadata:       map[string]interface{}{"stones": req.Stones, "new_stones": currentStones},
		IPAddress:      c.ClientIP(), Success: true,
	})
	c.JSON(http.StatusOK, gin.H{
		"message":          "Nạp Nguyên Thạch thành công (Simulated)!",
		"deposited_stones": req.Stones,
		"new_stones":       currentStones,
	})
}

// GetReferralStats returns the referral code and details of invited referees
func GetReferralStats(c *gin.Context) {
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	// Fetch player's ref code and rank
	var refCode string
	var rank int
	err := db.DB.QueryRowContext(c.Request.Context(), `
		SELECT ref_code, rank 
		FROM players 
		WHERE id = $1
	`, playerID).Scan(&refCode, &rank)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to fetch referral code", err))
		return
	}

	var hasReferrer bool
	_ = db.DB.QueryRowContext(c.Request.Context(), `SELECT EXISTS(SELECT 1 FROM referrals WHERE referee_id = $1)`, playerID).Scan(&hasReferrer)
	canBindRef := !hasReferrer && rank == 1

	// Fetch referrals stats
	rows, err := db.DB.QueryContext(c.Request.Context(), `
		SELECT p.id, p.username, p.rank, r.is_suspicious, r.has_deposited, 
		       r.milestone1_rewarded, r.milestone2_rewarded, r.milestone3_rewarded, r.milestone4_rewarded, r.milestone5_rewarded, r.created_at,
		       (
		           SELECT COUNT(*) >= 2 
		           FROM player_quest_progress pqp 
		           WHERE pqp.player_id = p.id AND pqp.status = 'COMPLETED' AND pqp.quest_id IN ('quest_1_awaken', 'quest_2_vital_gu')
		       ) as completed_quests
		FROM referrals r
		JOIN players p ON r.referee_id = p.id
		WHERE r.referrer_id = $1
		ORDER BY r.created_at DESC
	`, playerID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to fetch referrals stats", err))
		return
	}
	defer rows.Close()

	type RefereeInfo struct {
		ID                 uuid.UUID `json:"id"`
		Username           string    `json:"username"`
		Rank               int       `json:"rank"`
		IsSuspicious       bool      `json:"is_suspicious"`
		HasDeposited       bool      `json:"has_deposited"`
		Milestone1Rewarded bool      `json:"milestone1_rewarded"`
		Milestone2Rewarded bool      `json:"milestone2_rewarded"`
		Milestone3Rewarded bool      `json:"milestone3_rewarded"`
		Milestone4Rewarded bool      `json:"milestone4_rewarded"`
		Milestone5Rewarded bool      `json:"milestone5_rewarded"`
		IsVerified         bool      `json:"is_verified"`
		CreatedAt          time.Time `json:"created_at"`
	}

	referees := []RefereeInfo{}
	for rows.Next() {
		var r RefereeInfo
		var completedQuests bool
		err := rows.Scan(
			&r.ID, &r.Username, &r.Rank, &r.IsSuspicious, &r.HasDeposited,
			&r.Milestone1Rewarded, &r.Milestone2Rewarded, &r.Milestone3Rewarded, &r.Milestone4Rewarded, &r.Milestone5Rewarded, &r.CreatedAt, &completedQuests,
		)
		if err != nil {
			httperr.Respond(c, httperr.Internal("Failed to parse referee details", err))
			return
		}

		r.IsVerified = r.Rank >= 2 || completedQuests
		referees = append(referees, r)
	}

	c.JSON(http.StatusOK, gin.H{
		"ref_code":     refCode,
		"referees":     referees,
		"total_ref":    len(referees),
		"has_referrer": hasReferrer,
		"can_bind_ref": canBindRef,
	})
}

// BindReferralCode allows Rank 1 players who haven't set a referrer to bind one.
func BindReferralCode(c *gin.Context) {
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var req BindReferralRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vui lòng nhập mã giới thiệu."})
		return
	}

	trimmedRef := strings.TrimSpace(req.RefCode)
	if trimmedRef == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mã giới thiệu không được để trống."})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi kết nối cơ sở dữ liệu.", err))
		return
	}
	defer tx.Rollback()

	// 1. Check player rank (Must be Rank 1)
	var rank int
	err = tx.QueryRow(`SELECT rank FROM players WHERE id = $1`, playerID).Scan(&rank)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Không thể kiểm tra thông tin người chơi.", err))
		return
	}
	if rank > 1 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Chức năng nhập mã giới thiệu chỉ dành cho Cổ Sư Nhất Chuyển."})
		return
	}

	// 2. Check if player has already entered a referral code
	var existingCount int
	err = tx.QueryRow(`SELECT COUNT(*) FROM referrals WHERE referee_id = $1`, playerID).Scan(&existingCount)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi cơ sở dữ liệu.", err))
		return
	}
	if existingCount > 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn đã nhập mã giới thiệu trước đó rồi."})
		return
	}

	// 3. Query referrer by ref_code
	var referrerID uuid.UUID
	err = tx.QueryRow(`SELECT id FROM players WHERE ref_code = $1`, trimmedRef).Scan(&referrerID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mã giới thiệu không tồn tại."})
		return
	}

	if referrerID == playerID {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể tự nhập mã giới thiệu của bản thân."})
		return
	}

	// 4. Check suspicious IP/device
	clientIP := c.ClientIP()
	userAgent := c.Request.UserAgent()
	var ipCount int
	_ = tx.QueryRow("SELECT COUNT(*) FROM referrals WHERE referee_ip = $1 AND referee_device = $2", clientIP, userAgent).Scan(&ipCount)
	isSuspicious := ipCount > 0

	_, err = tx.Exec(`
		INSERT INTO referrals (referrer_id, referee_id, referee_ip, referee_device, is_suspicious)
		VALUES ($1, $2, $3, $4, $5)
	`, referrerID, playerID, clientIP, userAgent, isSuspicious)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi tạo liên kết giới thiệu: "+err.Error(), err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi lưu dữ liệu.", err))
		return
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID: &playerID, Action: "referral.bind", EntityType: "referral",
		RequestSummary: fmt.Sprintf("nhập mã giới thiệu %s từ người chơi %s", trimmedRef, referrerID.String()),
		IPAddress:      clientIP, Success: true,
	})

	c.JSON(http.StatusOK, gin.H{"message": "Nhập mã giới thiệu thành công!"})
}
