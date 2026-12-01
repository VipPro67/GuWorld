package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lib/pq"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/gamefx"
	"github.com/vippro67/GuWorld/backend/internal/httperr"
	"github.com/vippro67/GuWorld/backend/internal/middleware"
	"github.com/vippro67/GuWorld/backend/internal/models"
	"github.com/vippro67/GuWorld/backend/internal/services"
	"github.com/vippro67/GuWorld/backend/pkg/auditlog"
	"github.com/vippro67/GuWorld/backend/pkg/notify"
	"github.com/vippro67/GuWorld/backend/pkg/pricing"
)

type CreateTradeOfferRequest struct {
	Offered        models.TradeOfferData `json:"offered" binding:"required"`
	Requested      models.TradeOfferData `json:"requested" binding:"required"`
	DurationHours  int                   `json:"duration_hours" binding:"required"`
	TargetUsername string                `json:"target_username"`
}

type AcceptTradeOfferRequest struct {
	OfferID string `json:"offer_id" binding:"required"`
}

type CancelTradeOfferRequest struct {
	OfferID string `json:"offer_id" binding:"required"`
}

type OfferedGuInfo struct {
	InstanceID string `json:"instance_id"`
	GuID       string `json:"gu_id"`
	GuName     string `json:"gu_name"`
	Rank       int    `json:"rank"`
}

type TradeOfferResponse struct {
	ID               string                `json:"id"`
	CreatorID        string                `json:"creator_id"`
	CreatorUsername  string                `json:"creator_username"`
	TargetID         *string               `json:"target_id,omitempty"`
	TargetUsername   *string               `json:"target_username,omitempty"`
	Offered          models.TradeOfferData `json:"offered"`
	OfferedGuDetails []OfferedGuInfo       `json:"offered_gu_details,omitempty"`
	Requested        models.TradeOfferData `json:"requested"`
	Status           string                `json:"status"`
	DurationHours    int                   `json:"duration_hours"`
	EndTime          time.Time             `json:"end_time"`
	CreatedAt        time.Time             `json:"created_at"`
}

func isTradeOfferEmpty(data models.TradeOfferData) bool {
	if data.PrimevalStones > 0 || data.ImmortalStones > 0 {
		return false
	}
	if len(data.Gus) > 0 {
		return false
	}
	for _, qty := range data.Materials {
		if qty > 0 {
			return false
		}
	}
	for _, rate := range data.Recipes {
		if rate > 0 {
			return false
		}
	}
	return true
}

func validateTradeOfferData(data models.TradeOfferData) error {
	if data.PrimevalStones < 0 || data.ImmortalStones < 0 ||
		!pricing.IsValidAmount(data.PrimevalStones) || !pricing.IsValidAmount(data.ImmortalStones) {
		return fmt.Errorf("số lượng đá trao đổi không hợp lệ")
	}
	if hasDuplicateGuInstanceIDs(data.Gus) {
		return fmt.Errorf("danh sách Cổ trùng không được chứa ID trùng lặp hoặc rỗng")
	}
	for _, quantity := range data.Materials {
		if quantity < 0 {
			return fmt.Errorf("số lượng nguyên liệu trao đổi không hợp lệ")
		}
	}
	for _, completionRate := range data.Recipes {
		if completionRate < 0 || completionRate > 100 {
			return fmt.Errorf("độ hoàn thiện Bí phương phải từ 0 đến 100")
		}
	}
	return nil
}

func matchRequestedTradeGus(requestedIDs []string, inventory models.GuInventory) ([]string, string, bool) {
	instancesByID := make(map[string][]string, len(inventory)*2)
	for _, gu := range inventory {
		if gu.Status == "DEAD" || gu.Equipped || gu.IsVital {
			continue
		}
		instancesByID[gu.GuID] = append(instancesByID[gu.GuID], gu.InstanceID)
		if gu.InstanceID != gu.GuID {
			instancesByID[gu.InstanceID] = append(instancesByID[gu.InstanceID], gu.InstanceID)
		}
	}

	matched := make([]string, 0, len(requestedIDs))
	used := make(map[string]struct{}, len(requestedIDs))
	for _, requestedID := range requestedIDs {
		found := false
		for _, instanceID := range instancesByID[requestedID] {
			if _, alreadyUsed := used[instanceID]; alreadyUsed {
				continue
			}
			used[instanceID] = struct{}{}
			matched = append(matched, instanceID)
			found = true
			break
		}
		if !found {
			return nil, requestedID, false
		}
	}
	return matched, "", true
}

func materialBatchEntries(materials map[string]int64) []services.ItemBatchEntry {
	materialIDs := make([]string, 0, len(materials))
	for materialID, quantity := range materials {
		if quantity > 0 {
			materialIDs = append(materialIDs, materialID)
		}
	}
	sort.Strings(materialIDs)

	entries := make([]services.ItemBatchEntry, 0, len(materialIDs))
	for _, materialID := range materialIDs {
		entries = append(entries, services.ItemBatchEntry{
			ItemID:   materialID,
			Category: "materials",
			Quantity: materials[materialID],
		})
	}
	return entries
}

// System BHTH UUID sentinel for locking offered Gu items
var BHTHSystemUUID = uuid.MustParse("00000000-0000-0000-0000-000000000000")

// CreateTradeOffer posts a new 1-sided async trade offer on BHTH
func CreateTradeOffer(c *gin.Context) {
	var req CreateTradeOfferRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.DurationHours < 1 || req.DurationHours > 168 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Thời hạn đơn trao đổi từ 1 đến 168 giờ"})
		return
	}
	if err := validateTradeOfferData(req.Offered); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vật phẩm đưa ra không hợp lệ: " + err.Error()})
		return
	}
	if err := validateTradeOfferData(req.Requested); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vật phẩm yêu cầu không hợp lệ: " + err.Error()})
		return
	}
	if isTradeOfferEmpty(req.Offered) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn phải đưa ra ít nhất một vật phẩm, Cổ trùng, bí phương hoặc tiền tệ để trao đổi"})
		return
	}
	if isTradeOfferEmpty(req.Requested) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn phải yêu cầu ít nhất một vật phẩm, Cổ trùng, bí phương hoặc tiền tệ muốn nhận"})
		return
	}

	authID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database error", err))
		return
	}
	defer tx.Rollback()

	creator, err := evaluateManaTx(tx, authID)
	if err != nil || gamefx.IsDeadState(&creator) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Đạo hữu không thể tạo đơn trao đổi!"})
		return
	}
	if !HasBaoHoangAccess(creator.GuInventory) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn cần sở hữu Thông Thiên Cổ và Thần Niệm Cổ để kết nối Bảo Hoàng Thiên!"})
		return
	}

	var activeCount int
	_ = tx.QueryRow(`SELECT COUNT(*) FROM trade_offers WHERE creator_id = $1 AND status = 'ACTIVE' AND end_time > NOW()`, creator.ID).Scan(&activeCount)
	if activeCount >= 10 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn chỉ có thể tạo tối đa 10 đơn trao đổi đang hoạt động cùng lúc trên Bảo Hoàng Thiên"})
		return
	}

	targetPlayerID := creator.ID // default: public offer (sentinel: targetPlayerID == creator.ID)
	if req.TargetUsername != "" {
		var tID uuid.UUID
		err := tx.QueryRow(`SELECT id FROM players WHERE LOWER(username) = LOWER($1)`, strings.TrimSpace(req.TargetUsername)).Scan(&tID)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không tìm thấy đạo hữu %s để chỉ định trao đổi", req.TargetUsername)})
			return
		}
		if tID == creator.ID {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể chỉ định chính bản thân làm đối tác trao đổi"})
			return
		}
		targetPlayerID = tID
	}

	// Validate & Lock Offered Items
	offered := req.Offered
	if offered.PrimevalStones > 0 {
		if creator.PrimevalStones < offered.PrimevalStones {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không đủ Nguyên Thạch đưa trao đổi (Cần %.3f, hiện có %.3f)", offered.PrimevalStones, creator.PrimevalStones)})
			return
		}
		_, err = tx.Exec(`UPDATE players SET primeval_stones = primeval_stones - $1 WHERE id = $2`, pricing.Quantize(offered.PrimevalStones), creator.ID)
		if err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi trừ Nguyên Thạch", err))
			return
		}
	}
	if offered.ImmortalStones > 0 {
		if creator.Rank < 6 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Cổ sư dưới Lục Chuyển không thể dùng Tiên Nguyên Thạch"})
			return
		}
		if creator.ImmortalStones < offered.ImmortalStones {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không đủ Tiên Nguyên Thạch (Cần %.3f, hiện có %.3f)", offered.ImmortalStones, creator.ImmortalStones)})
			return
		}
		_, err = tx.Exec(`UPDATE players SET immortal_stones = immortal_stones - $1 WHERE id = $2`, pricing.Quantize(offered.ImmortalStones), creator.ID)
		if err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi trừ Tiên Nguyên Thạch", err))
			return
		}
	}

	creatorMats := getPlayerMaterialsMap(tx, creator.ID)
	for matID, qty := range offered.Materials {
		if qty <= 0 {
			continue
		}
		if creatorMats[matID] < qty {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không đủ nguyên liệu %s (Cần %d, hiện có %d)", matID, qty, creatorMats[matID])})
			return
		}
	}
	if len(offered.Materials) > 0 {
		if err := InventorySvc.BulkRemoveItems(tx, creator.ID.String(), "materials", offered.Materials); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi trừ nguyên liệu trao đổi", err))
			return
		}
	}

	if len(offered.Gus) > 0 {
		type tradeGuState struct {
			ownerID                   uuid.UUID
			isVital, equipped, locked bool
			state                     string
		}
		guStates := make(map[string]tradeGuState, len(offered.Gus))
		rows, err := tx.Query(`
			SELECT id, player_id, is_vital, equipped, is_locked, state
			FROM player_gu
			WHERE id = ANY($1)
			ORDER BY id
			FOR UPDATE
		`, pq.Array(offered.Gus))
		if err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi kiểm tra Cổ trùng trao đổi", err))
			return
		}
		for rows.Next() {
			var id string
			var state tradeGuState
			if err := rows.Scan(&id, &state.ownerID, &state.isVital, &state.equipped, &state.locked, &state.state); err != nil {
				rows.Close()
				httperr.Respond(c, httperr.Internal("Lỗi kiểm tra Cổ trùng trao đổi", err))
				return
			}
			guStates[id] = state
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			httperr.Respond(c, httperr.Internal("Lỗi kiểm tra Cổ trùng trao đổi", err))
			return
		}
		if err := rows.Close(); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi kiểm tra Cổ trùng trao đổi", err))
			return
		}

		for _, guInstID := range offered.Gus {
			state, found := guStates[guInstID]
			if !found || state.ownerID != creator.ID {
				c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn không sở hữu Cổ trùng đưa trao đổi"})
				return
			}
			if state.isVital {
				c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể dùng Bổn Mạng Cổ làm vật trao đổi!"})
				return
			}
			if state.equipped {
				c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể giao dịch Cổ trùng đang trang bị!"})
				return
			}
			if state.locked {
				c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể giao dịch Cổ trùng đang bị khóa!"})
				return
			}
			if state.state == "DEAD" {
				c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể giao dịch Cổ trùng đã tử vong!"})
				return
			}
			reserved, reservationErr := guHasActiveProductReservation(tx, guInstID)
			if reservationErr != nil {
				httperr.Respond(c, httperr.Internal("Không thể kiểm tra Cổ đang được công trình giữ chỗ", reservationErr))
				return
			}
			if reserved {
				c.JSON(http.StatusConflict, gin.H{"error": "Cổ đang được Sát Chiêu hoặc Tiên Cổ Ốc active giữ chỗ; hãy tháo công trình trước"})
				return
			}
		}

		// All requested rows are locked in a stable order and validated before a
		// single update transfers ownership to the BHTH system account.
		_, err = tx.Exec(`UPDATE player_gu SET player_id = $1, equipped = false WHERE id = ANY($2)`, BHTHSystemUUID, pq.Array(offered.Gus))
		if err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi khóa Cổ trùng trao đổi", err))
			return
		}
	}

	if len(offered.Recipes) > 0 {
		recipeIDs := make([]string, 0, len(offered.Recipes))
		for recipeID := range offered.Recipes {
			recipeIDs = append(recipeIDs, recipeID)
		}
		sort.Strings(recipeIDs)

		rows, err := tx.Query(`
			SELECT recipe_id, completion_rate
			FROM player_recipe_progress
			WHERE player_id = $1 AND recipe_id = ANY($2)
			ORDER BY recipe_id
			FOR UPDATE
		`, creator.ID.String(), pq.Array(recipeIDs))
		if err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi kiểm tra Bí phương trao đổi", err))
			return
		}
		recipeRates := make(map[string]float64, len(recipeIDs))
		for rows.Next() {
			var recipeID string
			var completionRate float64
			if err := rows.Scan(&recipeID, &completionRate); err != nil {
				rows.Close()
				httperr.Respond(c, httperr.Internal("Lỗi kiểm tra Bí phương trao đổi", err))
				return
			}
			recipeRates[recipeID] = completionRate
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			httperr.Respond(c, httperr.Internal("Lỗi kiểm tra Bí phương trao đổi", err))
			return
		}
		if err := rows.Close(); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi kiểm tra Bí phương trao đổi", err))
			return
		}

		for _, recipeID := range recipeIDs {
			completionRate, exists := recipeRates[recipeID]
			if !exists {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Bạn chưa khai mở Bí phương %s để đem trao đổi", recipeID)})
				return
			}
			offered.Recipes[recipeID] = completionRate
		}

		if err := RecipeSvc.DeleteBatch(tx, creator.ID.String(), recipeIDs); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi khóa Bí phương trao đổi", err))
			return
		}
	}

	offeredJSON, _ := json.Marshal(offered)
	requestedJSON, _ := json.Marshal(req.Requested)
	endTime := time.Now().Add(time.Duration(req.DurationHours) * time.Hour)

	var offerID uuid.UUID
	err = tx.QueryRow(`
		INSERT INTO trade_offers (creator_id, player_id, offered_data, requested_data, status, duration_hours, end_time)
		VALUES ($1, $2, $3, $4, 'ACTIVE', $5, $6)
		RETURNING id`,
		creator.ID, targetPlayerID, offeredJSON, requestedJSON, req.DurationHours, endTime,
	).Scan(&offerID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi tạo đơn trao đổi", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Commit error", err))
		return
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID: &creator.ID, Action: "marketplace.create_trade_offer",
		EntityType: "trade_offer", EntityID: offerID.String(),
		RequestSummary: "Đăng đơn trao đổi tự động mới",
		IPAddress:      c.ClientIP(), Success: true,
	})

	updatedCreator := creator
	if tx2, err2 := db.DB.Begin(); err2 == nil {
		updatedCreator, _ = evaluateManaTx(tx2, creator.ID)
		_ = tx2.Commit()
	}

	c.JSON(http.StatusOK, gin.H{
		"message":  "Đăng đơn trao đổi tự động thành công!",
		"offer_id": offerID.String(),
		"player":   updatedCreator,
	})
}

// GetTradeOffers lists active trade offers
func GetTradeOffers(c *gin.Context) {
	authID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("DB error", err))
		return
	}
	player, err := evaluateManaTx(tx, authID)
	_ = tx.Commit()
	if err != nil || !HasBaoHoangAccess(player.GuInventory) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn cần sở hữu Thông Thiên Cổ và Thần Niệm Cổ để kết nối Bảo Hoàng Thiên!"})
		return
	}

	rows, err := db.DB.Query(`
		SELECT t.id, t.creator_id, p.username, t.player_id, COALESCE(tp.username, ''),
		       t.offered_data, t.requested_data, t.status, t.duration_hours, t.end_time, t.created_at
		FROM trade_offers t
		JOIN players p ON p.id = t.creator_id
		LEFT JOIN players tp ON tp.id = t.player_id AND t.player_id != t.creator_id
		WHERE t.status = 'ACTIVE' AND t.end_time > NOW()
		  AND (t.player_id = t.creator_id OR t.player_id = $1 OR t.creator_id = $1)
		ORDER BY t.created_at DESC LIMIT 100`, authID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Query error", err))
		return
	}
	defer rows.Close()

	var allGuInstIDs []string
	res := []TradeOfferResponse{}
	for rows.Next() {
		var o TradeOfferResponse
		var pID uuid.UUID
		var targetUName string
		var offJSON, reqJSON []byte
		if err := rows.Scan(&o.ID, &o.CreatorID, &o.CreatorUsername, &pID, &targetUName, &offJSON, &reqJSON, &o.Status, &o.DurationHours, &o.EndTime, &o.CreatedAt); err == nil {
			_ = json.Unmarshal(offJSON, &o.Offered)
			_ = json.Unmarshal(reqJSON, &o.Requested)
			if pID != uuid.Nil && o.CreatorID != pID.String() {
				pIDStr := pID.String()
				o.TargetID = &pIDStr
				if targetUName != "" {
					o.TargetUsername = &targetUName
				}
			}
			allGuInstIDs = append(allGuInstIDs, o.Offered.Gus...)
			res = append(res, o)
		}
	}

	if len(allGuInstIDs) > 0 {
		guRows, err := db.DB.Query(`SELECT id, gu_id, gu_rank FROM player_gu WHERE id = ANY($1::text[])`, pq.Array(allGuInstIDs))
		if err == nil {
			defer guRows.Close()
			guInfoMap := make(map[string]OfferedGuInfo)
			for guRows.Next() {
				var info OfferedGuInfo
				if err := guRows.Scan(&info.InstanceID, &info.GuID, &info.Rank); err == nil {
					info.GuName = getGuName(info.GuID, info.Rank)
					guInfoMap[info.InstanceID] = info
				}
			}
			for i := range res {
				for _, instID := range res[i].Offered.Gus {
					if info, found := guInfoMap[instID]; found {
						res[i].OfferedGuDetails = append(res[i].OfferedGuDetails, info)
					}
				}
			}
		}
	}

	c.JSON(http.StatusOK, res)
}

// AcceptTradeOffer accepts an active trade offer with 100% exact match
func AcceptTradeOffer(c *gin.Context) {
	var req AcceptTradeOfferRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	offerUUID, err := uuid.Parse(req.OfferID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "OfferID không hợp lệ"})
		return
	}

	authID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database error", err))
		return
	}
	defer tx.Rollback()
	_, _ = tx.Exec("SELECT set_config('lock_timeout', '3000', true), set_config('statement_timeout', '8000', true)")

	var creatorID uuid.UUID
	var playerID uuid.UUID
	var offJSON, reqJSON []byte
	var status string
	var endTime time.Time

	err = tx.QueryRow(`
		SELECT creator_id, player_id, offered_data, requested_data, status, end_time
		FROM trade_offers WHERE id = $1 FOR UPDATE`, offerUUID,
	).Scan(&creatorID, &playerID, &offJSON, &reqJSON, &status, &endTime)

	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Đơn trao đổi không tồn tại"})
		return
	}
	if status != "ACTIVE" || time.Now().After(endTime) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Đơn trao đổi không còn khả dụng hoặc đã hết hạn"})
		return
	}
	if creatorID == authID {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể tự chấp nhận đơn trao đổi của mình"})
		return
	}
	// Check if this is a targeted trade offer for someone else
	if playerID != uuid.Nil && playerID != creatorID && playerID != authID {
		c.JSON(http.StatusForbidden, gin.H{"error": "Đơn trao đổi này được chỉ định riêng cho đạo hữu khác"})
		return
	}

	// Lock players in deterministic UUID order to prevent deadlocks with concurrent trades
	var acceptor, creator models.Player
	var creatorErr error
	if authID.String() < creatorID.String() {
		acceptor, err = evaluateManaTx(tx, authID)
		if err != nil || gamefx.IsDeadState(&acceptor) {
			c.JSON(http.StatusForbidden, gin.H{"error": "Đạo hữu không thể chấp nhận trao đổi!"})
			return
		}
		creator, creatorErr = evaluateManaTx(tx, creatorID)
	} else {
		creator, creatorErr = evaluateManaTx(tx, creatorID)
		acceptor, err = evaluateManaTx(tx, authID)
		if err != nil || gamefx.IsDeadState(&acceptor) {
			c.JSON(http.StatusForbidden, gin.H{"error": "Đạo hữu không thể chấp nhận trao đổi!"})
			return
		}
	}

	if !HasBaoHoangAccess(acceptor.GuInventory) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Bạn cần sở hữu Cổ trùng Thông Thiên Cổ và Thần Niệm Cổ để giao dịch Bảo Hoàng Thiên!"})
		return
	}

	// Verify creator dual-gu access
	if creatorErr != nil {
		httperr.Respond(c, httperr.Internal("Không thể xử lý giao dịch với người tạo đơn: "+creatorErr.Error(), creatorErr))
		return
	}
	if !HasBaoHoangAccess(creator.GuInventory) {
		// Restore creator items and cancel offer
		var offered models.TradeOfferData
		_ = json.Unmarshal(offJSON, &offered)
		_ = restoreTradeOfferItems(tx, creatorID, offered)
		_, _ = tx.Exec(`UPDATE trade_offers SET status = 'CANCELLED' WHERE id = $1`, offerUUID)
		_ = tx.Commit()
		c.JSON(http.StatusBadRequest, gin.H{"error": "Người tạo đơn không còn đủ điều kiện kết nối Bảo Hoàng Thiên. Đơn trao đổi đã bị hủy và trả lại vật phẩm."})
		return
	}

	var offered, requested models.TradeOfferData
	_ = json.Unmarshal(offJSON, &offered)
	_ = json.Unmarshal(reqJSON, &requested)
	if offered.Materials == nil {
		offered.Materials = map[string]int64{}
	}
	if offered.Recipes == nil {
		offered.Recipes = map[string]float64{}
	}
	if requested.Materials == nil {
		requested.Materials = map[string]int64{}
	}
	if requested.Recipes == nil {
		requested.Recipes = map[string]float64{}
	}

	// Validate Exact Match of Acceptor assets against requested
	if requested.PrimevalStones > 0 {
		if acceptor.PrimevalStones < requested.PrimevalStones {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Bạn không đủ Nguyên Thạch yêu cầu (Cần %.3f, hiện có %.3f)", requested.PrimevalStones, acceptor.PrimevalStones)})
			return
		}
	}
	if requested.ImmortalStones > 0 {
		if acceptor.Rank < 6 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Cổ sư dưới Lục Chuyển không thể giao dịch Tiên Nguyên Thạch"})
			return
		}
		if acceptor.ImmortalStones < requested.ImmortalStones {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Bạn không đủ Tiên Nguyên Thạch yêu cầu (Cần %.3f, hiện có %.3f)", requested.ImmortalStones, acceptor.ImmortalStones)})
			return
		}
	}
	acceptorMats := getPlayerMaterialsMap(tx, acceptor.ID)
	for matID, qty := range requested.Materials {
		if qty <= 0 {
			continue
		}
		if acceptorMats[matID] < qty {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Bạn không đủ nguyên liệu %s (Cần %d, hiện có %d)", matID, qty, acceptorMats[matID])})
			return
		}
	}
	// Match by Gu ID or instance ID while preserving inventory order.
	matchedAcceptorGus, missingGuID, matchedAll := matchRequestedTradeGus(requested.Gus, acceptor.GuInventory)
	if !matchedAll {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Bạn không có Cổ trùng yêu cầu: %s", missingGuID)})
		return
	}
	for _, guInstID := range matchedAcceptorGus {
		var ownerID uuid.UUID
		var isVital, equipped, isLocked bool
		var state string
		if err := tx.QueryRow(`SELECT player_id, is_vital, equipped, is_locked, state FROM player_gu WHERE id = $1 FOR UPDATE`, guInstID).
			Scan(&ownerID, &isVital, &equipped, &isLocked, &state); err != nil || ownerID != acceptor.ID {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Cổ trùng yêu cầu không còn thuộc sở hữu của bạn"})
			return
		}
		if isVital || equipped || isLocked || state == "DEAD" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Cổ trùng yêu cầu đang trang bị, bị khóa, là Bổn Mệnh Cổ hoặc đã chết"})
			return
		}
		reserved, reservationErr := guHasActiveProductReservation(tx, guInstID)
		if reservationErr != nil {
			httperr.Respond(c, httperr.Internal("Không thể kiểm tra Cổ đang được công trình giữ chỗ", reservationErr))
			return
		}
		if reserved {
			c.JSON(http.StatusConflict, gin.H{"error": "Cổ đang được Sát Chiêu hoặc Tiên Cổ Ốc active giữ chỗ; hãy tháo công trình trước"})
			return
		}
	}
	for reqRecID := range requested.Recipes {
		recProgress, err := RecipeSvc.Get(tx, acceptor.ID.String(), reqRecID)
		if err != nil || recProgress == nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Bạn không có Bí phương yêu cầu: %s", reqRecID)})
			return
		}
	}

	// 1. Deduct requested from Acceptor & give to Creator
	if requested.PrimevalStones > 0 {
		amt := pricing.Quantize(requested.PrimevalStones)
		if _, err := tx.Exec(`UPDATE players SET primeval_stones = primeval_stones - $1 WHERE id = $2 AND primeval_stones >= $1`, amt, acceptor.ID); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi trừ Nguyên Thạch", err))
			return
		}
		if _, err := tx.Exec(`UPDATE players SET primeval_stones = primeval_stones + $1 WHERE id = $2`, amt, creator.ID); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi cộng Nguyên Thạch", err))
			return
		}
	}
	if requested.ImmortalStones > 0 {
		amt := pricing.Quantize(requested.ImmortalStones)
		if _, err := tx.Exec(`UPDATE players SET immortal_stones = immortal_stones - $1 WHERE id = $2 AND immortal_stones >= $1`, amt, acceptor.ID); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi trừ Tiên Nguyên Thạch", err))
			return
		}
		if _, err := tx.Exec(`UPDATE players SET immortal_stones = immortal_stones + $1 WHERE id = $2`, amt, creator.ID); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi cộng Tiên Nguyên Thạch", err))
			return
		}
	}
	if len(requested.Materials) > 0 {
		if err := InventorySvc.BulkRemoveItems(tx, acceptor.ID.String(), "materials", requested.Materials); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Không đủ nguyên liệu yêu cầu để trao đổi"})
			return
		}
		if err := InventorySvc.AddItemsBatch(tx, creator.ID.String(), materialBatchEntries(requested.Materials)); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi chuyển nguyên liệu cho người tạo đơn", err))
			return
		}
	}
	for _, guInstID := range matchedAcceptorGus {
		var guID string
		var rank int
		if err := tx.QueryRow(`SELECT gu_id, gu_rank FROM player_gu WHERE id = $1`, guInstID).Scan(&guID, &rank); err == nil && rank >= 6 {
			_ = db.LogGuHistory(tx, guInstID, guID, rank, "bhth_trade_offer", &acceptor.ID, &creator.ID,
				fmt.Sprintf("Trao đổi Bảo Hoàng Thiên từ %s sang %s", acceptor.Username, creator.Username), nil)
		}
		result, err := tx.Exec(`UPDATE player_gu SET player_id = $1, equipped = false WHERE id = $2 AND player_id = $3`, creator.ID, guInstID, acceptor.ID)
		if err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi chuyển giao Cổ trùng yêu cầu", err))
			return
		}
		if affected, err := result.RowsAffected(); err != nil || affected != 1 {
			c.JSON(http.StatusConflict, gin.H{"error": "Cổ trùng yêu cầu đã thay đổi, vui lòng thử lại"})
			return
		}
	}
	for reqRecID := range requested.Recipes {
		recProgress, _ := RecipeSvc.Get(tx, acceptor.ID.String(), reqRecID)
		rate := 0.0
		if recProgress != nil {
			rate = recProgress.CompletionRate
		}
		if err := transferRecipe(tx, acceptor.ID.String(), creator.ID.String(), reqRecID, rate); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi chuyển giao Bí phương yêu cầu", err))
			return
		}
	}

	// 2. Deliver offered from BHTH lock to Acceptor
	if offered.PrimevalStones > 0 {
		amt := pricing.Quantize(offered.PrimevalStones)
		if _, err := tx.Exec(`UPDATE players SET primeval_stones = primeval_stones + $1 WHERE id = $2`, amt, acceptor.ID); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi cộng Nguyên Thạch", err))
			return
		}
	}
	if offered.ImmortalStones > 0 {
		amt := pricing.Quantize(offered.ImmortalStones)
		if _, err := tx.Exec(`UPDATE players SET immortal_stones = immortal_stones + $1 WHERE id = $2`, amt, acceptor.ID); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi cộng Tiên Nguyên Thạch", err))
			return
		}
	}
	if len(offered.Materials) > 0 {
		if err := InventorySvc.AddItemsBatch(tx, acceptor.ID.String(), materialBatchEntries(offered.Materials)); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi chuyển nguyên liệu cho người nhận", err))
			return
		}
	}
	if len(offered.Gus) > 0 {
		rows, err := tx.Query(`
			UPDATE player_gu SET player_id = $1, equipped = false
			WHERE id = ANY($2)
			RETURNING id, gu_id, gu_rank
		`, acceptor.ID, pq.Array(offered.Gus))
		if err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi chuyển giao Cổ trùng đã trao đổi", err))
			return
		}
		type immortalGuHistory struct {
			instanceID string
			guID       string
			rank       int
		}
		var history []immortalGuHistory
		for rows.Next() {
			var instanceID, guID string
			var rank int
			if err := rows.Scan(&instanceID, &guID, &rank); err != nil {
				rows.Close()
				httperr.Respond(c, httperr.Internal("Lỗi đọc Cổ trùng đã chuyển giao", err))
				return
			}
			if rank >= 6 {
				history = append(history, immortalGuHistory{instanceID: instanceID, guID: guID, rank: rank})
			}
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			httperr.Respond(c, httperr.Internal("Lỗi đọc Cổ trùng đã chuyển giao", err))
			return
		}
		if err := rows.Close(); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi đọc Cổ trùng đã chuyển giao", err))
			return
		}
		for _, gu := range history {
			_ = db.LogGuHistory(tx, gu.instanceID, gu.guID, gu.rank, "bhth_trade_offer", &creator.ID, &acceptor.ID,
				fmt.Sprintf("Trao đổi Bảo Hoàng Thiên từ %s sang %s", creator.Username, acceptor.Username), nil)
		}
	}
	for offRecID, offRate := range offered.Recipes {
		finalRate := offRate
		if existing, err := RecipeSvc.Get(tx, acceptor.ID.String(), offRecID); err == nil && existing != nil {
			if existing.CompletionRate > finalRate {
				finalRate = existing.CompletionRate
			}
		}
		if finalRate > 100.0 {
			finalRate = 100.0
		}
		if err := RecipeSvc.Upsert(tx, &services.RecipeProgress{
			PlayerID:       acceptor.ID.String(),
			RecipeID:       offRecID,
			CompletionRate: finalRate,
			IsUnlocked:     true,
		}); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi chuyển giao Bí phương", err))
			return
		}
	}

	// Mark completed and record acceptor as player_id
	_, err = tx.Exec(`UPDATE trade_offers SET status = 'COMPLETED', player_id = $1 WHERE id = $2`, acceptor.ID, offerUUID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi cập nhật trạng thái đơn trao đổi", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Commit error", err))
		return
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID: &acceptor.ID, Action: "marketplace.accept_trade_offer",
		EntityType: "trade_offer", EntityID: offerUUID.String(),
		RequestSummary: fmt.Sprintf("Chấp nhận đơn trao đổi của %s", creatorID.String()),
		IPAddress:      c.ClientIP(), Success: true,
	})

	// Notify the trade offer creator that their offer was accepted
	notify.SendBestEffort(db.DB, creatorID, "trade_offer_accepted", "Đơn Trao Đổi Đã Khớp",
		fmt.Sprintf("Đạo hữu %s đã chấp nhận đơn trao đổi auto của bạn. Giao dịch hoàn tất!", acceptor.Username), c.Request.Context())

	updatedAcceptor := acceptor
	if tx2, err2 := db.DB.Begin(); err2 == nil {
		updatedAcceptor, _ = evaluateManaTx(tx2, acceptor.ID)
		_ = tx2.Commit()
	}

	c.JSON(http.StatusOK, gin.H{
		"message": "Trao đổi tự động thành công!",
		"player":  updatedAcceptor,
	})
}

// CancelTradeOffer cancels an active trade offer and restores locked offered assets to creator
func CancelTradeOffer(c *gin.Context) {
	var req CancelTradeOfferRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	offerUUID, err := uuid.Parse(req.OfferID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "OfferID không hợp lệ"})
		return
	}

	authID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database error", err))
		return
	}
	defer tx.Rollback()
	_, _ = tx.Exec("SELECT set_config('lock_timeout', '3000', true), set_config('statement_timeout', '8000', true)")

	var creatorID uuid.UUID
	var offJSON []byte
	var status string

	err = tx.QueryRow(`
		SELECT creator_id, offered_data, status
		FROM trade_offers WHERE id = $1 FOR UPDATE`, offerUUID,
	).Scan(&creatorID, &offJSON, &status)

	if err != nil || creatorID != authID {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Đơn trao đổi không tồn tại hoặc bạn không có quyền hủy"})
		return
	}
	if status != "ACTIVE" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Đơn trao đổi không còn hoạt động"})
		return
	}

	creator, err := evaluateManaTx(tx, authID)
	if err != nil || gamefx.IsDeadState(&creator) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Đạo hữu không thể hủy đơn trao đổi!"})
		return
	}

	var offered models.TradeOfferData
	_ = json.Unmarshal(offJSON, &offered)

	if err := restoreTradeOfferItems(tx, creator.ID, offered); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi hoàn trả vật phẩm", err))
		return
	}

	_, err = tx.Exec(`UPDATE trade_offers SET status = 'CANCELLED' WHERE id = $1`, offerUUID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi cập nhật đơn trao đổi", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Commit error", err))
		return
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID: &creator.ID, Action: "marketplace.cancel_trade_offer",
		EntityType: "trade_offer", EntityID: offerUUID.String(),
		RequestSummary: "Hủy đơn trao đổi tự động",
		IPAddress:      c.ClientIP(), Success: true,
	})

	tx2, _ := db.DB.Begin()
	updatedCreator, _ := evaluateManaTx(tx2, creator.ID)
	_ = tx2.Commit()

	c.JSON(http.StatusOK, gin.H{
		"message": "Hủy đơn trao đổi thành công! Đã hoàn lại toàn bộ vật phẩm khóa.",
		"player":  updatedCreator,
	})
}

// restoreTradeOfferItems restores locked offer items back to creator
func restoreTradeOfferItems(tx *sql.Tx, creatorID uuid.UUID, offered models.TradeOfferData) error {
	if offered.PrimevalStones > 0 {
		if _, err := tx.Exec(`UPDATE players SET primeval_stones = primeval_stones + $1 WHERE id = $2`, pricing.Quantize(offered.PrimevalStones), creatorID); err != nil {
			return err
		}
	}
	if offered.ImmortalStones > 0 {
		if _, err := tx.Exec(`UPDATE players SET immortal_stones = immortal_stones + $1 WHERE id = $2`, pricing.Quantize(offered.ImmortalStones), creatorID); err != nil {
			return err
		}
	}
	for matID, qty := range offered.Materials {
		if qty <= 0 {
			continue
		}
		if err := addMaterialTx(tx, creatorID, matID, qty); err != nil {
			return err
		}
	}
	for _, guInstID := range offered.Gus {
		if _, err := tx.Exec(`UPDATE player_gu SET player_id = $1 WHERE id = $2`, creatorID, guInstID); err != nil {
			return err
		}
	}
	for recID, recRate := range offered.Recipes {
		_ = RecipeSvc.Upsert(tx, &services.RecipeProgress{
			PlayerID:       creatorID.String(),
			RecipeID:       recID,
			CompletionRate: recRate,
			IsUnlocked:     true,
		})
	}
	return nil
}
