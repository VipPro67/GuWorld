package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"math/rand"
	"net/http"
	"sort"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/gamefx"
	gameplayeffects "github.com/vippro67/GuWorld/backend/internal/gameplay/effects"
	"github.com/vippro67/GuWorld/backend/internal/httperr"
	"github.com/vippro67/GuWorld/backend/internal/middleware"
	"github.com/vippro67/GuWorld/backend/internal/models"
	"github.com/vippro67/GuWorld/backend/internal/services"
	"github.com/vippro67/GuWorld/backend/pkg/logger"
)

func init() {
	models.RegisterCustomGuLoader(loadCustomGuFromDB)
}

func loadCustomGuFromDB(id string, rank int) (models.GuDictionaryItem, bool) {
	if db.DB == nil {
		return models.GuDictionaryItem{}, false
	}
	var (
		item       models.GuDictionaryItem
		pathRaw    []byte
		effectsRaw []byte
		rolesRaw   []byte
		cooldown   int
		targetType string
	)
	query := `
		SELECT id, rank, name, description, path, gu_type, base_mana_cost, cooldown,
		       effects, target_type, primary_role, combat_roles
		FROM custom_gu_definitions
		WHERE id = $1
	`
	args := []any{id}
	if rank > 0 {
		query += ` AND rank = $2`
		args = append(args, rank)
	} else {
		query += ` ORDER BY rank ASC LIMIT 1`
	}
	err := db.DB.QueryRow(query, args...).Scan(
		&item.ID, &item.Rank, &item.Name, &item.Description, &pathRaw, &item.Type,
		&item.BaseManaCost, &cooldown, &effectsRaw, &targetType, &item.PrimaryRole, &rolesRaw,
	)
	if err != nil {
		return models.GuDictionaryItem{}, false
	}
	_ = json.Unmarshal(pathRaw, &item.Path)
	_ = json.Unmarshal(rolesRaw, &item.CombatRoles)
	if len(effectsRaw) > 0 {
		_ = item.Effects.Scan(effectsRaw)
	}
	item.MaxHunger = 100
	item.HungerRate = 1
	item.FoodTypes = []string{"primeval_stone"}
	item.Rarity = item.Rank
	return item, true
}

type queryRows interface {
	Query(query string, args ...any) (*sql.Rows, error)
}

func loadPlayerUnlockedFragments(q queryRows, playerID uuid.UUID, pathMasteries models.PathMasteriesMap) (map[string]bool, []string, error) {
	unlocked := make(map[string]bool)
	rows, err := q.Query(`SELECT fragment_key FROM player_effect_fragments WHERE player_id = $1`, playerID)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err == nil && key != "" {
			unlocked[key] = true
		}
	}

	maxRealm := 0
	for _, pts := range pathMasteries {
		if r := gamefx.PathMasteryLevel(pts); r > maxRealm {
			maxRealm = r
		}
	}
	for _, baseKey := range gamefx.BaseUnlockedFragmentsForRealm(maxRealm) {
		unlocked[baseKey] = true
	}

	list := make([]string, 0, len(unlocked))
	for k := range unlocked {
		list = append(list, k)
	}
	sort.Strings(list)
	return unlocked, list, nil
}

// GetCustomGuState returns the player's unlocked fragments and the shared server-wide
// custom Gu catalog & custom refining recipes.
func GetCustomGuState(c *gin.Context) {
	playerID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var (
		playerRank   int
		masteriesRaw []byte
		thought      float64
		pStones      float64
		iStones      float64
	)
	if err := db.DB.QueryRow(`
		SELECT rank, COALESCE(path_masteries,'{}'::jsonb), current_thought, primeval_stones, immortal_stones
		FROM players WHERE id = $1
	`, playerID).Scan(&playerRank, &masteriesRaw, &thought, &pStones, &iStones); err != nil {
		httperr.Respond(c, httperr.Internal("Không đọc được thông tin người chơi", err))
		return
	}
	masteries := models.PathMasteriesMap{}
	_ = json.Unmarshal(masteriesRaw, &masteries)

	_, unlockedList, err := loadPlayerUnlockedFragments(db.DB, playerID, masteries)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Không đọc được thư viện mảnh effect", err))
		return
	}

	// Shared catalog: all custom Gu definitions on the server (newest first)
	customGus := []models.CustomGuSummary{}
	guRows, err := db.DB.Query(`
		SELECT id, rank, name, description, creator_player_id::text, creator_name,
		       path, gu_type, base_mana_cost, cooldown, effects, target_type,
		       primary_role, combat_roles, power_budget, power_load, created_at
		FROM custom_gu_definitions
		ORDER BY created_at DESC
		LIMIT 200
	`)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Không đọc được kho Cổ Tự Sáng Tạo", err))
		return
	}
	defer guRows.Close()
	for guRows.Next() {
		var (
			g          models.CustomGuSummary
			pathRaw    []byte
			effectsRaw []byte
			rolesRaw   []byte
			createdAt  sql.NullTime
		)
		if err := guRows.Scan(
			&g.ID, &g.Rank, &g.Name, &g.Description, &g.CreatorPlayerID, &g.CreatorName,
			&pathRaw, &g.GuType, &g.BaseManaCost, &g.Cooldown, &effectsRaw, &g.TargetType,
			&g.PrimaryRole, &rolesRaw, &g.PowerBudget, &g.PowerLoad, &createdAt,
		); err != nil {
			continue
		}
		_ = json.Unmarshal(pathRaw, &g.Path)
		_ = json.Unmarshal(rolesRaw, &g.CombatRoles)
		if len(effectsRaw) > 0 {
			_ = g.Effects.Scan(effectsRaw)
		}
		if createdAt.Valid {
			g.CreatedAt = createdAt.Time.Format("2006-01-02 15:04")
		}
		customGus = append(customGus, g)
	}

	// Shared custom recipes
	customRecipes := []models.CustomRecipeSummary{}
	recRows, err := db.DB.Query(`
		SELECT id, creator_player_id::text, target_gu_id, target_rank,
		       required_gus, required_materials, success_rate,
		       primeval_stones_cost, immortal_essence_stones_cost
		FROM custom_refining_recipes
		ORDER BY created_at DESC
		LIMIT 200
	`)
	if err == nil {
		defer recRows.Close()
		for recRows.Next() {
			var (
				r       models.CustomRecipeSummary
				gusRaw  []byte
				matsRaw []byte
			)
			if err := recRows.Scan(
				&r.ID, &r.CreatorPlayerID, &r.TargetGuID, &r.TargetRank,
				&gusRaw, &matsRaw, &r.SuccessRate,
				&r.PrimevalStonesCost, &r.ImmortalEssenceStonesCost,
			); err != nil {
				continue
			}
			_ = json.Unmarshal(gusRaw, &r.RequiredGus)
			_ = json.Unmarshal(matsRaw, &r.RequiredMaterials)
			customRecipes = append(customRecipes, r)
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"player_rank":        playerRank,
		"player_thought":     thought,
		"primeval_stones":    pStones,
		"immortal_stones":    iStones,
		"path_masteries":     masteries,
		"unlocked_fragments": unlockedList,
		"custom_gus":         customGus,
		"custom_recipes":     customRecipes,
	})
}

type extractCustomGuRequest struct {
	GuInstanceID string `json:"gu_instance_id" binding:"required"`
}

// ExtractCustomGuFragments sacrifices a non-vital, non-equipped Gu to permanently
// unlock its valid combat block_v2 fragments into player_effect_fragments.
func ExtractCustomGuFragments(c *gin.Context) {
	playerID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	var req extractCustomGuRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Thiếu gu_instance_id"})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Không mở được giao dịch", err))
		return
	}
	defer tx.Rollback()

	var (
		guID     string
		guRank   int
		equipped bool
		isVital  bool
		isLocked bool
		state    string
	)
	instID := strings.TrimSpace(req.GuInstanceID)
	err = tx.QueryRow(`
		SELECT gu_id, COALESCE(rank, gu_rank), equipped, is_vital, is_locked, state
		FROM player_gu
		WHERE id = $1 AND player_id = $2
		FOR UPDATE
	`, instID, playerID).Scan(&guID, &guRank, &equipped, &isVital, &isLocked, &state)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Không tìm thấy Cổ trùng trong túi"})
		return
	} else if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi đọc Cổ trùng", err))
		return
	}
	if isVital {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể nghiền Bản Mệnh Cổ"})
		return
	}
	if equipped {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Hãy tháo trang bị Cổ trùng trước khi nghiền"})
		return
	}
	if isLocked {
		c.JSON(http.StatusConflict, gin.H{"error": "Cổ trùng đang bị khóa trong phiên luyện hoặc giao dịch"})
		return
	}
	reserved, reservationErr := guHasActiveProductReservation(tx, instID)
	if reservationErr != nil {
		httperr.Respond(c, httperr.Internal("Không thể kiểm tra Cổ đang được công trình giữ chỗ", reservationErr))
		return
	}
	if reserved {
		c.JSON(http.StatusConflict, gin.H{"error": "Cổ đang được Sát Chiêu, Tiên Cổ Ốc hoặc Truyền Tống Trận giữ chỗ"})
		return
	}
	if strings.EqualFold(state, "DEAD") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Cổ trùng đã chết, không thể trích xuất mảnh effect"})
		return
	}

	spec, found := models.GetGu(guID, guRank)
	if !found {
		spec, found = models.GetGuAny(guID)
	}
	if !found {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không tìm thấy định nghĩa Cổ trùng"})
		return
	}

	unlocked, ignored := gamefx.ExtractCombatFragments(spec.Effects)
	if len(unlocked) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{
			"error":   "Cổ trùng này chỉ chứa effect tính năng/tiêu hao hoặc chưa hỗ trợ Block v2 chiến đấu, không thể trích xuất",
			"ignored": ignored,
		})
		return
	}

	if _, err := tx.Exec(`DELETE FROM player_gu WHERE id = $1 AND player_id = $2`, strings.TrimSpace(req.GuInstanceID), playerID); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể tiêu hủy Cổ mẫu", err))
		return
	}
	for _, fk := range unlocked {
		if _, err := tx.Exec(`
			INSERT INTO player_effect_fragments (player_id, fragment_key, source_gu_id)
			VALUES ($1, $2, $3)
			ON CONFLICT (player_id, fragment_key) DO NOTHING
		`, playerID, fk, guID); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi lưu mảnh effect", err))
			return
		}
	}
	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi xác nhận giao dịch", err))
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message":        fmt.Sprintf("Đã nghiền %s, ngộ ra %d mảnh effect chiến đấu!", spec.Name, len(unlocked)),
		"unlocked":       unlocked,
		"ignored":        ignored,
		"removed_gu_id":  req.GuInstanceID,
		"source_gu_name": spec.Name,
	})
}

type customGuDesignRequest struct {
	Name        string                  `json:"name"`
	Description string                  `json:"description"`
	Rank        int                     `json:"rank" binding:"required"`
	Path        string                  `json:"path" binding:"required"`
	Blocks      []gameplayeffects.Block `json:"blocks" binding:"required"`
}

type customGuQuery interface {
	refineQuerier
	queryRows
}

func loadPlayerDaoMarks(q customGuQuery, playerID uuid.UUID, playerRank int) models.DaoMarksMap {
	daoMarks := models.DaoMarksMap{}
	if playerRank < 6 {
		return daoMarks
	}
	var daoRaw []byte
	if err := q.QueryRow(`SELECT COALESCE(dao_marks, '{}'::jsonb) FROM immortal_apertures WHERE player_id = $1`, playerID).Scan(&daoRaw); err == nil {
		_ = json.Unmarshal(daoRaw, &daoMarks)
	}
	return daoMarks
}

func validateCustomGuDesignForPlayer(
	q customGuQuery,
	playerID uuid.UUID,
	playerRank int,
	masteries models.PathMasteriesMap,
	wisdomDaoMarks int64,
	req customGuDesignRequest,
) (gamefx.CustomGuEvaluation, float64, int, int, error) {
	if req.Rank < 1 || req.Rank > 9 {
		return gamefx.CustomGuEvaluation{}, 0, 0, 0, fmt.Errorf("Rank mục tiêu không hợp lệ (%d)", req.Rank)
	}
	if playerRank <= 5 && req.Rank >= 6 {
		return gamefx.CustomGuEvaluation{}, 0, 0, 0, fmt.Errorf("Phàm nhân (Rank ≤ 5) không thể thiết kế Tiên Cổ (Rank ≥ 6)")
	}
	cleanPath := gamefx.CleanPath(req.Path)
	if cleanPath == "" {
		return gamefx.CustomGuEvaluation{}, 0, 0, 0, fmt.Errorf("Lưu phái không hợp lệ")
	}
	curRealm := gamefx.PathMasteryLevel(extractPlayerPathPoints(masteries, cleanPath))
	reqRealm := gamefx.CustomGuMinRealmForRank(req.Rank)
	if curRealm < reqRealm {
		return gamefx.CustomGuEvaluation{}, 0, reqRealm, curRealm, fmt.Errorf(
			"Lưu phái %s cần đạt tối thiểu %s (Cấp %d) để thiết kế Cổ Rank %d",
			cleanPath, gamefx.PathMasteryLevelName(reqRealm), reqRealm, req.Rank,
		)
	}

	unlockedSet, _, err := loadPlayerUnlockedFragments(q, playerID, masteries)
	if err != nil {
		return gamefx.CustomGuEvaluation{}, 0, reqRealm, curRealm, err
	}

	eval, err := gamefx.EvaluateAndDeriveCustomGu(req.Rank, cleanPath, req.Blocks, unlockedSet)
	if err != nil {
		return eval, 0, reqRealm, curRealm, err
	}

	wisdomRealm := gamefx.PathMasteryLevel(extractPlayerPathPoints(masteries, "wisdom"))
	acc := gamefx.CalculateConceiveAccuracy(req.Rank, curRealm, wisdomRealm, wisdomDaoMarks, 0.0)
	return eval, acc, reqRealm, curRealm, nil
}

// PreviewCustomGu validates a Custom Gu design and returns derived stats & costs without charging.
func PreviewCustomGu(c *gin.Context) {
	playerID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	var req customGuDesignRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Dữ liệu thiết kế không hợp lệ"})
		return
	}

	var (
		playerRank   int
		masteriesRaw []byte
	)
	if err := db.DB.QueryRow(`
		SELECT rank, COALESCE(path_masteries,'{}'::jsonb)
		FROM players WHERE id = $1
	`, playerID).Scan(&playerRank, &masteriesRaw); err != nil {
		httperr.Respond(c, httperr.Internal("Không đọc được người chơi", err))
		return
	}
	masteries := models.PathMasteriesMap{}
	_ = json.Unmarshal(masteriesRaw, &masteries)
	daoMarks := loadPlayerDaoMarks(db.DB, playerID, playerRank)

	eval, acc, reqRealm, curRealm, err := validateCustomGuDesignForPlayer(db.DB, playerID, playerRank, masteries, daoMarks["wisdom"], req)
	thoughtCost, pCost, iCost := gamefx.CustomGuConceiveCosts(req.Rank)
	resp := gin.H{
		"valid":      err == nil,
		"evaluation": eval,
		"accuracy":   acc,
		"min_realm":  reqRealm,
		"cur_realm":  curRealm,
		"conceive_cost": gin.H{
			"thought":         thoughtCost,
			"primeval_stones": pCost,
			"immortal_stones": iCost,
		},
	}
	if err != nil {
		resp["error"] = err.Error()
		c.JSON(http.StatusBadRequest, resp)
		return
	}
	c.JSON(http.StatusOK, resp)
}

// CreateCustomGu conceives a new Custom Gu into the shared custom_gu_definitions
// catalog and creates + unlocks its custom_refining_recipes entry.
func CreateCustomGu(c *gin.Context) {
	playerID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	var req customGuDesignRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Dữ liệu thiết kế không hợp lệ"})
		return
	}
	name := strings.TrimSpace(req.Name)
	if len([]rune(name)) < 2 || len([]rune(name)) > 80 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Tên Cổ Tự Sáng Tạo phải từ 2 đến 80 ký tự"})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Không mở được giao dịch", err))
		return
	}
	defer tx.Rollback()

	var (
		playerName   string
		playerRank   int
		thought      float64
		pStones      float64
		iStones      float64
		masteriesRaw []byte
	)
	if err := tx.QueryRow(`
		SELECT username, rank, current_thought, primeval_stones, immortal_stones,
		       COALESCE(path_masteries,'{}'::jsonb)
		FROM players WHERE id = $1 FOR UPDATE
	`, playerID).Scan(&playerName, &playerRank, &thought, &pStones, &iStones, &masteriesRaw); err != nil {
		httperr.Respond(c, httperr.Internal("Không đọc được người chơi", err))
		return
	}
	masteries := models.PathMasteriesMap{}
	_ = json.Unmarshal(masteriesRaw, &masteries)
	daoMarks := loadPlayerDaoMarks(tx, playerID, playerRank)

	eval, acc, _, _, err := validateCustomGuDesignForPlayer(tx, playerID, playerRank, masteries, daoMarks["wisdom"], req)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Duplicate structure / name guard in shared catalog
	var dupExists bool
	if err := tx.QueryRow(`
		SELECT EXISTS (
			SELECT 1 FROM custom_gu_definitions
			WHERE rank = $1 AND (structure_hash = $2 OR LOWER(name) = LOWER($3))
		)
	`, req.Rank, eval.StructureHash, name).Scan(&dupExists); err == nil && dupExists {
		c.JSON(http.StatusConflict, gin.H{"error": "Đã tồn tại Cổ Tự Sáng Tạo cùng tên hoặc cùng cấu trúc effect ở Rank này trong kho chung"})
		return
	}

	thoughtCost, pCost, iCost := gamefx.CustomGuConceiveCosts(req.Rank)
	if thought < thoughtCost {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không đủ Niệm Lực (cần %.0f)", thoughtCost)})
		return
	}
	if pStones < pCost {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không đủ Nguyên Thạch (cần %.0f)", pCost)})
		return
	}
	if iStones < iCost {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không đủ Tiên Nguyên Thạch (cần %.0f)", iCost)})
		return
	}

	if _, err := tx.Exec(`
		UPDATE players
		SET current_thought = current_thought - $1,
		    primeval_stones = primeval_stones - $2,
		    immortal_stones = immortal_stones - $3
		WHERE id = $4
	`, thoughtCost, pCost, iCost, playerID); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi trừ chi phí thiết kế", err))
		return
	}

	if rand.Float64() >= acc {
		if err := tx.Commit(); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi lưu kết quả thí nghiệm", err))
			return
		}
		c.JSON(http.StatusOK, gin.H{
			"success":  false,
			"accuracy": acc,
			"message":  fmt.Sprintf("Thí nghiệm sáng tạo [%s] thất bại (tỉ lệ %.1f%%). Mảnh effect vẫn được giữ nguyên.", name, acc*100),
		})
		return
	}

	shortID := strings.ReplaceAll(uuid.NewString(), "-", "")[:10]
	customGuID := models.CustomGuPrefix + shortID
	customRecipeID := models.CustomRecipePrefix + shortID

	cleanPath := gamefx.CleanPath(req.Path)
	displayPath := strings.Title(cleanPath) + " Path"
	pathBytes, _ := json.Marshal([]string{displayPath})
	rolesBytes, _ := json.Marshal(eval.CombatRoles)
	effectsEnvelope := map[string]any{
		"schema_version": 2,
		"blocks":         req.Blocks,
	}
	effectsBytes, _ := json.Marshal(effectsEnvelope)
	reqGusBytes, _ := json.Marshal(eval.RequiredGus)
	reqMatsBytes, _ := json.Marshal(eval.RequiredMaterials)

	if _, err := tx.Exec(`
		INSERT INTO custom_gu_definitions (
			id, rank, name, description, creator_player_id, creator_name,
			path, gu_type, base_mana_cost, cooldown, effects,
			target_type, primary_role, combat_roles, power_budget, power_load, structure_hash
		) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11::jsonb,$12,$13,$14::jsonb,$15,$16,$17)
	`, customGuID, req.Rank, name, strings.TrimSpace(req.Description), playerID, playerName,
		string(pathBytes), eval.GuType, eval.BaseManaCost, eval.Cooldown, string(effectsBytes),
		eval.TargetType, eval.PrimaryRole, string(rolesBytes), eval.PowerBudget, eval.PowerLoad, eval.StructureHash,
	); err != nil {
		logger.S.Errorf("CreateCustomGu insert def failed: %v", err)
		httperr.Respond(c, httperr.Internal("Không thể lưu Cổ Tự Sáng Tạo", err))
		return
	}

	if _, err := tx.Exec(`
		INSERT INTO custom_refining_recipes (
			id, creator_player_id, target_gu_id, target_rank,
			required_gus, required_materials, success_rate,
			primeval_stones_cost, immortal_essence_stones_cost
		) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8,$9)
	`, customRecipeID, playerID, customGuID, req.Rank,
		string(reqGusBytes), string(reqMatsBytes), eval.RecipeSuccessRate,
		eval.PrimevalStonesCost, eval.ImmortalEssenceStonesCost,
	); err != nil {
		logger.S.Errorf("CreateCustomGu insert recipe failed: %v", err)
		httperr.Respond(c, httperr.Internal("Không thể lưu Bí Phương Tự Sáng Tạo", err))
		return
	}

	if err := RecipeSvc.Upsert(tx, &services.RecipeProgress{
		PlayerID:       playerID.String(),
		RecipeID:       customRecipeID,
		CompletionRate: 100.0,
		IsUnlocked:     true,
	}); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể mở khóa Bí Phương cho người tạo", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi xác nhận sáng tạo", err))
		return
	}

	// Warm in-memory resolver cache
	var cachedEffects models.GuEffects
	_ = cachedEffects.Scan(effectsBytes)
	models.CacheCustomGu(models.GuDictionaryItem{
		ID:           customGuID,
		Name:         name,
		Rank:         req.Rank,
		Path:         []string{displayPath},
		Type:         eval.GuType,
		BaseManaCost: eval.BaseManaCost,
		Effects:      cachedEffects,
		FoodTypes:    []string{"primeval_stone"},
		HungerRate:   1,
		MaxHunger:    100,
		Description:  strings.TrimSpace(req.Description),
		Rarity:       req.Rank,
		PrimaryRole:  eval.PrimaryRole,
		CombatRoles:  eval.CombatRoles,
	})

	c.JSON(http.StatusOK, gin.H{
		"success":    true,
		"message":    fmt.Sprintf("Khai sáng thành công [%s] (%s) và ghi nhận Bí Phương [%s]!", name, customGuID, customRecipeID),
		"gu_id":      customGuID,
		"recipe_id":  customRecipeID,
		"evaluation": eval,
	})
}

type unlockCustomRecipeRequest struct {
	RecipeID string `json:"recipe_id" binding:"required"`
}

// UnlockCustomGuRecipe lets another player study and unlock a shared custom recipe
// if they meet the rank & path attainment gate.
func UnlockCustomGuRecipe(c *gin.Context) {
	playerID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	var req unlockCustomRecipeRequest
	if err := c.ShouldBindJSON(&req); err != nil || !models.IsCustomRecipeID(req.RecipeID) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mã Bí Phương Tự Sáng Tạo không hợp lệ"})
		return
	}

	var (
		targetGuID string
		targetRank int
		pathRaw    []byte
		guName     string
	)
	err := db.DB.QueryRow(`
		SELECT r.target_gu_id, r.target_rank, g.path, g.name
		FROM custom_refining_recipes r
		JOIN custom_gu_definitions g ON g.id = r.target_gu_id AND g.rank = r.target_rank
		WHERE r.id = $1
	`, req.RecipeID).Scan(&targetGuID, &targetRank, &pathRaw, &guName)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Không tìm thấy Bí Phương Tự Sáng Tạo"})
		return
	} else if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi truy vấn Bí Phương", err))
		return
	}

	var paths []string
	_ = json.Unmarshal(pathRaw, &paths)
	cleanPath := "fire"
	if len(paths) > 0 {
		cleanPath = gamefx.CleanPath(paths[0])
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Không mở được giao dịch", err))
		return
	}
	defer tx.Rollback()

	var (
		playerRank   int
		thought      float64
		pStones      float64
		iStones      float64
		masteriesRaw []byte
	)
	if err := tx.QueryRow(`
		SELECT rank, current_thought, primeval_stones, immortal_stones, COALESCE(path_masteries,'{}'::jsonb)
		FROM players WHERE id = $1 FOR UPDATE
	`, playerID).Scan(&playerRank, &thought, &pStones, &iStones, &masteriesRaw); err != nil {
		httperr.Respond(c, httperr.Internal("Không đọc được người chơi", err))
		return
	}
	if playerRank <= 5 && targetRank >= 6 {
		c.JSON(http.StatusForbidden, gin.H{"error": "Phàm nhân chưa thể lĩnh ngộ Tiên Cổ Phương"})
		return
	}
	if existing, err := RecipeSvc.Get(tx, playerID.String(), req.RecipeID); err == nil && existing != nil && existing.IsUnlocked {
		c.JSON(http.StatusConflict, gin.H{"error": "Bạn đã lĩnh ngộ Bí Phương này rồi"})
		return
	}
	masteries := models.PathMasteriesMap{}
	_ = json.Unmarshal(masteriesRaw, &masteries)
	reqRealm := gamefx.CustomGuMinRealmForRank(targetRank)
	if gamefx.PathMasteryLevel(extractPlayerPathPoints(masteries, cleanPath)) < reqRealm {
		c.JSON(http.StatusForbidden, gin.H{"error": fmt.Sprintf("Cần đạt %s lưu phái %s để lĩnh ngộ Bí Phương này", gamefx.PathMasteryLevelName(reqRealm), cleanPath)})
		return
	}

	tCost := gamefx.ConceiveThoughtCost(targetRank)
	pCost := gamefx.ConceiveStoneCost(targetRank)
	iCost := gamefx.ConceiveImmortalStoneCost(targetRank)
	if thought < tCost || pStones < pCost || iStones < iCost {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không đủ Niệm Lực hoặc Đá để lĩnh ngộ Bí Phương"})
		return
	}
	if _, err := tx.Exec(`
		UPDATE players
		SET current_thought = current_thought - $1,
		    primeval_stones = primeval_stones - $2,
		    immortal_stones = immortal_stones - $3
		WHERE id = $4
	`, tCost, pCost, iCost, playerID); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi trừ chi phí lĩnh ngộ", err))
		return
	}
	if err := RecipeSvc.Upsert(tx, &services.RecipeProgress{
		PlayerID:       playerID.String(),
		RecipeID:       req.RecipeID,
		CompletionRate: 100.0,
		IsUnlocked:     true,
	}); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể lưu tiến độ Bí Phương", err))
		return
	}
	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi xác nhận lĩnh ngộ", err))
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"success":   true,
		"recipe_id": req.RecipeID,
		"message":   fmt.Sprintf("Đã lĩnh ngộ Bí Phương [%s] (Rank %d)! Có thể luyện chế trong Lò Luyện.", guName, targetRank),
	})
}
