package handlers

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lib/pq"
	"github.com/vippro67/GuWorld/backend/internal/cache"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/gamefx"
	"github.com/vippro67/GuWorld/backend/internal/models"
)

func chebyshevDistance(x1, y1, x2, y2 int) int {
	dx, dy := x2-x1, y2-y1
	if dx < 0 {
		dx = -dx
	}
	if dy < 0 {
		dy = -dy
	}
	if dx > dy {
		return dx
	}
	return dy
}

// Movement is one concept with many entrances: walking on the world grid, map
// portals, teleport arrays, Gu-driven teleports, spatial-realm gates and party
// joins. This file owns the shared chain:
//
//	ownership -> bounds -> alive -> combat-free -> party leader -> region policy
//	-> destination -> regional wall -> caller's persistence -> party drag
//	-> post-commit publication
//
// Persistence deliberately stays with the caller's transaction: each entrance
// writes a different set of columns (instance id, stones, active combat,
// party id). What must not differ is the guard order, the destination write,
// the wall debuff and the realtime publication.

type movementKind int

const (
	movementWalk movementKind = iota
	movementPortal
	movementTeleport
	movementGuTeleport
	movementPartyJoin
)

// movementPolicy is the part that actually differs between entrances. Keeping
// it in one table is what stops a new entrance from quietly skipping a check.
type movementPolicy struct {
	requirePartyLeader bool
	requireRegionEntry bool
	// regionEntryStatus and actionStatus preserve each entrance's historical
	// HTTP status, so routing a handler through the chain does not change what
	// clients already handle.
	regionEntryStatus int
	sourceAction      string
	targetAction      string
	actionStatus      int
}

var movementPolicies = map[movementKind]movementPolicy{
	movementWalk:       {requirePartyLeader: true},
	movementPortal:     {requireRegionEntry: true, regionEntryStatus: http.StatusBadRequest},
	movementTeleport:   {requireRegionEntry: true, regionEntryStatus: http.StatusBadRequest, targetAction: "teleport", actionStatus: http.StatusBadRequest},
	movementGuTeleport: {requireRegionEntry: true, regionEntryStatus: http.StatusForbidden},
	movementPartyJoin:  {},
}

// movementSpec describes one intent. Region fields are optional: an empty
// targetRegion means "stay in the current region" and hasTarget=false means
// the caller already knows the destination is server-chosen.
type movementSpec struct {
	kind         movementKind
	x, y         int
	hasTarget    bool
	targetRegion string
	// allowBorderWalk permits small negative or boundary coordinates (within 10 cells)
	// when walking on the world map to trigger seamless edge transitions.
	allowBorderWalk bool
}

// movementError is the only failure shape the chain returns for guard
// violations, so every entrance can answer with the same JSON.
type movementError struct {
	status  int
	code    string
	message string
}

func (e *movementError) Error() string { return e.message }

func movementDenied(status int, message string) *movementError {
	return &movementError{status: status, message: message}
}

// validateMovementTarget is the database-free coordinate check. Callers use it
// before opening a transaction so malformed input never reaches the DB; the
// full chain also runs it, so there is still one rule.
func validateMovementTarget(spec movementSpec) *movementError {
	if spec.hasTarget {
		if spec.allowBorderWalk {
			if spec.x < -10 || spec.x > WorldWidth+10 || spec.y < -10 || spec.y > WorldHeight+10 {
				return movementDenied(http.StatusBadRequest, "Tọa độ vượt ra ngoài ranh giới bản đồ.")
			}
		} else if !inWorld(spec.x, spec.y) {
			return movementDenied(http.StatusBadRequest, "Tọa độ vượt ra ngoài ranh giới bản đồ.")
		}
	}
	return nil
}

// validateMovementState is the database-free half of the chain. Kept pure so
// the precedence and messages are testable without a transaction.
func validateMovementState(player *models.Player, spec movementSpec) *movementError {
	if player.ActiveCombat != nil {
		return &movementError{status: http.StatusConflict, message: "Không thể di chuyển khi đang chiến đấu."}
	}
	if err := validateMovementTarget(spec); err != nil {
		return err
	}
	if gamefx.IsDeadState(player) {
		return movementDenied(http.StatusForbidden, "Đạo hữu đã rơi vào cõi chết (hết thọ nguyên). Không thể di chuyển!")
	}
	if player.HP <= 0 {
		return movementDenied(http.StatusBadRequest, "Đạo hữu đang trong trạng thái trọng thương, không thể tiếp tục di chuyển!")
	}
	return nil
}

// checkMovement runs the full guard for a player-initiated movement.
func checkMovement(tx *sql.Tx, player *models.Player, spec movementSpec) error {
	if err := validateMovementState(player, spec); err != nil {
		return err
	}
	policy, known := movementPolicies[spec.kind]
	if !known {
		// A new entrance without a policy entry would silently skip every
		// kind-specific check; fail loudly instead.
		return &movementError{status: http.StatusInternalServerError, message: "unknown movement kind"}
	}

	regionChanged := spec.targetRegion != "" && spec.targetRegion != player.CurrentRegion
	if regionChanged {
		if err := checkLayerTransitionGuard(context.Background(), tx, player, player.CurrentRegion, spec.targetRegion); err != nil {
			return err
		}
	}
	if policy.requireRegionEntry && regionChanged {
		if err := checkRegionEntry(spec.targetRegion, player.Rank, player.GuInventory); err != nil {
			status := policy.regionEntryStatus
			if status == 0 {
				status = http.StatusForbidden
			}
			return movementDenied(status, err.Error())
		}
	}
	if policy.sourceAction != "" {
		if err := checkRegionAction(player.CurrentRegion, policy.sourceAction); err != nil {
			return movementDenied(actionStatus(policy), err.Error())
		}
	}
	if policy.targetAction != "" && spec.targetRegion != "" {
		if err := checkRegionAction(spec.targetRegion, policy.targetAction); err != nil {
			return movementDenied(actionStatus(policy), err.Error())
		}
	}
	if policy.requirePartyLeader {
		if err := checkPartyLeaderOrSolo(tx, player); err != nil {
			return movementDenied(http.StatusBadRequest, err.Error())
		}
	}
	return nil
}

func actionStatus(policy movementPolicy) int {
	if policy.actionStatus != 0 {
		return policy.actionStatus
	}
	return http.StatusForbidden
}

// movementErrorPayload renders a guard violation without needing a gin context,
// so both HTTP adapters and the WebSocket command path share one response.
func movementErrorPayload(err error) (int, gin.H, bool) {
	me, ok := err.(*movementError)
	if !ok {
		return 0, nil, false
	}
	payload := gin.H{"error": me.message}
	if me.code != "" {
		payload["code"] = me.code
	}
	return me.status, payload, true
}

// respondMovementError writes the shared guard response. It reports whether the
// error was a movement violation.
func respondMovementError(c *gin.Context, err error) bool {
	status, payload, ok := movementErrorPayload(err)
	if !ok {
		return false
	}
	c.JSON(status, payload)
	return true
}

// applyDestination moves the in-memory player and applies the regional wall
// debuff when the region changes. Persistence stays with the caller.
func applyDestination(ctx context.Context, tx *sql.Tx, player *models.Player, region string, x, y int) string {
	oldRegion := player.CurrentRegion
	if region != "" {
		player.CurrentRegion = region
		player.WorldZoneID = region
	}
	player.X = x
	player.Y = y
	if player.CurrentRegion != oldRegion {
		fromMap := worldMapIDForRegion(oldRegion)
		toMap := worldMapIDForRegion(player.CurrentRegion)
		if fromMap != toMap {
			layerMsg, _ := applyLayerTransitionEffects(ctx, tx, player, fromMap, toMap)
			return layerMsg
		}
		return applyRegionalWallDebuff(ctx, player, largeZoneForRegion(oldRegion), largeZoneForRegion(player.CurrentRegion), tx)
	}
	return ""
}

// placePlayerAt sets a server-driven destination (respawn, realm return,
// onboarding). It never applies a wall debuff.
func placePlayerAt(player *models.Player, region string, x, y int) {
	if region != "" {
		player.CurrentRegion = region
		player.WorldZoneID = region
	}
	player.X = x
	player.Y = y
}

// SpatialTransitionResult carries the debuff message, synced members, and the
// post-commit callback that publishes position deltas and realtime events.
type SpatialTransitionResult struct {
	DebuffMessage     string
	SyncedMembers     []SyncedPartyMember
	PublishPostCommit func()
}

// ExecuteSpatialTransition is the deep authoritative execution interface for all
// player-initiated spatial relocations (portals, teleport arrays, etc.).
// It executes the full chain within the caller's transaction:
//  1. Validates guards via checkMovement.
//  2. Updates in-memory player coordinates & applies the regional wall debuff if crossing regions.
//  3. Authoritatively updates the players row (coordinates, region, stones, statuses, world_zone_id,
//     world_location_revision, version).
//  4. Upserts player_world_state_v2 to keep the MMO realtime projection synchronized.
//  5. Synchronizes party members if in a party.
//  6. Returns a SpatialTransitionResult containing the post-commit publisher.
func ExecuteSpatialTransition(ctx context.Context, tx *sql.Tx, player *models.Player, spec movementSpec, publishMode partyMovementPublish) (*SpatialTransitionResult, error) {
	if errMove := checkMovement(tx, player, spec); errMove != nil {
		return nil, errMove
	}
	if _, err := tx.ExecContext(ctx, `UPDATE player_travel_journeys SET status='cancelled',revision=revision+1,next_step_at=NULL,last_event='Hành trình dừng do chuyển vị trí',reason_code='external_movement',updated_at=NOW() WHERE player_id=$1 AND status IN ('running','paused_manual_combat','paused_condition')`, player.ID); err != nil {
		return nil, fmt.Errorf("cancel active travel journey: %w", err)
	}

	debuffMsg := applyDestination(ctx, tx, player, spec.targetRegion, spec.x, spec.y)
	player.WorldZoneID = player.CurrentRegion

	if _, err := tx.ExecContext(ctx, `
		UPDATE players
		SET current_region = $1, x = $2::integer, y = $3::integer, primeval_stones = $4, immortal_stones = $5, statuses = $6,
		    hp = $7, current_mana = $8,
		    world_zone_id = $1, world_instance_id = '', map_instance_id = NULL,
		    world_safe_x = $2::double precision, world_safe_y = $3::double precision,
		    world_location_revision = world_location_revision + 1, version = version + 1,
		    state_revision = COALESCE(state_revision, 0) + 1
		WHERE id = $9
	`, player.CurrentRegion, player.X, player.Y, player.PrimevalStones, player.ImmortalStones, player.Statuses,
		player.HP, player.CurrentMana, player.ID); err != nil {
		return nil, fmt.Errorf("update player location on transition: %w", err)
	}
	player.Version++
	player.StateRevision++

	syncedMembers := SyncPartyMembersLocation(tx, player)

	capturedPlayer := *player
	capturedMembers := append([]SyncedPartyMember(nil), syncedMembers...)

	return &SpatialTransitionResult{
		DebuffMessage: debuffMsg,
		SyncedMembers: syncedMembers,
		PublishPostCommit: func() {
			broadcastPlayerWorldPos(&capturedPlayer)
			PublishPlayerPositionDelta(capturedPlayer.ID, capturedPlayer.X, capturedPlayer.Y)
			PublishPlayerRealtimeEvent(capturedPlayer.ID, PlayerEventUpdated)
			publishPartyMovement(capturedMembers, publishMode)
		},
	}, nil
}

// InstanceTransitionSpec describes a single-player transition into or out of
// an aperture instance.
type InstanceTransitionSpec struct {
	Region             string
	MapInstanceID      *uuid.UUID
	WorldInstanceID    string
	X                  int
	Y                  int
	CancelJourneyEvent string
}

// ExecuteInstanceTransition atomically moves a player into or out of an
// aperture instance, cancels any active travel journey, increments location and
// state revisions, and returns a post-commit spatial sync callback.
func ExecuteInstanceTransition(ctx context.Context, tx *sql.Tx, playerID uuid.UUID, spec InstanceTransitionSpec) (func(), error) {
	var mapInstanceArg any
	var syncInstanceID uuid.UUID
	if spec.MapInstanceID != nil && *spec.MapInstanceID != uuid.Nil {
		mapInstanceArg = *spec.MapInstanceID
		syncInstanceID = *spec.MapInstanceID
	}

	if _, err := tx.ExecContext(ctx, `
		UPDATE players
		SET current_region = $1, map_instance_id = $2, x = $3::int, y = $4::int,
		    world_zone_id = $1, world_instance_id = $5,
		    world_safe_x = $3::double precision, world_safe_y = $4::double precision,
		    world_location_revision = world_location_revision + 1, version = version + 1,
		    state_revision = COALESCE(state_revision, 0) + 1
		WHERE id = $6
	`, spec.Region, mapInstanceArg, spec.X, spec.Y, spec.WorldInstanceID, playerID); err != nil {
		return nil, fmt.Errorf("update player instance location: %w", err)
	}

	if _, err := tx.ExecContext(ctx, `
		UPDATE player_travel_journeys
		SET status = 'cancelled', revision = revision + 1, next_step_at = NULL,
		    last_event = $2, reason_code = 'instance_transition', updated_at = NOW()
		WHERE player_id = $1 AND status IN ('running', 'paused_manual_combat', 'paused_condition')
	`, playerID, spec.CancelJourneyEvent); err != nil {
		return nil, fmt.Errorf("cancel travel journey on instance transition: %w", err)
	}

	return func() {
		syncSpatialPlayer(playerID, spec.Region, spec.X, spec.Y, syncInstanceID)
		PublishPlayerPositionDelta(playerID, spec.X, spec.Y)
	}, nil
}

// EjectApertureOccupants atomically relocates all players occupying or
// registered in an aperture instance back to the outer world, cancels their
// active travel journeys, and returns their IDs plus a post-commit callback.
func EjectApertureOccupants(ctx context.Context, tx *sql.Tx, apertureID uuid.UUID, returnRegion string, returnX, returnY int, includeRoster bool, cancelEvent, notifyMessage string) ([]uuid.UUID, func(), error) {
	query := `SELECT id FROM players WHERE map_instance_id = $1`
	if includeRoster {
		query = `
			SELECT p.id FROM players p
			WHERE p.map_instance_id = $1 OR EXISTS (
				SELECT 1 FROM aperture_guest_roster g WHERE g.aperture_id = $1 AND g.player_id = p.id
			)
		`
	}
	rows, err := tx.QueryContext(ctx, query, apertureID)
	if err != nil {
		return nil, nil, fmt.Errorf("loading aperture occupants: %w", err)
	}
	var occupantIDs []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, nil, fmt.Errorf("scanning aperture occupant: %w", err)
		}
		occupantIDs = append(occupantIDs, id)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, nil, fmt.Errorf("iterating aperture occupants: %w", err)
	}
	rows.Close()

	updateSQL := `
		UPDATE players
		SET current_region = $2, map_instance_id = NULL, x = $3::int, y = $4::int,
		    world_zone_id = $2, world_instance_id = '',
		    world_safe_x = $3::double precision, world_safe_y = $4::double precision,
		    world_location_revision = world_location_revision + 1,
		    version = version + 1, state_revision = COALESCE(state_revision, 0) + 1
		WHERE map_instance_id = $1
	`
	if includeRoster {
		updateSQL = `
			UPDATE players p
			SET current_region = $2, map_instance_id = NULL, x = $3::int, y = $4::int,
			    world_zone_id = $2, world_instance_id = '',
			    world_safe_x = $3::double precision, world_safe_y = $4::double precision,
			    world_location_revision = world_location_revision + 1,
			    version = version + 1, state_revision = COALESCE(state_revision, 0) + 1
			WHERE p.map_instance_id = $1 OR EXISTS (
				SELECT 1 FROM aperture_guest_roster g WHERE g.aperture_id = $1 AND g.player_id = p.id
			)
		`
	}
	if _, err := tx.ExecContext(ctx, updateSQL, apertureID, returnRegion, returnX, returnY); err != nil {
		return nil, nil, fmt.Errorf("ejecting aperture occupants: %w", err)
	}

	if len(occupantIDs) > 0 && cancelEvent != "" {
		idStrings := make([]string, len(occupantIDs))
		for i, id := range occupantIDs {
			idStrings[i] = id.String()
		}
		if _, err := tx.ExecContext(ctx, `
			UPDATE player_travel_journeys
			SET status = 'cancelled', revision = revision + 1, next_step_at = NULL,
			    last_event = $2, reason_code = 'instance_transition', updated_at = NOW()
			WHERE player_id::text = ANY($1) AND status IN ('running', 'paused_manual_combat', 'paused_condition')
		`, pq.Array(idStrings), cancelEvent); err != nil {
			return nil, nil, fmt.Errorf("cancelling occupant travel journeys: %w", err)
		}
	}

	capturedIDs := append([]uuid.UUID(nil), occupantIDs...)
	postCommit := func() {
		for _, id := range capturedIDs {
			if notifyMessage != "" {
				_ = cache.PublishEventQuick("player:"+id.String(), PlayerRealtimeEvent{
					Type: PlayerEventUpdated, Message: notifyMessage,
					Revision: nextPlayerEventRevision(), ChangedDomains: []PlayerEventDomain{PlayerDomain},
				})
			}
			syncSpatialPlayer(id, returnRegion, returnX, returnY, uuid.Nil)
			PublishPlayerPositionDelta(id, returnX, returnY)
		}
	}
	return occupantIDs, postCommit, nil
}

// RelocatePlayerRespawn handles the authoritative spatial relocation and world state
// synchronization within a database transaction when a player respawns.
func RelocatePlayerRespawn(ctx context.Context, tx *sql.Tx, playerID uuid.UUID, region string, x, y int) error {
	if !inWorld(x, y) {
		return fmt.Errorf("tọa độ hồi sinh vượt ra ngoài ranh giới bản đồ")
	}
	if _, err := tx.ExecContext(ctx, `UPDATE player_travel_journeys SET status='failed',revision=revision+1,next_step_at=NULL,last_event='Hành trình kết thúc vì nhân vật tử trận và hồi sinh',reason_code='player_dead',updated_at=NOW() WHERE player_id=$1 AND status IN ('running','paused_manual_combat','paused_condition')`, playerID); err != nil {
		return fmt.Errorf("finish travel journey on respawn: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE players SET hp=1,current_region=$1,world_zone_id=$1,world_instance_id='',map_instance_id=NULL,
			x=$2::integer,y=$3::integer,world_safe_x=$2::double precision,world_safe_y=$3::double precision,
			world_location_revision=world_location_revision+1,version=version+1,state_revision=COALESCE(state_revision,0)+1
		WHERE id=$4
	`, region, x, y, playerID); err != nil {
		return fmt.Errorf("update player location on respawn: %w", err)
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO player_world_state_v2 (player_id,hp,shield,map_version,content_version,updated_at)
		VALUES ($1,1,0,'','',NOW()) ON CONFLICT (player_id)
		DO UPDATE SET hp=1,shield=0,updated_at=NOW()
	`, playerID); err != nil {
		return fmt.Errorf("upsert player_world_state_v2 on respawn: %w", err)
	}
	return nil
}

// PublishRespawnWorldPosition synchronizes the in-memory spatial index and broadcasts
// position updates after a respawn transaction commits.
func PublishRespawnWorldPosition(ctx context.Context, playerID uuid.UUID, region string, x, y int) {
	var username, avatarURL string
	if err := db.DB.QueryRowContext(ctx, `SELECT username,COALESCE(avatar_url,'') FROM players WHERE id=$1`, playerID).Scan(&username, &avatarURL); err == nil {
		mapID := "world_map"
		if zone := ZoneByID(region); zone != nil && zone.WorldMapID != "" {
			mapID = zone.WorldMapID
		}
		broadcastWorldPos(WorldPosEvent{
			ID:            playerID.String(),
			Username:      username,
			AvatarURL:     avatarURL,
			X:             x,
			Y:             y,
			Region:        region,
			MapID:         mapID,
			TS:            time.Now().UnixMilli(),
			ScopeResolved: true,
		})
	}
}

type partyMovementPublish int

const (
	publishPartyNone partyMovementPublish = iota
	publishPartyPositionDelta
	publishPartyRealtimeEvent
)

// broadcastPlayerWorldPos is the one construction of a position event.
func broadcastPlayerWorldPos(player *models.Player) {
	broadcastWorldPos(WorldPosEvent{
		ID:            player.ID.String(),
		Username:      player.Username,
		AvatarURL:     player.AvatarURL,
		X:             player.X,
		Y:             player.Y,
		Region:        player.CurrentRegion,
		MapID:         worldMapIDForRegion(player.CurrentRegion),
		InstanceID:    player.MapInstanceID,
		TS:            time.Now().UnixMilli(),
		ScopeResolved: true,
	})
}

// publishPartyMovement broadcasts each dragged member and the domain delta the
// entrance historically used.
func publishPartyMovement(members []SyncedPartyMember, mode partyMovementPublish) {
	if mode == publishPartyNone {
		return
	}
	for _, member := range members {
		broadcastWorldPos(WorldPosEvent{
			ID:            member.ID.String(),
			Username:      member.Username,
			AvatarURL:     member.AvatarURL,
			X:             member.X,
			Y:             member.Y,
			Region:        member.Region,
			MapID:         member.MapID,
			InstanceID:    member.InstanceID,
			TS:            time.Now().UnixMilli(),
			ScopeResolved: true,
		})
		if mode == publishPartyPositionDelta {
			PublishPlayerPositionDelta(member.ID, member.X, member.Y)
		} else {
			PublishPlayerRealtimeEvent(member.ID, PlayerEventUpdated)
		}
	}
}
