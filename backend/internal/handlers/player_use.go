package handlers

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/gamefx"
	"github.com/vippro67/GuWorld/backend/internal/httperr"
	"github.com/vippro67/GuWorld/backend/internal/middleware"
	"github.com/vippro67/GuWorld/backend/internal/models"
	"github.com/vippro67/GuWorld/backend/pkg/auditlog"
)

// HasInventorySpace checks if the player has enough space in their bag
func HasInventorySpace(player *models.Player, incomingCount int) bool {

	return true
	// stats := CalculatePlayerStats(player)
	// maxSlots := int(stats["storage"])
	// if player.Rank >= 6 {
	// 	maxSlots = 99999999
	// }

	// currentSize := len(player.GuInventory)
	// invItems, _ := InventorySvc.ListByPlayer(player.ID.String())
	// seen := map[string]bool{}
	// for _, inv := range invItems {
	// 	if !seen[inv.ItemID] {
	// 		seen[inv.ItemID] = true
	// 		currentSize++
	// 	}
	// }
	//return (currentSize + incomingCount) <= maxSlots
}

// UseItemRequest defines the request body for using an item
type UseItemRequest struct {
	ItemID string `json:"item_id" binding:"required"`
}

// UseItem consumes a material to restore HP or mana
func UseItem(c *gin.Context) {
	var req UseItemRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	authID, exists := middleware.GetPlayerID(c)
	if !exists {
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
		httperr.Respond(c, httperr.Internal("Failed to load player Aperture", err))
		return
	}

	item, ok := models.ItemRegistry[req.ItemID]
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vật phẩm không tồn tại trong ItemRegistry"})
		return
	}
	if err := checkRegionAction(player.CurrentRegion, "item_use"); err != nil {
		c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
		return
	}
	if err := checkRegionItem(player.CurrentRegion, req.ItemID); err != nil {
		c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
		return
	}

	if item.Type != "Consumable" && item.Type != "SoulResource" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Vật phẩm này không thể sử dụng trực tiếp"})
		return
	}

	if gamefx.IsDeadState(&player) {
		hasLifespanBoost := item.HasEffect("lifespan_boost")
		hasRaceChange := item.HasEffect("change_race")
		hasSpatialExit := item.HasEffect("exit_spatial_realm")
		if !hasLifespanBoost && !hasRaceChange && !hasSpatialExit {
			c.JSON(http.StatusForbidden, gin.H{"error": "Đạo hữu đã rơi vào cõi chết (hết thọ nguyên). Chỉ có thể sử dụng Thọ Nguyên Cổ để hồi sinh!"})
			return
		}
	}

	// Determine which category the item is in (single query)
	qty, itemCategory, err := InventorySvc.GetQuantityInAnyCategory(tx, player.ID.String(), req.ItemID, "consumables", "materials")
	if err != nil || qty <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không có vật phẩm này trong túi đồ"})
		return
	}

	messages, err := ExecuteItemConsumption(c.Request.Context(), tx, &player, item)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Deduct item from the correct category
	if err := InventorySvc.RemoveItem(tx, player.ID.String(), req.ItemID, itemCategory, 1); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể xóa vật phẩm khỏi túi đồ"})
		return
	}

	// No Gu inventory changes — skip SavePlayerGus
	_, err = tx.Exec(`
		UPDATE players 
		SET current_mana = $1, max_mana = $2, hp = $3, base_hp = $4,
		    primeval_stones = $5, lifespan = $6, human_qi = $7,
		    race = $8, constitution = $9, soul_hp = $10, max_soul = $11
		WHERE id = $12`,
		player.CurrentMana, player.MaxMana, player.HP, player.BaseHP,
		player.PrimevalStones, player.Lifespan, player.HumanQi,
		player.Race, player.Constitution, player.SoulHP, player.MaxSoul,
		player.ID,
	)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to update player state: "+err.Error(), err))
		return
	}

	if player.Rank >= 6 {
		_, err = tx.Exec(`
			UPDATE immortal_apertures 
			SET dao_marks = $1 
			WHERE player_id = $2`,
			player.DaoMarks, player.ID,
		)
		if err != nil {
			httperr.Respond(c, httperr.Internal("Failed to update aperture Dao Marks: "+err.Error(), err))
			return
		}
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Transaction commit failed", err))
		return
	}
	if item.HasEffect("exit_spatial_realm") {
		syncSpatialPlayer(authID, player.CurrentRegion, player.X, player.Y, uuid.Nil)
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID:       &authID,
		Action:         "item.use",
		EntityType:     "item",
		EntityID:       req.ItemID,
		RequestSummary: fmt.Sprintf("Sử dụng 1x %s: %s", item.Name, strings.Join(messages, " ")),
		Metadata: map[string]interface{}{
			"item_id":   req.ItemID,
			"item_name": item.Name,
			"category":  itemCategory,
		},
		IPAddress: c.ClientIP(),
		Success:   true,
	})

	player.MaterialsInventory = loadMaterialsInventory(player.ID.String())
	respondActionWithInventory(c, http.StatusOK, player, gin.H{"message": strings.Join(messages, " ")})
}

type UseItemsRequest struct {
	ItemIDs []string `json:"item_ids" binding:"required,min=1"`
}

func UseItems(c *gin.Context) {
	var req UseItemsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	if len(req.ItemIDs) > 100 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Chỉ có thể sử dụng tối đa 100 vật phẩm một lúc"})
		return
	}

	authID, exists := middleware.GetPlayerID(c)
	if !exists {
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
		httperr.Respond(c, httperr.Internal("Failed to load player Aperture", err))
		return
	}
	if gamefx.IsDeadState(&player) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Đạo hữu đã rơi vào cõi chết (hết thọ nguyên), không thể sử dụng vật phẩm hàng loạt!"})
		return
	}
	initialHP := player.HP
	initialMana := player.CurrentMana
	initialLifespan := player.Lifespan
	initialHumanQi := player.HumanQi
	initialStones := player.PrimevalStones
	initialSoul := int64(0)
	if player.DaoMarks != nil {
		initialSoul = player.DaoMarks["soul"]
	}

	messages := []string{}
	consumedByCategory := make(map[string]map[string]int64) // category -> item -> qty, removed in one batch

	for _, itemID := range req.ItemIDs {
		item, ok := models.ItemRegistry[itemID]
		if !ok {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Vật phẩm %s không tồn tại trong ItemRegistry", itemID)})
			return
		}
		if err := checkRegionAction(player.CurrentRegion, "item_use"); err != nil {
			c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
			return
		}
		if err := checkRegionItem(player.CurrentRegion, itemID); err != nil {
			c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
			return
		}

		if item.Type != "Consumable" && item.Type != "SoulResource" {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Vật phẩm %s này không thể sử dụng trực tiếp", item.Name)})
			return
		}

		// Determine which category the item is in (single query)
		qty, itemCategory, err := InventorySvc.GetQuantityInAnyCategory(tx, player.ID.String(), itemID, "consumables", "materials")
		if err != nil || qty <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không có vật phẩm %s này trong túi đồ", item.Name)})
			return
		}

		itemMsg, err := ExecuteItemConsumption(c.Request.Context(), tx, &player, item)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Vật phẩm %s: %s", item.Name, err.Error())})
			return
		}
		messages = append(messages, itemMsg...)

		// Deduct item from the correct category (batched after the loop)
		if consumedByCategory[itemCategory] == nil {
			consumedByCategory[itemCategory] = make(map[string]int64)
		}
		consumedByCategory[itemCategory][itemID]++
	}

	for category, items := range consumedByCategory {
		if err := InventorySvc.BulkRemoveItems(tx, player.ID.String(), category, items); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể xóa vật phẩm khỏi túi đồ"})
			return
		}
	}

	// No Gu inventory changes — skip SavePlayerGus
	_, err = tx.Exec(`
		UPDATE players 
		SET current_mana = $1, max_mana = $2, hp = $3, base_hp = $4,
		    primeval_stones = $5, lifespan = $6, human_qi = $7,
		    race = $8, constitution = $9, soul_hp = $10, max_soul = $11
		WHERE id = $12`,
		player.CurrentMana, player.MaxMana, player.HP, player.BaseHP,
		player.PrimevalStones, player.Lifespan, player.HumanQi,
		player.Race, player.Constitution, player.SoulHP, player.MaxSoul,
		player.ID,
	)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to update player state: "+err.Error(), err))
		return
	}

	if player.Rank >= 6 {
		_, err = tx.Exec(`
			UPDATE immortal_apertures 
			SET dao_marks = $1 
			WHERE player_id = $2`,
			player.DaoMarks, player.ID,
		)
		if err != nil {
			httperr.Respond(c, httperr.Internal("Failed to update aperture Dao Marks: "+err.Error(), err))
			return
		}
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Transaction commit failed", err))
		return
	}
	for _, usedID := range req.ItemIDs {
		if item, ok := models.ItemRegistry[usedID]; ok && item.HasEffect("exit_spatial_realm") {
			syncSpatialPlayer(authID, player.CurrentRegion, player.X, player.Y, uuid.Nil)
			break
		}
	}

	// Group/consolidate stats change and messages
	usedCounts := make(map[string]int)
	itemNames := make(map[string]string)
	for _, itemID := range req.ItemIDs {
		if spec, ok := models.ItemRegistry[itemID]; ok {
			usedCounts[itemID]++
			itemNames[itemID] = spec.Name
		}
	}

	var usageDetails []string
	for itemID, count := range usedCounts {
		usageDetails = append(usageDetails, fmt.Sprintf("%dx %s", count, itemNames[itemID]))
	}
	summaryMsg := fmt.Sprintf("Đạo hữu đã sử dụng thành công: %s.", strings.Join(usageDetails, ", "))

	var statChanges []string
	if diffHP := player.HP - initialHP; diffHP > 0 {
		statChanges = append(statChanges, fmt.Sprintf("+%.0f HP", diffHP))
	}
	if diffMana := player.CurrentMana - initialMana; diffMana > 0 {
		statChanges = append(statChanges, fmt.Sprintf("+%.0f Chân Nguyên", diffMana))
	}
	if diffLifespan := player.Lifespan - initialLifespan; diffLifespan > 0 {
		statChanges = append(statChanges, fmt.Sprintf("+%.0f năm Thọ Nguyên", diffLifespan))
	}
	if diffHumanQi := player.HumanQi - initialHumanQi; diffHumanQi > 0 {
		statChanges = append(statChanges, fmt.Sprintf("+%.0f Nhân Khí", diffHumanQi))
	}
	if diffStones := player.PrimevalStones - initialStones; diffStones > 0 {
		statChanges = append(statChanges, fmt.Sprintf("+%.3f Nguyên Thạch", diffStones))
	}
	finalSoul := int64(0)
	if player.DaoMarks != nil {
		finalSoul = player.DaoMarks["soul"]
	}
	if diffSoul := finalSoul - initialSoul; diffSoul > 0 {
		statChanges = append(statChanges, fmt.Sprintf("+%d Hồn Lực", diffSoul))
	}

	if len(statChanges) > 0 {
		summaryMsg += fmt.Sprintf(" Kết quả: %s.", strings.Join(statChanges, ", "))
	}

	var specialMessages []string
	for _, m := range messages {
		isStandard := false
		lowerM := strings.ToLower(m)
		if strings.Contains(lowerM, "hồi phục") && strings.Contains(lowerM, "hp") {
			isStandard = true
		} else if strings.Contains(lowerM, "phục hồi") && strings.Contains(lowerM, "chân nguyên") {
			isStandard = true
		} else if strings.Contains(lowerM, "thọ nguyên") {
			isStandard = true
		} else if strings.Contains(lowerM, "nhân khí") {
			isStandard = true
		} else if strings.Contains(lowerM, "hồn lực") || strings.Contains(lowerM, "hồn phách") {
			isStandard = true
		} else if strings.Contains(lowerM, "tiên khiếu") && strings.Contains(lowerM, "khôi phục") {
			isStandard = true
		} else if strings.Contains(lowerM, "sử dụng thành công") {
			isStandard = true
		}

		if !isStandard && m != "" {
			specialMessages = append(specialMessages, m)
		}
	}

	finalMessage := summaryMsg
	if len(specialMessages) > 0 {
		aggregatedSpecial := aggregateChestSpecialMessages(specialMessages)
		finalMessage += "\n" + strings.Join(aggregatedSpecial, "\n")
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID:       &authID,
		Action:         "item.use_batch",
		EntityType:     "item",
		RequestSummary: fmt.Sprintf("Sử dụng hàng loạt %d vật phẩm: %s", len(req.ItemIDs), strings.Join(usageDetails, ", ")),
		Metadata: map[string]interface{}{
			"item_counts":  usedCounts,
			"total_count":  len(req.ItemIDs),
			"stat_changes": statChanges,
		},
		IPAddress: c.ClientIP(),
		Success:   true,
	})

	player.MaterialsInventory = loadMaterialsInventory(player.ID.String())
	respondActionWithInventory(c, http.StatusOK, player, gin.H{"message": finalMessage})
}

// SetVitalGuRequest represents the payload to select a vital Gu
type SetVitalGuRequest struct {
	GuInstanceID string `json:"gu_instance_id" binding:"required"`
}

// SetVitalGu sets a selected Gu as the player's Vital Gu
func SetVitalGu(c *gin.Context) {
	var req SetVitalGuRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "gu_instance_id is required"})
		return
	}

	authID, exists := middleware.GetPlayerID(c)
	if !exists {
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

	targetIndex := -1
	for idx, gu := range player.GuInventory {
		if gu.InstanceID == req.GuInstanceID {
			targetIndex = idx
			break
		}
	}

	if targetIndex == -1 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Không tìm thấy Cổ trùng trong túi đồ"})
		return
	}

	targetGu := &player.GuInventory[targetIndex]
	if locked, lerr := isGuLockedInTx(tx, targetGu.InstanceID); lerr != nil {
		httperr.Respond(c, httperr.Internal("Không thể kiểm tra trạng thái khóa của Cổ trùng", lerr))
		return
	} else if locked {
		c.JSON(http.StatusConflict, gin.H{"error": "Cổ trùng đang bị khóa trong phiên luyện hoặc giao dịch, không thể chọn làm Bản Mệnh Cổ"})
		return
	}
	if reserved, resErr := guHasActiveProductReservation(tx, targetGu.InstanceID); resErr != nil {
		httperr.Respond(c, httperr.Internal("Không thể kiểm tra trạng thái giữ chỗ của Cổ trùng", resErr))
		return
	} else if reserved {
		c.JSON(http.StatusConflict, gin.H{"error": "Cổ trùng đang được công trình giữ chỗ, hãy tháo công trình trước"})
		return
	}
	if targetGu.Status == "DEAD" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể thiết lập Cổ trùng ĐÃ CHẾT làm Bản Mệnh Cổ"})
		return
	}

	if targetGu.Rank > player.Rank {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không thể thiết lập Cổ trùng Rank %d làm Bản Mệnh Cổ do vượt quá tu vi hiện tại của đạo hữu (Rank %d)!", targetGu.Rank, player.Rank)})
		return
	}

	dictGu, ok := models.GetGu(targetGu.GuID, targetGu.Rank)
	if ok && (dictGu.Type == "Consumable" || dictGu.Type == "consumable") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể thiết lập Cổ trùng tiêu hao (Consumable) làm Bản Mệnh Cổ"})
		return
	}

	if targetGu.IsVital {
		respondActionGuOnly(c, http.StatusOK, player, gin.H{
			"message": "Cổ trùng này đã là Bản Mệnh Cổ của đạo hữu rồi.",
		})
		return
	}
	if targetGu.RefinementProgress < 100 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể chọn Cổ trùng chưa luyện hóa hoàn tất làm Bản Mệnh Cổ."})
		return
	}
	if targetGu.Status == "DAMAGED" || targetGu.Durability <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Cổ trùng đã bị trọng thương hư hại, không thể chọn làm Bản Mệnh Cổ."})
		return
	}

	// Vital Gu is always equipped; refuse if equipping it would exceed the aperture capacity
	if !targetGu.Equipped {
		if models.CountEquippedActive(player.GuInventory) >= db.MaxEquippedGus {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Aperture capacity full! Cannot equip more than %d Gu bugs.", db.MaxEquippedGus)})
			return
		}
	}

	// Check if they already have an existing Vital Gu
	_, _, hadVital := models.FindFirstMatchingGu(player.GuInventory, func(gu models.GuInstance) bool {
		return gu.IsVital
	})

	backlashMessage := ""
	if hadVital {
		// Changing a bonded Gu meets the same rank-scaled suppression as the
		// Five Regions wall. Higher realms suffer a stronger and longer backlash.
		debuffPct, duration := gamefx.RegionalWallDebuff(player.Rank, player.SubRank)
		player.Statuses.Add("severely_wounded", "set_vital_gu", duration, debuffPct)
		backlashMessage = fmt.Sprintf(
			" Đạo hữu bị phản phệ Trọng Thương do thay đổi Bản Mệnh Cổ: Rank %d.%d chịu áp chế %.0f%% công/thủ/tốc và tỉ lệ luyện cổ trong %.0f giờ; hồi phục nhận giảm 50%%.",
			player.Rank, player.SubRank, -debuffPct*100, duration.Hours(),
		)
	}

	// Update is_vital flags; vital Gu is always ACTIVE and equipped
	for idx := range player.GuInventory {
		if idx == targetIndex {
			player.GuInventory[idx].IsVital = true
			player.GuInventory[idx].Status = "ACTIVE"
			player.GuInventory[idx].Equipped = true
		} else {
			player.GuInventory[idx].IsVital = false
		}
	}

	// Persist with two targeted statements: clear the old vital flag if one existed,
	// then mark the target, without locking or rewriting the whole inventory.
	if _, err := tx.Exec(`UPDATE player_gu SET is_vital = false, updated_at = NOW() WHERE player_id = $1 AND is_vital = true AND id <> $2`, player.ID, player.GuInventory[targetIndex].InstanceID); err != nil {
		httperr.Respond(c, httperr.Internal("Failed to update player vital Gu status", err))
		return
	}
	if _, err := tx.Exec(`UPDATE player_gu SET is_vital = true, state = 'ACTIVE', equipped = true, updated_at = NOW() WHERE id = $1`, player.GuInventory[targetIndex].InstanceID); err != nil {
		httperr.Respond(c, httperr.Internal("Failed to update player vital Gu status", err))
		return
	}

	// Recalculate equipped_gus
	RebuildEquippedGus(&player)

	_, err = tx.Exec(`
		UPDATE players 
		SET hp = $1, equipped_gus = $2, statuses = $3
		WHERE id = $4`,
		player.HP, player.EquippedGus, player.Statuses, player.ID,
	)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to update player vital Gu status", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Transaction commit failed", err))
		return
	}

	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID: &authID, Action: "gu.set_vital", EntityType: "gu_instance",
		EntityID:       req.GuInstanceID,
		RequestSummary: fmt.Sprintf("Thiết lập %s thành Bản Mệnh Cổ | hadVital=%v", targetGu.GuID, hadVital),
		IPAddress:      c.ClientIP(), Success: true,
	})
	respondActionGuOnly(c, http.StatusOK, player, gin.H{
		"message": fmt.Sprintf("Thiết lập %s thành Bản Mệnh Cổ thành công!%s", targetGu.GuID, backlashMessage),
	})
}

// DropGuRequest removes an owned Gu from inventory intentionally.
type DropGuRequest struct {
	GuInstanceID string `json:"gu_instance_id" binding:"required"`
}

func DropGu(c *gin.Context) {
	var req DropGuRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "gu_instance_id is required"})
		return
	}
	authID, exists := middleware.GetPlayerID(c)
	if !exists {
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

	idx := -1
	for i, gu := range player.GuInventory {
		if gu.InstanceID == req.GuInstanceID {
			idx = i
			break
		}
	}
	if idx == -1 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Không tìm thấy Cổ trùng trong túi đồ"})
		return
	}
	if player.GuInventory[idx].IsVital {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể vứt Bản Mệnh Cổ"})
		return
	}
	if locked, lerr := isGuLockedInTx(tx, player.GuInventory[idx].InstanceID); lerr != nil {
		httperr.Respond(c, httperr.Internal("Không thể kiểm tra trạng thái khóa của Cổ trùng", lerr))
		return
	} else if locked {
		c.JSON(http.StatusConflict, gin.H{"error": "Không thể vứt Cổ trùng đang bị khóa"})
		return
	}
	if reserved, resErr := guHasActiveProductReservation(tx, player.GuInventory[idx].InstanceID); resErr != nil {
		httperr.Respond(c, httperr.Internal("Không thể kiểm tra trạng thái giữ chỗ của Cổ trùng", resErr))
		return
	} else if reserved {
		c.JSON(http.StatusConflict, gin.H{"error": "Cổ trùng đang được công trình giữ chỗ, không thể vứt bỏ"})
		return
	}

	droppedInstanceID := player.GuInventory[idx].InstanceID
	droppedGu := player.GuInventory[idx]
	newInv := models.GuInventory{}
	for i, gu := range player.GuInventory {
		if i != idx {
			newInv = append(newInv, gu)
		}
	}
	player.GuInventory = newInv
	RebuildEquippedGus(&player)
	if err := db.RemovePlayerGuForPlayer(tx, player.ID.String(), droppedInstanceID); err != nil {
		httperr.Respond(c, httperr.Internal("Failed to drop Gu", err))
		return
	}
	// Terminal log cho Tiên Cổ: thả = end lifecycle instance_id này.
	_ = db.LogGuHistory(tx, droppedGu.InstanceID, droppedGu.GuID, droppedGu.Rank, "DROPPED_RELEASED", &player.ID, nil,
		fmt.Sprintf("Cổ Sư [%s] thả Cổ trùng [%s] R%d, kết thúc vòng đời instance %s.", player.Username, droppedGu.GuID, droppedGu.Rank, droppedInstanceID),
		map[string]interface{}{"terminal": true, "reason": "drop"})
	_, err = tx.Exec(`UPDATE players SET equipped_gus = $1 WHERE id = $2`, player.EquippedGus, player.ID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to drop Gu", err))
		return
	}
	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Transaction commit failed", err))
		return
	}
	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID: &authID, Action: "gu.drop", EntityType: "gu_instance",
		EntityID: req.GuInstanceID, RequestSummary: "Vứt bỏ Cổ trùng khỏi túi đồ",
		IPAddress: c.ClientIP(), Success: true,
	})
	respondActionGuOnly(c, http.StatusOK, player, gin.H{"message": "Đã vứt bỏ Cổ trùng khỏi túi đồ."})
}

// DropGusRequest represents request payload to drop multiple Gu instances.
type DropGusRequest struct {
	GuInstanceIDs []string `json:"gu_instance_ids" binding:"required"`
}

// DropGus removes multiple owned Gus from inventory.
func DropGus(c *gin.Context) {
	var req DropGusRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "gu_instance_ids is required"})
		return
	}
	if len(req.GuInstanceIDs) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Danh sách gu_instance_ids trống"})
		return
	}
	authID, exists := middleware.GetPlayerID(c)
	if !exists {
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

	dropMap := make(map[string]bool)
	for _, id := range req.GuInstanceIDs {
		dropMap[id] = true
	}

	foundCount := 0
	for _, gu := range player.GuInventory {
		if dropMap[gu.InstanceID] {
			foundCount++
			if gu.IsVital {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không thể vứt Bản Mệnh Cổ (%s)", gu.InstanceID)})
				return
			}
			if locked, lerr := isGuLockedInTx(tx, gu.InstanceID); lerr != nil {
				httperr.Respond(c, httperr.Internal("Không thể kiểm tra trạng thái khóa của Cổ trùng", lerr))
				return
			} else if locked {
				c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("Không thể vứt Cổ trùng đang bị khóa (%s)", gu.InstanceID)})
				return
			}
			if reserved, resErr := guHasActiveProductReservation(tx, gu.InstanceID); resErr != nil {
				httperr.Respond(c, httperr.Internal("Không thể kiểm tra trạng thái giữ chỗ của Cổ trùng", resErr))
				return
			} else if reserved {
				c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("Cổ trùng (%s) đang được công trình giữ chỗ, không thể vứt bỏ", gu.InstanceID)})
				return
			}
		}
	}

	if foundCount == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Không tìm thấy Cổ trùng nào trong danh sách yêu cầu"})
		return
	}

	newInv := models.GuInventory{}
	droppedGus := []models.GuInstance{}
	for _, gu := range player.GuInventory {
		if !dropMap[gu.InstanceID] {
			newInv = append(newInv, gu)
		} else {
			droppedGus = append(droppedGus, gu)
		}
	}
	player.GuInventory = newInv
	RebuildEquippedGus(&player)
	if err := db.RemovePlayerGusForPlayer(tx, player.ID.String(), req.GuInstanceIDs); err != nil {
		httperr.Respond(c, httperr.Internal("Failed to drop Gus", err))
		return
	}
	for _, dg := range droppedGus {
		_ = db.LogGuHistory(tx, dg.InstanceID, dg.GuID, dg.Rank, "DROPPED_RELEASED", &player.ID, nil,
			fmt.Sprintf("Cổ Sư [%s] thả Cổ trùng [%s] R%d, kết thúc vòng đời instance %s.", player.Username, dg.GuID, dg.Rank, dg.InstanceID),
			map[string]interface{}{"terminal": true, "reason": "drop_batch"})
	}
	_, err = tx.Exec(`UPDATE players SET equipped_gus = $1 WHERE id = $2`, player.EquippedGus, player.ID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to drop Gus", err))
		return
	}
	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Transaction commit failed", err))
		return
	}
	auditlog.LogContext(c.Request.Context(), db.DB, auditlog.Entry{
		PlayerID: &authID, Action: "gu.drop_batch", EntityType: "gu_instance",
		RequestSummary: fmt.Sprintf("Vứt bỏ hàng loạt %d Cổ trùng khỏi túi đồ", len(req.GuInstanceIDs)),
		IPAddress:      c.ClientIP(), Success: true,
	})
	respondActionGuOnly(c, http.StatusOK, player, gin.H{"message": fmt.Sprintf("Đã vứt bỏ %d Cổ trùng khỏi túi đồ.", foundCount)})
}
