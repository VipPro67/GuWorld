package handlers

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/vippro67/GuWorld/backend/internal/db"
	"github.com/vippro67/GuWorld/backend/internal/middleware"
)

// Every player-initiated instance transition (aperture portal, anchor, spatial
// realm) runs the same prelude: reject an active realtime combat session, pause
// realtime control, then open a transaction. Keeping that sequence in one place
// means a change to the guard or handoff contract lands once instead of in five
// handlers.
var (
	ErrInstanceTransitionInCombat  = errors.New("player is in a realtime combat session")
	ErrRealtimeHandoffUnavailable  = errors.New("realtime handoff unavailable")
	errInstanceTransitionGuardRead = errors.New("reading combat session state")
)

// beginInstanceTransition checks the optional combat guard and begins the
// realtime handoff for playerID.
//
// On success callers must defer abort() immediately, then call finish() after
// the transaction commits. abort is a no-op after finish and when realtime
// control was not owned by the bridge.
func beginInstanceTransition(ctx context.Context, playerID uuid.UUID, requireNoCombat bool) (finish func(), abort func(), err error) {
	if requireNoCombat {
		var inCombatSession bool
		if err := db.DB.QueryRowContext(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM players
				WHERE id = $1 AND active_combat IS NOT NULL
			)
		`, playerID).Scan(&inCombatSession); err != nil {
			return nil, nil, fmt.Errorf("%w: %v", errInstanceTransitionGuardRead, err)
		}
		if inCombatSession {
			return nil, nil, ErrInstanceTransitionInCombat
		}
	}

	handedOff, err := middleware.BeginRealtimeHandoff(playerID)
	if err != nil {
		return nil, nil, fmt.Errorf("%w: %v", ErrRealtimeHandoffUnavailable, err)
	}

	finished := false
	finish = func() {
		if handedOff && !finished {
			finished = true
			middleware.FinishRealtimeHandoff(playerID)
		}
	}
	abort = func() {
		if handedOff && !finished {
			finished = true
			middleware.AbortRealtimeHandoff(playerID)
		}
	}
	return finish, abort, nil
}
