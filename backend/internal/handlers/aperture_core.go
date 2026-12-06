package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"math/rand"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/gamefx"
	"github.com/vippro67/GuWorld/backend/internal/httperr"
	"github.com/vippro67/GuWorld/backend/internal/middleware"
	"github.com/vippro67/GuWorld/backend/internal/models"
	"github.com/vippro67/GuWorld/backend/pkg/logger"
)

func GetImmortalAperture(c *gin.Context) {
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	// 1. Fetch hydrated player (equipped Gu, constitution, race, statuses) so gamefx.Get has full context
	player, err := PlayerSvc.LoadEquipped(db.DB, playerID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Cổ sư không tồn tại"})
		return
	}

	if player.CurrentRegion == "aperture_interior" && player.MapInstanceID != "" {
		var ap models.ImmortalAperture
		var createdAt, updatedAt time.Time
		var publicRuinExpiresAt sql.NullTime
		err := db.DB.QueryRowContext(c.Request.Context(), `
			SELECT a.id, COALESCE(a.player_id::text, ''), a.aperture_rank, a.public_state, a.public_ruin_expires_at, a.grade, a.time_rate, a.aperture_hp, a.max_aperture_hp,
			       a.area_size, a.immortal_essence, a.essence_production_per_year, a.internal_years_passed, a.next_tribulation_year,
			       a.rank_start_year, a.earth_calamity_count, a.heavenly_tribulation_count, a.grand_tribulation_count,
			       a.myriad_tribulation_count, a.chaos_calamity_count, a.state, a.dao_marks,
			       COALESCE(a.heaven_qi, 100000), COALESCE(a.earth_qi, 100000), COALESCE(a.max_heaven_qi, 100000), COALESCE(a.max_earth_qi, 100000),
			       COALESCE(a.is_placed, false), a.placed_region, a.placed_x, a.placed_y, a.placed_at, a.created_at, a.updated_at
			FROM immortal_apertures a
			JOIN aperture_guest_roster g ON g.aperture_id = a.id AND g.player_id = $1
			WHERE a.id = $2 AND a.player_id IS NULL
	`, playerID, player.MapInstanceID).Scan(
			&ap.ID, &ap.PlayerID, &ap.ApertureRank, &ap.PublicState, &publicRuinExpiresAt, &ap.Grade, &ap.TimeRate, &ap.ApertureHP, &ap.MaxApertureHP,
			&ap.AreaSize, &ap.ImmortalEssence, &ap.EssenceProductionPerYear, &ap.InternalYearsPassed, &ap.NextTribulationYear,
			&ap.RankStartYear, &ap.EarthCalamityCount, &ap.HeavenlyTribulationCount, &ap.GrandTribulationCount,
			&ap.MyriadTribulationCount, &ap.ChaosCalamityCount, &ap.State, &ap.DaoMarks,
			&ap.HeavenQi, &ap.EarthQi, &ap.MaxHeavenQi, &ap.MaxEarthQi, &ap.IsPlaced, &ap.PlacedRegion, &ap.PlacedX,
			&ap.PlacedY, &ap.PlacedAt, &createdAt, &updatedAt)
		if err == nil {
			if publicRuinExpiresAt.Valid {
				ap.PublicRuinExpiresAt = &publicRuinExpiresAt.Time
			}
			ap.CreatedAt = createdAt
			ap.UpdatedAt = updatedAt
			ap.TribulationCount = ap.TotalTribulationCount()
			c.JSON(http.StatusOK, ap)
			return
		}
	}

	if player.Rank < 6 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Đạo hữu chưa thăng tiên (Rank 6), chưa có Tiên Khiếu."})
		return
	}

	// 2. Fetch aperture (read-only query)
	var ap models.ImmortalAperture
	var createdAt, updatedAt time.Time
	var publicRuinExpiresAt sql.NullTime
	err = db.DB.QueryRow(`
		SELECT id, player_id, aperture_rank, public_state, public_ruin_expires_at, grade, time_rate, aperture_hp, max_aperture_hp, area_size, immortal_essence, essence_production_per_year, internal_years_passed, next_tribulation_year, rank_start_year, earth_calamity_count, heavenly_tribulation_count, grand_tribulation_count, myriad_tribulation_count, chaos_calamity_count, state, dao_marks, COALESCE(heaven_qi, 100000), COALESCE(earth_qi, 100000), COALESCE(max_heaven_qi, 100000), COALESCE(max_earth_qi, 100000), COALESCE(is_placed, false), placed_region, placed_x, placed_y, placed_at, created_at, updated_at
		FROM immortal_apertures WHERE player_id = $1
	`, playerID).Scan(&ap.ID, &ap.PlayerID, &ap.ApertureRank, &ap.PublicState, &publicRuinExpiresAt, &ap.Grade, &ap.TimeRate, &ap.ApertureHP, &ap.MaxApertureHP, &ap.AreaSize, &ap.ImmortalEssence, &ap.EssenceProductionPerYear, &ap.InternalYearsPassed, &ap.NextTribulationYear, &ap.RankStartYear, &ap.EarthCalamityCount, &ap.HeavenlyTribulationCount, &ap.GrandTribulationCount, &ap.MyriadTribulationCount, &ap.ChaosCalamityCount, &ap.State, &ap.DaoMarks, &ap.HeavenQi, &ap.EarthQi, &ap.MaxHeavenQi, &ap.MaxEarthQi, &ap.IsPlaced, &ap.PlacedRegion, &ap.PlacedX, &ap.PlacedY, &ap.PlacedAt, &createdAt, &updatedAt)

	if err == sql.ErrNoRows {
		// Auto-create aperture (fallback for legacy players) — grade rolled from current Nhân Khí
		tx, txErr := db.DB.Begin()
		if txErr != nil {
			httperr.Respond(c, httperr.Internal("Database error", txErr))
			return
		}
		defer tx.Rollback()

		ap, err = createAperture(tx, playerID.String(), player.Rank, player.HumanQi, player.CurrentMana)
		if err != nil {
			httperr.Respond(c, httperr.Internal("Không thể khai mở Tiên Khiếu: "+err.Error(), err))
			return
		}
		if err := tx.Commit(); err != nil {
			httperr.Respond(c, httperr.Internal("Không thể lưu Tiên Khiếu: "+err.Error(), err))
			return
		}
		createdAt = ap.CreatedAt
		updatedAt = ap.UpdatedAt
	} else if err != nil {
		logger.S.Errorf("Error fetching aperture for player %s: %v", playerID, err)
		httperr.Respond(c, httperr.Internal("Lỗi truy vấn Tiên Khiếu", err))
		return
	}
	if publicRuinExpiresAt.Valid {
		ap.PublicRuinExpiresAt = &publicRuinExpiresAt.Time
	}

	ap.TribulationCount = ap.TotalTribulationCount()
	isImmortalPlayer := gamefx.Get(&player).Immortal
	if isImmortalPlayer && raceHasDeadAperture(player.Race) {
		tx, txErr := db.DB.BeginTx(c.Request.Context(), nil)
		if txErr != nil {
			httperr.Respond(c, httperr.Internal("Lỗi kiểm tra trạng thái Tiên Cương", txErr))
			return
		}
		suppressed, suppressErr := suppressTribulationsForDeadAperture(tx, playerID.String())
		if suppressErr != nil {
			_ = tx.Rollback()
			httperr.Respond(c, httperr.Internal("Lỗi đồng bộ trạng thái Tiên Cương", suppressErr))
			return
		}
		if commitErr := tx.Commit(); commitErr != nil {
			httperr.Respond(c, httperr.Internal("Lỗi lưu trạng thái Tiên Cương", commitErr))
			return
		}
		if suppressed {
			ap.State = "STABLE"
		}
		ap.EssenceProductionPerYear = 0
	}

	ap.CreatedAt = createdAt
	ap.UpdatedAt = updatedAt

	hasActiveTrib, errActive := db.HasActiveTribulationOrEnemies(db.DB, ap.ID)
	timeSpeedBonus := 0.0
	if !isImmortalPlayer && ap.TimeRate > 0 {
		timeSpeedBonus, _ = db.EquippedTimeSpeedBonus(db.DB, playerID.String())
	}
	now := time.Now()
	projection := projectImmortalApertureView(ap, player, updatedAt, timeSpeedBonus, hasActiveTrib, errActive == nil, now)
	ap = projection.aperture
	if projection.shouldPersist {
		_, errUpd := db.DB.ExecContext(c.Request.Context(), `
			UPDATE immortal_apertures
			SET state = $1, immortal_essence = $2, internal_years_passed = $3, updated_at = $4
			WHERE id = $5
		`, ap.State, ap.ImmortalEssence, ap.InternalYearsPassed, ap.UpdatedAt, ap.ID)
		if errUpd != nil {
			logger.S.Warnf("GetImmortalAperture: failed to sync aperture update for %s: %v", ap.ID, errUpd)
		}
	}

	if !isImmortalPlayer {
		if projection.shouldTriggerTribulation {
			_ = checkAndTriggerSingleAperture(ap.ID)
			_ = db.DB.QueryRow(`SELECT state FROM immortal_apertures WHERE id = $1`, ap.ID).Scan(&ap.State)
		}
	}
	ap.NextTribulationAt = apertureNextTribulationAt(ap, projection.effectiveTimeRate, isImmortalPlayer)

	c.JSON(http.StatusOK, ap)
}

// rollApertureGrade rolls the Tiên Khiếu grade based on Nhân Khí ratio q (0..1).
// Higher Nhân Khí increases the chance of higher grades (weights sum to a constant 21).
func rollApertureGrade(q float64) string {
	wExtreme := 1.0 + 9.0*q
	wHigh := 3.0 + 3.0*q
	wMid := 5.0
	roll := rand.Float64() * 21.0
	switch {
	case roll < wExtreme:
		return "EXTREME"
	case roll < wExtreme+wHigh:
		return "HIGH"
	case roll < wExtreme+wHigh+wMid:
		return "MID"
	default:
		return "LOW"
	}
}

// createAperture inserts a brand new Tiên Khiếu for a newly ascended player,
// rolls its grade from the Nhân Khí they had at ascension, and seeds starter nodes.
func createAperture(tx *sql.Tx, playerID string, apertureRank int, humanQi, currentMana float64) (models.ImmortalAperture, error) {
	q := math.Min(1.0, humanQi/100000.0)
	ap := buildApertureByGrade(playerID, rollApertureGrade(q))
	ap.ImmortalEssence = int(currentMana)

	// Tam Khí Cân Bằng: Nhân Khí lúc Thăng Tiên định hình trần Thiên Khí và Địa Khí khởi đầu!
	initialQi := math.Max(100000.0, humanQi)
	ap.MaxHeavenQi = initialQi
	ap.MaxEarthQi = initialQi
	ap.HeavenQi = initialQi
	ap.EarthQi = initialQi

	err := tx.QueryRow(`
		INSERT INTO immortal_apertures (player_id, aperture_rank, grade, time_rate, aperture_hp, max_aperture_hp, area_size, immortal_essence, essence_production_per_year, internal_years_passed, next_tribulation_year, state, heaven_qi, earth_qi, max_heaven_qi, max_earth_qi)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
		RETURNING id, created_at, updated_at
	`, ap.PlayerID, apertureRank, ap.Grade, ap.TimeRate, ap.ApertureHP, ap.MaxApertureHP, ap.AreaSize, ap.ImmortalEssence, ap.EssenceProductionPerYear, ap.InternalYearsPassed, ap.NextTribulationYear, ap.State, ap.HeavenQi, ap.EarthQi, ap.MaxHeavenQi, ap.MaxEarthQi).Scan(&ap.ID, &ap.CreatedAt, &ap.UpdatedAt)
	if err != nil {
		return models.ImmortalAperture{}, err
	}
	ap.ApertureRank = apertureRank
	if _, err := tx.Exec(`
		INSERT INTO aperture_ownership (aperture_id, player_id)
		VALUES ($1, $2)
	`, ap.ID, playerID); err != nil {
		return models.ImmortalAperture{}, err
	}
	// Seed a few random initial resource points for the new aperture
	if err := GenerateApertureResourcePoints(tx, ap.ID, ap.PlayerID, models.DaoMarksMap{}, ap.Grade, seedPointCountForGrade(ap.Grade)); err != nil {
		logger.S.Warnf("createAperture: seed resource points for %s: %v", ap.ID, err)
	}
	return ap, nil
}

// seedPointCountForGrade mirrors the old starter-node counts.
func seedPointCountForGrade(grade string) int {
	switch grade {
	case "HIGH", "EXTREME":
		return 3
	default:
		return 2
	}
}

func buildApertureByGrade(playerID string, grade string) models.ImmortalAperture {
	switch grade {
	case "EXTREME":
		timeRate := 22.0 + float64(rand.Intn(9)) // 22 to 30
		return models.ImmortalAperture{
			PlayerID:                 playerID,
			Grade:                    grade,
			TimeRate:                 timeRate,
			ApertureHP:               50000,
			MaxApertureHP:            50000,
			AreaSize:                 10000000,
			EssenceProductionPerYear: 50,
			NextTribulationYear:      10,
			State:                    "STABLE",
		}
	case "HIGH":
		timeRate := 15.0 + float64(rand.Intn(8)) // 15 to 22
		return models.ImmortalAperture{
			PlayerID:                 playerID,
			Grade:                    grade,
			TimeRate:                 timeRate,
			ApertureHP:               30000,
			MaxApertureHP:            30000,
			AreaSize:                 9000000,
			EssenceProductionPerYear: 30,
			NextTribulationYear:      10,
			State:                    "STABLE",
		}
	case "MID":
		timeRate := 10.0 + float64(rand.Intn(6)) // 10 to 15
		return models.ImmortalAperture{
			PlayerID:                 playerID,
			Grade:                    grade,
			TimeRate:                 timeRate,
			ApertureHP:               20000,
			MaxApertureHP:            20000,
			AreaSize:                 6000000,
			EssenceProductionPerYear: 20,
			NextTribulationYear:      10,
			State:                    "STABLE",
		}
	default: // "LOW"
		timeRate := 5.0 + float64(rand.Intn(6)) // 5 to 10
		return models.ImmortalAperture{
			PlayerID:                 playerID,
			Grade:                    grade,
			TimeRate:                 timeRate,
			ApertureHP:               10000,
			MaxApertureHP:            10000,
			AreaSize:                 3000000,
			EssenceProductionPerYear: 10,
			NextTribulationYear:      10,
			State:                    "STABLE",
		}
	}
}

// GetDaoMarks returns player's Dao Marks
func GetDaoMarks(c *gin.Context) {
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var daoJSON []byte
	err := db.DB.QueryRowContext(c.Request.Context(), `SELECT COALESCE(dao_marks, '{}'::jsonb) FROM immortal_apertures WHERE player_id = $1`, playerID).Scan(&daoJSON)
	if err == sql.ErrNoRows {
		daoJSON = []byte("{}")
	} else if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to load Dao Marks", err))
		return
	}

	daoMap := make(map[string]int)
	if len(daoJSON) > 0 {
		_ = json.Unmarshal(daoJSON, &daoMap)
	}

	marks := make([]models.DaoMark, 0, len(daoMap))
	for path, amount := range daoMap {
		if amount <= 0 {
			continue
		}
		marks = append(marks, models.DaoMark{
			ID:       playerID.String() + ":" + path,
			PlayerID: playerID.String(),
			Path:     path,
			Amount:   int64(amount),
		})
	}
	sort.Slice(marks, func(i, j int) bool {
		return marks[i].Amount > marks[j].Amount
	})

	c.JSON(http.StatusOK, marks)
}

// GetApertureNodes returns the DEFENSE structures of the player's aperture
// (walls, watchtowers…). Production no longer lives on this table — it is
// owned by resource points (GET /immortal-aperture/points).
func GetApertureNodes(c *gin.Context) {
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	rows, err := db.DB.QueryContext(c.Request.Context(), `
		SELECT n.id, n.aperture_id, n.node_type, n.name, n.path, n.level, n.hp, n.max_hp, n.x, n.y,
			n.is_destroyed, n.created_at, n.updated_at,
			COALESCE(n.node_category, 'DEFENSE'), COALESCE(n.defense_power, 0), COALESCE(n.attack_range, 0),
			COALESCE(n.hp_bonus, 0), COALESCE(n.damage_reduction, 0), COALESCE(n.blocks_movement, false),
			COALESCE(n.required_gu_id, ''), COALESCE(n.required_gu_rank, 0)
		FROM aperture_resource_nodes n
		JOIN immortal_apertures a ON n.aperture_id = a.id
		WHERE (a.player_id = $1 OR (a.player_id IS NULL AND a.id = (SELECT map_instance_id FROM players WHERE id = $1)
		  AND EXISTS (SELECT 1 FROM aperture_guest_roster g WHERE g.aperture_id = a.id AND g.player_id = $1)))
		  AND n.is_destroyed = false
		  AND COALESCE(n.node_category, 'DEFENSE') = 'DEFENSE'
	`, playerID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi lấy danh sách công trình: "+err.Error(), err))
		return
	}
	defer rows.Close()

	nodes := []models.ApertureResourceNode{}
	for rows.Next() {
		var n models.ApertureResourceNode
		err = rows.Scan(&n.ID, &n.ApertureID, &n.NodeType, &n.Name, &n.Path, &n.Level, &n.HP, &n.MaxHP, &n.X, &n.Y,
			&n.IsDestroyed, &n.CreatedAt, &n.UpdatedAt,
			&n.NodeCategory, &n.DefensePower, &n.AttackRange,
			&n.HPBonus, &n.DamageReduction, &n.BlocksMovement,
			&n.RequiredGuID, &n.RequiredGuRank)
		if err == nil {
			nodes = append(nodes, n)
		}
	}
	c.JSON(http.StatusOK, nodes)
}

// AnchorAperture places (anchors) an immortal aperture onto a world map cell.
// According to Reverend Insanity canon, the host and aperture are unified:
// anchoring roots the aperture into the world, spawns an active World Gateway (Môn Hộ),
// and places the host INSIDE their aperture (they cannot roam the outer world while anchored).
func AnchorAperture(c *gin.Context) {
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var req struct {
		PortalName   string `json:"portal_name"`
		AccessPolicy string `json:"access_policy"`
	}
	_ = c.ShouldBindJSON(&req)
	if req.PortalName == "" {
		req.PortalName = "Môn Hộ Tiên Khiếu"
	}
	validPolicies := map[string]bool{
		"OPEN": true, "PARTY": true, "SECT": true, "KEY": true, "APPROVAL": true, "HIDDEN": true,
	}
	if !validPolicies[req.AccessPolicy] {
		req.AccessPolicy = "OPEN"
	}

	var inCombatSession bool
	_ = db.DB.QueryRowContext(c.Request.Context(), `
		SELECT EXISTS(
			SELECT 1 FROM players
			WHERE id = $1 AND active_combat IS NOT NULL
		)
	`, playerID).Scan(&inCombatSession)
	if inCombatSession {
		c.JSON(http.StatusConflict, gin.H{"error": "Không thể Hạ Khiếu khi đang trong trận chiến thời gian thực."})
		return
	}

	handedOff, handoffErr := middleware.BeginRealtimeHandoff(playerID)
	if handoffErr != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Không thể tạm dừng điều khiển thời gian thực, vui lòng thử lại."})
		return
	}
	var realtimeFinished bool
	if handedOff {
		defer func() {
			if !realtimeFinished {
				middleware.AbortRealtimeHandoff(playerID)
			}
		}()
	}

	tx, err := db.DB.BeginTx(c.Request.Context(), nil)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi cơ sở dữ liệu", err))
		return
	}
	defer tx.Rollback()

	var player models.Player
	err = tx.QueryRow(`
		SELECT id, rank, COALESCE(current_region, ''), COALESCE(x, 500), COALESCE(y, 500)
		FROM players WHERE id = $1 FOR UPDATE
	`, playerID).Scan(&player.ID, &player.Rank, &player.CurrentRegion, &player.X, &player.Y)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Cổ sư không tồn tại"})
		return
	}

	if player.Rank < 6 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Chỉ Cổ Tiên (Rank 6+) mới có thể Hạ Khiếu."})
		return
	}

	if liveRegion, liveX, liveY, ok := middleware.RealtimePlayerLocation(playerID); ok && liveRegion != "" {
		player.CurrentRegion = liveRegion
		player.X = liveX
		player.Y = liveY
	}

	if player.CurrentRegion == "aperture_interior" || strings.HasPrefix(player.CurrentRegion, "aperture:") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể Hạ Khiếu khi đang ở bên trong một Tiên Khiếu khác."})
		return
	}

	var ap models.ImmortalAperture
	err = tx.QueryRow(`
		SELECT id, is_placed, state, heaven_qi, earth_qi, max_heaven_qi, max_earth_qi
		FROM immortal_apertures WHERE player_id = $1 FOR UPDATE
	`, playerID).Scan(&ap.ID, &ap.IsPlaced, &ap.State, &ap.HeavenQi, &ap.EarthQi, &ap.MaxHeavenQi, &ap.MaxEarthQi)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Chưa khai mở Tiên Khiếu"})
		return
	}

	if ap.IsPlaced {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Tiên Khiếu đang trong trạng thái Hạ Khiếu."})
		return
	}

	if ap.State == "DESTROYED" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Tiên Khiếu đã bị hủy diệt, không thể Hạ Khiếu."})
		return
	}

	// 1. Update immortal_apertures placement and record return location
	_, err = tx.Exec(`
		UPDATE immortal_apertures
		SET is_placed = true, placed_region = $1, placed_x = $2, placed_y = $3, placed_at = NOW(),
		    return_region = $1, return_x = $2, return_y = $3, updated_at = NOW()
		WHERE id = $4
	`, player.CurrentRegion, float64(player.X), float64(player.Y), ap.ID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Không thể cập nhật trạng thái Hạ Khiếu", err))
		return
	}

	// 2. Upsert World Gateway (Môn Hộ)
	_, err = tx.Exec(`
		INSERT INTO aperture_portals (aperture_id, owner_id, region_id, x, y, name, access_policy, is_active, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, true, NOW())
		ON CONFLICT (aperture_id) DO UPDATE
		SET region_id = EXCLUDED.region_id, x = EXCLUDED.x, y = EXCLUDED.y, name = EXCLUDED.name,
		    access_policy = EXCLUDED.access_policy, is_active = true, updated_at = NOW()
	`, ap.ID, player.ID, player.CurrentRegion, float64(player.X), float64(player.Y), req.PortalName, req.AccessPolicy)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Không thể khởi tạo Môn Hộ thế giới: "+err.Error(), err))
		return
	}

	// 3. Move host body inside the aperture instance (Host cannot be outside while anchored)
	apertureInstanceID := fmt.Sprintf("aperture:%s", ap.ID)
	_, err = tx.Exec(`
		UPDATE players
		SET current_region = 'aperture_interior', map_instance_id = $1, x = 10, y = 10,
		    world_zone_id = 'aperture_interior', world_instance_id = $2,
		    world_safe_x = 10, world_safe_y = 10,
		    world_location_revision = world_location_revision + 1, version = version + 1,
		    state_revision = state_revision + 1
		WHERE id = $3
	`, ap.ID, apertureInstanceID, player.ID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Không thể chuyển dịch thân thể vào Tiên Khiếu: "+err.Error(), err))
		return
	}
	if _, err := tx.Exec(`UPDATE player_travel_journeys SET status='cancelled',revision=revision+1,next_step_at=NULL,last_event='Hành trình dừng do tiến vào Tiên Khiếu',reason_code='instance_transition',updated_at=NOW() WHERE player_id=$1 AND status IN ('running','paused_manual_combat','paused_condition')`, player.ID); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể đồng bộ hành trình", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi lưu dữ liệu Hạ Khiếu", err))
		return
	}

	if handedOff {
		middleware.FinishRealtimeHandoff(playerID)
		realtimeFinished = true
	}
	apUUID, _ := uuid.Parse(ap.ID)
	syncSpatialPlayer(playerID, "aperture_interior", 10, 10, apUUID)

	publishAperturePortalMarkerChange("portal_spawn", player.CurrentRegion)

	c.JSON(http.StatusOK, gin.H{
		"message": fmt.Sprintf("Hạ Khiếu thành công tại %s (%d, %d). Môn Hộ đã hiển hiện ngoài thế giới. Thân thể Cổ Tiên đã bước vào tọa trấn bên trong Tiên Khiếu, dòng sông Quang Âm đồng bộ với ngoại giới (1.0x). Đang hấp thụ Thiên Khí và Địa Khí...",
			player.CurrentRegion, player.X, player.Y),
		"is_placed":         true,
		"placed_region":     player.CurrentRegion,
		"placed_x":          player.X,
		"placed_y":          player.Y,
		"aperture_region":   "aperture_interior",
		"aperture_instance": apertureInstanceID,
		"portal_name":       req.PortalName,
		"access_policy":     req.AccessPolicy,
	})
}

// UnanchorAperture retracts the immortal aperture back into the immortal's body,
// concluding the anchoring session and restoring the host back to the world map.
func UnanchorAperture(c *gin.Context) {
	playerID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	var inCombatSession bool
	_ = db.DB.QueryRowContext(c.Request.Context(), `
		SELECT EXISTS(
			SELECT 1 FROM players
			WHERE id = $1 AND active_combat IS NOT NULL
		)
	`, playerID).Scan(&inCombatSession)
	if inCombatSession {
		c.JSON(http.StatusConflict, gin.H{"error": "Không thể thu khiếu khi đang trong trận chiến thời gian thực."})
		return
	}

	handedOff, handoffErr := middleware.BeginRealtimeHandoff(playerID)
	if handoffErr != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Không thể tạm dừng điều khiển thời gian thực, vui lòng thử lại."})
		return
	}
	var realtimeFinished bool
	if handedOff {
		defer func() {
			if !realtimeFinished {
				middleware.AbortRealtimeHandoff(playerID)
			}
		}()
	}

	tx, err := db.DB.BeginTx(c.Request.Context(), nil)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi cơ sở dữ liệu", err))
		return
	}
	defer tx.Rollback()

	var ap models.ImmortalAperture
	var placedAt *time.Time
	var placedRegion sql.NullString
	var placedX, placedY sql.NullFloat64
	err = tx.QueryRow(`
		SELECT id, is_placed, state, heaven_qi, earth_qi, max_heaven_qi, max_earth_qi, placed_at,
		       placed_region, placed_x, placed_y
		FROM immortal_apertures WHERE player_id = $1 FOR UPDATE
	`, playerID).Scan(&ap.ID, &ap.IsPlaced, &ap.State, &ap.HeavenQi, &ap.EarthQi, &ap.MaxHeavenQi, &ap.MaxEarthQi, &placedAt,
		&placedRegion, &placedX, &placedY)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Chưa khai mở Tiên Khiếu"})
		return
	}

	if !ap.IsPlaced {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Tiên Khiếu hiện không trong trạng thái Hạ Khiếu."})
		return
	}

	// Safety Lock 1: Check if there are active guests inside the aperture
	var guestCount int
	err = tx.QueryRow(`SELECT COUNT(1) FROM aperture_guest_roster WHERE aperture_id = $1`, ap.ID).Scan(&guestCount)
	if err == nil && guestCount > 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Không thể thu khiếu khi còn %d ngoại nhân bên trong Tiên Khiếu (Nguy cơ Đạo Ngân xé rách vách ngăn).", guestCount)})
		return
	}

	// Safety Lock 3: Check if active tribulation or enemies
	hasTrib, err := db.HasActiveTribulationOrEnemies(tx, ap.ID)
	if err == nil && hasTrib {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không thể thu khiếu khi đang trong quá trình độ kiếp."})
		return
	}

	elapsedMinutes := 0.0
	if placedAt != nil {
		elapsedMinutes = time.Since(*placedAt).Minutes()
		if elapsedMinutes < 0 {
			elapsedMinutes = 0
		}
	}

	destRegion := "Southern_Border"
	destX := 500
	destY := 500
	if placedRegion.Valid && placedRegion.String != "" {
		destRegion = placedRegion.String
	}
	if placedX.Valid {
		destX = int(placedX.Float64)
	}
	if placedY.Valid {
		destY = int(placedY.Float64)
	}

	layer := worldMapIDForRegion(destRegion)
	heavenMultiplier, earthMultiplier := LayerQiMultipliers(layer)
	domQiMult := ApertureDominionQiMultiplier(playerID.String(), destRegion)
	heavenMultiplier *= domQiMult
	earthMultiplier *= domQiMult

	// Nạp Tam Khí: mỗi phút hạ khiếu nạp lại +1% trần max_heaven_qi và max_earth_qi theo hệ số tầng không gian
	gainedHeavenQi := elapsedMinutes * (ap.MaxHeavenQi * 0.01) * heavenMultiplier
	gainedEarthQi := elapsedMinutes * (ap.MaxEarthQi * 0.01) * earthMultiplier

	newHeavenQi := math.Min(ap.MaxHeavenQi, ap.HeavenQi+gainedHeavenQi)
	newEarthQi := math.Min(ap.MaxEarthQi, ap.EarthQi+gainedEarthQi)

	newState := ap.State
	if newState == "UNBALANCED" && newHeavenQi > 0 && newEarthQi > 0 {
		newState = "STABLE"
	}

	var darkMarksGained, starMarksGained int64
	if layer == "hac_thien" && elapsedMinutes >= 5.0 {
		// Tẩm bổ Đạo Ngân Ám Đạo và Tinh Đạo từ Thiên Khí dị biến Hắc Thiên
		darkMarksGained = int64(elapsedMinutes / 10.0)
		starMarksGained = int64(elapsedMinutes / 10.0)
		if darkMarksGained > 0 || starMarksGained > 0 {
			if ap.DaoMarks == nil {
				ap.DaoMarks = make(models.DaoMarksMap)
			}
			ap.DaoMarks["Dark Path"] += darkMarksGained
			ap.DaoMarks["Star Path"] += starMarksGained
		}
	}

	// Deactivate World Gateway
	_, _ = tx.Exec(`
		UPDATE aperture_portals
		SET is_active = false, updated_at = NOW()
		WHERE aperture_id = $1
	`, ap.ID)

	daoMarksJSON, _ := json.Marshal(ap.DaoMarks)

	// Update immortal_apertures (retract into host body)
	_, err = tx.Exec(`
		UPDATE immortal_apertures
		SET is_placed = false, placed_region = NULL, placed_x = NULL, placed_y = NULL, placed_at = NULL,
		    heaven_qi = $1, earth_qi = $2, state = $3, dao_marks = $4, updated_at = NOW()
		WHERE id = $5
	`, newHeavenQi, newEarthQi, newState, daoMarksJSON, ap.ID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi thu hồi Tiên Khiếu", err))
		return
	}

	_, err = tx.Exec(`
		UPDATE players
		SET current_region = $1, map_instance_id = NULL, x = ($2)::int, y = ($3)::int, world_zone_id = $1, world_instance_id = '',
		    world_safe_x = ($2)::double precision, world_safe_y = ($3)::double precision,
		    world_location_revision = world_location_revision + 1, version = version + 1, state_revision = state_revision + 1
		WHERE id = $4
	`, destRegion, destX, destY, playerID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi hoàn nguyên thân thể về thế giới: "+err.Error(), err))
		return
	}
	if _, err := tx.Exec(`UPDATE player_travel_journeys SET status='cancelled',revision=revision+1,next_step_at=NULL,last_event='Hành trình dừng do rời Tiên Khiếu',reason_code='instance_transition',updated_at=NOW() WHERE player_id=$1 AND status IN ('running','paused_manual_combat','paused_condition')`, playerID); err != nil {
		httperr.Respond(c, httperr.Internal("Không thể đồng bộ hành trình", err))
		return
	}

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi lưu dữ liệu thu hồi", err))
		return
	}

	if handedOff {
		middleware.FinishRealtimeHandoff(playerID)
		realtimeFinished = true
	}
	syncSpatialPlayer(playerID, destRegion, destX, destY, uuid.Nil)

	publishAperturePortalMarkerChange("portal_despawn", destRegion)

	layerDesc := LayerPlacementDescription(layer, darkMarksGained, starMarksGained)
	c.JSON(http.StatusOK, gin.H{
		"message": fmt.Sprintf("Thu Khiếu thành công! Môn Hộ thế giới đã khép lại. Tiên Khiếu đã thu hồi vào nhục thân. Vị trí hạ khiếu: %s. Đã nạp +%.0f Thiên Khí và +%.0f Địa Khí. Tốc độ thời gian Tiên Khiếu đã khôi phục bình thường. Thân thể Cổ Tiên đã trở lại %s (%d, %d).",
			layerDesc, gainedHeavenQi, gainedEarthQi, destRegion, destX, destY),
		"heaven_qi":         newHeavenQi,
		"earth_qi":          newEarthQi,
		"max_heaven_qi":     ap.MaxHeavenQi,
		"max_earth_qi":      ap.MaxEarthQi,
		"layer":             layer,
		"dark_marks_gained": darkMarksGained,
		"star_marks_gained": starMarksGained,
		"state":             newState,
		"is_placed":         false,
		"current_region":    destRegion,
		"x":                 destX,
		"y":                 destY,
	})
}

// apertureInstanceForPlayer returns the aperture instance the player is
// currently inside, if they are its owner or a registered guest.
func apertureInstanceForPlayer(tx *sql.Tx, playerID uuid.UUID) (string, bool, error) {
	var apertureID string
	var isOwner bool
	err := tx.QueryRow(`
		SELECT a.id::text, COALESCE(a.player_id = p.id, false)
		FROM players p
		JOIN immortal_apertures a ON a.id = p.map_instance_id
		WHERE p.id = $1 AND p.current_region = 'aperture_interior'
		  AND (a.player_id = p.id OR EXISTS (
			SELECT 1 FROM aperture_guest_roster g
			WHERE g.aperture_id = a.id AND g.player_id = p.id
		  ))
	`, playerID).Scan(&apertureID, &isOwner)
	if err == sql.ErrNoRows {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return apertureID, isOwner, nil
}

// LayerQiMultipliers returns the rate multipliers for Heaven Qi and Earth Qi
// based on the vertical world layer where the immortal aperture is anchored.
func LayerQiMultipliers(layer string) (heavenMultiplier float64, earthMultiplier float64) {
	switch layer {
	case "dia_uyen":
		return 0.20, 3.50
	case "bai_thien":
		return 3.00, 0.30
	case "hac_thien":
		return 1.00, 0.50
	default:
		return 1.00, 1.00
	}
}

// LayerTribulationTimeRateMultiplier returns the time flow factor affecting tribulation
// progression when an aperture is anchored in a vertical world layer.
func LayerTribulationTimeRateMultiplier(layer string) float64 {
	if layer == "hac_thien" {
		return 1.0 / 1.5
	}
	return 1.0
}

// LayerPlacementDescription returns a lore-accurate description of the layer environment
// where the aperture was anchored.
func LayerPlacementDescription(layer string, darkMarksGained, starMarksGained int64) string {
	switch layer {
	case "dia_uyen":
		return "Vạn Trượng Địa Uyên (Địa Khí dồi dào +350%, Thiên Khí hiếm hoi +20%)"
	case "bai_thien":
		return "Thái Cổ Bạch Thiên (Thiên Khí dồi dào +300%, Địa Khí thiếu hụt +30%)"
	case "hac_thien":
		if darkMarksGained > 0 || starMarksGained > 0 {
			return fmt.Sprintf("Thái Cổ Hắc Thiên (Thiên Khí dị biến: +%d Đạo Ngân Ám Đạo, +%d Đạo Ngân Tinh Đạo; chu kỳ tai kiếp kéo dài +50%%)", darkMarksGained, starMarksGained)
		}
		return "Thái Cổ Hắc Thiên (Thiên Khí dị biến pha trộn Ám/Tinh Đạo; chu kỳ tai kiếp kéo dài +50%)"
	default:
		return "Ngũ Vực Phàm Trần (Thiên Địa Nhị Khí cân bằng tiêu chuẩn)"
	}
}

type immortalApertureViewProjection struct {
	aperture                 models.ImmortalAperture
	effectiveTimeRate        float64
	shouldPersist            bool
	shouldTriggerTribulation bool
}

func projectImmortalApertureView(ap models.ImmortalAperture, player models.Player, updatedAt time.Time, timeSpeedBonus float64, hasActiveTribulation, canReconcileTribulation bool, now time.Time) immortalApertureViewProjection {
	originalState := ap.State
	originalEssence := ap.ImmortalEssence
	originalYears := ap.InternalYearsPassed
	immortal := gamefx.Get(&player).Immortal

	ap.ImmortalEssence = int(player.CurrentMana)
	if canReconcileTribulation {
		if hasActiveTribulation && ap.State == "STABLE" {
			ap.State = "TRIBULATION_ACTIVE"
		} else if !hasActiveTribulation && ap.State == "TRIBULATION_ACTIVE" && ap.ApertureHP >= ap.MaxApertureHP {
			ap.State = "STABLE"
		}
	}

	effectiveTimeRate := 0.0
	if ap.TimeRate > 0 {
		timeSpeedMultiplier := 1.0
		if !immortal {
			timeSpeedMultiplier = player.TimeSpeedMultiplier
			if timeSpeedMultiplier <= 0 {
				timeSpeedMultiplier = 1.0
			}
			timeSpeedMultiplier += timeSpeedBonus
		}
		effectiveTimeRate = ap.TimeRate * timeSpeedMultiplier
		if ap.IsPlaced {
			// Hạ Khiếu follows world time, adjusted by its vertical layer.
			effectiveTimeRate = LayerTribulationTimeRateMultiplier(worldMapIDForRegion(aperturePlacedRegion(ap)))
		}
	}

	if ap.State == "STABLE" || ap.State == "DAMAGED" {
		elapsedSeconds := now.Sub(updatedAt).Seconds()
		if elapsedSeconds > 0 && effectiveTimeRate > 0 {
			ap.InternalYearsPassed += elapsedSeconds * effectiveTimeRate / 86400.0
			ap.UpdatedAt = now
		}
	}

	if ap.IsPlaced && ap.PlacedAt != nil {
		elapsedMinutes := now.Sub(*ap.PlacedAt).Minutes()
		if elapsedMinutes > 0 {
			heavenMultiplier, earthMultiplier := LayerQiMultipliers(worldMapIDForRegion(aperturePlacedRegion(ap)))
			ap.HeavenQi = math.Min(ap.MaxHeavenQi, ap.HeavenQi+elapsedMinutes*(ap.MaxHeavenQi*0.01)*heavenMultiplier)
			ap.EarthQi = math.Min(ap.MaxEarthQi, ap.EarthQi+elapsedMinutes*(ap.MaxEarthQi*0.01)*earthMultiplier)
		}
	}

	shouldPersist := ap.State != originalState || ap.ImmortalEssence != originalEssence || (now.Sub(updatedAt) >= 60*time.Second && ap.InternalYearsPassed != originalYears)
	shouldTriggerTribulation := !immortal && (ap.State == "STABLE" || ap.State == "DAMAGED") && ap.NextTribulationYear > 0 && ap.InternalYearsPassed >= ap.NextTribulationYear
	return immortalApertureViewProjection{
		aperture:                 ap,
		effectiveTimeRate:        effectiveTimeRate,
		shouldPersist:            shouldPersist,
		shouldTriggerTribulation: shouldTriggerTribulation,
	}
}

func aperturePlacedRegion(ap models.ImmortalAperture) string {
	if ap.PlacedRegion == nil {
		return ""
	}
	return *ap.PlacedRegion
}

func apertureNextTribulationAt(ap models.ImmortalAperture, effectiveTimeRate float64, immortal bool) *time.Time {
	if immortal || (ap.State != "STABLE" && ap.State != "DAMAGED") || effectiveTimeRate <= 0 || ap.NextTribulationYear <= ap.InternalYearsPassed {
		return nil
	}
	remainingYears := ap.NextTribulationYear - ap.InternalYearsPassed
	arrival := ap.UpdatedAt.Add(time.Duration(remainingYears/effectiveTimeRate*86400.0) * time.Second)
	return &arrival
}
