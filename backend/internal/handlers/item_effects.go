package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"math/rand"
	"strings"

	"github.com/google/uuid"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/gamefx"
	"github.com/vippro67/GuWorld/backend/internal/models"
	"github.com/vippro67/GuWorld/backend/internal/services"
	"github.com/vippro67/GuWorld/backend/internal/util"
	"github.com/vippro67/GuWorld/backend/pkg/logger"
)

type ItemEffectHandler func(tx *sql.Tx, player *models.Player, item models.ItemSpec, value float64) (string, error)

var ValidateItemEffects = map[string]ItemEffectHandler{
	"mortal_only":   mortalOnlyEffect,
	"immortal_only": immortalOnlyEffect,
	"min_rank":      minRankEffect,
	"max_rank":      maxRankEffect,
}

var ApplyItemEffects = map[string]ItemEffectHandler{
	"restore_hp":                  restoreHPEffect,
	"restore_mana":                restoreManaEffect,
	"soul_boost":                  soulBoostEffect,
	"remove_negative_status":      removeNegativeStatusEffect,
	"lifespan_boost":              lifespanBoostEffect,
	"open_mine_chest":             openMineChestEffect,
	"open_immortal_mine_chest":    openImmortalMineChestEffect,
	"heal_aperture":               healApertureEffect,
	"increase_aperture_area":      increaseApertureAreaEffect,
	"increase_aperture_time_rate": increaseApertureTimeRateEffect,
	"add_dao_marks":               addDaoMarksEffect,
	"increase_human_qi":           increaseHumanQi,
	"restore_earth_qi":            restoreEarthQiEffect,
	"restore_heaven_qi":           restoreHeavenQiEffect,
	"random_constitution":         randomConstitutionEffect,
	"random_race":                 randomRaceEffect,
	"exit_spatial_realm":          exitSpatialRealmEffect,
	"spring_egg_hatch":            springEggHatchEffect,
}

func exitSpatialRealmEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, _ float64) (string, error) {
	var instanceID uuid.UUID
	var region string
	var x, y int
	err := tx.QueryRow(`SELECT instance_id,return_region_id,return_x,return_y FROM shared_spatial_instance_members WHERE player_id=$1 AND exited_at IS NULL FOR UPDATE`, player.ID).
		Scan(&instanceID, &region, &x, &y)
	if err == sql.ErrNoRows {
		return "", fmt.Errorf("đạo hữu không ở trong bí cảnh bản đồ")
	}
	if err != nil {
		return "", fmt.Errorf("không thể tải phiên bí cảnh: %w", err)
	}
	result, err := tx.Exec(`UPDATE players SET current_region=$1,x=$2,y=$3,map_instance_id=NULL WHERE id=$4 AND map_instance_id=$5`, region, x, y, player.ID, instanceID)
	if err != nil {
		return "", err
	}
	updated, err := result.RowsAffected()
	if err != nil || updated != 1 {
		return "", fmt.Errorf("trạng thái nhân vật không khớp phiên bí cảnh")
	}
	if _, err := tx.Exec(`UPDATE shared_spatial_instance_members SET exited_at=NOW(),exit_reason='GU_EFFECT' WHERE player_id=$1 AND instance_id=$2 AND exited_at IS NULL`, player.ID, instanceID); err != nil {
		return "", err
	}
	placePlayerAt(player, region, x, y)
	return fmt.Sprintf("Đạo hữu sử dụng %s để thoát khỏi bí cảnh.", item.Name), nil
}

func randomConstitutionEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, _ float64) (string, error) {
	defs := gamefx.AllConstitutions()
	if len(defs) == 0 {
		return "", fmt.Errorf("không có thể chất nào trong registry.")
	}
	if len(defs) == 1 {
		def := defs[0]
		player.Constitution = def.Key
		return fmt.Sprintf("Đạo hữu sử dụng %s, thức tỉnh thể chất [%s]!", item.Name, gamefx.ConstitutionDisplayName(def.Key)), nil
	}
	chosen := defs[rand.Intn(len(defs))]
	for chosen.Key == player.Constitution {
		chosen = defs[rand.Intn(len(defs))]
	}
	player.Constitution = chosen.Key
	return fmt.Sprintf("Đạo hữu sử dụng %s, thức tỉnh thể chất [%s]!", item.Name, gamefx.ConstitutionDisplayName(chosen.Key)), nil
}

func randomRaceEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, _ float64) (string, error) {
	defs := gamefx.AllRaces()
	if len(defs) == 0 {
		return "", fmt.Errorf("không có chủng tộc nào trong registry.")
	}
	if len(defs) == 1 {
		def := defs[0]
		player.Race = def.Key
		return fmt.Sprintf("Đạo hữu sử dụng %s, chuyển hóa thành chủng tộc [%s]!", item.Name, gamefx.RaceDisplayName(def.Key)), nil
	}
	chosen := defs[rand.Intn(len(defs))]
	for chosen.Key == player.Race {
		chosen = defs[rand.Intn(len(defs))]
	}
	player.Race = chosen.Key
	return fmt.Sprintf("Đạo hữu sử dụng %s, chuyển hóa thành chủng tộc [%s]!", item.Name, gamefx.RaceDisplayName(chosen.Key)), nil
}

func healApertureEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, val float64) (string, error) {
	if val <= 0 {
		return "", nil
	}
	if !util.IsImmortalPlayer(player) {
		return "", fmt.Errorf("%s chỉ dành cho Cổ Tiên để trị liệu tiên khiếu.", item.Name)
	}
	player.ApertureDamage -= val
	if player.ApertureDamage < 0 {
		player.ApertureDamage = 0
	}

	// Cập nhật HP tiên khiếu trong bảng immortal_apertures
	var apID string
	var apertureHP, maxApertureHP int
	var state string
	err := tx.QueryRow(`
		SELECT id, aperture_hp, max_aperture_hp, state 
		FROM immortal_apertures 
		WHERE player_id = $1
	`, player.ID).Scan(&apID, &apertureHP, &maxApertureHP, &state)

	if err == sql.ErrNoRows {
		return "", fmt.Errorf("không tìm thấy Tiên Khiếu của đạo hữu.")
	} else if err != nil {
		return "", fmt.Errorf("lỗi khi truy vấn Tiên Khiếu: %w", err)
	}

	newHP := apertureHP + int(val)
	if newHP > maxApertureHP {
		newHP = maxApertureHP
	}
	newState := state
	if state == "DAMAGED" && newHP >= maxApertureHP {
		hasActiveTrib, errActive := db.HasActiveTribulationOrEnemies(tx, apID)
		if errActive == nil && !hasActiveTrib {
			newState = "STABLE"
		}
	}

	_, err = tx.Exec(`
		UPDATE immortal_apertures 
		SET aperture_hp = $1, state = $2, updated_at = NOW() 
		WHERE id = $3
	`, newHP, newState, apID)
	if err != nil {
		return "", fmt.Errorf("lỗi khi cập nhật sinh lực Tiên Khiếu: %w", err)
	}

	return fmt.Sprintf("Đạo hữu sử dụng %s, khôi phục %.0f sinh lực Tiên Khiếu!", item.Name, val), nil
}

func increaseApertureAreaEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, val float64) (string, error) {
	if val <= 0 {
		return "", nil
	}
	if !util.IsImmortalPlayer(player) {
		return "", fmt.Errorf("%s chỉ dành cho Cổ Tiên.", item.Name)
	}
	res, err := tx.Exec(`
		UPDATE immortal_apertures
		SET area_size = area_size + $1, updated_at = NOW()
		WHERE player_id = $2
	`, int64(val), player.ID)
	if err != nil {
		return "", fmt.Errorf("lỗi khi mở rộng diện tích Tiên Khiếu: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return "", fmt.Errorf("không tìm thấy Tiên Khiếu của đạo hữu.")
	}
	return fmt.Sprintf("Đạo hữu sử dụng %s, gia tăng %.0f diện tích Tiên Khiếu!", item.Name, val), nil
}

func increaseApertureTimeRateEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, val float64) (string, error) {
	if val <= 0 {
		return "", nil
	}
	if !util.IsImmortalPlayer(player) {
		return "", fmt.Errorf("%s chỉ dành cho Cổ Tiên.", item.Name)
	}
	res, err := tx.Exec(`
		UPDATE immortal_apertures
		SET time_rate = time_rate + $1, updated_at = NOW()
		WHERE player_id = $2
	`, val, player.ID)
	if err != nil {
		return "", fmt.Errorf("lỗi khi tăng tốc độ thời gian Tiên Khiếu: %w", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return "", fmt.Errorf("không tìm thấy Tiên Khiếu của đạo hữu.")
	}
	return fmt.Sprintf("Đạo hữu sử dụng %s, gia tăng %.1f tốc độ thời gian Tiên Khiếu!", item.Name, val), nil
}

// DaoMarksItemPath trả về path chuẩn hoá mà item "Đạo Tài" bổ sung Đạo Ngân vào
// (lấy path đầu tiên trong cột path của item_dictionary).
func DaoMarksItemPath(item models.ItemSpec) string {
	if strings.TrimSpace(item.Path) == "" {
		return ""
	}
	var paths []string
	if err := json.Unmarshal([]byte(item.Path), &paths); err != nil {
		return ""
	}
	for _, p := range paths {
		if clean := gamefx.CleanPath(p); clean != "" {
			return clean
		}
	}
	return ""
}

// addDaoMarksEffect cộng Đạo Ngân của đúng lưu phái mà item thuộc về. Item dùng
// effect block ADD_DAO_MARKS, params.value = số Đạo Ngân mỗi món (1000 ở
// Đạo Tài). Đạo Ngân được ghi vào player.DaoMarks; UseItem/UseItems persist
// xuống immortal_apertures sau khi áp toàn bộ effect (giống soul_boost).
func addDaoMarksEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, val float64) (string, error) {
	if val <= 0 {
		return "", nil
	}
	if !util.IsImmortalPlayer(player) {
		return "", fmt.Errorf("%s chỉ dành cho Cổ Tiên.", item.Name)
	}
	path := DaoMarksItemPath(item)
	if path == "" {
		return "", fmt.Errorf("%s không xác định được lưu phái để bổ sung Đạo Ngân.", item.Name)
	}
	var hasAperture bool
	if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM immortal_apertures WHERE player_id = $1)`, player.ID).Scan(&hasAperture); err != nil {
		return "", fmt.Errorf("không thể kiểm tra Tiên Khiếu: %w", err)
	}
	if !hasAperture {
		return "", fmt.Errorf("không tìm thấy Tiên Khiếu của đạo hữu.")
	}
	if player.DaoMarks == nil {
		player.DaoMarks = make(models.DaoMarksMap)
	}
	player.DaoMarks[path] = addInt64Capped(player.DaoMarks[path], scaleInt64Capped(1, val))
	return fmt.Sprintf("Đạo hữu sử dụng %s, gia tăng %.0f Đạo Ngân [%s]!", item.Name, val, strings.ToUpper(path)), nil
}

func increaseHumanQi(tx *sql.Tx, player *models.Player, item models.ItemSpec, val float64) (string, error) {
	if val <= 0 {
		return "", nil
	}

	gained := AddHumanQi(player, val)

	return fmt.Sprintf("Đạo hữu sử dụng %s, tăng %.0f nhân khí!", item.Name, gained), nil
}

func restoreEarthQiEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, val float64) (string, error) {
	if val <= 0 {
		return "", nil
	}
	if !util.IsImmortalPlayer(player) {
		return "", fmt.Errorf("%s chỉ dành cho Cổ Tiên để nạp Địa Khí cho Tiên Khiếu.", item.Name)
	}

	var apID string
	var earthQi, maxEarthQi float64
	var heavenQi float64
	var state string
	err := tx.QueryRow(`
		SELECT id, earth_qi, max_earth_qi, heaven_qi, state
		FROM immortal_apertures
		WHERE player_id = $1
	`, player.ID).Scan(&apID, &earthQi, &maxEarthQi, &heavenQi, &state)
	if err == sql.ErrNoRows {
		return "", fmt.Errorf("không tìm thấy Tiên Khiếu của đạo hữu.")
	} else if err != nil {
		return "", fmt.Errorf("lỗi khi truy vấn Tiên Khiếu: %w", err)
	}

	newEarthQi := math.Min(maxEarthQi, earthQi+val)
	newState := state
	if newState == "UNBALANCED" && newEarthQi > 0 && heavenQi > 0 {
		newState = "STABLE"
	}

	_, err = tx.Exec(`
		UPDATE immortal_apertures
		SET earth_qi = $1, state = $2, updated_at = NOW()
		WHERE id = $3
	`, newEarthQi, newState, apID)
	if err != nil {
		return "", fmt.Errorf("không thể cập nhật Địa Khí Tiên Khiếu: %w", err)
	}

	return fmt.Sprintf("Đạo hữu sử dụng %s, nạp thêm +%.0f Địa Khí vào Tiên Khiếu (Hiện tại: %.0f/%.0f)!", item.Name, val, newEarthQi, maxEarthQi), nil
}

func restoreHeavenQiEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, val float64) (string, error) {
	if val <= 0 {
		return "", nil
	}
	if !util.IsImmortalPlayer(player) {
		return "", fmt.Errorf("%s chỉ dành cho Cổ Tiên để nạp Thiên Khí cho Tiên Khiếu.", item.Name)
	}

	var apID string
	var heavenQi, maxHeavenQi float64
	var earthQi float64
	var state string
	err := tx.QueryRow(`
		SELECT id, heaven_qi, max_heaven_qi, earth_qi, state
		FROM immortal_apertures
		WHERE player_id = $1
	`, player.ID).Scan(&apID, &heavenQi, &maxHeavenQi, &earthQi, &state)
	if err == sql.ErrNoRows {
		return "", fmt.Errorf("không tìm thấy Tiên Khiếu của đạo hữu.")
	} else if err != nil {
		return "", fmt.Errorf("lỗi khi truy vấn Tiên Khiếu: %w", err)
	}

	newHeavenQi := math.Min(maxHeavenQi, heavenQi+val)
	newState := state
	if newState == "UNBALANCED" && newHeavenQi > 0 && earthQi > 0 {
		newState = "STABLE"
	}

	_, err = tx.Exec(`
		UPDATE immortal_apertures
		SET heaven_qi = $1, state = $2, updated_at = NOW()
		WHERE id = $3
	`, newHeavenQi, newState, apID)
	if err != nil {
		return "", fmt.Errorf("không thể cập nhật Thiên Khí Tiên Khiếu: %w", err)
	}

	return fmt.Sprintf("Đạo hữu sử dụng %s, nạp thêm +%.0f Thiên Khí vào Tiên Khiếu (Hiện tại: %.0f/%.0f)!", item.Name, val, newHeavenQi, maxHeavenQi), nil
}

func lifespanBoostEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, val float64) (string, error) {
	player.Lifespan += val
	return fmt.Sprintf("Đạo hữu sử dụng %s, gia tăng %.0f năm thọ nguyên tối đa và hồi phục %.0f năm tuổi thọ!", item.Name, val, val), nil
}

func restoreManaEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, value float64) (string, error) {
	player.CurrentMana += value
	if player.CurrentMana > player.MaxMana {
		player.CurrentMana = player.MaxMana
	}
	return fmt.Sprintf("Đạo hữu sử dụng %s, phục hồi %.0f Chân Nguyên!", item.Name, value), nil
}

func restoreHPEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, value float64) (string, error) {
	player.HP += value
	if player.HP > gamefx.EffectiveMaxHP(player) {
		player.HP = gamefx.EffectiveMaxHP(player)
	}
	return fmt.Sprintf("Đạo hữu sử dụng %s, hồi phục %.0f HP!", item.Name, value), nil
}

func mortalOnlyEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, _ float64) (string, error) {
	if util.IsImmortalPlayer(player) {
		return "", fmt.Errorf("%s chỉ bổ sung Chân Nguyên phàm cấp; Cổ Tiên cần Tiên Nguyên Thạch hoặc Tiên Khiếu ngưng tụ Tiên Nguyên.", item.Name)
	}
	return "", nil
}

func immortalOnlyEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, _ float64) (string, error) {
	if !util.IsImmortalPlayer(player) {
		return "", fmt.Errorf("%s chỉ dành cho Cổ Tiên.", item.Name)
	}
	return "", nil
}

func minRankEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, val float64) (string, error) {
	if float64(player.Rank) < val {
		return "", fmt.Errorf("Yêu cầu tu vi tối thiểu %s để sử dụng %s.", models.GetRankName(int(val)), item.Name)
	}
	return "", nil
}

func maxRankEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, val float64) (string, error) {
	if float64(player.Rank) > val {
		return "", fmt.Errorf("Tu vi vượt quá giới hạn tối đa %s để sử dụng %s.", models.GetRankName(int(val)), item.Name)
	}
	return "", nil
}

func soulBoostEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, val float64) (string, error) {
	if math.IsNaN(val) || math.IsInf(val, 0) || val <= 0 {
		return "", nil
	}
	if player.DaoMarks == nil {
		player.DaoMarks = make(models.DaoMarksMap)
	}
	player.DaoMarks["soul"] = addInt64Capped(player.DaoMarks["soul"], scaleInt64Capped(1, val))
	return fmt.Sprintf("Hồn phách của đạo hữu được tráng kiện (+%.0f điểm Hồn lực).", val), nil
}

func removeNegativeStatusEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, _ float64) (string, error) {
	return "", nil
}

func formatSummaryOfRewards(reward map[string]interface{}) string {
	if reward == nil {
		return "Không có phần thưởng"
	}
	rewardType, _ := reward["type"].(string)
	switch rewardType {
	case "stones":
		qty, _ := reward["quantity"].(int)
		return fmt.Sprintf("Nhận được %d Nguyên Thạch", qty)
	case "gu":
		name, _ := reward["name"].(string)
		return fmt.Sprintf("Nhận được Cổ trùng [%s]", name)
	case "recipe":
		name, _ := reward["name"].(string)
		rate, _ := reward["completion_rate"].(float64)
		return fmt.Sprintf("Nhận được Bí phương [%s] (%.0f%%)", name, rate)
	case "material":
		name, _ := reward["name"].(string)
		qty, _ := reward["quantity"].(int)
		return fmt.Sprintf("Nhận được %dx %s", qty, name)
	default:
		return fmt.Sprintf("Nhận được %v", reward)
	}
}

func openMineChestEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, _ float64) (string, error) {
	return openMineChestRoll(tx, player, item, 0, 1.0)
}

// openImmortalMineChestEffect mở Rương Mỏ Tiên Thạch (nhả từ Tiên Mạch). Cùng
// tỉ lệ 40% bí phương / 60% vật phẩm như rương thường, nhưng ưu tiên rank >= 6
// (x5 trọng số) nên bí phương lẫn vật phẩm trên Chuyển 5 rơi nhiều hơn hẳn.
func openImmortalMineChestEffect(tx *sql.Tx, player *models.Player, item models.ItemSpec, _ float64) (string, error) {
	return openMineChestRoll(tx, player, item, mineChestBoostMinRank, mineChestBoostFactor)
}

// mineChestBoostMinRank/Factor: rank >= 6 (tức Chuyển 6-9) được nhân trọng số
// khi roll từ Rương Mỏ Tiên Thạch.
const (
	mineChestBoostMinRank = 6
	mineChestBoostFactor  = 5.0
)

func openMineChestRoll(tx *sql.Tx, player *models.Player, item models.ItemSpec, boostMinRank int, boostFactor float64) (string, error) {
	msg := fmt.Sprintf("Mở %s thành công!\n", item.Name)

	// ── Roll type: Recipe 40% | Vật phẩm (Material/Food) 60% ──
	if rand.Float64()*100.0 < 40.0 {
		// ── RECIPE DROP (40%) ──
		recipeMsg, _ := rollRecipeDrop(tx, player, boostMinRank, boostFactor)
		if recipeMsg != "" {
			msg += recipeMsg
		} else {
			// Hết bí phương khả dụng → rơi vật phẩm
			itemMsg, _ := rollItemDrop(tx, player, boostMinRank, boostFactor)
			msg += itemMsg
		}
	} else {
		// ── ITEM DROP (60%) ──
		itemMsg, _ := rollItemDrop(tx, player, boostMinRank, boostFactor)
		msg += itemMsg
	}

	return msg, nil
}

// rankDropMultiplier returns a weight multiplier for Gu/material of a given rank.
// Higher chest rank → lower multiplier → rarer drops. Rank ≥ 6 is extremely low.
func rankDropMultiplier(rank int) float64 {
	switch {
	case rank <= 1:
		return 1.0
	case rank == 2:
		return 0.8
	case rank == 3:
		return 0.5
	case rank == 4:
		return 0.25
	case rank == 5:
		return 0.10
	case rank == 6:
		return 0.005
	case rank == 7:
		return 0.001
	case rank == 8:
		return 0.0002
	default: // 9+
		return 0.00005
	}
}

// recipeDropMultiplier weights mine-chest recipe drops: higher rank rarer, but
// every rank stays reachable (recipes are sellable, so deep-rank drops must not
// be effectively impossible like rankDropMultiplier's 6+ tail).
func recipeDropMultiplier(rank int) float64 {
	switch {
	case rank <= 1:
		return 1.0
	case rank == 2:
		return 0.7
	case rank == 3:
		return 0.45
	case rank == 4:
		return 0.28
	case rank == 5:
		return 0.16
	case rank == 6:
		return 0.09
	case rank == 7:
		return 0.05
	case rank == 8:
		return 0.025
	case rank == 9:
		return 0.012
	default: // 10+
		return 0.006
	}
}

// effectiveDropLevel returns the drop-weighting level for a Gu/item, taking the
// higher of its rank and its rarity tier (1-9). A rank < 6 mortal Gu tagged
// with a high rarity is thus as rare as a high-rank Gu.
func effectiveDropLevel(rank, rarity int) int {
	if rarity > rank {
		return rarity
	}
	return rank
}

func rollItemDrop(tx *sql.Tx, player *models.Player, boostMinRank int, boostFactor float64) (string, map[string]interface{}) {
	pc := getPrecomputedPools()
	var chosen string
	if boostFactor > 1.0 {
		chosen = pc.rollDropBoosted(boostMinRank, boostFactor)
	} else {
		chosen = pc.rollDrop()
	}
	if chosen == "" {
		return "- Hòm trống rỗng, không có gì đặc biệt.\n", map[string]interface{}{"type": "none"}
	}

	InventorySvc.AddItem(tx, player.ID.String(), chosen, "materials", 1)
	matName := chosen
	if spec, ok := models.ItemRegistry[chosen]; ok {
		matName = spec.Name
	}
	return fmt.Sprintf("- Nhận được 1x %s\n", matName), map[string]interface{}{
		"type":     "material",
		"id":       chosen,
		"name":     matName,
		"quantity": 1,
	}
}

func rollRecipeDrop(tx *sql.Tx, player *models.Player, boostMinRank int, boostFactor float64) (string, map[string]interface{}) {
	pc := getPrecomputedPools()
	pc.loadRecipePool()
	allRecipes := pc.recipesByRank["all"]
	if len(allRecipes) == 0 {
		return "", nil
	}

	// Build map of already-unlocked recipes
	recipes, _ := RecipeSvc.ListByPlayer(player.ID.String())
	unlockedMap := make(map[string]float64)
	deduceMap := make(map[string]int)
	for _, r := range recipes {
		unlockedMap[r.RecipeID] = r.CompletionRate
		deduceMap[r.RecipeID] = r.DeduceCount
	}

	// Filter to candidates: not yet unlocked, or unlocked but < 100%
	var candidates []weightedRecipeEntry
	for _, ri := range allRecipes {
		if rate, ok := unlockedMap[ri.id]; !ok || rate < 100.0 {
			candidates = append(candidates, ri)
		}
	}
	if len(candidates) == 0 {
		return "", nil // All recipes at 100%
	}

	// Rương Tiên Thạch ưu tiên bí phương rank >= 6 bằng cách nhân trọng số.
	weightOf := func(c weightedRecipeEntry) float64 {
		if boostFactor > 1.0 && c.targetRank >= boostMinRank {
			return c.weight * boostFactor
		}
		return c.weight
	}

	var totalWeight float64
	for _, c := range candidates {
		totalWeight += weightOf(c)
	}
	if totalWeight <= 0 {
		return "", nil
	}

	r := rand.Float64() * totalWeight
	chosen := candidates[len(candidates)-1]
	for _, c := range candidates {
		r -= weightOf(c)
		if r <= 0 {
			chosen = c
			break
		}
	}
	completionRate := float64(rand.Intn(81)) // 0-80%

	// Find target Gu name for display
	targetGuName := chosen.targetGuID
	if spec, ok := models.GetGuAny(chosen.targetGuID); ok {
		targetGuName = spec.Name
	}

	// Duplicate handling: keep the higher completion rate
	existingRate, isDup := unlockedMap[chosen.id]
	effectiveRate := completionRate
	deduceCount := deduceMap[chosen.id]
	msg := fmt.Sprintf("- Lĩnh ngộ bí phương: [%s] (Độ hoàn thiện: %.0f%%)\n", targetGuName, completionRate)

	if isDup {
		if completionRate > existingRate {
			effectiveRate = completionRate
			msg = fmt.Sprintf("- Lĩnh ngộ bí phương: [%s] (Độ hoàn thiện: %.0f%% → %.0f%%)\n", targetGuName, existingRate, completionRate)
		} else {
			effectiveRate = existingRate
			msg = fmt.Sprintf("- Mở trùng bí phương: [%s] (Giữ mức hoàn thiện cao hơn: %.0f%%)\n", targetGuName, existingRate)
		}
	}

	// Add or update recipe
	if err := RecipeSvc.Upsert(tx, &services.RecipeProgress{
		PlayerID:       player.ID.String(),
		RecipeID:       chosen.id,
		CompletionRate: effectiveRate,
		IsUnlocked:     true,
		DeduceCount:    deduceCount,
	}); err != nil {
		logger.S.Errorf("rollRecipeDrop: failed to upsert recipe progress: %v", err)
		return "", nil
	}

	return msg, map[string]interface{}{
		"type":            "recipe",
		"id":              chosen.id,
		"target_gu_id":    chosen.targetGuID,
		"name":            targetGuName,
		"completion_rate": effectiveRate,
		"duplicate":       isDup,
	}
}
