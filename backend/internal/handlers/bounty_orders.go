package handlers

import (
	"database/sql"
	"encoding/json"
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
	"github.com/vippro67/GuWorld/backend/internal/simulator"
	"github.com/vippro67/GuWorld/backend/pkg/auditlog"
	"github.com/vippro67/GuWorld/backend/pkg/logger"
	"github.com/vippro67/GuWorld/backend/pkg/notify"
	"github.com/vippro67/GuWorld/backend/pkg/pricing"
)

const (
	BountyTypeHuntPlayer  = "HUNT_PLAYER"
	BountyTypeScoutTarget = "SCOUT_TARGET"

	bountyUpfrontFeeRate     = 0.04
	bountyMinPrimevalReward  = 100.0
	bountyMinImmortalReward  = 1.0
	bountyMaxDurationHours   = 168
	bountyMaxActivePerTarget = 3
	bountyCooldownDuration   = 24 * time.Hour
	bountyHighSatKhiExempt   = 3
)

type CreateBountyOrderRequest struct {
	BountyType     string  `json:"bounty_type" binding:"required"`
	TargetPlayerID string  `json:"target_player_id"`
	TargetUsername string  `json:"target_username"`
	Currency       string  `json:"currency" binding:"required"`
	RewardAmount   float64 `json:"reward_amount" binding:"required,gt=0"`
	DurationHours  int     `json:"duration_hours"`
	Note           string  `json:"note"`
}

type CancelBountyOrderRequest struct {
	OrderID string `json:"order_id" binding:"required"`
}

type BountyOrderView struct {
	ID             string     `json:"id"`
	Alias          string     `json:"alias"`
	IsMine         bool       `json:"is_mine"`
	BountyType     string     `json:"bounty_type"`
	TargetPlayerID *string    `json:"target_player_id,omitempty"`
	TargetUsername string     `json:"target_username"`
	TargetRank     int        `json:"target_rank"`
	TargetSatKhi   int        `json:"target_sat_khi"`
	Currency       string     `json:"currency"`
	RewardAmount   float64    `json:"reward_amount"`
	UpfrontFee     float64    `json:"upfront_fee,omitempty"`
	Note           string     `json:"note"`
	Status         string     `json:"status"`
	FulfilledAt    *time.Time `json:"fulfilled_at,omitempty"`
	DurationHours  int        `json:"duration_hours"`
	ExpiresAt      time.Time  `json:"expires_at"`
	CreatedAt      time.Time  `json:"created_at"`
}

func bountyAliasForID(id uuid.UUID) string {
	return "Thần Niệm #" + strings.ToUpper(id.String()[:4])
}

func computeBountyEscrow(reward float64) (float64, float64, float64) {
	rewardQ := pricing.Quantize(reward)
	feeQ := pricing.Quantize(rewardQ * bountyUpfrontFeeRate)
	totalQ := pricing.Quantize(rewardQ + feeQ)
	return rewardQ, feeQ, totalQ
}

func bountyCurrencyCol(currency string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(currency)) {
	case "primeval":
		return "primeval_stones", nil
	case "immortal":
		return "immortal_stones", nil
	default:
		return "", fmt.Errorf("Loại tiền tệ không hợp lệ")
	}
}

func canCollectHuntBounty(hunterRank, targetRank, targetSatKhi int, sameSectOrParty bool) bool {
	if sameSectOrParty {
		return false
	}
	if targetSatKhi >= bountyHighSatKhiExempt {
		return true
	}
	return hunterRank <= targetRank+1
}

func extractSatKhiLevel(rawStatuses []byte) int {
	if len(rawStatuses) == 0 {
		return 0
	}
	var sl models.StatusList
	if err := json.Unmarshal(rawStatuses, &sl); err != nil {
		return 0
	}
	for _, st := range sl.Active() {
		if st.ID == "sat_khi" {
			lvl := int(st.Value)
			if lvl <= 0 {
				return 1
			}
			return lvl
		}
	}
	return 0
}

func arePlayersAlliedTx(tx *sql.Tx, playerA, playerB uuid.UUID) (bool, error) {
	if playerA == playerB {
		return true, nil
	}
	var sameParty bool
	err := tx.QueryRow(`
		SELECT EXISTS (
			SELECT 1 FROM players a
			JOIN players b ON a.party_id IS NOT NULL AND a.party_id = b.party_id
			WHERE a.id = $1 AND b.id = $2
		)
	`, playerA, playerB).Scan(&sameParty)
	if err != nil {
		return false, err
	}
	if sameParty {
		return true, nil
	}
	var sameSect bool
	err = tx.QueryRow(`
		SELECT EXISTS (
			SELECT 1 FROM sect_members sa
			JOIN sect_members sb ON sa.sect_id = sb.sect_id
			WHERE sa.player_id = $1 AND sb.player_id = $2
		)
	`, playerA, playerB).Scan(&sameSect)
	if err != nil {
		return false, err
	}
	return sameSect, nil
}

func hasBountyCooldownTx(tx *sql.Tx, hunterID, targetID uuid.UUID, bountyType string) (bool, error) {
	var onCooldown bool
	cutoff := time.Now().Add(-bountyCooldownDuration)
	err := tx.QueryRow(`
		SELECT EXISTS (
			SELECT 1 FROM bounty_orders
			WHERE status = 'COMPLETED'
			  AND bounty_type = $1
			  AND fulfilled_by = $2
			  AND target_player_id = $3
			  AND fulfilled_at > $4
		)
	`, bountyType, hunterID, targetID, cutoff).Scan(&onCooldown)
	return onCooldown, err
}

// GetBountyOrders lists active anonymous bounty orders on Bảo Hoàng Thiên and the caller's own orders.
func GetBountyOrders(c *gin.Context) {
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	bountyTypeFilter := strings.ToUpper(strings.TrimSpace(c.Query("bounty_type")))

	query := `
		SELECT b.id, b.creator_id, b.bounty_type, b.target_player_id, b.target_username,
		       COALESCE(t.rank, 1), COALESCE(t.statuses, '[]'::jsonb),
		       b.currency, b.reward_amount, b.upfront_fee, b.note, b.status,
		       b.fulfilled_at, b.duration_hours, b.expires_at, b.created_at
		FROM bounty_orders b
		LEFT JOIN players t ON t.id = b.target_player_id
		WHERE b.status = 'ACTIVE' AND b.expires_at > NOW() AND b.target_player_id IS NOT NULL
	`
	args := []interface{}{}
	if bountyTypeFilter == BountyTypeHuntPlayer || bountyTypeFilter == BountyTypeScoutTarget {
		query += ` AND b.bounty_type = $1`
		args = append(args, bountyTypeFilter)
	}
	query += ` ORDER BY b.created_at DESC LIMIT 100`

	rows, err := db.DB.Query(query, args...)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Không thể tải bảng ủy thác", err))
		return
	}
	defer rows.Close()

	activeOrders := make([]BountyOrderView, 0)
	for rows.Next() {
		var id, creatorID uuid.UUID
		var targetIDNull uuid.NullUUID
		var rawStatuses []byte
		var v BountyOrderView
		if err := rows.Scan(
			&id, &creatorID, &v.BountyType, &targetIDNull, &v.TargetUsername,
			&v.TargetRank, &rawStatuses, &v.Currency, &v.RewardAmount, &v.UpfrontFee,
			&v.Note, &v.Status, &v.FulfilledAt, &v.DurationHours, &v.ExpiresAt, &v.CreatedAt,
		); err != nil {
			continue
		}
		v.ID = id.String()
		v.Alias = bountyAliasForID(id)
		v.IsMine = creatorID == playerID
		if !v.IsMine {
			v.UpfrontFee = 0 // Do not expose internal fee breakdown for other players' orders
		}
		if targetIDNull.Valid {
			s := targetIDNull.UUID.String()
			v.TargetPlayerID = &s
		}
		v.TargetSatKhi = extractSatKhiLevel(rawStatuses)
		activeOrders = append(activeOrders, v)
	}

	myRows, err := db.DB.Query(`
		SELECT b.id, b.bounty_type, b.target_player_id, b.target_username,
		       COALESCE(t.rank, 1), COALESCE(t.statuses, '[]'::jsonb),
		       b.currency, b.reward_amount, b.upfront_fee, b.note, b.status,
		       b.fulfilled_at, b.duration_hours, b.expires_at, b.created_at
		FROM bounty_orders b
		LEFT JOIN players t ON t.id = b.target_player_id
		WHERE b.creator_id = $1
		ORDER BY b.created_at DESC
		LIMIT 50
	`, playerID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Không thể tải đơn ủy thác của bạn", err))
		return
	}
	defer myRows.Close()

	myOrders := make([]BountyOrderView, 0)
	for myRows.Next() {
		var id uuid.UUID
		var targetIDNull uuid.NullUUID
		var rawStatuses []byte
		var v BountyOrderView
		if err := myRows.Scan(
			&id, &v.BountyType, &targetIDNull, &v.TargetUsername,
			&v.TargetRank, &rawStatuses, &v.Currency, &v.RewardAmount, &v.UpfrontFee,
			&v.Note, &v.Status, &v.FulfilledAt, &v.DurationHours, &v.ExpiresAt, &v.CreatedAt,
		); err != nil {
			continue
		}
		v.ID = id.String()
		v.Alias = bountyAliasForID(id)
		v.IsMine = true
		if targetIDNull.Valid {
			s := targetIDNull.UUID.String()
			v.TargetPlayerID = &s
		}
		v.TargetSatKhi = extractSatKhiLevel(rawStatuses)
		myOrders = append(myOrders, v)
	}

	c.JSON(http.StatusOK, gin.H{
		"orders":    activeOrders,
		"my_orders": myOrders,
	})
}

// CreateBountyOrder creates an anonymous escrowed bounty order on Bảo Hoàng Thiên.
func CreateBountyOrder(c *gin.Context) {
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var req CreateBountyOrderRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Dữ liệu đơn ủy thác không hợp lệ"})
		return
	}

	bountyType := strings.ToUpper(strings.TrimSpace(req.BountyType))
	if bountyType != BountyTypeHuntPlayer && bountyType != BountyTypeScoutTarget {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Loại ủy thác chỉ hỗ trợ HUNT_PLAYER hoặc SCOUT_TARGET"})
		return
	}

	currency := strings.ToLower(strings.TrimSpace(req.Currency))
	colName, err := bountyCurrencyCol(currency)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	rewardQ, feeQ, totalLocked := computeBountyEscrow(req.RewardAmount)
	if currency == "primeval" && rewardQ < bountyMinPrimevalReward {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Tiền thưởng tối thiểu là %.0f Nguyên Thạch", bountyMinPrimevalReward)})
		return
	}
	if currency == "immortal" && rewardQ < bountyMinImmortalReward {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Tiền thưởng tối thiểu là %.0f Tiên Nguyên Thạch", bountyMinImmortalReward)})
		return
	}

	duration := req.DurationHours
	if duration <= 0 {
		duration = 72
	}
	if duration > bountyMaxDurationHours {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Thời hạn tối đa là %d giờ (7 ngày)", bountyMaxDurationHours)})
		return
	}

	note := strings.TrimSpace(req.Note)
	if len([]rune(note)) > 200 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Ghi chú không được vượt quá 200 ký tự"})
		return
	}

	targetIDStr := strings.TrimSpace(req.TargetPlayerID)
	targetName := strings.TrimSpace(req.TargetUsername)
	if targetIDStr == "" && targetName == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vui lòng chỉ định mục tiêu ủy thác"})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database error", err))
		return
	}
	defer tx.Rollback()

	var targetID uuid.UUID
	var resolvedTargetName string
	if targetIDStr != "" {
		parsedID, parseErr := uuid.Parse(targetIDStr)
		if parseErr != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "ID mục tiêu không hợp lệ"})
			return
		}
		err = tx.QueryRow(`SELECT id, username FROM players WHERE id = $1`, parsedID).Scan(&targetID, &resolvedTargetName)
	} else {
		err = tx.QueryRow(`SELECT id, username FROM players WHERE LOWER(username) = LOWER($1)`, targetName).Scan(&targetID, &resolvedTargetName)
	}
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Không tìm thấy mục tiêu trong cổ giới"})
		return
	}
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi truy vấn mục tiêu", err))
		return
	}
	if targetID == playerID {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể tự treo thưởng chính bản thân"})
		return
	}

	var activeCount int
	if err := tx.QueryRow(`
		SELECT COUNT(*) FROM bounty_orders
		WHERE target_player_id = $1 AND bounty_type = $2 AND status = 'ACTIVE' AND expires_at > NOW()
	`, targetID, bountyType).Scan(&activeCount); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi kiểm tra giới hạn đơn trên mục tiêu", err))
		return
	}
	if activeCount >= bountyMaxActivePerTarget {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Mục tiêu đã đạt tối đa %d đơn %s đang hoạt động", bountyMaxActivePerTarget, bountyType)})
		return
	}

	var balance float64
	if err := tx.QueryRow(fmt.Sprintf(`SELECT %s FROM players WHERE id = $1 FOR UPDATE`, colName), playerID).Scan(&balance); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể kiểm tra số dư", err))
		return
	}
	if balance < totalLocked {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không đủ tài nguyên (cần %.2f gồm phí niêm yết 4%%)", totalLocked)})
		return
	}

	if _, err := tx.Exec(fmt.Sprintf(`UPDATE players SET %s = %s - $1, version = version + 1 WHERE id = $2`, colName, colName), totalLocked, playerID); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể khóa tiền thưởng", err))
		return
	}

	expiresAt := time.Now().Add(time.Duration(duration) * time.Hour)
	var orderID uuid.UUID
	if err := tx.QueryRow(`
		INSERT INTO bounty_orders (
			creator_id, bounty_type, target_player_id, target_username,
			currency, reward_amount, upfront_fee, total_locked, note,
			status, duration_hours, expires_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'ACTIVE', $10, $11)
		RETURNING id
	`, playerID, bountyType, targetID, resolvedTargetName, currency, rewardQ, feeQ, totalLocked, note, duration, expiresAt).Scan(&orderID); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể tạo đơn ủy thác", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể hoàn tất tạo đơn", err))
		return
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID:       &playerID,
		Action:         "bounty.create",
		EntityType:     "bounty_order",
		EntityID:       orderID.String(),
		RequestSummary: fmt.Sprintf("Treo thưởng %s mục tiêu %s (%.2f %s)", bountyType, resolvedTargetName, rewardQ, currency),
		IPAddress:      c.ClientIP(),
		Success:        true,
	})

	c.JSON(http.StatusOK, gin.H{
		"message": "Đã đăng đơn ủy thác ẩn danh lên Bảo Hoàng Thiên!",
		"order": gin.H{
			"id":               orderID.String(),
			"alias":            bountyAliasForID(orderID),
			"bounty_type":      bountyType,
			"target_username":  resolvedTargetName,
			"currency":         currency,
			"reward_amount":    rewardQ,
			"upfront_fee":      feeQ,
			"total_locked":     totalLocked,
			"expires_at":       expiresAt,
		},
	})
}

// CancelBountyOrder cancels an active bounty order owned by the caller and refunds reward_amount (4% upfront fee is non-refundable).
func CancelBountyOrder(c *gin.Context) {
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var req CancelBountyOrderRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Thiếu order_id"})
		return
	}
	orderID, err := uuid.Parse(strings.TrimSpace(req.OrderID))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mã đơn không hợp lệ"})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database error", err))
		return
	}
	defer tx.Rollback()

	var creatorID uuid.UUID
	var currency, status string
	var rewardAmount float64
	err = tx.QueryRow(`
		SELECT creator_id, currency, reward_amount, status
		FROM bounty_orders
		WHERE id = $1
		FOR UPDATE
	`, orderID).Scan(&creatorID, &currency, &rewardAmount, &status)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Không tìm thấy đơn ủy thác"})
		return
	}
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi truy vấn đơn ủy thác", err))
		return
	}
	if creatorID != playerID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Bạn không sở hữu đơn ủy thác này"})
		return
	}
	if status != "ACTIVE" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Đơn ủy thác không còn ở trạng thái hoạt động"})
		return
	}

	colName, err := bountyCurrencyCol(currency)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Tiền tệ đơn không hợp lệ", err))
		return
	}

	if _, err := tx.Exec(fmt.Sprintf(`UPDATE players SET %s = %s + $1, version = version + 1 WHERE id = $2`, colName, colName), rewardAmount, playerID); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể hoàn tiền thưởng", err))
		return
	}
	if _, err := tx.Exec(`UPDATE bounty_orders SET status = 'CANCELLED' WHERE id = $1`, orderID); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể cập nhật trạng thái đơn", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể hoàn tất hủy đơn", err))
		return
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID:       &playerID,
		Action:         "bounty.cancel",
		EntityType:     "bounty_order",
		EntityID:       orderID.String(),
		RequestSummary: fmt.Sprintf("Hủy đơn ủy thác, hoàn %.2f %s", rewardAmount, currency),
		IPAddress:      c.ClientIP(),
		Success:        true,
	})

	c.JSON(http.StatusOK, gin.H{
		"message":       "Đã hủy đơn ủy thác và hoàn lại tiền thưởng (phí niêm yết 4% không hoàn).",
		"refund_amount": rewardAmount,
		"currency":      currency,
	})
}

// settlePlayerBountiesOnPvpKillTx auto-settles eligible HUNT_PLAYER bounties inside a live PvP kill transaction.
func settlePlayerBountiesOnPvpKillTx(tx *sql.Tx, hunterID, targetID uuid.UUID, logs *[]simulator.CombatLog) error {
	if tx == nil || hunterID == uuid.Nil || targetID == uuid.Nil || hunterID == targetID {
		return nil
	}

	allied, err := arePlayersAlliedTx(tx, hunterID, targetID)
	if err != nil || allied {
		return err
	}

	var hunterRank, targetRank int
	var targetUsername string
	var rawTargetStatuses []byte
	if err := tx.QueryRow(`SELECT rank FROM players WHERE id = $1`, hunterID).Scan(&hunterRank); err != nil {
		return err
	}
	if err := tx.QueryRow(`SELECT rank, username, statuses FROM players WHERE id = $1`, targetID).Scan(&targetRank, &targetUsername, &rawTargetStatuses); err != nil {
		return err
	}
	targetSatKhi := extractSatKhiLevel(rawTargetStatuses)
	if !canCollectHuntBounty(hunterRank, targetRank, targetSatKhi, false) {
		return nil
	}

	onCooldown, err := hasBountyCooldownTx(tx, hunterID, targetID, BountyTypeHuntPlayer)
	if err != nil || onCooldown {
		return err
	}

	rows, err := tx.Query(`
		SELECT id, creator_id, currency, reward_amount
		FROM bounty_orders
		WHERE target_player_id = $1
		  AND bounty_type = $2
		  AND status = 'ACTIVE'
		  AND expires_at > NOW()
		  AND creator_id <> $3
		FOR UPDATE SKIP LOCKED
	`, targetID, BountyTypeHuntPlayer, hunterID)
	if err != nil {
		return err
	}
	type settledRow struct {
		id        uuid.UUID
		creatorID uuid.UUID
		currency  string
		reward    float64
	}
	var pending []settledRow
	for rows.Next() {
		var r settledRow
		if scanErr := rows.Scan(&r.id, &r.creatorID, &r.currency, &r.reward); scanErr == nil {
			pending = append(pending, r)
		}
	}
	rows.Close()

	for _, b := range pending {
		colName, colErr := bountyCurrencyCol(b.currency)
		if colErr != nil {
			continue
		}
		if _, err := tx.Exec(fmt.Sprintf(`UPDATE players SET %s = %s + $1, version = version + 1 WHERE id = $2`, colName, colName), b.reward, hunterID); err != nil {
			return err
		}
		if _, err := tx.Exec(`UPDATE bounty_orders SET status = 'COMPLETED', fulfilled_by = $1, fulfilled_at = NOW() WHERE id = $2`, hunterID, b.id); err != nil {
			return err
		}
		unitLabel := "Nguyên Thạch"
		if b.currency == "immortal" {
			unitLabel = "Tiên Nguyên Thạch"
		}
		alias := bountyAliasForID(b.id)
		notify.SendBestEffort(tx, b.creatorID, "bounty_completed", "Ủy Thác Truy Sát Hoàn Thành",
			fmt.Sprintf("Đơn %s truy sát %s đã được thực thi thành công!", alias, targetUsername))
		notify.SendBestEffort(tx, hunterID, "bounty_reward", "Nhận Thưởng Bảo Hoàng Thiên",
			fmt.Sprintf("Hạ gục mục tiêu %s, bạn nhận được %.0f %s từ đơn %s.", targetUsername, b.reward, unitLabel, alias))
		if logs != nil {
			*logs = append(*logs, simulator.CombatLog{
				Turn:   0,
				Action: "BOUNTY_CLAIM",
				Detail: fmt.Sprintf("Hoàn tất ủy thác %s, nhận thưởng %.0f %s!", alias, b.reward, unitLabel),
			})
		}
	}
	return nil
}

// settleScoutBountiesOnDivination auto-settles active SCOUT_TARGET bounties when a full divination succeeds.
func settleScoutBountiesOnDivination(viewerID, targetID uuid.UUID, report *models.DivinationReport) error {
	if viewerID == uuid.Nil || targetID == uuid.Nil || viewerID == targetID || report == nil {
		return nil
	}
	tx, err := db.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	allied, err := arePlayersAlliedTx(tx, viewerID, targetID)
	if err != nil || allied {
		return err
	}
	onCooldown, err := hasBountyCooldownTx(tx, viewerID, targetID, BountyTypeScoutTarget)
	if err != nil || onCooldown {
		return err
	}

	rows, err := tx.Query(`
		SELECT id, creator_id, currency, reward_amount
		FROM bounty_orders
		WHERE target_player_id = $1
		  AND bounty_type = $2
		  AND status = 'ACTIVE'
		  AND expires_at > NOW()
		  AND creator_id <> $3
		FOR UPDATE SKIP LOCKED
	`, targetID, BountyTypeScoutTarget, viewerID)
	if err != nil {
		return err
	}
	type settledRow struct {
		id        uuid.UUID
		creatorID uuid.UUID
		currency  string
		reward    float64
	}
	var pending []settledRow
	for rows.Next() {
		var r settledRow
		if scanErr := rows.Scan(&r.id, &r.creatorID, &r.currency, &r.reward); scanErr == nil {
			pending = append(pending, r)
		}
	}
	rows.Close()

	if len(pending) == 0 {
		return nil
	}

	coordText := "Chưa rõ"
	if report.Coordinates != nil {
		coordText = fmt.Sprintf("(%d, %d)", report.Coordinates.X, report.Coordinates.Y)
	}

	var deferredNotifs []notify.Notification
	for _, b := range pending {
		colName, colErr := bountyCurrencyCol(b.currency)
		if colErr != nil {
			continue
		}
		if _, err := tx.Exec(fmt.Sprintf(`UPDATE players SET %s = %s + $1, version = version + 1 WHERE id = $2`, colName, colName), b.reward, viewerID); err != nil {
			return err
		}
		if _, err := tx.Exec(`UPDATE bounty_orders SET status = 'COMPLETED', fulfilled_by = $1, fulfilled_at = NOW() WHERE id = $2`, viewerID, b.id); err != nil {
			return err
		}
		unitLabel := "Nguyên Thạch"
		if b.currency == "immortal" {
			unitLabel = "Tiên Nguyên Thạch"
		}
		alias := bountyAliasForID(b.id)
		if n, nErr := notify.SendDeferred(tx, b.creatorID, "bounty_scout_report", "Kết Quả Trinh Sát Bảo Hoàng Thiên",
			fmt.Sprintf("Đơn %s (%s): Vùng %s tọa độ %s · Rank %d · Phái %s.", alias, report.Username, report.Region, coordText, report.ApproxRank, report.DominantPath)); nErr == nil {
			deferredNotifs = append(deferredNotifs, n)
		}
		if n, nErr := notify.SendDeferred(tx, viewerID, "bounty_reward", "Nhận Thưởng Trinh Sát",
			fmt.Sprintf("Hoàn tất trinh sát %s, nhận %.0f %s từ đơn %s.", report.Username, b.reward, unitLabel, alias)); nErr == nil {
			deferredNotifs = append(deferredNotifs, n)
		}
	}

	if err := tx.Commit(); err != nil {
		return err
	}
	for _, n := range deferredNotifs {
		notify.Publish(n)
	}
	return nil
}

// settleExpiredBountyOrders refunds reward_amount for expired or orphaned bounty orders.
func settleExpiredBountyOrders() error {
	var hasExpired bool
	if err := db.DB.QueryRow(`
		SELECT EXISTS (
			SELECT 1 FROM bounty_orders
			WHERE status = 'ACTIVE' AND (expires_at <= NOW() OR target_player_id IS NULL)
		)
	`).Scan(&hasExpired); err != nil {
		return err
	}
	if !hasExpired {
		return nil
	}

	rows, err := db.DB.Query(`
		SELECT id FROM bounty_orders
		WHERE status = 'ACTIVE' AND (expires_at <= NOW() OR target_player_id IS NULL)
		LIMIT 50
	`)
	if err != nil {
		return err
	}
	var ids []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err == nil {
			ids = append(ids, id)
		}
	}
	rows.Close()

	for _, id := range ids {
		tx, err := db.DB.Begin()
		if err != nil {
			continue
		}
		var creatorID uuid.UUID
		var targetIDNull uuid.NullUUID
		var currency, targetUsername string
		var rewardAmount float64
		err = tx.QueryRow(`
			SELECT creator_id, target_player_id, target_username, currency, reward_amount
			FROM bounty_orders
			WHERE id = $1 AND status = 'ACTIVE' AND (expires_at <= NOW() OR target_player_id IS NULL)
			FOR UPDATE SKIP LOCKED
		`, id).Scan(&creatorID, &targetIDNull, &targetUsername, &currency, &rewardAmount)
		if err != nil {
			tx.Rollback()
			continue
		}

		colName, colErr := bountyCurrencyCol(currency)
		if colErr != nil {
			tx.Rollback()
			continue
		}

		newStatus := "EXPIRED"
		reasonText := "đã hết hạn"
		if !targetIDNull.Valid {
			newStatus = "CANCELLED"
			reasonText = "mục tiêu không còn tồn tại"
		}

		if _, err := tx.Exec(fmt.Sprintf(`UPDATE players SET %s = %s + $1, version = version + 1 WHERE id = $2`, colName, colName), rewardAmount, creatorID); err != nil {
			tx.Rollback()
			logger.S.Errorf("Failed to refund expired bounty %s: %v", id, err)
			continue
		}
		if _, err := tx.Exec(`UPDATE bounty_orders SET status = $1 WHERE id = $2`, newStatus, id); err != nil {
			tx.Rollback()
			continue
		}
		notif, nErr := notify.SendDeferred(tx, creatorID, "bounty_expired", "Hoàn Tiền Đơn Ủy Thác",
			fmt.Sprintf("Đơn %s (%s) %s; đã hoàn lại %.0f tiền thưởng.", bountyAliasForID(id), targetUsername, reasonText, rewardAmount))
		if err := tx.Commit(); err != nil {
			logger.S.Errorf("Failed to commit expired bounty %s: %v", id, err)
			continue
		}
		if nErr == nil {
			notify.Publish(notif)
		}
	}
	return nil
}
