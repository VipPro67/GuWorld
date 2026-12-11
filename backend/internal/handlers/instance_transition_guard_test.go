package handlers

import (
	"context"
	"testing"

	"github.com/google/uuid"
)

func TestBeginInstanceTransitionWithoutCombatGuardIsSafeWithoutOwnership(t *testing.T) {
	finish, abort, err := beginInstanceTransition(context.Background(), uuid.New(), false)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if finish == nil || abort == nil {
		t.Fatal("expected finish and abort callbacks")
	}
	// Realtime control is not owned in this build, so both callbacks are
	// no-ops; calling them in either order must not panic.
	finish()
	finish()
	abort()
}

func TestInstanceTransitionSentinelsAreDistinct(t *testing.T) {
	if ErrInstanceTransitionInCombat == ErrRealtimeHandoffUnavailable {
		t.Fatal("combat rejection and handoff failure must be distinguishable")
	}
}
