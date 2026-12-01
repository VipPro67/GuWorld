package handlers

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"math"
	"math/rand"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/vippro67/GuWorld/backend/internal/cache"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/httperr"
	"github.com/vippro67/GuWorld/backend/pkg/auditlog"
	"github.com/vippro67/GuWorld/backend/pkg/logger"
	"github.com/vippro67/GuWorld/backend/pkg/notify"
)

type BeastTemplate struct {
	Name  string  `json:"name"`
	MaxHP float64 `json:"max_hp"`
	Atk   float64 `json:"atk"`
}

var beastTemplates = []BeastTemplate{
	{"Hỏa Lân Sư", 1500, 120},
	{"Băng Hồn Lang", 1200, 150},
	{"Huyết Giáp Tê", 2000, 90},
	{"U Minh Hổ", 1400, 130},
	{"Lôi Vân Ưng", 1000, 180},
	{"Kim Cương Thử", 1100, 160},
	{"Mộc Linh Xà", 1300, 140},
	{"Cửu Thiên Hạc", 1250, 145},
	{"Hám Địa Thú", 2500, 80},
}

type ActiveBeast struct {
	Name  string  `json:"name"`
	HP    float64 `json:"hp"`
	MaxHP float64 `json:"max_hp"`
	Atk   float64 `json:"atk"`
}

type BettingRound struct {
	ID         string     `json:"id"`
	Status     string     `json:"status"` // ACTIVE, LOCKED, FINISHED
	Winner     string     `json:"winner"` // "", team_a, team_b, draw
	TeamAName  string     `json:"team_a_name"`
	TeamBName  string     `json:"team_b_name"`
	TotalBetA  float64    `json:"total_bet_a"`
	TotalBetB  float64    `json:"total_bet_b"`
	BattleLog  string     `json:"battle_log"`
	CreatedAt  time.Time  `json:"created_at"`
	LockedAt   *time.Time `json:"locked_at"`
	ResolvedAt *time.Time `json:"resolved_at"`
}

type PlaceBetRequest struct {
	Team   string  `json:"team" binding:"required"` // team_a or team_b
	Amount float64 `json:"amount" binding:"required"`
}

var (
	workerStarted bool
	workerMutex   sync.Mutex
	resolveTimer  *time.Timer
)

// resolveTimerReset guards against concurrent resolveAndAdvance calls.
var resolveTimerMu sync.Mutex

// SimulateBeastFight runs a step-by-step combat simulation between two identical teams of 9 beasts
func SimulateBeastFight() (string, string) {
	teamA := make([]*ActiveBeast, len(beastTemplates))
	teamB := make([]*ActiveBeast, len(beastTemplates))
	for i, t := range beastTemplates {
		teamA[i] = &ActiveBeast{Name: t.Name, HP: t.MaxHP, MaxHP: t.MaxHP, Atk: t.Atk}
		teamB[i] = &ActiveBeast{Name: t.Name, HP: t.MaxHP, MaxHP: t.MaxHP, Atk: t.Atk}
	}

	var logs []string
	logs = append(logs, "⚔️ Trận chiến bắt đầu giữa **Tả Thanh Long** (Phe Đỏ) và **Hữu Bạch Hổ** (Phe Xanh)!")
	logs = append(logs, "Cả hai bên đều xuất quân với 9 linh thú dũng mãnh giống nhau:")
	for _, t := range beastTemplates {
		logs = append(logs, fmt.Sprintf("- %s (HP: %.0f, Atk: %.0f)", t.Name, t.MaxHP, t.Atk))
	}
	logs = append(logs, "\n--- CHIẾN ĐẤU BẮT ĐẦU ---\n")

	step := 1
	for step < 1000 {
		var aliveA []*ActiveBeast
		for _, b := range teamA {
			if b.HP > 0 {
				aliveA = append(aliveA, b)
			}
		}

		var aliveB []*ActiveBeast
		for _, b := range teamB {
			if b.HP > 0 {
				aliveB = append(aliveB, b)
			}
		}

		if len(aliveA) == 0 && len(aliveB) == 0 {
			logs = append(logs, "\n💥 Cả hai bên lưỡng bại câu thương, tất cả linh thú đã gục ngã!")
			return "draw", strings.Join(logs, "\n")
		}
		if len(aliveA) == 0 {
			logs = append(logs, "\n🏆 **Hữu Bạch Hổ** (Phe Xanh) giành chiến thắng vẻ vang!")
			return "team_b", strings.Join(logs, "\n")
		}
		if len(aliveB) == 0 {
			logs = append(logs, "\n🏆 **Tả Thanh Long** (Phe Đỏ) giành chiến thắng vẻ vang!")
			return "team_a", strings.Join(logs, "\n")
		}

		// Pick random combatants
		beastA := aliveA[rand.Intn(len(aliveA))]
		beastB := aliveB[rand.Intn(len(aliveB))]

		// Coin flip for turn order
		if rand.Float64() < 0.5 {
			// A attacks B first
			dmg := beastA.Atk * (0.8 + rand.Float64()*0.4)
			beastB.HP -= dmg
			if beastB.HP < 0 {
				beastB.HP = 0
			}
			logs = append(logs, fmt.Sprintf("Hiệp %d: 🔴 [%s] (Phe Đỏ) tấn công 🔵 [%s] (Phe Xanh) gây %.0f sát thương. [%s] còn %.0f/%.0f HP.", step, beastA.Name, beastB.Name, dmg, beastB.Name, beastB.HP, beastB.MaxHP))
			if beastB.HP <= 0 {
				logs = append(logs, fmt.Sprintf("☠️ [%s] của Phe Xanh đã gục ngã!", beastB.Name))
			} else {
				// B counter attacks A
				dmgB := beastB.Atk * (0.8 + rand.Float64()*0.4)
				beastA.HP -= dmgB
				if beastA.HP < 0 {
					beastA.HP = 0
				}
				logs = append(logs, fmt.Sprintf("Hiệp %d: 🔵 [%s] (Phe Xanh) phản kích 🔴 [%s] (Phe Đỏ) gây %.0f sát thương. [%s] còn %.0f/%.0f HP.", step, beastB.Name, beastA.Name, dmgB, beastA.Name, beastA.HP, beastA.MaxHP))
				if beastA.HP <= 0 {
					logs = append(logs, fmt.Sprintf("☠️ [%s] của Phe Đỏ đã gục ngã!", beastA.Name))
				}
			}
		} else {
			// B attacks A first
			dmg := beastB.Atk * (0.8 + rand.Float64()*0.4)
			beastA.HP -= dmg
			if beastA.HP < 0 {
				beastA.HP = 0
			}
			logs = append(logs, fmt.Sprintf("Hiệp %d: 🔵 [%s] (Phe Xanh) tấn công 🔴 [%s] (Phe Đỏ) gây %.0f sát thương. [%s] còn %.0f/%.0f HP.", step, beastB.Name, beastA.Name, dmg, beastA.Name, beastA.HP, beastA.MaxHP))
			if beastA.HP <= 0 {
				logs = append(logs, fmt.Sprintf("☠️ [%s] của Phe Đỏ đã gục ngã!", beastA.Name))
			} else {
				// A counter attacks B
				dmgA := beastA.Atk * (0.8 + rand.Float64()*0.4)
				beastB.HP -= dmgA
				if beastB.HP < 0 {
					beastB.HP = 0
				}
				logs = append(logs, fmt.Sprintf("Hiệp %d: 🔴 [%s] (Phe Đỏ) phản kích 🔵 [%s] (Phe Xanh) gây %.0f sát thương. [%s] còn %.0f/%.0f HP.", step, beastA.Name, beastB.Name, dmgA, beastB.Name, beastB.HP, beastB.MaxHP))
				if beastB.HP <= 0 {
					logs = append(logs, fmt.Sprintf("☠️ [%s] của Phe Xanh đã gục ngã!", beastB.Name))
				}
			}
		}
		step++
	}

	return "draw", strings.Join(logs, "\n")
}

func getOrCreateCurrentRound(tx *sql.Tx, now time.Time) (*BettingRound, error) {
	currentHour := now.Truncate(time.Hour)
	var r BettingRound
	var lockedAt, resolvedAt sql.NullTime
	err := tx.QueryRow(`
		SELECT id, status, winner, team_a_name, team_b_name, total_bet_a, total_bet_b, battle_log, created_at, locked_at, resolved_at
		FROM beast_betting_rounds
		WHERE created_at = $1
	`, currentHour).Scan(&r.ID, &r.Status, &r.Winner, &r.TeamAName, &r.TeamBName, &r.TotalBetA, &r.TotalBetB, &r.BattleLog, &r.CreatedAt, &lockedAt, &resolvedAt)

	if err == sql.ErrNoRows {
		status := "ACTIVE"
		if now.Minute() >= 55 {
			status = "LOCKED"
		}
		id := uuid.New().String()
		_, err = tx.Exec(`
			INSERT INTO beast_betting_rounds (id, status, winner, team_a_name, team_b_name, total_bet_a, total_bet_b, battle_log, created_at)
			VALUES ($1, $2, '', 'Tả Thanh Long', 'Hữu Bạch Hổ', 0, 0, '', $3)
			ON CONFLICT (created_at) DO NOTHING
		`, id, status, currentHour)
		if err != nil {
			return nil, err
		}

		// Query again in case another concurrent transaction inserted it
		err = tx.QueryRow(`
			SELECT id, status, winner, team_a_name, team_b_name, total_bet_a, total_bet_b, battle_log, created_at, locked_at, resolved_at
			FROM beast_betting_rounds
			WHERE created_at = $1
		`, currentHour).Scan(&r.ID, &r.Status, &r.Winner, &r.TeamAName, &r.TeamBName, &r.TotalBetA, &r.TotalBetB, &r.BattleLog, &r.CreatedAt, &lockedAt, &resolvedAt)
		if err != nil {
			return nil, err
		}
	} else if err != nil {
		return nil, err
	}

	if lockedAt.Valid {
		r.LockedAt = &lockedAt.Time
	}
	if resolvedAt.Valid {
		r.ResolvedAt = &resolvedAt.Time
	}
	return &r, nil
}

// StartBeastBettingWorker replaces the 10-second polling ticker with a
// time.AfterFunc schedule driven by the beast_betting_rounds table.
// On startup it replays any unfinished past rounds, then schedules a single
// timer that fires when the current hour ends.  Each fire resolves the round
// and schedules the next one, eliminating continuous polling.
func StartBeastBettingWorker(ctx context.Context) {
	workerMutex.Lock()
	if workerStarted {
		workerMutex.Unlock()
		return
	}
	workerStarted = true
	workerMutex.Unlock()

	logger.S.Info("Started Beast Betting worker (DB-driven schedule)")

	// 1. Replay any past unfinished rounds (survives server restarts)
	replayUnfinishedRounds()

	// 2. Ensure current hour has a round
	ensureCurrentRound()

	// 3. Schedule the next resolve at the end of the current hour
	scheduleNextResolve()
}

// replayUnfinishedRounds resolves all rounds whose created_at < current hour
// and status != 'FINISHED'.  Called once at startup so restarts don't leave
// stale rounds hanging.
func replayUnfinishedRounds() {
	currentHour := time.Now().Truncate(time.Hour)
	rows, err := db.DB.Query(`
		SELECT id, status, winner, team_a_name, team_b_name, total_bet_a, total_bet_b,
		       battle_log, created_at, locked_at, resolved_at
		FROM beast_betting_rounds
		WHERE created_at < $1 AND status != 'FINISHED'
		ORDER BY created_at ASC
		FOR UPDATE SKIP LOCKED
	`, currentHour)
	if err != nil {
		logger.S.Errorf("beast_betting: replay query failed: %v", err)
		return
	}
	defer rows.Close()

	announcedAny := false
	for rows.Next() {
		var r BettingRound
		var lockedAt, resolvedAt sql.NullTime
		if err := rows.Scan(&r.ID, &r.Status, &r.Winner, &r.TeamAName, &r.TeamBName,
			&r.TotalBetA, &r.TotalBetB, &r.BattleLog, &r.CreatedAt, &lockedAt, &resolvedAt); err != nil {
			logger.S.Errorf("beast_betting: replay scan failed: %v", err)
			return
		}
		if lockedAt.Valid {
			r.LockedAt = &lockedAt.Time
		}
		if resolvedAt.Valid {
			r.ResolvedAt = &resolvedAt.Time
		}
		announced, err := resolveRoundTx(&r)
		if err != nil {
			logger.S.Errorf("beast_betting: replay resolve failed for round %s: %v", r.ID, err)
			continue
		}
		announcedAny = announcedAny || announced
	}
	if announcedAny {
		notifyBaoHoangMessages("world", sql.NullString{})
	}
}

// ensureCurrentRound creates the current hour's round if it does not exist yet.
func ensureCurrentRound() {
	tx, err := db.DB.Begin()
	if err != nil {
		logger.S.Errorf("beast_betting: ensureCurrentRound begin tx: %v", err)
		return
	}
	defer tx.Rollback()
	if _, err := getOrCreateCurrentRound(tx, time.Now()); err != nil {
		logger.S.Errorf("beast_betting: ensureCurrentRound: %v", err)
		return
	}
	_ = tx.Commit()
}

// scheduleNextResolve computes the delay until the current hour ends and
// schedules a one-shot timer.  When it fires, the round is resolved and the
// next hour's timer is scheduled recursively.
func scheduleNextResolve() {
	resolveTimerMu.Lock()
	defer resolveTimerMu.Unlock()

	scheduleNextResolveLocked()
}

// scheduleNextResolveLocked must be called while resolveTimerMu is held.
func scheduleNextResolveLocked() {
	if resolveTimer != nil {
		resolveTimer.Stop()
	}

	now := time.Now()
	nextHour := now.Truncate(time.Hour).Add(time.Hour)
	delay := time.Until(nextHour)

	if delay <= 0 {
		go resolveAndAdvance()
		return
	}

	logger.S.Infof("Beast Betting: next resolve in %v (at %s)", delay.Round(time.Second), nextHour.Format("15:04:05"))
	resolveTimer = time.AfterFunc(delay, func() {
		resolveAndAdvance()
	})
}

// resolveAndAdvance resolves all past unfinished rounds, then schedules the
// next timer based on the new current-hour round in the DB.
func resolveAndAdvance() {
	resolveTimerMu.Lock()
	defer resolveTimerMu.Unlock()

	currentHour := time.Now().Truncate(time.Hour)

	tx, err := db.DB.Begin()
	if err != nil {
		logger.S.Errorf("beast_betting: resolveAndAdvance begin tx: %v", err)
		scheduleNextResolveLocked()
		return
	}
	defer tx.Rollback()

	// Find and resolve past unfinished rounds
	rows, err := tx.Query(`
		SELECT id, status, winner, team_a_name, team_b_name, total_bet_a, total_bet_b,
		       battle_log, created_at, locked_at, resolved_at
		FROM beast_betting_rounds
		WHERE created_at < $1 AND status != 'FINISHED'
		ORDER BY created_at ASC
		FOR UPDATE SKIP LOCKED
	`, currentHour)
	if err != nil {
		logger.S.Errorf("beast_betting: resolve query failed: %v", err)
		scheduleNextResolveLocked()
		return
	}

	type roundRow struct {
		id, status, winner, teamAName, teamBName string
		totalBetA, totalBetB                     float64
		battleLog                                string
		createdAt                                time.Time
		lockedAt, resolvedAt                     sql.NullTime
	}
	var pastRows []roundRow
	for rows.Next() {
		var r roundRow
		if err := rows.Scan(&r.id, &r.status, &r.winner, &r.teamAName, &r.teamBName,
			&r.totalBetA, &r.totalBetB, &r.battleLog, &r.createdAt, &r.lockedAt, &r.resolvedAt); err != nil {
			rows.Close()
			logger.S.Errorf("beast_betting: resolve scan failed: %v", err)
			scheduleNextResolveLocked()
			return
		}
		pastRows = append(pastRows, r)
	}
	rows.Close()

	announcedAny := false
	for _, pr := range pastRows {
		r := &BettingRound{
			ID: pr.id, Status: pr.status, Winner: pr.winner,
			TeamAName: pr.teamAName, TeamBName: pr.teamBName,
			TotalBetA: pr.totalBetA, TotalBetB: pr.totalBetB,
			BattleLog: pr.battleLog, CreatedAt: pr.createdAt,
		}
		if pr.lockedAt.Valid {
			r.LockedAt = &pr.lockedAt.Time
		}
		if pr.resolvedAt.Valid {
			r.ResolvedAt = &pr.resolvedAt.Time
		}
		announced, err := resolveRound(tx, r)
		if err != nil {
			logger.S.Errorf("beast_betting: resolve round %s failed: %v", r.ID, err)
			continue
		}
		announcedAny = announcedAny || announced
	}

	// Ensure current hour's round exists
	if _, err := getOrCreateCurrentRound(tx, time.Now()); err != nil {
		logger.S.Errorf("beast_betting: getOrCreateCurrentRound in resolveAndAdvance: %v", err)
	}

	if err := tx.Commit(); err != nil {
		logger.S.Errorf("beast_betting: resolveAndAdvance commit: %v", err)
	} else if announcedAny {
		notifyBaoHoangMessages("world", sql.NullString{})
	}

	scheduleNextResolveLocked()
}

// resolveRoundTx resolves a round using its own transaction (for startup replay).
func resolveRoundTx(r *BettingRound) (bool, error) {
	tx, err := db.DB.Begin()
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	announced, err := resolveRound(tx, r)
	if err != nil {
		return false, err
	}
	if err := tx.Commit(); err != nil {
		return false, err
	}
	return announced, nil
}

func resolveRound(tx *sql.Tx, r *BettingRound) (bool, error) {
	winner, battleLog := SimulateBeastFight()
	now := time.Now()

	_, err := tx.Exec(`
		UPDATE beast_betting_rounds
		SET status = 'FINISHED', winner = $1, battle_log = $2, resolved_at = $3
		WHERE id = $4
	`, winner, battleLog, now, r.ID)
	if err != nil {
		return false, err
	}

	rows, err := tx.Query(`
		SELECT id, player_id, team, amount
		FROM beast_bets
		WHERE round_id = $1
	`, r.ID)
	if err != nil {
		return false, err
	}
	defer rows.Close()

	type Bet struct {
		ID       string
		PlayerID string
		Team     string
		Amount   float64
	}
	var bets []Bet
	var totalA, totalB float64
	for rows.Next() {
		var b Bet
		if err := rows.Scan(&b.ID, &b.PlayerID, &b.Team, &b.Amount); err != nil {
			return false, err
		}
		bets = append(bets, b)
		if b.Team == "team_a" {
			totalA += b.Amount
		} else {
			totalB += b.Amount
		}
	}
	if err := rows.Err(); err != nil {
		return false, err
	}
	rows.Close()

	isRefund := winner == "draw" || totalA == 0 || totalB == 0

	// New payout logic: 1:1 matching. Matched = min(totalA, totalB).
	// Winners receive their original stake back plus profit equal to their share of the matched pool.
	// Losers receive back their share of the unmatched pool (if any).
	matched := math.Min(totalA, totalB)
	var unmatchedA, unmatchedB float64
	if totalA > totalB {
		unmatchedA = totalA - matched
	} else {
		unmatchedB = totalB - matched
	}

	for _, b := range bets {
		pID, err := uuid.Parse(b.PlayerID)
		if err != nil {
			continue
		}

		var payout float64
		var note string
		var txType string

		if isRefund {
			payout = b.Amount
			note = fmt.Sprintf("Hoàn trả cược Đấu Thú vòng %s (một bên không có cược)", r.CreatedAt.Format("15:00 02/01"))
			txType = "REFUND"
		} else if b.Team == winner {
			// Calculate matched portion of this bet (share of the matched pool)
			var totalWinning float64
			if winner == "team_a" {
				totalWinning = totalA
			} else {
				totalWinning = totalB
			}

			var matchedPortion float64
			if totalWinning > 0 {
				matchedPortion = b.Amount * (matched / totalWinning)
			} else {
				matchedPortion = 0
			}

			profit := math.Floor(matchedPortion) // floor profit so rounding never mints extra stones
			payout = b.Amount + profit
			note = fmt.Sprintf("Thưởng thắng cược Đấu Thú vòng %s", r.CreatedAt.Format("15:00 02/01"))
			txType = "EXCHANGE"
		} else {
			// Losing bet: refund unmatched portion of losing side
			var totalLosing float64
			var unmatched float64
			if b.Team == "team_a" {
				totalLosing = totalA
				unmatched = unmatchedA
			} else {
				totalLosing = totalB
				unmatched = unmatchedB
			}

			var refundPortion float64
			if totalLosing > 0 {
				refundPortion = b.Amount * (unmatched / totalLosing)
			} else {
				refundPortion = 0
			}

			payout = math.Round(refundPortion)
			note = fmt.Sprintf("Hoàn trả phần dư cược Đấu Thú vòng %s (phe thua)", r.CreatedAt.Format("15:00 02/01"))
			txType = "REFUND"
		}

		if payout > 0 {
			var before, after float64
			err = tx.QueryRow(`
				UPDATE players
				SET primeval_stones = primeval_stones + $1
				WHERE id = $2
				RETURNING primeval_stones - $1, primeval_stones
			`, payout, pID).Scan(&before, &after)
			if err != nil {
				return false, err
			}

			if err := insertWalletTx(tx, pID, txType, "PRIMEVAL_STONE", int64(payout), int64(before), int64(after), nil, nil, note); err != nil {
				return false, err
			}
		}

		_, err = tx.Exec("UPDATE beast_bets SET payout = $1 WHERE id = $2", payout, b.ID)
		if err != nil {
			return false, err
		}

		// Send win/lose/refund notification to player
		if isRefund {
			notify.SendBestEffort(tx, pID, "BEAST_BETTING", "Hoàn trả cược Đấu Thú", fmt.Sprintf("Vòng đấu %s đã được hoàn trả %.0f Nguyên Thạch do một bên không có cược hoặc trận hòa.", r.CreatedAt.Format("15:00 02/01"), b.Amount))
		} else if b.Team == winner {
			notify.SendBestEffort(tx, pID, "BEAST_BETTING", "Thắng cược Đấu Thú!", fmt.Sprintf("Chúc mừng đạo hữu đã đoán trúng kết quả vòng %s! Nhận được %.0f Nguyên Thạch.", r.CreatedAt.Format("15:00 02/01"), payout))
		} else {
			notify.SendBestEffort(tx, pID, "BEAST_BETTING", "Thua cược Đấu Thú", fmt.Sprintf("Rất tiếc, phe cược của đạo hữu đã thất bại ở vòng đấu %s. Hoàn trả phần dư: %.0f Nguyên Thạch.", r.CreatedAt.Format("15:00 02/01"), payout))
		}
	}

	if len(bets) == 0 {
		return false, nil
	}

	// Broadcast round results to global chat
	var chatContent string
	systemID := "11111111-1111-1111-1111-111111111111"
	globalUUID := "00000000-0000-0000-0000-000000000000"

	if isRefund {
		if winner == "draw" {
			chatContent = fmt.Sprintf("[Đấu Thú] Trận đấu kết thúc với kết quả Hòa! Tổng cược Đỏ: %.0f, Xanh: %.0f Nguyên Thạch. Đã hoàn trả toàn bộ Nguyên Thạch cược.", totalA, totalB)
		} else {
			chatContent = fmt.Sprintf("[Đấu Thú] Vòng đấu kết thúc nhưng một bên không có cược! Tổng cược Đỏ: %.0f, Xanh: %.0f Nguyên Thạch. Đã hoàn trả toàn bộ Nguyên Thạch cược.", totalA, totalB)
		}
	} else if winner == "team_a" {
		chatContent = fmt.Sprintf("[Đấu Thú] Trận đấu kịch tính kết thúc! Phe Đỏ (Tả Thanh Long) giành chiến thắng. Tổng cược Đỏ: %.0f, Xanh: %.0f Nguyên Thạch.", totalA, totalB)
	} else {
		chatContent = fmt.Sprintf("[Đấu Thú] Trận đấu kịch tính kết thúc! Phe Xanh (Hữu Bạch Hổ) giành chiến thắng. Tổng cược Đỏ: %.0f, Xanh: %.0f Nguyên Thạch.", totalA, totalB)
	}

	_, err = tx.Exec(`
		INSERT INTO messages (sender_id, receiver_id, content, channel)
		VALUES ($1, $2, $3, 'world')
	`, systemID, globalUUID, chatContent)
	if err != nil {
		logger.S.Errorf("beast_betting: failed to insert global chat announcement: %v", err)
		return false, nil
	}

	return true, nil
}

func GetCurrentBettingRound(c *gin.Context) {
	playerIDVal, ok := c.Get("player_id")
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	userID := playerIDVal.(uuid.UUID)

	var r *BettingRound
	if err := cache.GetJSON("beast_betting_current_round", &r); err != nil || r == nil {
		tx, err := db.DB.Begin()
		if err != nil {
			httperr.Respond(c, httperr.Internal(err.Error(), err))
			return
		}
		defer tx.Rollback()

		createdRound, err := getOrCreateCurrentRound(tx, time.Now())
		if err != nil {
			httperr.Respond(c, httperr.Internal(err.Error(), err))
			return
		}

		if err := tx.Commit(); err != nil {
			httperr.Respond(c, httperr.Internal(err.Error(), err))
			return
		}
		r = createdRound
		_ = cache.SetJSON("beast_betting_current_round", r, 60*time.Second)
	}

	var myBetTeam string
	var myBetAmount float64
	var queryErr error
	queryErr = db.DB.QueryRow(`
		SELECT team, amount FROM beast_bets
		WHERE round_id = $1 AND player_id = $2
	`, r.ID, userID).Scan(&myBetTeam, &myBetAmount)
	if queryErr != nil && queryErr != sql.ErrNoRows {
		httperr.Respond(c, httperr.Internal(queryErr.Error(), queryErr))
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"round":          r,
		"my_bet_team":    myBetTeam,
		"my_bet_amount":  myBetAmount,
		"current_minute": time.Now().Minute(),
	})
}

func GetBettingHistory(c *gin.Context) {
	rows, err := db.DB.Query(`
		SELECT id, status, winner, team_a_name, team_b_name, total_bet_a, total_bet_b, battle_log, created_at, resolved_at
		FROM beast_betting_rounds
		WHERE status = 'FINISHED'
		ORDER BY created_at DESC
		LIMIT 10
	`)
	if err != nil {
		httperr.Respond(c, httperr.Internal(err.Error(), err))
		return
	}
	defer rows.Close()

	var rounds []BettingRound
	for rows.Next() {
		var r BettingRound
		var resolvedAt sql.NullTime
		if err := rows.Scan(&r.ID, &r.Status, &r.Winner, &r.TeamAName, &r.TeamBName, &r.TotalBetA, &r.TotalBetB, &r.BattleLog, &r.CreatedAt, &resolvedAt); err != nil {
			httperr.Respond(c, httperr.Internal(err.Error(), err))
			return
		}
		if resolvedAt.Valid {
			r.ResolvedAt = &resolvedAt.Time
		}
		rounds = append(rounds, r)
	}

	c.JSON(http.StatusOK, gin.H{
		"history": rounds,
	})
}

func PlaceBeastBet(c *gin.Context) {
	playerIDVal, ok := c.Get("player_id")
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}
	userID := playerIDVal.(uuid.UUID)

	var req PlaceBetRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	if req.Team != "team_a" && req.Team != "team_b" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Team phải là 'team_a' hoặc 'team_b'"})
		return
	}

	req.Amount = math.Round(req.Amount)
	if req.Amount <= 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Số lượng cược phải lớn hơn 0"})
		return
	}

	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal(err.Error(), err))
		return
	}
	defer tx.Rollback()

	r, err := getOrCreateCurrentRound(tx, time.Now())
	if err != nil {
		httperr.Respond(c, httperr.Internal(err.Error(), err))
		return
	}

	if err := tx.QueryRow(`SELECT status FROM beast_betting_rounds WHERE id = $1 FOR UPDATE`, r.ID).Scan(&r.Status); err != nil {
		httperr.Respond(c, httperr.Internal(err.Error(), err))
		return
	}

	if r.Status != "ACTIVE" || time.Now().Minute() >= 55 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Thời gian đặt cược cho vòng này đã kết thúc (khóa cược sau 55 phút)"})
		return
	}

	var existingBetID string
	var existingTeam string
	var existingAmount float64
	err = tx.QueryRow(`
		SELECT id, team, amount FROM beast_bets
		WHERE round_id = $1 AND player_id = $2
	`, r.ID, userID).Scan(&existingBetID, &existingTeam, &existingAmount)

	if err != nil && err != sql.ErrNoRows {
		httperr.Respond(c, httperr.Internal(err.Error(), err))
		return
	}

	if err == nil && existingTeam != req.Team {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Đạo hữu đã cược cho phe đối lập rồi, không thể đổi phe!"})
		return
	}

	var balance, newBalance float64
	err = tx.QueryRow(`
		UPDATE players
		SET primeval_stones = primeval_stones - $1
		WHERE id = $2 AND primeval_stones >= $1
		RETURNING primeval_stones + $1, primeval_stones
	`, req.Amount, userID).Scan(&balance, &newBalance)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Không đủ Nguyên Thạch"})
			return
		}
		httperr.Respond(c, httperr.Internal("Không thể cập nhật số dư ví", err))
		return
	}

	if err := insertWalletTx(tx, userID, "SPEND", "PRIMEVAL_STONE", -int64(req.Amount), int64(balance), int64(newBalance), nil, nil, fmt.Sprintf("Đặt cược Đấu Thú: %s", req.Team)); err != nil {
		httperr.Respond(c, httperr.Internal(err.Error(), err))
		return
	}

	if existingBetID != "" {
		_, err = tx.Exec(`
			UPDATE beast_bets
			SET amount = amount + $1
			WHERE id = $2
		`, req.Amount, existingBetID)
	} else {
		_, err = tx.Exec(`
			INSERT INTO beast_bets (round_id, player_id, team, amount)
			VALUES ($1, $2, $3, $4)
		`, r.ID, userID, req.Team, req.Amount)
	}
	if err != nil {
		httperr.Respond(c, httperr.Internal(err.Error(), err))
		return
	}

	if req.Team == "team_a" {
		_, err = tx.Exec("UPDATE beast_betting_rounds SET total_bet_a = total_bet_a + $1 WHERE id = $2", req.Amount, r.ID)
	} else {
		_, err = tx.Exec("UPDATE beast_betting_rounds SET total_bet_b = total_bet_b + $1 WHERE id = $2", req.Amount, r.ID)
	}
	if err != nil {
		httperr.Respond(c, httperr.Internal(err.Error(), err))
		return
	}

	auditlog.LogContext(c.Request.Context(), tx, auditlog.Entry{
		PlayerID:       &userID,
		Action:         "beast_betting.bet",
		EntityType:     "beast_betting_session",
		EntityID:       r.ID,
		RequestSummary: fmt.Sprintf("Đặt cược Đấu Thú %s: %.0f Nguyên Thạch (tổng cược vòng: %.0f)", req.Team, req.Amount, req.Amount+existingAmount),
		Metadata: map[string]interface{}{
			"round_id":        r.ID,
			"team":            req.Team,
			"amount":          req.Amount,
			"total_bet":       req.Amount + existingAmount,
			"existing_bet_id": existingBetID,
			"balance_after":   newBalance,
		},
		IPAddress: c.ClientIP(),
		Success:   true,
	})

	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal(err.Error(), err))
		return
	}
	_ = cache.Delete("beast_betting_current_round")

	c.JSON(http.StatusOK, gin.H{
		"message": "Đặt cược thành công!",
		"team":    req.Team,
		"amount":  req.Amount + existingAmount,
	})
}
