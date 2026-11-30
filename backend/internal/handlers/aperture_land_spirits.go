package handlers

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sort"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/gamefx"
	"github.com/vippro67/GuWorld/backend/internal/httperr"
	"github.com/vippro67/GuWorld/backend/internal/middleware"
	"github.com/vippro67/GuWorld/backend/internal/models"
)

type landSpiritRequirement struct {
	Path            string `json:"path,omitempty"`
	RequiredLevel   int    `json:"required_level,omitempty"`
	ImmortalStones  int64  `json:"immortal_stones,omitempty"`
}

func dominantPathFromDaoMarks(marks models.DaoMarksMap) string {
	bestPath := ""
	var bestVal int64
	keys := make([]string, 0, len(marks))
	for k := range marks {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		if marks[k] > bestVal {
			bestVal = marks[k]
			bestPath = gamefx.CleanPath(k)
		}
	}
	if bestPath == "" {
		return "earth"
	}
	return bestPath
}

// ensurePublicApertureLandSpiritTx creates a Land Spirit record for an unowned
// public aperture if one does not exist yet.
func ensurePublicApertureLandSpiritTx(tx *sql.Tx, apertureID, spiritName string, daoMarks models.DaoMarksMap, rank int) error {
	if strings.TrimSpace(spiritName) == "" {
		spiritName = "Địa Linh Vô Danh"
	}
	domPath := dominantPathFromDaoMarks(daoMarks)
	reqLevel := 1 // Quán Thông / Đại Sư
	if rank >= 8 {
		reqLevel = 3
	} else if rank == 7 {
		reqLevel = 2
	}
	obsessionType := "PATH_MASTERY"
	req := landSpiritRequirement{
		Path:          domPath,
		RequiredLevel: reqLevel,
	}
	desc := fmt.Sprintf("Chấp niệm lưu phái %s: đạt cảnh giới %s ở lưu phái %s để được Địa Linh nhận chủ.", domPath, gamefx.PathMasteryLevelName(reqLevel), domPath)
	if len(daoMarks) == 0 {
		obsessionType = "SUBMIT_STONES"
		stones := int64(max(1, rank) * 50)
		req = landSpiritRequirement{ImmortalStones: stones}
		desc = fmt.Sprintf("Chấp niệm tài nguyên: hiến tế %d Tiên Nguyên Thạch để Địa Linh nhận chủ.", stones)
	}
	reqJSON, _ := json.Marshal(req)
	_, err := tx.Exec(`
		INSERT INTO aperture_land_spirits (aperture_id, spirit_name, obsession_type, obsession_desc, target_req_json, is_claimed)
		VALUES ($1, $2, $3, $4, $5::jsonb, FALSE)
		ON CONFLICT (aperture_id) DO NOTHING
	`, apertureID, spiritName, obsessionType, desc, string(reqJSON))
	return err
}

func loadLandSpirit(q interface {
	QueryRow(query string, args ...any) *sql.Row
}, apertureID string) (models.ApertureLandSpirit, error) {
	var ls models.ApertureLandSpirit
	var claimedBy sql.NullString
	var reqRaw []byte
	err := q.QueryRow(`
		SELECT aperture_id::text, spirit_name, obsession_type, obsession_desc, COALESCE(target_req_json, '{}'::jsonb), is_claimed, claimed_by::text, created_at, updated_at
		FROM aperture_land_spirits
		WHERE aperture_id = $1
	`, apertureID).Scan(&ls.ApertureID, &ls.SpiritName, &ls.ObsessionType, &ls.ObsessionDesc, &reqRaw, &ls.IsClaimed, &claimedBy, &ls.CreatedAt, &ls.UpdatedAt)
	if err != nil {
		return ls, err
	}
	ls.TargetReqJSON = json.RawMessage(reqRaw)
	if claimedBy.Valid {
		v := claimedBy.String
		ls.ClaimedBy = &v
	}
	return ls, nil
}

// GetApertureLandSpirit returns the Land Spirit status & obsession for a public aperture.
func GetApertureLandSpirit(c *gin.Context) {
	if _, ok := middleware.GetPlayerID(c); !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	apertureID, err := uuid.Parse(c.Param("apertureId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mã Tiên Khiếu không hợp lệ"})
		return
	}

	tx, err := db.DB.BeginTx(c.Request.Context(), nil)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database error", err))
		return
	}
	defer tx.Rollback()

	var publicState string
	var rank int
	var daoRaw []byte
	if err := tx.QueryRow(`
		SELECT COALESCE(public_state, 'PRIVATE'), aperture_rank, COALESCE(dao_marks, '{}'::jsonb)
		FROM immortal_apertures WHERE id = $1
	`, apertureID).Scan(&publicState, &rank, &daoRaw); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Tiên Khiếu không tồn tại"})
			return
		}
		httperr.Respond(c, httperr.Internal("Lỗi truy vấn Tiên Khiếu", err))
		return
	}
	if publicState == "PRIVATE" {
		c.JSON(http.StatusOK, gin.H{"land_spirit": nil})
		return
	}

	ls, err := loadLandSpirit(tx, apertureID.String())
	if errors.Is(err, sql.ErrNoRows) {
		var marks models.DaoMarksMap
		_ = json.Unmarshal(daoRaw, &marks)
		if errEnsure := ensurePublicApertureLandSpiritTx(tx, apertureID.String(), "Địa Linh Phúc Địa", marks, rank); errEnsure != nil {
			httperr.Respond(c, httperr.Internal("Lỗi khởi tạo Địa Linh", errEnsure))
			return
		}
		ls, err = loadLandSpirit(tx, apertureID.String())
	}
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi truy vấn Địa Linh", err))
		return
	}
	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Database commit error", err))
		return
	}
	c.JSON(http.StatusOK, gin.H{"land_spirit": ls})
}

// FulfillApertureLandSpirit completes a Land Spirit's obsession to claim ownership
// of the unowned blessed land (allowing subordinate management or discounted absorption).
func FulfillApertureLandSpirit(c *gin.Context) {
	playerID, ok := middleware.GetPlayerID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	apertureID, err := uuid.Parse(c.Param("apertureId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Mã Tiên Khiếu không hợp lệ"})
		return
	}

	tx, err := db.DB.BeginTx(c.Request.Context(), nil)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database error", err))
		return
	}
	defer tx.Rollback()

	var playerRank int
	var immortalStones int64
	var masteryRaw []byte
	if err := tx.QueryRow(`
		SELECT rank, COALESCE(immortal_stones, 0), COALESCE(path_masteries, '{}'::jsonb)
		FROM players WHERE id = $1 FOR UPDATE
	`, playerID).Scan(&playerRank, &immortalStones, &masteryRaw); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi truy vấn người chơi", err))
		return
	}
	if playerRank < 6 {
		c.JSON(http.StatusForbidden, gin.H{"error": "Cần tu vi Cổ Tiên (Rank 6+) mới có thể thu phục Địa Linh"})
		return
	}

	var publicState string
	var rank int
	var daoRaw []byte
	if err := tx.QueryRow(`
		SELECT COALESCE(public_state, 'PRIVATE'), aperture_rank, COALESCE(dao_marks, '{}'::jsonb)
		FROM immortal_apertures WHERE id = $1 FOR UPDATE
	`, apertureID).Scan(&publicState, &rank, &daoRaw); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusNotFound, gin.H{"error": "Tiên Khiếu không tồn tại"})
			return
		}
		httperr.Respond(c, httperr.Internal("Lỗi khóa Tiên Khiếu", err))
		return
	}
	if publicState != "PUBLIC" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Chỉ có thể thu phục Địa Linh của Phúc Địa/Động Thiên công cộng đang tồn tại"})
		return
	}

	ls, err := loadLandSpirit(tx, apertureID.String())
	if errors.Is(err, sql.ErrNoRows) {
		var marks models.DaoMarksMap
		_ = json.Unmarshal(daoRaw, &marks)
		if errEnsure := ensurePublicApertureLandSpiritTx(tx, apertureID.String(), "Địa Linh Phúc Địa", marks, rank); errEnsure != nil {
			httperr.Respond(c, httperr.Internal("Lỗi khởi tạo Địa Linh", errEnsure))
			return
		}
		ls, err = loadLandSpirit(tx, apertureID.String())
	}
	if err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi tải Địa Linh", err))
		return
	}
	if ls.IsClaimed {
		c.JSON(http.StatusConflict, gin.H{"error": "Địa Linh này đã nhận chủ nhân"})
		return
	}

	var req landSpiritRequirement
	_ = json.Unmarshal(ls.TargetReqJSON, &req)
	switch ls.ObsessionType {
	case "SUBMIT_STONES":
		if immortalStones < req.ImmortalStones {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("Cần %d Tiên Nguyên Thạch để hoàn thành chấp niệm", req.ImmortalStones)})
			return
		}
		if _, err := tx.Exec(`UPDATE players SET immortal_stones = immortal_stones - $1 WHERE id = $2`, req.ImmortalStones, playerID); err != nil {
			httperr.Respond(c, httperr.Internal("Lỗi khấu trừ Tiên Nguyên Thạch", err))
			return
		}
	default: // PATH_MASTERY
		var mastery models.PathMasteriesMap
		_ = json.Unmarshal(masteryRaw, &mastery)
		if gamefx.PathMasteryLevel(mastery[req.Path]) < req.RequiredLevel {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": fmt.Sprintf("Chưa đạt chấp niệm: cần %s ở lưu phái %s", gamefx.PathMasteryLevelName(req.RequiredLevel), req.Path),
			})
			return
		}
	}

	if _, err := tx.Exec(`
		UPDATE aperture_land_spirits
		SET is_claimed = TRUE, claimed_by = $2, updated_at = NOW()
		WHERE aperture_id = $1
	`, apertureID, playerID); err != nil {
		httperr.Respond(c, httperr.Internal("Lỗi cập nhật Địa Linh", err))
		return
	}
	ls, _ = loadLandSpirit(tx, apertureID.String())
	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Database commit error", err))
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"message":     fmt.Sprintf("Đã hoàn thành chấp niệm và thu phục %s! Đạo hữu có thể quản lý khai thác Phúc Địa hoặc tiến hành Sát Nhập (giảm 50%% chi phí & thời gian).", ls.SpiritName),
		"land_spirit": ls,
		"options":     []string{"manage", "absorb"},
	})
}
