package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"math/rand"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/gamefx"
	"github.com/vippro67/GuWorld/backend/internal/models"
	"github.com/vippro67/GuWorld/backend/internal/worldfeed"
	"github.com/vippro67/GuWorld/backend/pkg/logger"
)

// resolveArrivalPvPAttack validates and initiates a player-targeted PvP encounter
// upon arriving at a cell. When earlyReturn is true, the caller should return
// (logMsg, false, nil) immediately without running cell-arrival encounters.
func resolveArrivalPvPAttack(
	tx *sql.Tx,
	player *models.Player,
	attackTargetID string,
	instanceID sql.NullString,
	playerTerritory SectTerritoryInfo,
) (logMsg string, pvpTriggered bool, earlyReturn bool, err error) {
	targetUUID, errUUID := uuid.Parse(attackTargetID)
	if errUUID != nil {
		return "", false, false, nil
	}

	queryStr := `
		SELECT p.id
		FROM players p
		WHERE p.id = $1 AND p.id != $2
		  AND p.active_combat IS NULL
		  AND (p.party_id IS NULL OR p.party_id IS DISTINCT FROM (SELECT party_id FROM players WHERE id=$2))
		  AND (p.last_activity >= NOW() - INTERVAL '5 minutes' OR p.last_mana_update >= NOW() - INTERVAL '5 minutes')
		  AND p.map_instance_id IS NOT DISTINCT FROM (SELECT map_instance_id FROM players WHERE id=$2)
		  AND COALESCE((SELECT world_map_id FROM region_world_maps WHERE region_id=p.current_region),'world_map') =
		      COALESCE((SELECT world_map_id FROM region_world_maps WHERE region_id=(SELECT current_region FROM players WHERE id=$2)),'world_map')
		FOR UPDATE OF p
	`
	var matchedID uuid.UUID
	errTarget := tx.QueryRow(queryStr, targetUUID, player.ID).Scan(&matchedID)
	if errTarget != nil {
		if errTarget != sql.ErrNoRows {
			return "", false, false, errTarget
		}
		var exists bool
		_ = tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM players WHERE id = $1)`, targetUUID).Scan(&exists)
		if exists {
			return "Cổ Sư này đang bận, trong tổ đội của đạo hữu hoặc hiện quy ẩn; không thể khai chiến!", false, true, nil
		}
		return "", false, false, nil
	}

	targetPlayer, errLoad := evaluateManaTxEquippedReadonly(tx, targetUUID)
	if errLoad != nil {
		return "Không thể tải thông tin đối thủ!", false, true, nil
	}
	if err := checkRegionAction(targetPlayer.CurrentRegion, "pvp"); err != nil {
		return err.Error(), false, true, nil
	}
	if instanceID.Valid && instanceID.String != "" {
		if instUUID, errUUID := uuid.Parse(instanceID.String); errUUID == nil {
			if instRules, errRules := GetSpatialRealmRules(instUUID); errRules == nil && instRules != nil {
				if instRules.PvPMode == "SAFE" {
					return "Khu vực bí cảnh này cấm giao tranh giữa các Cổ sư (SAFE mode)!", false, true, nil
				}
			}
		}
	}
	if err := checkRegionAction(targetPlayer.CurrentRegion, "combat"); err != nil {
		return err.Error(), false, true, nil
	}
	if err := checkRegionEquippedGus(targetPlayer.CurrentRegion, targetPlayer.GuInventory); err != nil {
		return err.Error(), false, true, nil
	}
	if targetPlayer.Statuses.Has("pvp_immunity") {
		return fmt.Sprintf("Cổ Sư %s đang trong thời gian Miễn Chiến sau khi hồi sinh, không thể tấn công!", targetPlayer.Username), false, true, nil
	}

	dx := math.Abs(float64(targetPlayer.X - player.X))
	dy := math.Abs(float64(targetPlayer.Y - player.Y))
	dist := int(math.Max(dx, dy))

	stats := calculatePlayerStatsWithTerritory(player, playerTerritory)
	maxPvPRange := 2 + int(stats["attack_range"]) + int(stats["combat_range"])

	if IsSafeZone(player.CurrentRegion, player.X, player.Y) || IsSafeZone(targetPlayer.CurrentRegion, targetPlayer.X, targetPlayer.Y) {
		return "Không thể tấn công trong Vùng An Toàn!", false, true, nil
	}

	targetTerritory := CheckPlayerSectTerritory(tx, targetPlayer.ID, targetPlayer.CurrentRegion, targetPlayer.X, targetPlayer.Y)
	if targetTerritory.InTerritory && !targetTerritory.IsShielded {
		return fmt.Sprintf("Cổ Sư %s đang ở trong phạm vi lãnh địa Tông Môn %s, được trận pháp Hộ Sơn che chở không thể tấn công!", targetPlayer.Username, targetTerritory.SectName), false, true, nil
	}
	if playerTerritory.SectID != "" && playerTerritory.SectID == targetTerritory.SectID {
		return "Đồng môn tương tàn là điều đại kỵ trong Tông Môn!", false, true, nil
	}
	if dist > maxPvPRange {
		return fmt.Sprintf("Khoảng cách quá xa (%d ô)! Cần tiếp cận đối phương trong vòng %d ô để khai chiến.", dist, maxPvPRange), false, true, nil
	}

	if player.Statuses.Has("pvp_immunity") {
		RemovePvpImmunity(tx, player.ID)
		player.Statuses.Remove("pvp_immunity")
		logMsg += " [Chủ động khai chiến, trạng thái Miễn Chiến bị phá vỡ!]"
	}

	targetStats := calculatePlayerStatsWithTerritory(&targetPlayer, targetTerritory)
	enemyHP := targetPlayer.HP
	if enemyHP <= 0 {
		enemyHP = targetPlayer.BaseHP
	}
	if enemyHP <= 0 {
		enemyHP = 100.0
	}
	enemyMaxHP := gamefx.EffectiveMaxHP(&targetPlayer)
	if enemyMaxHP <= 0 {
		enemyMaxHP = 100.0
	}
	combatStartedAt := time.Now().UTC()

	pvpCombat := models.CombatState{
		CombatOwnerID:       player.ID.String(),
		CombatStartedAt:     combatStartedAt,
		EnemyTemplateID:     targetPlayer.ID.String(),
		EnemyName:           targetPlayer.Username,
		EnemyAvatarURL:      targetPlayer.AvatarURL,
		EnemyType:           "PVP",
		CombatMode:          "real",
		EnemyHP:             enemyHP,
		EnemyMaxHP:          enemyMaxHP,
		EnemyMana:           targetPlayer.CurrentMana,
		EnemyMaxMana:        targetPlayer.MaxMana,
		EnemyDamage:         targetStats["attack"],
		EnemyDefense:        targetStats["defense"],
		EnemySpeed:          targetStats["speed"],
		EnemyRank:           targetPlayer.Rank,
		EnemySubRank:        targetPlayer.SubRank,
		EnemyGuInventory:    targetPlayer.GuInventory,
		EnemyDaoMarks:       targetPlayer.DaoMarks,
		EnemyPathMasteries:  targetPlayer.PathMasteries,
		EnemyCombatSettings: &targetPlayer.CombatSettings,
		TargetPlayerID:      targetPlayer.ID.String(),
	}
	gamefx.ApplyEnemyEffects(&pvpCombat, &targetPlayer)
	player.ActiveCombat = &pvpCombat

	attackerStats := CalculatePlayerStats(player)
	defenderCombat := models.CombatState{
		CombatOwnerID: player.ID.String(), CombatStartedAt: combatStartedAt,
		EnemyTemplateID: player.ID.String(), EnemyName: player.Username,
		EnemyAvatarURL: player.AvatarURL, EnemyType: "PVP", CombatMode: "real",
		EnemyHP: player.HP, EnemyMaxHP: gamefx.EffectiveMaxHP(player), EnemyMana: player.CurrentMana,
		EnemyMaxMana: player.MaxMana, EnemyDamage: attackerStats["attack"], EnemyDefense: attackerStats["defense"],
		EnemySpeed: attackerStats["speed"], EnemyRank: player.Rank, EnemySubRank: player.SubRank,
		EnemyGuInventory: player.GuInventory, EnemyDaoMarks: player.DaoMarks,
		EnemyPathMasteries: player.PathMasteries, EnemyCombatSettings: &player.CombatSettings,
		TargetPlayerID: targetPlayer.ID.String(),
	}
	gamefx.ApplyEnemyEffects(&defenderCombat, player)
	defenderJSON, marshalErr := json.Marshal(&defenderCombat)
	if marshalErr != nil {
		return "", false, false, marshalErr
	}
	updated, updateErr := tx.Exec(`UPDATE players SET active_combat=$1, version=version+1, state_revision=state_revision+1 WHERE id=$2 AND active_combat IS NULL`, string(defenderJSON), targetPlayer.ID)
	if updateErr != nil {
		return "", false, false, updateErr
	}
	if rows, _ := updated.RowsAffected(); rows != 1 {
		player.ActiveCombat = nil
		return "Cổ Sư này vừa vào một trận chiến khác.", false, true, nil
	}
	if err := markApertureAbsorptionInterrupted(tx, player.ID); err != nil {
		return "", false, false, err
	}
	if err := markApertureAbsorptionInterrupted(tx, targetPlayer.ID); err != nil {
		return "", false, false, err
	}
	logMsg = fmt.Sprintf("Khai chiến! Đạo hữu tấn công Cổ Sư %s tại khoảng cách %d ô!", targetPlayer.Username, dist)
	return logMsg, true, false, nil
}

// ambushRollChance computes the percentage chance [5, 95] for an adjacent
// monster of the given rank to ambush a moving player with disguiseLevel.
func ambushRollChance(rank int, disguiseLevel float64) int {
	if rank <= 0 {
		rank = 1
	}
	chance := 50 + (rank * 2) - int(disguiseLevel)
	if chance < 5 {
		return 5
	}
	if chance > 95 {
		return 95
	}
	return chance
}

// resolveArrivalAdjacentAmbush checks the 8 neighboring tiles for an uncleared
// monster/boss and rolls for an ambush encounter.
func resolveArrivalAdjacentAmbush(
	tx *sql.Tx,
	player *models.Player,
	mapInstance string,
	isPublicAperture bool,
	clearedCellCooldown time.Duration,
	loadedInstanceID *sql.NullString,
	pendingWorldChanges *[]worldfeed.Event,
) (string, bool, error) {
	combatDenied := checkRegionAction(player.CurrentRegion, "combat")
	monsterCombatDenied := checkRegionAction(player.CurrentRegion, "monster_combat")
	if combatDenied != nil || monsterCombatDenied != nil {
		return "", false, nil
	}

	for ax := -1; ax <= 1; ax++ {
		for ay := -1; ay <= 1; ay++ {
			if ax == 0 && ay == 0 {
				continue
			}
			adjX := player.X + ax
			adjY := player.Y + ay

			if isCellClearedInInstance(player.CurrentRegion, mapInstance, adjX, adjY, clearedCellCooldown) {
				continue
			}

			adj := ResolveCellInRegion(player.CurrentRegion, adjX, adjY)
			if isPublicAperture {
				adj = resolvePublicApertureCell(mapInstance, adjX, adjY)
				adj, _ = publicApertureNPCCell(tx, mapInstance, adj)
				if strings.HasPrefix(adj.Content, publicApertureNPCCellPrefix) {
					continue
				}
			}

			if adj.Type != "Monster" && adj.Type != "Boss" {
				continue
			}
			rank := adj.Rank
			if rank <= 0 {
				rank = 1
			}
			if rand.Intn(100) >= ambushRollChance(rank, PlayerDisguiseLevel(player)) {
				continue
			}

			mon, ok := models.MonsterRegistry[adj.Content]
			if !ok {
				var errLoadMon error
				mon, errLoadMon = db.LoadMonsterTemplate(tx, adj.Content)
				if errLoadMon != nil {
					return "", false, errLoadMon
				}
			}
			var logMsg string
			if mon.ID != "" {
				subRank := adj.SubRank
				if subRank <= 0 {
					subRank = 1
				}
				combatState := models.BuildCombatStateFromMonsterWithRegion(mon, rank, subRank, regionMonsterGuPool(player.CurrentRegion))
				combatState.WorldMonsterRegionID = player.CurrentRegion
				player.ActiveCombat = &combatState
				logMsg = fmt.Sprintf("Phục kích! Quái thú %s lân cận (%d, %d) chủ động lao ra tấn công đạo hữu!", mon.Name, adjX, adjY)
			}
			if err := setMonsterCellClearedInInstance(player.CurrentRegion, mapInstance, adjX, adjY, player.ID.String(), adj.Content); err != nil {
				logger.S.Errorf("Failed to mark cell cleared in Redis for player %s at (%d,%d): %v", player.ID, adjX, adjY, err)
			}
			instanceID := ""
			if loadedInstanceID != nil && loadedInstanceID.Valid {
				instanceID = loadedInstanceID.String
			}
			queueWorldChange(pendingWorldChanges, newWorldChangeEvent("world_monster", "killed", player.CurrentRegion, instanceID, adjX, adjY, map[string]any{"monster_name": mon.Name}))
			if player.ClearedCells == nil {
				player.ClearedCells = make(models.ClearedCellsMap)
			}
			coordKeyAdj := fmt.Sprintf("%d,%d", adjX, adjY)
			player.ClearedCells[coordKeyAdj] = time.Now().Format(time.RFC3339)
			return logMsg, true, nil
		}
	}
	return "", false, nil
}

// applyExploreMoveGuEffects fires ON_EXPLORE_MOVE on active equipped Gus.
func applyExploreMoveGuEffects(player *models.Player) string {
	var exploreEventMsg string
	for _, gu := range player.GuInventory {
		if gu.Equipped && gu.Status == "ACTIVE" {
			if spec, ok := models.GetGu(gu.GuID, gu.Rank); ok {
				if msg, err := HandleGuEvent(player, spec, gu, "ON_EXPLORE_MOVE"); err == nil && msg != "" {
					exploreEventMsg = msg
				}
			}
		}
	}
	return exploreEventMsg
}
