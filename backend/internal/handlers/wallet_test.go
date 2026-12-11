package handlers

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"errors"
	"io"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
)

// walletResponse is one fake result for a wallet query. The wallet module only
// ever asks for a single balance, so a response is either one row or no rows.
type walletResponse struct {
	balance float64
	noRows  bool
}

type walletTestSink struct {
	mu       sync.Mutex
	queries  []string
	argSets  [][]driver.NamedValue
	response []walletResponse
}

func (s *walletTestSink) next(query string, args []driver.NamedValue) (walletResponse, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.queries = append(s.queries, query)
	s.argSets = append(s.argSets, append([]driver.NamedValue(nil), args...))
	if len(s.response) == 0 {
		return walletResponse{}, false
	}
	resp := s.response[0]
	s.response = s.response[1:]
	return resp, true
}

func (s *walletTestSink) lastQuery() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.queries) == 0 {
		return ""
	}
	return s.queries[len(s.queries)-1]
}

type walletDriver struct{}
type walletConn struct{ sink *walletTestSink }
type walletTx struct{}
type walletRows struct {
	balance float64
	read    bool
}

var walletSinkRef *walletTestSink

func (walletDriver) Open(string) (driver.Conn, error) { return &walletConn{sink: walletSinkRef}, nil }

func (*walletConn) Prepare(string) (driver.Stmt, error) { return nil, errors.New("not implemented") }
func (*walletConn) Close() error                        { return nil }
func (*walletConn) Begin() (driver.Tx, error)           { return walletTx{}, nil }
func (c *walletConn) QueryContext(_ context.Context, query string, args []driver.NamedValue) (driver.Rows, error) {
	resp, ok := c.sink.next(query, args)
	if !ok || resp.noRows {
		// An empty row set makes database/sql translate the exhausted cursor
		// into sql.ErrNoRows, which is what a guarded debit surfaces.
		return &walletRows{read: true}, nil
	}
	return &walletRows{balance: resp.balance}, nil
}
func (walletTx) Commit() error        { return nil }
func (walletTx) Rollback() error      { return nil }
func (*walletRows) Columns() []string { return []string{"balance"} }
func (*walletRows) Close() error      { return nil }
func (r *walletRows) Next(values []driver.Value) error {
	if r.read {
		return io.EOF
	}
	r.read = true
	values[0] = r.balance
	return nil
}

var registerWalletDriver sync.Once

func walletDBFor(t *testing.T, responses ...walletResponse) (*sql.DB, *walletTestSink) {
	t.Helper()
	registerWalletDriver.Do(func() {
		sql.Register("wallet-test", walletDriver{})
	})
	sink := &walletTestSink{response: responses}
	walletSinkRef = sink
	database, err := sql.Open("wallet-test", "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	return database, sink
}

func TestStoneColumnMapsBothCurrencies(t *testing.T) {
	if col, err := stoneColumn(StonesPrimeval); err != nil || col != "primeval_stones" {
		t.Fatalf("primeval -> (%q, %v)", col, err)
	}
	if col, err := stoneColumn(StonesImmortal); err != nil || col != "immortal_stones" {
		t.Fatalf("immortal -> (%q, %v)", col, err)
	}
	if _, err := stoneColumn(StoneCurrency("gold")); !errors.Is(err, ErrInvalidStoneCurrency) {
		t.Fatalf("gold -> %v, want ErrInvalidStoneCurrency", err)
	}
}

func TestDebitStonesRejectsNegativeAmount(t *testing.T) {
	database, sink := walletDBFor(t)
	if _, err := DebitStones(context.Background(), database, uuid.New(), StonesPrimeval, -1, true); !errors.Is(err, ErrNegativeStoneAmount) {
		t.Fatalf("error = %v, want ErrNegativeStoneAmount", err)
	}
	if got := sink.lastQuery(); got != "" {
		t.Fatalf("negative debit ran a query: %q", got)
	}
}

func TestDebitStonesGuardsAndBumpsRevisions(t *testing.T) {
	database, sink := walletDBFor(t, walletResponse{balance: 250})
	playerID := uuid.New()
	got, err := DebitStones(context.Background(), database, playerID, StonesPrimeval, 100, true)
	if err != nil {
		t.Fatal(err)
	}
	if got != 250 {
		t.Fatalf("balance = %v, want 250", got)
	}
	query := sink.lastQuery()
	for _, want := range []string{
		"UPDATE players SET primeval_stones = primeval_stones - $1",
		"version = version + 1",
		"state_revision = COALESCE(state_revision, 0) + 1",
		"AND primeval_stones >= $1",
		"RETURNING primeval_stones",
	} {
		if !strings.Contains(query, want) {
			t.Fatalf("query missing %q:\n%s", want, query)
		}
	}
}

func TestDebitStonesCanSkipBalanceCheck(t *testing.T) {
	database, sink := walletDBFor(t, walletResponse{balance: -50})
	if _, err := DebitStones(context.Background(), database, uuid.New(), StonesImmortal, 100, false); err != nil {
		t.Fatal(err)
	}
	query := sink.lastQuery()
	if strings.Contains(query, "AND immortal_stones >= $1") {
		t.Fatalf("unguarded debit still checks the balance:\n%s", query)
	}
	if !strings.Contains(query, "RETURNING immortal_stones") {
		t.Fatalf("unguarded debit does not return the balance:\n%s", query)
	}
}

func TestDebitStonesInsufficientBalanceSurfacesNoRows(t *testing.T) {
	database, _ := walletDBFor(t, walletResponse{noRows: true})
	if _, err := DebitStones(context.Background(), database, uuid.New(), StonesPrimeval, 100, true); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("error = %v, want sql.ErrNoRows", err)
	}
}

func TestCreditStonesBumpsRevisions(t *testing.T) {
	database, sink := walletDBFor(t, walletResponse{balance: 900})
	got, err := CreditStones(context.Background(), database, uuid.New(), StonesImmortal, 400)
	if err != nil {
		t.Fatal(err)
	}
	if got != 900 {
		t.Fatalf("balance = %v, want 900", got)
	}
	query := sink.lastQuery()
	for _, want := range []string{
		"UPDATE players SET immortal_stones = immortal_stones + $1",
		"version = version + 1",
		"state_revision = COALESCE(state_revision, 0) + 1",
		"RETURNING immortal_stones",
	} {
		if !strings.Contains(query, want) {
			t.Fatalf("query missing %q:\n%s", want, query)
		}
	}
}

func TestCreditStonesRejectsNegativeAmount(t *testing.T) {
	database, sink := walletDBFor(t)
	if _, err := CreditStones(context.Background(), database, uuid.New(), StonesImmortal, -5); !errors.Is(err, ErrNegativeStoneAmount) {
		t.Fatalf("error = %v, want ErrNegativeStoneAmount", err)
	}
	if got := sink.lastQuery(); got != "" {
		t.Fatalf("negative credit ran a query: %q", got)
	}
}

func TestZeroAmountReadsBalanceWithoutUpdate(t *testing.T) {
	database, sink := walletDBFor(t, walletResponse{balance: 77})
	got, err := DebitStones(context.Background(), database, uuid.New(), StonesPrimeval, 0, true)
	if err != nil {
		t.Fatal(err)
	}
	if got != 77 {
		t.Fatalf("balance = %v, want 77", got)
	}
	if query := sink.lastQuery(); !strings.HasPrefix(query, "SELECT primeval_stones") {
		t.Fatalf("zero debit should read the balance, got:\n%s", query)
	}
}
