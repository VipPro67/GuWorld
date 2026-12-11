package handlers

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/google/uuid"
)

// StoneCurrency identifies one of the two persisted stone balances on players.
// The value is also the wire name used by bounty orders.
type StoneCurrency string

const (
	StonesPrimeval StoneCurrency = "primeval"
	StonesImmortal StoneCurrency = "immortal"
)

var (
	// ErrInvalidStoneCurrency is returned when a caller names a currency the
	// wallet does not own.
	ErrInvalidStoneCurrency = errors.New("invalid stone currency")
	// ErrNegativeStoneAmount is returned for negative debits/credits so a typo
	// cannot silently invert a transfer.
	ErrNegativeStoneAmount = errors.New("stone amount must not be negative")
)

// stoneRowExecutor is satisfied by both *sql.Tx and *sql.DB. Currency moves are
// a single UPDATE ... RETURNING, so the wallet does not open transactions and
// callers keep ownership of atomicity.
type stoneRowExecutor interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func stoneColumn(currency StoneCurrency) (string, error) {
	switch currency {
	case StonesPrimeval:
		return "primeval_stones", nil
	case StonesImmortal:
		return "immortal_stones", nil
	default:
		return "", fmt.Errorf("%w: %q", ErrInvalidStoneCurrency, currency)
	}
}

// DebitStones subtracts amount from one stone balance and bumps both version
// and state_revision. With checkBalance set, an insufficient balance updates no
// row and surfaces sql.ErrNoRows, matching the historical debit helper.
func DebitStones(ctx context.Context, q stoneRowExecutor, playerID uuid.UUID, currency StoneCurrency, amount float64, checkBalance bool) (float64, error) {
	if amount < 0 {
		return 0, ErrNegativeStoneAmount
	}
	col, err := stoneColumn(currency)
	if err != nil {
		return 0, err
	}
	if amount == 0 {
		return stoneBalance(ctx, q, playerID, col)
	}
	query := fmt.Sprintf(`UPDATE players SET %s = %s - $1, version = version + 1, state_revision = COALESCE(state_revision, 0) + 1 WHERE id = $2`, col, col)
	if checkBalance {
		query += fmt.Sprintf(` AND %s >= $1`, col)
	}
	query += fmt.Sprintf(` RETURNING %s`, col)
	var balance float64
	if err := q.QueryRowContext(ctx, query, amount, playerID).Scan(&balance); err != nil {
		return 0, err
	}
	return balance, nil
}

// CreditStones adds amount to one stone balance and bumps both version and
// state_revision.
func CreditStones(ctx context.Context, q stoneRowExecutor, playerID uuid.UUID, currency StoneCurrency, amount float64) (float64, error) {
	if amount < 0 {
		return 0, ErrNegativeStoneAmount
	}
	col, err := stoneColumn(currency)
	if err != nil {
		return 0, err
	}
	if amount == 0 {
		return stoneBalance(ctx, q, playerID, col)
	}
	query := fmt.Sprintf(`UPDATE players SET %s = %s + $1, version = version + 1, state_revision = COALESCE(state_revision, 0) + 1 WHERE id = $2 RETURNING %s`, col, col, col)
	var balance float64
	if err := q.QueryRowContext(ctx, query, amount, playerID).Scan(&balance); err != nil {
		return 0, err
	}
	return balance, nil
}

func stoneBalance(ctx context.Context, q stoneRowExecutor, playerID uuid.UUID, col string) (float64, error) {
	var balance float64
	if err := q.QueryRowContext(ctx, fmt.Sprintf(`SELECT %s FROM players WHERE id = $1`, col), playerID).Scan(&balance); err != nil {
		return 0, err
	}
	return balance, nil
}
