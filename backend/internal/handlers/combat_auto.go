package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"reflect"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/gamefx"
	"github.com/vippro67/GuWorld/backend/internal/gameplay/composition"
	gameplayeffects "github.com/vippro67/GuWorld/backend/internal/gameplay/effects"
	"github.com/vippro67/GuWorld/backend/internal/httperr"
	"github.com/vippro67/GuWorld/backend/internal/middleware"
	"github.com/vippro67/GuWorld/backend/internal/models"
	"github.com/vippro67/GuWorld/backend/internal/simulator"
	"github.com/vippro67/GuWorld/backend/pkg/logger"
	"github.com/vippro67/GuWorld/backend/pkg/notify"
)

// AutoCombatStartRequest payload for starting automated combat
type AutoCombatStartRequest struct {
	Loadout simulator.CombatLoadout `json:"loadout" binding:"required"`
}

// CombatantInfo returned to frontend for visual replay
type CombatantInfo struct {
	ID            string             `json:"id"`
	Name          string             `json:"name"`
	Kind          string             `json:"kind"`
	MaxHP         float64            `json:"max_hp"`
	HP            float64            `json:"hp"`
	MaxMana       float64            `json:"max_mana"`
	Mana          float64            `json:"mana"`
	GridX         int                `json:"grid_x"`
	GridY         int                `json:"grid_y"`
	Shield        float64            `json:"shield"`
	Damage        float64            `json:"damage,omitempty"`
	Defense       float64            `json:"defense,omitempty"`
	Speed         float64            `json:"speed,omitempty"`
	KindDetail    string             `json:"kind_detail,omitempty"`
	Rank          int                `json:"rank,omitempty"`
	SubRank       int                `json:"sub_rank,omitempty"`
	DaoMarks      models.DaoMarksMap `json:"dao_marks,omitempty"`
	PathMasteries map[string]int     `json:"path_masteries,omitempty"`
	GuInventory   models.GuInventory `json:"gu_inventory,omitempty"`
}

// AutoCombatStart initializes and fully simulates a combat, returning the deterministic log.
func AutoCombatStart(c *gin.Context) {
	var req AutoCombatStartRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	authID, exists := middleware.GetPlayerID(c)
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Unauthorized"})
		return
	}

	transactionStartedAt := time.Now()
	tx, err := db.DB.Begin()
	if err != nil {
		httperr.Respond(c, httperr.Internal("Database transaction failure", err))
		return
	}
	defer tx.Rollback()
	if _, sessionErr := loadCombatSession(tx, authID, nil, true); sessionErr == nil {
		c.JSON(http.StatusConflict, gin.H{"error": "Trận chiến này đang được điều khiển trong phiên turn-based."})
		return
	} else if sessionErr != sql.ErrNoRows {
		httperr.Respond(c, httperr.Internal("Không thể kiểm tra phiên chiến đấu hiện tại.", sessionErr))
		return
	}
	beginDuration := time.Since(transactionStartedAt)

	playerLoadStartedAt := time.Now()
	player, err := evaluateManaTxEquipped(tx, authID)
	if err != nil {
		httperr.Respond(c, httperr.Internal("Failed to fetch player stats", err))
		return
	}
	playerLoadDuration := time.Since(playerLoadStartedAt)

	if gamefx.IsDeadState(&player) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Đạo hữu đã rơi vào cõi chết. Không thể bắt đầu giao tranh!"})
		return
	}

	if errLeader := checkPartyLeaderOrSolo(tx, &player); errLeader != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": errLeader.Error()})
		return
	}

	if player.ActiveCombat == nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Không trong trạng thái chiến đấu."})
		return
	}
	if player.ActiveCombat.EnemyType == "PVP" && player.ActiveCombat.CombatMode == "real" {
		c.JSON(http.StatusConflict, gin.H{"error": "PvP thật cần cả hai bên khóa đội hình và bắt đầu qua phiên chiến đấu."})
		return
	}
	if !combatOwnedByPlayer(player.ActiveCombat, player.ID.String()) {
		c.JSON(http.StatusConflict, gin.H{"error": "Trận chiến tổ đội do trưởng nhóm điều khiển."})
		return
	}
	if requiresRegionCombatPolicy(player.ActiveCombat) {
		if err := checkRegionAction(player.CurrentRegion, "combat"); err != nil {
			c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
			return
		}
	}
	if requiresRegionCombatPolicy(player.ActiveCombat) {
		if err := checkRegionEquippedGus(player.CurrentRegion, player.GuInventory); err != nil {
			c.JSON(http.StatusForbidden, gin.H{"error": err.Error()})
			return
		}
	}

	// ── Shared outcome path: build snapshot → simulate → outcome → persist ──
	resolveStartedAt := time.Now()
	res, err := ResolveCombat(tx, &player, &req.Loadout, req.Loadout.GuIds)
	if err != nil {
		logger.S.Errorf("AutoCombatStart: resolve failed for player=%s: %v", player.ID, err)
		httperr.Respond(c, httperr.Internal("Failed to save combat outcome", err))
		return
	}
	resolveDuration := time.Since(resolveStartedAt)

	commitStartedAt := time.Now()
	if err := tx.Commit(); err != nil {
		httperr.Respond(c, httperr.Internal("Failed to commit combat transaction", err))
		return
	}
	PublishPlayerCombatDelta(player.ID, CombatEventEnded, nil)
	commitDuration := time.Since(commitStartedAt)
	transactionDuration := time.Since(transactionStartedAt)
	if transactionDuration >= time.Second {
		logger.S.Warnf("AutoCombatStart slow transaction player=%s total=%s begin=%s load=%s resolve=%s commit=%s turns=%d",
			player.ID, transactionDuration, beginDuration, playerLoadDuration, resolveDuration, commitDuration, res.Turn)
	}

	// Cleared-cell publish and combat history run only after the commit.
	if res.AfterCommit != nil {
		res.AfterCommit()
	}
	for _, notification := range res.Notifications {
		notify.Publish(notification)
	}

	setWorldPosFromPlayer(&player)
	qiGained := 0.0
	if v, ok := res.Summary["human_qi_gained"].(float64); ok {
		qiGained = v
	}
	c.JSON(http.StatusOK, gin.H{
		"message":         fmt.Sprintf("Chiến đấu hoàn tất. Nhân Khí +%.0f.", qiGained),
		"logs":            res.Logs,
		"winner":          res.Winner,
		"combatants":      res.Combatants,
		"aperture_hp":     res.ApertureHP,
		"aperture_max_hp": res.ApertureMaxHP,
	})
}

// Publish only after the transaction containing cleared_cells has committed.
func publishCombatClearedCell(region string, x, y int, playerID, enemyName, enemyTemplateID string) {
	instanceID := ""
	if region == "aperture_interior" && db.DB != nil {
		var dbInstanceID sql.NullString
		if err := db.DB.QueryRow(`SELECT map_instance_id::text FROM players WHERE id=$1`, playerID).Scan(&dbInstanceID); err == nil && dbInstanceID.Valid {
			instanceID = dbInstanceID.String
		}
	}
	if err := setMonsterCellClearedInInstance(region, instanceID, x, y, playerID, enemyTemplateID); err != nil {
		logger.S.Errorf("Failed to mark cell cleared in Redis for player %s at (%d,%d): %v", playerID, x, y, err)
	}
	publishWorldChange("map_cell", "cleared", region, instanceID, x, y, map[string]any{
		"cell_type":    "Monster",
		"content_id":   enemyTemplateID,
		"monster_name": enemyName,
	})
}

// buildSimEnemyCombatant constructs a simulator.CombatantAuto for an enemy/defender in combat.
// If the enemy is a PVP defender (player) and has CombatSettings, it mirrors the exact
// loadout ordering, action priorities, conditions, killer moves, and category priorities
// used by buildSimCombatant for player combatants.
func buildSimEnemyCombatant(tx *sql.Tx, enemy *models.Combatant, activeCombat *models.CombatState) *simulator.CombatantAuto {
	enemyShield := enemy.VirtualShield
	var passiveDamageModifiers []simulator.DamageModifier
	var damageMitigations []simulator.DamageMitigation
	var passiveOperationEffects []simulator.SimActionOperation
	var turnStartCounterAdds []simulator.CounterAdd
	var beforeHitCounterAdds []simulator.CounterAdd
	var beforeHitCounterStatModifiers []simulator.CounterStatModifier
	var beforeHitCounterNotifications []simulator.CombatNotification
	var beforeHitRecoveries []simulator.ThresholdRecovery
	var battleStartEndCommands []simulator.BattleEndCommand
	for _, guInst := range enemy.GuInventory {
		if !guInst.Equipped || guInst.Status != "ACTIVE" {
			continue
		}
		spec, ok := models.GetGu(guInst.GuID, guInst.Rank)
		if !ok {
			continue
		}
		passiveDamageModifiers = append(passiveDamageModifiers, combatPassiveDamageModifiers(spec)...)
		damageMitigations = append(damageMitigations, combatDamageMitigations(spec)...)
		passiveOperationEffects = append(passiveOperationEffects, combatPassiveOperationEffects(spec)...)
		passiveOperationEffects = append(passiveOperationEffects, combatBeforeEnemyAttackOperationEffects(spec)...)
		turnStartCounterAdds = append(turnStartCounterAdds, combatTurnStartCounterAdds(spec)...)
		beforeHitCounterAdds = append(beforeHitCounterAdds, combatBeforeHitCounterAdds(spec)...)
		beforeHitCounterStatModifiers = append(beforeHitCounterStatModifiers, combatBeforeHitCounterStatModifiers(spec)...)
		beforeHitCounterNotifications = append(beforeHitCounterNotifications, combatBeforeHitCounterNotifications(spec)...)
		beforeHitRecoveries = append(beforeHitRecoveries, combatBeforeHitRecoveries(spec)...)
		battleStartEndCommands = append(battleStartEndCommands, combatBattleStartEndCommands(spec)...)
		if spec.Effects.Active != nil && spec.Effects.Active.ShieldFlat > 0 {
			enemyShield += spec.Effects.Active.ShieldFlat
		} else {
			for _, block := range spec.Effects.Blocks {
				if block.Trigger == gameplayeffects.TriggerOnAction {
					for _, op := range block.Operations {
						if op.Op == gameplayeffects.OpShield && (strings.EqualFold(op.SubType, "FLAT") || op.SubType == "") {
							enemyShield += op.Value
						}
					}
				}
			}
		}
	}

	eHP := enemy.HP
	if eHP <= 0 {
		eHP = enemy.MaxHP
	}
	enemyMana := enemy.CurrentMana
	if activeCombat != nil && activeCombat.CombatMode == "virtual" {
		eHP = enemy.MaxHP
		enemyMana = enemy.MaxMana
	}

	enemyKind := "Enemy"
	if enemy.Kind == "Pet" {
		enemyKind = "Pet"
	} else if enemy.Kind == "Boss" {
		enemyKind = "Boss"
	}

	cs := enemy.CombatSettings
	if cs == nil && activeCombat != nil {
		cs = activeCombat.EnemyCombatSettings
	}
	enemyRaceFX := gamefx.Get(&models.Player{CharacterState: models.CharacterState{Race: enemy.Race}})
	raceDamageBonus, raceResistance := equippedGuRaceModifiers(enemy.GuInventory)
	for race, value := range enemyRaceFX.RaceDamageBonus {
		raceDamageBonus[race] += value
	}
	for race, value := range enemyRaceFX.RaceResistanceBonus {
		raceResistance[race] += value
	}

	simEnemy := &simulator.CombatantAuto{
		ID:                            enemy.ID,
		Name:                          enemy.Name,
		Kind:                          enemyKind,
		Race:                          enemy.Race,
		Rank:                          enemy.Rank,
		SubRank:                       enemy.SubRank,
		GridX:                         enemy.GridX,
		GridY:                         enemy.GridY,
		MaxHP:                         enemy.MaxHP,
		HP:                            eHP,
		MaxMana:                       enemy.MaxMana,
		Mana:                          enemyMana,
		BaseDmg:                       enemy.BaseAttack,
		BaseDef:                       enemy.BaseDefense,
		Speed:                         enemy.Speed,
		RaceDamageBonus:               raceDamageBonus,
		RaceResistance:                raceResistance,
		PassiveDamageModifiers:        passiveDamageModifiers,
		DamageMitigations:             damageMitigations,
		PassiveOperationEffects:       passiveOperationEffects,
		TurnStartCounterAdds:          turnStartCounterAdds,
		BeforeHitCounterAdds:          beforeHitCounterAdds,
		BeforeHitCounterStatModifiers: beforeHitCounterStatModifiers,
		BeforeHitCounterNotifications: beforeHitCounterNotifications,
		BeforeHitRecoveries:           beforeHitRecoveries,
		BattleStartEndCommands:        battleStartEndCommands,
		AIProfile:                     enemy.AIProfile,
		VirtualShield:                 enemyShield,
		DaoMarks: func() simulator.DaoMarks {
			dm := make(simulator.DaoMarks)
			for k, v := range enemy.DaoMarks {
				dm[k] = v
			}
			return dm
		}(),
		PathMasteries: enemy.PathMasteries,
	}

	if simEnemy.Rank < 1 {
		simEnemy.Rank = 1
	}

	if activeCombat != nil {
		simEnemy.PathResistance = activeCombat.EnemyPathResistance
		if activeCombat.EnemyRaceDamageBonus != nil {
			simEnemy.RaceDamageBonus = activeCombat.EnemyRaceDamageBonus
		}
		if activeCombat.EnemyRaceResistance != nil {
			simEnemy.RaceResistance = activeCombat.EnemyRaceResistance
		}
		simEnemy.MentalResistance = activeCombat.EnemyMentalResistance
		simEnemy.Tenacity = activeCombat.EnemyTenacity
		simEnemy.CCResist = activeCombat.EnemyCCResist
		simEnemy.DaoBonus = activeCombat.EnemyDaoBonus
		simEnemy.PathDamageBonus = activeCombat.EnemyPathDamageBonus
		simEnemy.HealingReceived = activeCombat.EnemyHealingReceived
		simEnemy.SoulDefenseBonus = activeCombat.EnemySoulDefenseBonus
		simEnemy.LuckBonus = activeCombat.EnemyLuckBonus
	}

	// Dị Thú Đạo Thể (spec §1.4): bosses and wild monsters inherently possess
	// Non-Conflicting Dao Marks so PVE combat is never self-nerfed by conflict.
	simEnemy.HasNonConflictingDao = true
	simEnemy.DaoProfile = gamefx.BuildDaoCombatProfile(
		enemy.DaoMarks,
		enemy.PathMasteries,
		true,
		simEnemy.DaoBonus,
	)

	// Highest-rank equipped ACTIVE instance per GuID, used to resolve loadout specs.
	// Unequipped Gus never count (mirrors buildSimCombatant); hunger is
	// intentionally ignored — monster Gus run at Hunger 0 by design and the
	// engine hunger-gate is Player-only.
	instByGuID := make(map[string]models.GuInstance)
	for _, g := range enemy.GuInventory {
		if !g.Equipped || g.Status != "ACTIVE" {
			continue
		}
		if best, ok := instByGuID[g.GuID]; !ok || g.Rank > best.Rank {
			instByGuID[g.GuID] = g
		}
	}
	loadoutSpec := func(guID string) (models.GuDictionaryItem, bool) {
		inst, ok := instByGuID[guID]
		if !ok {
			return models.GuDictionaryItem{}, false
		}
		if spec, found := models.GetGu(guID, inst.Rank); found {
			return spec, true
		}
		return models.GetGuAny(guID)
	}

	// Active GuIDs honoring the defender's saved loadout order when configured,
	// otherwise every equipped ACTIVE Gu.
	var selectedGuIDs []string
	if cs != nil && len(cs.GuPriorities) > 0 {
		seen := make(map[string]bool, len(cs.GuPriorities))
		for _, t := range cs.GuPriorities {
			if seen[t.GuID] {
				continue
			}
			if _, ok := instByGuID[t.GuID]; !ok {
				continue
			}
			seen[t.GuID] = true
			selectedGuIDs = append(selectedGuIDs, t.GuID)
		}
	}
	if len(selectedGuIDs) == 0 {
		seen := make(map[string]bool, len(enemy.GuInventory))
		for _, g := range enemy.GuInventory {
			if !g.Equipped || g.Status != "ACTIVE" || seen[g.GuID] {
				continue
			}
			seen[g.GuID] = true
			selectedGuIDs = append(selectedGuIDs, g.GuID)
		}
	}

	// Build Gu actions from the selected loadout, dropping duplicate GuIDs.
	var enemyActions []simulator.SimAction
	for _, guID := range selectedGuIDs {
		spec, ok := loadoutSpec(guID)
		if !ok || !hasCombatActiveEffects(&spec) {
			continue
		}
		act, err := buildSimActionFromGu(enemy, &spec, "GU_SKILL")
		if err != nil {
			continue
		}
		act.SourceID = guID
		if inst, ok := instByGuID[guID]; ok {
			act.InstanceID = inst.InstanceID
		}
		enemyActions = append(enemyActions, act)
	}

	// Basic attack fallback
	enemyActions = append(enemyActions, simulator.SimAction{
		ActionType: "BASIC_ATTACK",
		Name:       "Đánh thường",
		Damage:     float64(enemy.BaseAttack),
		DamageMult: 1.0,
		ManaCost:   0,
		Priority:   999,
	})

	simEnemy.CritRateBonus = computeGlobalCritRate(selectedGuIDs, loadoutSpec)
	simEnemy.IgnoreDefenseFlat, simEnemy.IgnoreDefensePct = computeGlobalIgnoreDefense(selectedGuIDs, loadoutSpec)
	if cs != nil {
		for i := range enemyActions {
			act := &enemyActions[i]
			switch act.ActionType {
			case "GU_SKILL":
				for _, t := range cs.GuPriorities {
					if t.GuID == act.SourceID {
						act.Priority = t.Priority
						act.UseCondition = t.UseCondition
						act.ConditionValue = t.ConditionValue
						break
					}
				}
			}
		}

		if len(cs.CategoryPriorities) > 0 {
			simEnemy.CategoryPriorities = cs.CategoryPriorities
		} else {
			simEnemy.CategoryPriorities = []string{"other", "shield", "heal", "damage"}
		}

		simEnemy.AutoHealHP = cs.AutoHealHP
		simEnemy.HealThreshold = cs.HealThreshold
		simEnemy.AutoRestoreMana = cs.AutoRestoreMana
		simEnemy.ManaThreshold = cs.ManaThreshold
	}

	// Virtual illusions grant unlimited recovery resources so both sides can
	// freely restore mana, matching the initiator's virtual-mode behavior.
	if activeCombat != nil && activeCombat.CombatMode == "virtual" {
		simEnemy.PrimevalStones = 999999
		simEnemy.ImmortalStones = 999999
		simEnemy.AutoRestoreMana = true
	}

	// Passive mechanics come from every equipped, active Gu in enemy inventory.
	// Hunger is not required here: monster Gus fight at Hunger 0 by design and
	// the engine hunger-gate applies to players only.
	var enemyMechanics []simulator.CombatMechanic
	for _, guInst := range enemy.GuInventory {
		if !guInst.Equipped || guInst.Status != "ACTIVE" {
			continue
		}
		spec, ok := models.GetGu(guInst.GuID, guInst.Rank)
		if !ok {
			spec, ok = models.GetGuAny(guInst.GuID)
		}
		if !ok {
			continue
		}
		enemyMechanics = append(enemyMechanics, combatMechanicsForSpec(spec, false)...)
	}
	simEnemy.Mechanics = enemyMechanics

	simEnemy.GuHunger = func() map[string]int {
		gh := make(map[string]int)
		for _, inst := range enemy.GuInventory {
			if !inst.Equipped || inst.Status != "ACTIVE" {
				continue
			}
			gh[inst.InstanceID] = inst.Hunger
		}
		return gh
	}()
	simEnemy.Actions = enemyActions
	return simEnemy
}

// buildStatProvenance itemizes how active statuses modified the player's
// combat stats, by re-running the stat pipeline with the percentage stat_mods
// statuses stripped. Attached to simulator combatants so the battle breakdown
// can show e.g. "Trọng Thương −50%" provenance. Returns nil when no active
// status modifies attack/defense/speed/healing_received.
func buildStatProvenance(player *models.Player, finalStats map[string]float64, finalHealingReceived float64) map[string]*simulator.StatProvenance {
	if player == nil || len(player.Statuses) == 0 {
		return nil
	}

	modsByStat := map[string][]simulator.StatModSource{}
	for _, st := range player.Statuses.Active() {
		for _, def := range gamefx.AllStatuses() {
			if def.Key != st.ID {
				continue
			}
			eff := def.EffectsForValue(st.Value)
			add := func(stat string, pct float64) {
				if pct == 0 {
					return
				}
				modsByStat[stat] = append(modsByStat[stat], simulator.StatModSource{Key: def.Key, Name: def.Name, Pct: pct})
			}
			add("attack", eff.StatMods["attack"])
			add("defense", eff.StatMods["defense"])
			add("speed", eff.StatMods["speed"])
			add("healing_received", eff.HealingReceivedBonus)
			break
		}
	}
	if len(modsByStat) == 0 {
		return nil
	}

	// Flat buff statuses (buff_atk/def/speed/hp) are kept in the base snapshot
	// so the base→final delta isolates exactly the percentage stat_mods.
	basePlayer := *player
	basePlayer.Statuses = nil
	for _, st := range player.Statuses {
		switch st.ID {
		case "buff_atk", "buff_def", "buff_speed", "buff_hp":
			basePlayer.Statuses = append(basePlayer.Statuses, st)
		}
	}
	baseStats := CalculatePlayerStats(&basePlayer)
	baseHealing := gamefx.Get(&basePlayer).HealingReceivedBonus

	out := map[string]*simulator.StatProvenance{}
	for stat, mods := range modsByStat {
		if len(mods) == 0 {
			continue
		}
		pv := &simulator.StatProvenance{Stat: stat, Mods: mods}
		if stat == "healing_received" {
			pv.BaseValue = baseHealing
			pv.FinalValue = finalHealingReceived
		} else {
			pv.BaseValue = baseStats[stat]
			pv.FinalValue = finalStats[stat]
		}
		out[stat] = pv
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// buildSimCombatant constructs a simulator.CombatantAuto from player + Gu loadout.
// Shared by AutoCombatStart (combat_auto.go) and ResolveCombat (combat_auto_resolve.go).
func guHouseActionToSimAction(houseID string, profile composition.Profile, coreGuInstances, coreGuIDs map[string]bool, action models.KillerMoveCombatProfile) (simulator.SimAction, bool) {
	if action.CompositionGraph != nil {
		return guHouseComposedActionToSimAction(houseID, coreGuInstances, coreGuIDs, action)
	}
	if profile.GuPolicy != composition.GuPolicyReserveActive || profile.Executor != "GU_HOUSE_ACTION_ADAPTER" ||
		action.EffectContext != profile.Context || action.EffectExecutor != profile.Executor || action.EffectKey == "" ||
		!coreGuInstances[action.ID] || action.EffectGuID == "" || action.EffectOperation == nil || action.EffectTarget == nil || len(action.EffectConditions) > 0 {
		return simulator.SimAction{}, false
	}
	if !coreGuIDs[action.EffectGuID] {
		return simulator.SimAction{}, false
	}
	op := *action.EffectOperation
	target := *action.EffectTarget
	if op.Target != nil && *op.Target != target {
		return simulator.SimAction{}, false
	}
	block := gameplayeffects.Block{
		ID: action.EffectKey, Trigger: gameplayeffects.TriggerOnAction, Target: target,
		Conditions: action.EffectConditions, Operations: []gameplayeffects.Operation{op},
	}
	compiled, err := (gameplayeffects.Compiler{}).Compile([]gameplayeffects.Block{block})
	if err != nil {
		return simulator.SimAction{}, false
	}
	compiledAction := compiled.CompileCombatAction()
	if len(compiledAction.Operations) != 1 || len(compiledAction.Operations[0].Conditions) > 0 || compiledAction.Operations[0].Value <= 0 {
		return simulator.SimAction{}, false
	}
	command := compiledAction.Operations[0]
	if command.SubType != "" && !strings.EqualFold(command.SubType, "FLAT") {
		return simulator.SimAction{}, false
	}
	targetType := ""
	switch strings.ToUpper(string(target.Selector)) {
	case string(gameplayeffects.TargetSingle):
		targetType = "SINGLE"
	case string(gameplayeffects.TargetSelf):
		targetType = "SELF"
	default:
		return simulator.SimAction{}, false
	}
	converted := simulator.SimAction{
		ActionType: "KILLER_MOVE", Name: action.Name,
		SourceID:       fmt.Sprintf("GU_HOUSE:%s:%s", houseID, action.EffectKey),
		ComponentGuIDs: []string{action.ID}, SuccessChance: action.SuccessChance,
		Path: append([]string(nil), action.AllPaths...), Rank: action.Rank,
		Priority:   action.Priority,
		DamageMult: 1, Defense: action.BaseShield, Healing: action.BaseHealing,
		ManaCost: action.ManaCost, CooldownTurns: max(1, action.CooldownTurns),
		WarmupTurns: action.WarmupTurns, TargetType: targetType, Bypass: action.Bypass,
		IsFromGuHouse: true,
	}
	switch command.Type {
	case gameplayeffects.OpDamage:
		if targetType != "SINGLE" || action.BaseHealing != 0 || action.BaseShield != 0 || action.BaseDamage != command.Value {
			return simulator.SimAction{}, false
		}
		converted.Damage = command.Value
	case gameplayeffects.OpHeal:
		if targetType != "SELF" || action.BaseDamage != 0 || action.BaseShield != 0 || action.BaseHealing != command.Value {
			return simulator.SimAction{}, false
		}
	case gameplayeffects.OpShield, gameplayeffects.OpBarrier:
		if targetType != "SELF" || action.BaseDamage != 0 || action.BaseHealing != 0 || action.BaseShield != command.Value {
			return simulator.SimAction{}, false
		}
	default:
		return simulator.SimAction{}, false
	}
	return converted, true
}

func guHouseComposedActionToSimAction(houseID string, selectedInstances, selectedGuIDs map[string]bool, action models.KillerMoveCombatProfile) (simulator.SimAction, bool) {
	profile := composition.GuHouseActionProfile()
	graph := *action.CompositionGraph
	selected := append([]string(nil), action.ComponentGuInstances...)
	if len(graph.Edges) > 0 {
		if graph.RuleSetRevision == "" {
			return simulator.SimAction{}, false
		}
		for _, edge := range graph.Edges {
			if edge.RuleID == "" {
				return simulator.SimAction{}, false
			}
		}
	}
	resolved, err := composition.Resolve(graph, profile, selected)
	if err != nil || graph.OutputEffectKey != action.EffectKey || len(action.EffectBlocks) != len(resolved.Nodes) || len(selected) == 0 {
		return simulator.SimAction{}, false
	}
	for _, node := range resolved.Nodes {
		if !selectedInstances[node.GuInstanceID] || !selectedGuIDs[node.GuID] {
			return simulator.SimAction{}, false
		}
	}
	commands := make(map[string]gameplayeffects.CompiledOperation, len(action.EffectBlocks))
	for _, block := range action.EffectBlocks {
		compiled, compileErr := (gameplayeffects.Compiler{}).Compile([]gameplayeffects.Block{block})
		if compileErr != nil {
			return simulator.SimAction{}, false
		}
		compiledAction := compiled.CompileCombatAction()
		if len(compiledAction.Operations) != 1 || len(compiledAction.Operations[0].Conditions) != 0 || compiledAction.Operations[0].Value <= 0 {
			return simulator.SimAction{}, false
		}
		commands[block.ID] = compiledAction.Operations[0]
	}
	var damage, healing, defense float64
	outputTarget := ""
	outputNode, ok := compositionOutputNode(resolved)
	if !ok {
		return simulator.SimAction{}, false
	}
	outputBlockID := compositionBlockID(outputNode)
	outputCommand, ok := commands[outputBlockID]
	if !ok {
		return simulator.SimAction{}, false
	}
	var outputEffectTarget *gameplayeffects.Target
	if outputCommand.Target != nil {
		outputEffectTarget = outputCommand.Target
	} else {
		for _, block := range action.EffectBlocks {
			if block.ID == outputBlockID {
				outputEffectTarget = &block.Target
				break
			}
		}
	}
	if outputEffectTarget == nil {
		return simulator.SimAction{}, false
	}
	switch outputEffectTarget.Selector {
	case gameplayeffects.TargetSingle:
		outputTarget = "SINGLE"
	case gameplayeffects.TargetSelf:
		outputTarget = "SELF"
	default:
		return simulator.SimAction{}, false
	}
	for _, node := range resolved.Nodes {
		blockID := compositionBlockID(node)
		command, ok := commands[blockID]
		if !ok {
			return simulator.SimAction{}, false
		}
		if command.SubType != "" && !strings.EqualFold(command.SubType, "FLAT") {
			return simulator.SimAction{}, false
		}
		target := command.Target
		if target == nil {
			for _, block := range action.EffectBlocks {
				if block.ID == blockID {
					target = &block.Target
					break
				}
			}
		}
		if target == nil {
			return simulator.SimAction{}, false
		}
		if node.Role == composition.NodeOutput {
			if node.EffectKey != action.EffectKey || target.Selector != outputEffectTarget.Selector {
				return simulator.SimAction{}, false
			}
		}
		switch command.Type {
		case gameplayeffects.OpDamage:
			if target.Selector != gameplayeffects.TargetSingle || outputTarget == "SELF" {
				return simulator.SimAction{}, false
			}
			damage += command.Value
		case gameplayeffects.OpHeal:
			if target.Selector != gameplayeffects.TargetSelf {
				return simulator.SimAction{}, false
			}
			healing += command.Value
		case gameplayeffects.OpShield, gameplayeffects.OpBarrier:
			if target.Selector != gameplayeffects.TargetSelf {
				return simulator.SimAction{}, false
			}
			defense += command.Value
		default:
			return simulator.SimAction{}, false
		}
	}
	if outputTarget == "" {
		return simulator.SimAction{}, false
	}
	if outputTarget != action.TargetType || damage != action.BaseDamage || healing != action.BaseHealing || defense != action.BaseShield {
		return simulator.SimAction{}, false
	}
	return simulator.SimAction{ActionType: "KILLER_MOVE", Name: action.Name, SourceID: fmt.Sprintf("GU_HOUSE:%s:%s", houseID, action.EffectKey), ComponentGuIDs: append([]string(nil), selected...), SuccessChance: action.SuccessChance, Path: append([]string(nil), action.AllPaths...), Rank: action.Rank, Priority: action.Priority, Damage: damage, DamageMult: 1, Defense: defense, Healing: healing, ManaCost: action.ManaCost, CooldownTurns: max(1, action.CooldownTurns), WarmupTurns: action.WarmupTurns, TargetType: outputTarget, Bypass: action.Bypass, IsFromGuHouse: true}, true
}

func guHouseSnapshotMatchesSource(node composition.Node, sourceBlocks []gameplayeffects.Block, snapshotBlocks gameplayeffects.BlockSet) bool {
	if node.OperationIndex == nil || *node.OperationIndex < 0 {
		return false
	}
	var source *gameplayeffects.Block
	for index := range sourceBlocks {
		if sourceBlocks[index].ID == node.SourceBlockID {
			source = &sourceBlocks[index]
			break
		}
	}
	if source == nil || *node.OperationIndex >= len(source.Operations) {
		return false
	}
	var snapshot *gameplayeffects.Block
	blockID := compositionBlockID(node)
	for index := range snapshotBlocks {
		if snapshotBlocks[index].ID == blockID {
			snapshot = &snapshotBlocks[index]
			break
		}
	}
	if snapshot == nil || len(snapshot.Operations) != 1 {
		return false
	}
	expectedOperation := source.Operations[*node.OperationIndex]
	expectedOperation.Target = nil
	expectedTarget := source.Target
	if source.Operations[*node.OperationIndex].Target != nil {
		expectedTarget = *source.Operations[*node.OperationIndex].Target
	}
	return snapshot.Trigger == source.Trigger && reflect.DeepEqual(snapshot.Target, expectedTarget) && reflect.DeepEqual(snapshot.Conditions, source.Conditions) && reflect.DeepEqual(snapshot.Operations[0], expectedOperation)
}

func compositionOutputNode(graph composition.Graph) (composition.Node, bool) {
	for _, node := range graph.Nodes {
		if node.Role == composition.NodeOutput && node.EffectKey == graph.OutputEffectKey {
			return node, true
		}
	}
	return composition.Node{}, false
}

func compositionBlockID(node composition.Node) string {
	if node.BlockID != "" {
		return node.BlockID
	}
	// Older saved Gu House actions keyed blocks directly by effect provenance.
	return node.EffectKey
}

func buildSimCombatant(tx *sql.Tx, player *models.Player, isVirtual bool, isInitiator bool, reqLoadout *simulator.CombatLoadout) (*simulator.CombatantAuto, error) {
	// Apply player-persistent Gu status operations before deriving combat stats;
	// successful revocations are persisted in the same combat transaction.
	if err := applyBattleStartStatusEffects(tx, player, isVirtual); err != nil {
		return nil, fmt.Errorf("apply Gu battle-start status effects: %w", err)
	}
	playerStats := CalculatePlayerStats(player)
	actor := models.CombatantFromPlayer(player, playerStats)

	var guHouseState *simulator.GuHouseState
	var guHouseActions []simulator.SimAction
	var houseID, houseName string
	var houseRank int
	var rawHouseProfile []byte
	var rawHouseCoreIDs []byte
	var durability float64
	if tx != nil {
		if err := tx.QueryRow(`SELECT id::text, name, rank, house_profile, core_gu_instances, current_durability FROM player_gu_houses WHERE player_id=$1 AND is_equipped=true LIMIT 1`, player.ID).Scan(&houseID, &houseName, &houseRank, &rawHouseProfile, &rawHouseCoreIDs, &durability); err == nil && durability > 0 {
			var houseProf models.GuHouseCombatProfile
			_ = json.Unmarshal(rawHouseProfile, &houseProf)
			var coreIDs []string
			_ = json.Unmarshal(rawHouseCoreIDs, &coreIDs)
			guHouseState = &simulator.GuHouseState{
				ID:              houseID,
				Name:            houseName,
				Rank:            houseRank,
				MaxHP:           houseProf.MaxHouseHP,
				HP:              houseProf.MaxHouseHP * (durability / 100.0),
				Defense:         houseProf.HouseDefense,
				DamageReduction: houseProf.DamageReduction,
				Active:          true,
			}
			if houseProf.ProductProfile == guHouseProductProfile.ID && houseProf.Context == guHouseProductProfile.Context && houseProf.Executor == guHouseProductProfile.Executor {
				coreSet := make(map[string]bool, len(coreIDs))
				for _, instanceID := range coreIDs {
					coreSet[instanceID] = true
				}
				coreGuIDSet := make(map[string]bool, len(houseProf.CoreGuIDs))
				for _, guID := range houseProf.CoreGuIDs {
					coreGuIDSet[guID] = true
				}
				for _, actionProfile := range houseProf.Actions {
					action, ok := guHouseActionToSimAction(houseID, guHouseProductProfile, coreSet, coreGuIDSet, actionProfile)
					if ok {
						guHouseActions = append(guHouseActions, action)
					} else {
						logger.S.Warnf("Skipping invalid Trận Kích %q in Tiên Cổ Ốc %s: effect provenance or executor is unsupported", actionProfile.EffectKey, houseID)
					}
				}
			}
		}
	}

	allActions := append([]simulator.SimAction(nil), guHouseActions...)
	var combatantMechanics []simulator.CombatMechanic
	var passiveDamageModifiers []simulator.DamageModifier
	var damageMitigations []simulator.DamageMitigation
	var passiveOperationEffects []simulator.SimActionOperation
	var turnStartCounterAdds []simulator.CounterAdd
	var beforeHitCounterAdds []simulator.CounterAdd
	var beforeHitCounterStatModifiers []simulator.CounterStatModifier
	var beforeHitCounterNotifications []simulator.CombatNotification
	var beforeHitRecoveries []simulator.ThresholdRecovery
	var battleStartEndCommands []simulator.BattleEndCommand

	// Build owned equipped+ACTIVE Gu sets and lookup maps
	ownedGuTypeSet := make(map[string]bool)                  // gu_id → true
	ownedGuInstanceSet := make(map[string]bool)              // instance_id → true
	equippedInstByID := make(map[string]models.GuInstance)   // instance_id → equipped ACTIVE instance
	equippedInstByGuID := make(map[string]models.GuInstance) // gu_id → highest-rank equipped ACTIVE instance
	var allEquippedActiveGus []models.GuInstance

	for _, gu := range player.GuInventory {
		if gu.Equipped && gu.Status == "ACTIVE" && gu.Hunger > 0 {
			ownedGuTypeSet[gu.GuID] = true
			ownedGuInstanceSet[gu.InstanceID] = true
			equippedInstByID[gu.InstanceID] = gu
			allEquippedActiveGus = append(allEquippedActiveGus, gu)
			if best, ok := equippedInstByGuID[gu.GuID]; !ok || gu.Rank > best.Rank {
				equippedInstByGuID[gu.GuID] = gu
			}
		}
	}

	resolveGuInstance := func(id string) (models.GuInstance, bool) {
		if inst, ok := equippedInstByID[id]; ok {
			return inst, true
		}
		if inst, ok := equippedInstByGuID[id]; ok {
			return inst, true
		}
		return models.GuInstance{}, false
	}

	resolveGuSpec := func(inst models.GuInstance) (models.GuDictionaryItem, bool) {
		if spec, found := models.GetGu(inst.GuID, inst.Rank); found {
			return spec, true
		}
		return models.GetGuAny(inst.GuID)
	}

	loadoutSpec := func(id string) (models.GuDictionaryItem, bool) {
		if inst, ok := resolveGuInstance(id); ok {
			return resolveGuSpec(inst)
		}
		return models.GuDictionaryItem{}, false
	}

	var selectedGuInstances []models.GuInstance
	var selectedGuIDs []string
	seenSelectedInstIDs := make(map[string]bool)

	addSelectedGuInstance := func(inst models.GuInstance) {
		if !seenSelectedInstIDs[inst.InstanceID] {
			seenSelectedInstIDs[inst.InstanceID] = true
			selectedGuInstances = append(selectedGuInstances, inst)
			selectedGuIDs = append(selectedGuIDs, inst.InstanceID)
		}
	}

	var autoHealHP bool
	var healThreshold float64
	var autoRestoreMana bool
	var manaThreshold float64

	if reqLoadout != nil && (len(reqLoadout.GuIds) > 0 || reqLoadout.NoGuSkills) {
		if !reqLoadout.NoGuSkills {
			for _, id := range reqLoadout.GuIds {
				if inst, ok := resolveGuInstance(id); ok {
					addSelectedGuInstance(inst)
				}
			}
		}
		autoHealHP = reqLoadout.AutoHealHP
		healThreshold = reqLoadout.HealThreshold
		autoRestoreMana = reqLoadout.AutoRestoreMana
		manaThreshold = reqLoadout.ManaThreshold
	} else {
		// Non-initiator or initiator with empty loadout priorities:
		// use the player's saved combat loadout (gu_priorities)
		// when configured, otherwise fall back to all equipped active Gus.
		settings := player.CombatSettings
		if len(settings.GuPriorities) > 0 {
			for _, t := range settings.GuPriorities {
				if inst, ok := resolveGuInstance(t.GuID); ok {
					addSelectedGuInstance(inst)
				}
			}
		}
		if len(selectedGuInstances) == 0 {
			for _, inst := range allEquippedActiveGus {
				addSelectedGuInstance(inst)
			}
		}

		// Use saved settings or loadout overrides
		if reqLoadout != nil {
			autoHealHP = reqLoadout.AutoHealHP
			healThreshold = reqLoadout.HealThreshold
			autoRestoreMana = reqLoadout.AutoRestoreMana
			manaThreshold = reqLoadout.ManaThreshold
		} else {
			autoHealHP = player.CombatSettings.AutoHealHP
			healThreshold = player.CombatSettings.HealThreshold
			autoRestoreMana = player.CombatSettings.AutoRestoreMana
			manaThreshold = player.CombatSettings.ManaThreshold
		}
	}

	// Passive mechanics come from every equipped, active, fed Gu, independent
	// of whether that Gu is selected as an action.
	for _, instance := range allEquippedActiveGus {
		spec, ok := resolveGuSpec(instance)
		if !ok {
			continue
		}
		combatantMechanics = append(combatantMechanics, combatMechanicsForSpec(spec, false)...)
		passiveDamageModifiers = append(passiveDamageModifiers, combatPassiveDamageModifiers(spec)...)
		damageMitigations = append(damageMitigations, combatDamageMitigations(spec)...)
		passiveOperationEffects = append(passiveOperationEffects, combatPassiveOperationEffects(spec)...)
		passiveOperationEffects = append(passiveOperationEffects, combatBeforeEnemyAttackOperationEffects(spec)...)
		turnStartCounterAdds = append(turnStartCounterAdds, combatTurnStartCounterAdds(spec)...)
		beforeHitCounterAdds = append(beforeHitCounterAdds, combatBeforeHitCounterAdds(spec)...)
		beforeHitCounterStatModifiers = append(beforeHitCounterStatModifiers, combatBeforeHitCounterStatModifiers(spec)...)
		beforeHitCounterNotifications = append(beforeHitCounterNotifications, combatBeforeHitCounterNotifications(spec)...)
		beforeHitRecoveries = append(beforeHitRecoveries, combatBeforeHitRecoveries(spec)...)
		battleStartEndCommands = append(battleStartEndCommands, combatBattleStartEndCommands(spec)...)
	}

	// Status suppression/enhancement factors scale the whole action output of
	// Gu skills and killer moves (not the basic attack, whose damage IS the
	// suppressed attack stat).
	attackFactor := statusStatFactor(player, "attack")
	defenseFactor := statusStatFactor(player, "defense")

	// Add selected Gus
	for _, inst := range selectedGuInstances {
		if spec, ok := resolveGuSpec(inst); ok {
			if hasCombatActiveEffects(&spec) {
				act, err := buildSimActionFromGu(&actor, &spec, "GU_SKILL")
				if err != nil {
					continue
				}
				act.SourceID = inst.GuID
				act.InstanceID = inst.InstanceID
				act.Damage *= attackFactor
				act.Defense *= defenseFactor
				allActions = append(allActions, act)
			}
		}
	}

	// Player-authored killer moves are precompiled from the saved component
	// effect selections. Their exact Gu instances are checked against the
	// player's current player_gu inventory by loadCombatKillerMoves.
	killerMoves, kmErr := loadCombatKillerMoves(tx, player, reqLoadout)
	if kmErr != nil {
		return nil, fmt.Errorf("failed to load killer moves: %w", kmErr)
	}
	for _, move := range killerMoves {
		mainSpec, found := models.GetGu(move.MainGuID, move.MainGuRank)
		if !found {
			continue
		}
		mainSpec.Name = move.Name
		mainSpec.Effects = models.GuEffects{}
		mainSpec.BaseManaCost = 0
		movePaths := make([]string, 0, len(move.Components))
		seenPaths := make(map[string]bool)
		for _, component := range move.Components {
			if guSpec, ok := models.GetGu(component.GuID, component.Rank); ok {
				for _, path := range guSpec.Path {
					clean := gamefx.CleanPath(path)
					if !seenPaths[clean] {
						seenPaths[clean] = true
						movePaths = append(movePaths, path)
					}
				}
				mainSpec.BaseManaCost += guSpec.BaseManaCost
			}
		}
		if len(movePaths) > 0 {
			mainSpec.Path = movePaths
		}
		act, actionErr := buildSimActionFromGu(&actor, &mainSpec, "KILLER_MOVE")
		if actionErr != nil {
			continue
		}
		if len(move.SelectedEffects) == len(move.CompiledEffects) && len(move.SelectedEffects) > 0 {
			for index, block := range move.CompiledEffects {
				ref := move.SelectedEffects[index]
				sourceSpec, sourceFound := models.GetGu(ref.GuID, ref.Rank)
				if !sourceFound || block.Trigger != gameplayeffects.TriggerOnAction {
					continue
				}
				sourceSpec.Effects = models.GuEffects{Blocks: []gameplayeffects.Block{block}}
				operationAction, buildErr := buildSimActionFromGu(&actor, &sourceSpec, "KILLER_MOVE_EFFECT")
				if buildErr != nil {
					logger.S.Warnf("Skipping invalid operation in killer move %s from Gu %s rank %d: %v", move.ID, ref.GuID, ref.Rank, buildErr)
					continue
				}
				compiled, compileErr := (gameplayeffects.Compiler{}).Compile([]gameplayeffects.Block{block})
				if compileErr != nil {
					logger.S.Warnf("Skipping invalid operation in killer move %s: %v", move.ID, compileErr)
					continue
				}
				compiledAction := compiled.CompileCombatAction()
				coefficient := sourceSpec.PlayerATKCoefficient
				if ref.PlayerATKCoefficient != nil {
					coefficient = *ref.PlayerATKCoefficient
				}
				for opIndex, operation := range compiledAction.Operations {
					child := operationAction
					operationLabel := string(operation.Type)
					if opIndex < len(block.Operations) {
						operationLabel = killerMoveOperationLabel(block.Operations[opIndex])
					}
					child.Name = fmt.Sprintf("%s · %s", move.Name, operationLabel)
					child.SourceID = ref.GuID
					child.ActionType = "KILLER_MOVE_EFFECT"
					child.KillerMoveID = ""
					child.ComponentGuIDs = nil
					child.ManaCost = 0
					child.BacklashDamage = 0
					child.SuccessChance = 0
					child.CooldownTurns = 0
					child.WarmupTurns = 0
					child.IsKillerMoveOperation = true
					child.OperationConditions = append([]gameplayeffects.Condition(nil), block.Conditions...)
					if operation.Type == gameplayeffects.OpDamage && (operation.SubType == "" || strings.EqualFold(operation.SubType, "FLAT")) {
						child.Damage += actor.BaseAttack * coefficient
					}
					child.Damage *= attackFactor
					child.Defense *= defenseFactor
					act.OperationEffects = append(act.OperationEffects, simulator.SimActionOperation{
						Compiled: operation, SourceGuID: ref.GuID, SourceInstanceID: ref.InstanceID,
						SourceRank: ref.Rank, PlayerATKCoefficient: coefficient, Action: &child,
					})
				}
			}
		} else {
			// Pre-v3 saved moves do not carry a reliable source operation map.
			// Keep their historical runtime projection until they are rebuilt.
			mainSpec.Effects = models.GuEffects{Blocks: move.CompiledEffects}
			act, actionErr = buildSimActionFromGu(&actor, &mainSpec, "KILLER_MOVE")
			if actionErr != nil {
				continue
			}
		}
		act.SourceID = move.ID
		act.KillerMoveID = move.ID
		act.ComponentGuIDs = move.ComponentInstanceIDs()
		currentMasteryLevel := gamefx.PathMasteryLevel(player.PathMasteries[gamefx.CleanPath(move.Path)])
		act.SuccessChance = composition.AdjustedSuccessChance(move.SuccessChance, move.CreationPathMasteryLevel, currentMasteryLevel, move.MasteryXP)
		if move.CombatProfile.CooldownTurns > 0 {
			act.CooldownTurns = move.CombatProfile.CooldownTurns
		} else {
			act.CooldownTurns = 1 + (len(move.Components)-1)/2
		}
		act.WarmupTurns = move.CombatProfile.WarmupTurns
		if move.CombatProfile.BackfireHPPercent > 0 {
			act.BackfireDamage = math.Round(playerStats["max_hp"] * move.CombatProfile.BackfireHPPercent)
		} else {
			act.BackfireDamage = math.Round(playerStats["max_hp"] * 0.12)
		}
		act.BackfireStatus = move.CombatProfile.BackfireStatus
		if move.CombatProfile.TargetType != "" && len(act.OperationEffects) == 0 {
			act.TargetType = move.CombatProfile.TargetType
		}
		act.Bypass = move.CombatProfile.Bypass
		act.Damage *= attackFactor
		act.Defense *= defenseFactor
		allActions = append(allActions, act)
	}

	// Basic attack fallback
	allActions = append(allActions, simulator.SimAction{
		ActionType: "BASIC_ATTACK",
		Name:       "Đánh thường",
		Damage:     playerStats["attack"],
		DamageMult: 1.0,
		ManaCost:   0,
	})

	// Apply per-battle loadout tactics when provided, otherwise fall back to saved combat settings.
	settings := player.CombatSettings
	savedKmTactics := settings.KillerMovePriorities
	if len(savedKmTactics) == 0 {
		savedKmTactics = settings.KmPriorities
	}

	guTactics := resolveGuCombatTactics(reqLoadout, selectedGuInstances, settings.GuPriorities)
	kmTactics := resolveKillerMoveCombatTactics(reqLoadout, savedKmTactics)

	for i := range allActions {
		act := &allActions[i]
		switch act.ActionType {
		case "GU_SKILL":
			if t, ok := findMatchingTactic(guTactics, act.SourceID, act.InstanceID); ok {
				act.Priority = t.Priority
				act.UseCondition = t.UseCondition
				act.ConditionValue = t.ConditionValue
			}
		case "KILLER_MOVE":
			if t, ok := findMatchingTactic(kmTactics, act.KillerMoveID, act.SourceID); ok {
				act.Priority = t.Priority
				act.UseCondition = t.UseCondition
				act.ConditionValue = t.ConditionValue
			}
		}
		if act.ActionType == "BASIC_ATTACK" {
			act.Priority = 999
		}
	}

	// Virtual Shield from loadout
	virtualShield := 0
	scanShield := func(spec models.GuDictionaryItem) {
		if spec.Effects.Active != nil && spec.Effects.Active.ShieldFlat > 0 {
			virtualShield += int(spec.Effects.Active.ShieldFlat)
		} else {
			for _, block := range spec.Effects.Blocks {
				if block.Trigger == gameplayeffects.TriggerOnAction {
					for _, op := range block.Operations {
						if op.Op == gameplayeffects.OpShield && (strings.EqualFold(op.SubType, "FLAT") || op.SubType == "") {
							virtualShield += int(op.Value)
						}
					}
				}
			}
		}
	}
	for _, inst := range selectedGuInstances {
		if spec, ok := resolveGuSpec(inst); ok {
			scanShield(spec)
		}
	}

	playerDaoMarks := make(simulator.DaoMarks)
	for k, v := range player.DaoMarks {
		playerDaoMarks[k] = v
	}

	charFX := gamefx.Get(player)

	// Aggregate Gu passive path counters (anti_heaven/earth/dream) into
	// PathResistance, keyed by normalized path ("heaven", "earth", "dream").
	// Copy the map: charFX may be shared/cached per player.
	pathResistance := make(map[string]float64, len(charFX.PathResistanceBonus)+3)
	for k, v := range charFX.PathResistanceBonus {
		pathResistance[k] = v
	}
	raceDamageBonus, raceResistance := equippedGuRaceModifiers(player.GuInventory)
	for race, value := range charFX.RaceDamageBonus {
		raceDamageBonus[race] += value
	}
	for race, value := range charFX.RaceResistanceBonus {
		raceResistance[race] += value
	}
	immuneDream := false
	for _, inst := range allEquippedActiveGus {
		spec, ok := resolveGuSpec(inst)
		if !ok {
			continue
		}
		// Block v2 only: per-path resistance + dream immunity come from
		// compiled STAT_MOD PATH_RESISTANCE / SET_RULE IMMUNE_DREAM_STATUS.
		// Legacy PassiveEffect.Anti* flat fields are never read.
		for path, pct := range models.GuPathResistance(spec) {
			pathResistance[path] += pct
		}
		if models.GuImmuneDream(spec) {
			immuneDream = true
		}
	}

	// Scan inventory for healing items
	healPotency := 0.0
	healCharges := 0
	if autoHealHP && InventorySvc != nil {
		invItems, _ := InventorySvc.ListByPlayer(player.ID.String())
		for _, inv := range invItems {
			if inv.Quantity <= 0 {
				continue
			}
			item, ok := models.ItemRegistry[inv.ItemID]
			if !ok || item.Type != "Consumable" {
				continue
			}
			if healVal, ok := item.Effects["restore_hp"]; ok && healVal > 0 {
				if healPotency == 0 {
					healPotency = healVal
				}
				healCharges += int(inv.Quantity)
			}
		}
	}

	baseHP := player.BaseHP + playerStats["hp"]
	simMaxHP := baseHP
	if simMaxHP <= 0 {
		simMaxHP = 100
	}
	simHP := simMaxHP
	if !isVirtual {
		simHP = player.HP
	}
	if simHP > simMaxHP {
		simHP = simMaxHP
	}
	if simHP <= 0 {
		simHP = simMaxHP
	}

	simMana := player.MaxMana
	if !isVirtual {
		simMana = player.CurrentMana
	}

	simStones := player.PrimevalStones
	simImmortalStones := player.ImmortalStones
	if isVirtual {
		simStones = 999999
		simImmortalStones = 999999
	}

	if player.PathMasteries == nil {
		player.PathMasteries = make(models.PathMasteriesMap)
	}

	satKhiLevel := 0
	for _, st := range player.Statuses {
		if st.ID == "sat_khi" && st.Value > 0 {
			satKhiLevel = int(st.Value)
			break
		}
	}

	simCombatant := &simulator.CombatantAuto{
		ID:                      player.ID.String(),
		Name:                    player.Username,
		Kind:                    "Player",
		Race:                    player.Race,
		Rank:                    player.Rank,
		SubRank:                 player.SubRank,
		GridX:                   3,
		GridY:                   3,
		MaxHP:                   simMaxHP,
		CustomState:             map[string]int{"sat_khi_level": satKhiLevel},
		HP:                      simHP,
		MaxMana:                 player.MaxMana,
		Mana:                    simMana,
		BaseDmg:                 playerStats["attack"],
		BaseDef:                 playerStats["defense"],
		Speed:                   playerStats["speed"],
		Lifespan:                player.Lifespan,
		VirtualShield:           float64(virtualShield),
		DaoMarks:                simulator.DaoMarks(player.DaoMarks),
		PathMasteries:           player.PathMasteries,
		PathMasteryGainLimit:    gamefx.PathMasteryBattleGainLimit(player.Rank),
		DaoBonus:                charFX.DaoNganBonus,
		PathDamageBonus:         charFX.PathDamageBonus,
		PathResistance:          pathResistance,
		RaceDamageBonus:         raceDamageBonus,
		RaceResistance:          raceResistance,
		HealingReceived:         charFX.HealingReceivedBonus,
		MentalResistance:        charFX.MentalResistanceBonus,
		Tenacity:                charFX.Tenacity,
		CCResist:                charFX.CCResist,
		ImmuneDreamStatus:       immuneDream,
		SoulDefenseBonus:        charFX.SoulDefenseBonus,
		LuckBonus:               charFX.LuckBonus,
		HasNonConflictingDao:    charFX.NonConflictingDaoMarks,
		DaoConflictReductionPct: charFX.DaoConflictReductionPct,
		DaoProfile: gamefx.BuildDaoCombatProfileWithReduction(
			player.DaoMarks,
			player.PathMasteries,
			charFX.NonConflictingDaoMarks,
			charFX.DaoConflictReductionPct,
			charFX.DaoNganBonus,
		),
		Actions:            allActions,
		CategoryPriorities: player.CombatSettings.CategoryPriorities,

		AutoHealHP:        autoHealHP,
		HealThreshold:     healThreshold,
		AutoRestoreMana:   isVirtual || autoRestoreMana,
		ManaThreshold:     manaThreshold,
		HealCharges:       healCharges,
		HealPotency:       healPotency,
		PrimevalStones:    simStones,
		ImmortalStones:    simImmortalStones,
		RefineManaTier:    gamefx.RefineManaTier(player.Rank, player.GuInventory),
		CritRateBonus:     computeGlobalCritRate(selectedGuIDs, loadoutSpec),
		IgnoreDefenseFlat: func() float64 { f, _ := computeGlobalIgnoreDefense(selectedGuIDs, loadoutSpec); return f }(),
		IgnoreDefensePct:  func() float64 { _, p := computeGlobalIgnoreDefense(selectedGuIDs, loadoutSpec); return p }(),
		GuHunger: func() map[string]int {
			gh := make(map[string]int)
			for _, inst := range player.GuInventory {
				if inst.Status != "DEAD" {
					gh[inst.InstanceID] = inst.Hunger
				}
			}
			return gh
		}(),
		GuUsedCounts:                  make(map[string]int),
		KillerMoveUsedCounts:          make(map[string]int),
		Mechanics:                     combatantMechanics,
		PassiveDamageModifiers:        passiveDamageModifiers,
		DamageMitigations:             damageMitigations,
		PassiveOperationEffects:       passiveOperationEffects,
		TurnStartCounterAdds:          turnStartCounterAdds,
		BeforeHitCounterAdds:          beforeHitCounterAdds,
		BeforeHitCounterStatModifiers: beforeHitCounterStatModifiers,
		BeforeHitCounterNotifications: beforeHitCounterNotifications,
		BeforeHitRecoveries:           beforeHitRecoveries,
		BattleStartEndCommands:        battleStartEndCommands,
		GuHouse:                       guHouseState,
	}
	simCombatant.StatProvenance = buildStatProvenance(player, playerStats, charFX.HealingReceivedBonus)

	if isInitiator && reqLoadout != nil {
		simCombatant.Loadout = reqLoadout
	} else {
		simCombatant.Loadout = &simulator.CombatLoadout{
			GuIds:           selectedGuIDs,
			AutoHealHP:      autoHealHP,
			HealThreshold:   healThreshold,
			AutoRestoreMana: autoRestoreMana,
			ManaThreshold:   manaThreshold,
		}
	}

	return simCombatant, nil
}

func convertLoadoutTactics(items []simulator.LoadoutTactic) []models.GuTactic {
	if len(items) == 0 {
		return nil
	}
	raw := make([]models.GuTactic, 0, len(items))
	for _, item := range items {
		raw = append(raw, models.GuTactic{
			GuID:           item.GuID,
			Priority:       item.Priority,
			UseCondition:   item.UseCondition,
			ConditionValue: item.ConditionValue,
		})
	}
	return models.NormalizeGuTactics(raw)
}

func findMatchingTactic(tactics []models.GuTactic, keys ...string) (models.GuTactic, bool) {
	for _, t := range tactics {
		for _, k := range keys {
			if k != "" && t.GuID == k {
				return t, true
			}
		}
	}
	return models.GuTactic{}, false
}

func deriveTacticsFromIDs(ids []string, saved []models.GuTactic) []models.GuTactic {
	raw := make([]models.GuTactic, 0, len(ids))
	for idx, id := range ids {
		tactic := models.GuTactic{
			GuID:     id,
			Priority: idx + 1,
		}
		if prev, ok := findMatchingTactic(saved, id); ok {
			tactic.UseCondition = prev.UseCondition
			tactic.ConditionValue = prev.ConditionValue
		}
		raw = append(raw, tactic)
	}
	return models.NormalizeGuTactics(raw)
}

func resolveGuCombatTactics(reqLoadout *simulator.CombatLoadout, selectedGuInstances []models.GuInstance, saved []models.GuTactic) []models.GuTactic {
	if reqLoadout != nil && len(reqLoadout.GuPriorities) > 0 {
		return convertLoadoutTactics(reqLoadout.GuPriorities)
	}
	if reqLoadout != nil && len(reqLoadout.GuIds) > 0 {
		raw := make([]models.GuTactic, 0, len(selectedGuInstances))
		for idx, inst := range selectedGuInstances {
			tactic := models.GuTactic{
				GuID:     inst.GuID,
				Priority: idx + 1,
			}
			if prev, ok := findMatchingTactic(saved, inst.GuID, inst.InstanceID); ok {
				tactic.UseCondition = prev.UseCondition
				tactic.ConditionValue = prev.ConditionValue
			}
			raw = append(raw, tactic)
		}
		return models.NormalizeGuTactics(raw)
	}
	return models.NormalizeGuTactics(saved)
}

func resolveKillerMoveCombatTactics(reqLoadout *simulator.CombatLoadout, saved []models.GuTactic) []models.GuTactic {
	if reqLoadout != nil && len(reqLoadout.KmPriorities) > 0 {
		return convertLoadoutTactics(reqLoadout.KmPriorities)
	}
	if reqLoadout != nil && len(reqLoadout.KillerMoveIds) > 0 {
		return deriveTacticsFromIDs(reqLoadout.KillerMoveIds, saved)
	}
	return models.NormalizeGuTactics(saved)
}
