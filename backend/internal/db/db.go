package db

import (
	"context"
	"database/sql"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/lib/pq"
	"golang.org/x/crypto/bcrypt"

	"github.com/vippro67/GuWorld/backend/internal/effectcatalog"
	"github.com/vippro67/GuWorld/backend/internal/gamefx"
	"github.com/vippro67/GuWorld/backend/internal/gameplay/composition"
	gameplayeffects "github.com/vippro67/GuWorld/backend/internal/gameplay/effects"
	"github.com/vippro67/GuWorld/backend/internal/models"
	"github.com/vippro67/GuWorld/backend/pkg/logger"
	"github.com/vippro67/GuWorld/backend/pkg/pricing"
)

var DB *sql.DB

// InitSchema uses package-level executor routing for the legacy schema
// functions. Keep concurrent callers in this process from replacing it while
// PostgreSQL's advisory lock serializes callers in other processes.
var initSchemaMu sync.Mutex

type csvImportExecutor interface {
	Exec(query string, args ...interface{}) (sql.Result, error)
	Query(query string, args ...interface{}) (*sql.Rows, error)
	QueryRow(query string, args ...interface{}) *sql.Row
}

// CSV imports can be pointed at a transaction while retaining the existing
// parsers. The mutex also prevents one admin import from changing the source
// file/executor used by another concurrent import.
var csvImportState struct {
	sync.Mutex
	executor csvImportExecutor
	override map[string]string
}

func activeCSVImportDB() csvImportExecutor {
	if csvImportState.executor != nil {
		return csvImportState.executor
	}
	return DB
}

// baseRankCache memoizes the minimum dictionary rank of each Gu id, used when
// upgrading legacy recipe required_gus values to the ranked format.
var baseRankCache = map[string]int{}

// schemaExec routes InitSchema traffic through a dedicated connection with
// migration-friendly timeouts (see InitSchema). It is nil outside InitSchema,
// in which case schemaDB falls back to the shared pool.
var schemaExec csvImportExecutor

func schemaDB() csvImportExecutor {
	if schemaExec != nil {
		return schemaExec
	}
	return DB
}

// migrationConn adapts a dedicated *sql.Conn to the executor interface so all
// migration statements share one session (and its SET timeouts).
type migrationConn struct {
	conn *sql.Conn
}

func (m migrationConn) Exec(query string, args ...interface{}) (sql.Result, error) {
	return m.conn.ExecContext(context.Background(), query, args...)
}

func (m migrationConn) Query(query string, args ...interface{}) (*sql.Rows, error) {
	return m.conn.QueryContext(context.Background(), query, args...)
}

func (m migrationConn) QueryRow(query string, args ...interface{}) *sql.Row {
	return m.conn.QueryRowContext(context.Background(), query, args...)
}

// retryingMigrationConn applies the startup retry policy to every required
// statement, including seeds and backfills that do not use execSchema.
type retryingMigrationConn struct{ migrationConn }

func (m retryingMigrationConn) Exec(query string, args ...interface{}) (sql.Result, error) {
	attempts := migrationPositiveInt("DB_MIGRATION_RETRY_ATTEMPTS", 6, 20)
	delay := time.Duration(migrationPositiveInt("DB_MIGRATION_RETRY_DELAY_MS", 1000, 60000)) * time.Millisecond
	return execWithRetry(m.migrationConn, query, args, attempts, delay, time.Sleep)
}

// migrationTimeoutMs reads an env override in milliseconds, falling back to
// def when unset or unparseable (a bad value must not break boot).
func migrationTimeoutMs(key, def string) string {
	raw := strings.TrimSpace(getEnv(key, def))
	if raw == "" {
		return def
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 0 {
		return def
	}
	return raw
}

func migrationPositiveInt(key string, def, maximum int) int {
	raw := strings.TrimSpace(getEnv(key, strconv.Itoa(def)))
	value, err := strconv.Atoi(raw)
	if err != nil || value <= 0 || value > maximum {
		return def
	}
	return value
}

// Connect establishes a connection to the PostgreSQL database
func Connect() error {
	host := getEnv("DB_HOST", "localhost")
	port := getEnv("DB_PORT", "5432")
	user := getEnv("DB_USER", "gu_admin")
	password := getEnv("DB_PASSWORD", "gu_pass_123")
	dbname := getEnv("DB_NAME", "gu_db")
	sslmode := getEnv("DB_SSLMODE", "disable")

	// Fail fast when the database is unreachable. Without a dial timeout, lib/pq
	// blocks for the OS TCP timeout (~2 min) on a failed connect, so a short
	// network blip to RDS balloons into an exhausted pool and multi-minute hangs.
	connectTimeout := getEnv("DB_CONNECT_TIMEOUT_SECONDS", "5")

	connStr := fmt.Sprintf("host=%s port=%s user=%s password=%s dbname=%s sslmode=%s connect_timeout=%s",
		host, port, user, password, dbname, sslmode, connectTimeout)

	// Abort queries stuck on locks/deadlocks or left idle in transactions instead of hanging forever.
	// Defaults: statement 15s, lock wait 10s, idle in transaction 15s. Override via env (ms).
	statementTimeout := getEnv("DB_STATEMENT_TIMEOUT_MS", "15000")
	lockTimeout := getEnv("DB_LOCK_TIMEOUT_MS", "10000")
	idleInTxTimeout := getEnv("DB_IDLE_IN_TX_TIMEOUT_MS", "15000")
	connStr += fmt.Sprintf(" options='-c statement_timeout=%s -c lock_timeout=%s -c idle_in_transaction_session_timeout=%s'", statementTimeout, lockTimeout, idleInTxTimeout)

	var err error
	DB, err = sql.Open("postgres", connStr)
	if err != nil {
		DB = nil
		return fmt.Errorf("failed to open database: %w", err)
	}

	err = DB.Ping()
	if err != nil {
		_ = DB.Close()
		DB = nil
		return fmt.Errorf("failed to ping database: %w", err)
	}

	// The RDS instance is small (shared_buffers ~185MB); a large pool of
	// concurrent queries saturates its CPU/IO and, during a DB blip, every
	// checked-out connection hangs. Keep well under the max_connections ceiling
	// (81) so bursts cannot peg the instance or exhaust its slots. Raise via env
	// after upsizing the instance.
	maxOpen := 30
	if v := os.Getenv("DB_MAX_OPEN_CONNS"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			maxOpen = n
		}
	}
	maxIdle := 10
	if v := os.Getenv("DB_MAX_IDLE_CONNS"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			maxIdle = n
		}
	}
	if maxIdle > maxOpen {
		maxIdle = maxOpen
	}
	DB.SetMaxOpenConns(maxOpen)
	DB.SetMaxIdleConns(maxIdle)
	DB.SetConnMaxLifetime(5 * time.Minute)
	DB.SetConnMaxIdleTime(30 * time.Second)

	logger.S.Info("Successfully connected to the database")
	return nil
}

// InitSchema creates all tables, indexes and foreign keys (defined per domain
// in schema_*.go), then seeds static runtime data: the reserved system players,
// default race/constitution dictionaries, the hub region and
// sect mines. Gameplay dictionaries (Item, Gu, Recipe, ...) are NOT auto-seeded
// here — import them via the Admin panel "Dữ liệu" tab.
func InitSchema() error {
	initSchemaMu.Lock()
	defer initSchemaMu.Unlock()

	if DB == nil {
		return fmt.Errorf("database connection is nil")
	}

	// Run the whole migration on ONE dedicated connection with generous
	// timeouts. The pool-wide 15s statement_timeout (needed to protect the
	// request path) aborts backfills/consolidations on prod-size tables
	// (sect_vault_gu, aperture_resource_nodes, players), FATALing boot into a
	// crash loop. Request traffic keeps the strict pool defaults.
	migConn, err := DB.Conn(context.Background())
	if err != nil {
		return fmt.Errorf("acquire migration connection: %w", err)
	}
	defer migConn.Close()
	if _, err := migConn.ExecContext(context.Background(), fmt.Sprintf("SET statement_timeout = %s", migrationTimeoutMs("DB_MIGRATION_STATEMENT_TIMEOUT_MS", "300000"))); err != nil {
		return fmt.Errorf("set migration statement_timeout: %w", err)
	}
	if _, err := migConn.ExecContext(context.Background(), fmt.Sprintf("SET lock_timeout = %s", migrationTimeoutMs("DB_MIGRATION_LOCK_TIMEOUT_MS", "10000"))); err != nil {
		return fmt.Errorf("set migration lock_timeout: %w", err)
	}
	const schemaAdvisoryLockID int64 = 77202403
	if err := acquireSchemaAdvisoryLock(migConn, schemaAdvisoryLockID); err != nil {
		return err
	}
	defer func() {
		if _, err := migConn.ExecContext(context.Background(), `SELECT pg_advisory_unlock($1)`, schemaAdvisoryLockID); err != nil {
			logger.S.Warnf("failed to release database schema advisory lock: %v", err)
		}
	}()
	schemaExec = retryingMigrationConn{migrationConn{conn: migConn}}
	defer func() { schemaExec = nil }()

	if _, err := schemaDB().Exec(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`); err != nil {
		logger.S.Warnf("failed to create uuid-ossp extension: %v", err)
	}
	if _, err := schemaDB().Exec(`CREATE EXTENSION IF NOT EXISTS "unaccent";`); err != nil {
		logger.S.Warnf("failed to create unaccent extension: %v", err)
	}
	if _, err := schemaDB().Exec(`CREATE EXTENSION IF NOT EXISTS "pg_trgm";`); err != nil {
		logger.S.Warnf("failed to create pg_trgm extension: %v", err)
	}
	// pg_stat_statements provides per-query timing data for profiling slow
	// queries. Requires shared_preload_libraries=pg_stat_statements in PG config.
	// Failure is non-fatal: the extension is unavailable on vanilla PG without
	// the preload; request traffic is not affected.
	if _, err := schemaDB().Exec(`CREATE EXTENSION IF NOT EXISTS "pg_stat_statements";`); err != nil {
		logger.S.Debugf("pg_stat_statements not available (needs shared_preload_libraries): %v", err)
	}
	// Immutable wrapper around unaccent so it can be used in index expressions.
	// unaccent() itself is STABLE and cannot be indexed directly.
	if _, err := schemaDB().Exec(`
	CREATE OR REPLACE FUNCTION public.immutable_unaccent(text)
	RETURNS text
	LANGUAGE sql
	IMMUTABLE
	PARALLEL SAFE
	STRICT
	AS $func$
		SELECT public.unaccent('public.unaccent', $1)
	$func$;`); err != nil {
		logger.S.Warnf("failed to create immutable_unaccent function: %v", err)
	}

	// Tables are declared per domain in schema_*.go, in foreign-key dependency
	// order. All CREATE statements are idempotent (IF NOT EXISTS).
	steps := []struct {
		name string
		fn   func() error
	}{
		{"dictionaries", schemaDictionaries},
		{"world", schemaWorld},
		{"merchants", schemaMerchants},
		{"parties", schemaParties},
		{"players", schemaPlayers},
		{"spatial_instances", schemaSharedSpatialInstances},
		{"daily_missions", schemaDailyMissions},
		{"world_drops", schemaMapGroundDrops},
		{"admin_roles", schemaAdminRoles},
		{"effect_compositions", schemaEffectCompositions},
		{"authorization", schemaAuthorization},
		{"moderation", schemaModeration},
		{"player_extras", schemaPlayerExtras},
		{"sects", schemaSects},
		{"player_items", schemaPlayerItems},
		{"custom_gu", schemaCustomGu},
		{"refine", schemaRefine},
		{"realtime", schemaRealtime},
		{"aperture", schemaAperture},
		{"actors", schemaActors},
		{"combat", schemaCombat},
		{"trade", schemaTrade},
		{"social", schemaSocial},
		{"payment", schemaPayment},
		{"beast_betting", schemaBeastBetting},
		{"death_arena", schemaDeathArena},
		{"martial_arena", schemaMartialArena},
		{"gu_history", schemaGuHistory},
		{"teleport", schemaTeleport},
		{"scouting", schemaScouting},
	}
	for _, s := range steps {
		if err := s.fn(); err != nil {
			return fmt.Errorf("schema step %q: %w", s.name, err)
		}
	}
	if err := removeLegacyNpcSacrificeEffect(); err != nil {
		return fmt.Errorf("remove legacy NPC sacrifice effect: %w", err)
	}
	if err := installPlayerCollectionRevisionTriggers(); err != nil {
		return fmt.Errorf("install player collection revision triggers: %w", err)
	}

	// Static runtime seeds (independent of CSV imports).
	if err := seedDefaultRaceConstitutionRows(); err != nil {
		return fmt.Errorf("seed default race/constitution rows: %w", err)
	}
	if err := seedDefaultStatusRows(); err != nil {
		return fmt.Errorf("seed default status rows: %w", err)
	}
	if err := seedHubRegion(); err != nil {
		return fmt.Errorf("seed hub region: %w", err)
	}
	if err := SeedMerchantDefaults(); err != nil {
		return fmt.Errorf("seed merchant defaults: %w", err)
	}
	if err := seedStarterSpatialRealm(); err != nil {
		return fmt.Errorf("seed starter spatial realm: %w", err)
	}
	if err := seedSystemPlayers(); err != nil {
		return fmt.Errorf("seed system players: %w", err)
	}
	if err := backfillWallets(); err != nil {
		return fmt.Errorf("backfill wallets: %w", err)
	}
	if err := backfillLeaderboardSettings(); err != nil {
		return fmt.Errorf("backfill leaderboard settings: %w", err)
	}
	if err := ensureAdmin(); err != nil {
		return fmt.Errorf("ensure admin: %w", err)
	}
	if err := ensureBootstrapAdminRole(); err != nil {
		return fmt.Errorf("ensure bootstrap admin role: %w", err)
	}
	if err := backfillAdminRoles(); err != nil {
		return fmt.Errorf("backfill admin roles: %w", err)
	}
	if err := seedQuestsFromCSV(); err != nil {
		logger.S.Warnf("seedQuestsFromCSV: %v", err)
	}

	// Sát Khí is permanent now: strip any leftover expires_at from existing
	// sat_khi status entries so they no longer decay over time.
	if _, err := schemaDB().Exec(`
UPDATE players SET statuses = COALESCE((
	SELECT jsonb_agg(CASE WHEN e->>'id' = 'sat_khi' THEN e - 'expires_at' ELSE e END)
	FROM jsonb_array_elements(statuses) e
), '[]'::jsonb)
WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(statuses) e WHERE e->>'id' = 'sat_khi' AND e ? 'expires_at')`); err != nil {
		return fmt.Errorf("clean expired sat_khi status fields: %w", err)
	}

	logger.S.Info("Database schema initialized successfully")
	return nil
}

// removeLegacyNpcSacrificeEffect strips the retired sect-NPC sacrifice block
// from persisted Gu effects while preserving any unrelated effects on the Gu.
func removeLegacyNpcSacrificeEffect() error {
	rows, err := schemaDB().Query(`SELECT id, rank, effects FROM gu_dictionary WHERE id='GU_BLOOD_SKULL' AND effects::text LIKE '%SACRIFICE_NPC%'`)
	if err != nil {
		return err
	}
	type guEffectRow struct {
		id      string
		rank    int
		effects []byte
	}
	items := make([]guEffectRow, 0)
	for rows.Next() {
		var item guEffectRow
		if err := rows.Scan(&item.id, &item.rank, &item.effects); err != nil {
			rows.Close()
			return err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	if err := rows.Close(); err != nil {
		return err
	}
	for _, item := range items {
		var array []json.RawMessage
		if json.Unmarshal(item.effects, &array) == nil {
			filtered := make([]json.RawMessage, 0, len(array))
			for _, block := range array {
				if !strings.Contains(string(block), "SACRIFICE_NPC") {
					filtered = append(filtered, block)
				}
			}
			updated, err := json.Marshal(filtered)
			if err != nil {
				return err
			}
			if _, err := schemaDB().Exec(`UPDATE gu_dictionary SET effects=$1::jsonb WHERE id=$2 AND rank=$3`, string(updated), item.id, item.rank); err != nil {
				return err
			}
			continue
		}
		var object map[string]json.RawMessage
		if json.Unmarshal(item.effects, &object) != nil {
			continue
		}
		var blocks []json.RawMessage
		if json.Unmarshal(object["blocks"], &blocks) != nil {
			continue
		}
		filtered := make([]json.RawMessage, 0, len(blocks))
		for _, block := range blocks {
			if !strings.Contains(string(block), "SACRIFICE_NPC") {
				filtered = append(filtered, block)
			}
		}
		updatedBlocks, err := json.Marshal(filtered)
		if err != nil {
			return err
		}
		object["blocks"] = updatedBlocks
		updated, err := json.Marshal(object)
		if err != nil {
			return err
		}
		if _, err := schemaDB().Exec(`UPDATE gu_dictionary SET effects=$1::jsonb WHERE id=$2 AND rank=$3`, string(updated), item.id, item.rank); err != nil {
			return err
		}
	}
	return nil
}

func acquireSchemaAdvisoryLock(conn *sql.Conn, lockID int64) error {
	waitTimeout := time.Duration(migrationPositiveInt("DB_MIGRATION_ADVISORY_LOCK_TIMEOUT_MS", 120000, 3600000)) * time.Millisecond
	pollInterval := time.Duration(migrationPositiveInt("DB_MIGRATION_RETRY_DELAY_MS", 1000, 60000)) * time.Millisecond
	deadline := time.Now().Add(waitTimeout)
	for attempt := 1; ; attempt++ {
		var acquired bool
		if err := conn.QueryRowContext(context.Background(), `SELECT pg_try_advisory_lock($1)`, lockID).Scan(&acquired); err != nil {
			return fmt.Errorf("acquire database schema advisory lock: %w", err)
		}
		if acquired {
			return nil
		}
		remaining := time.Until(deadline)
		if remaining <= 0 {
			return fmt.Errorf("timed out after %s waiting for another database schema initializer", waitTimeout)
		}
		if attempt == 1 || attempt%10 == 0 {
			logger.S.Warnf("waiting for another database schema initializer (attempt %d)", attempt)
		}
		if pollInterval > remaining {
			time.Sleep(remaining)
		} else {
			time.Sleep(pollInterval)
		}
	}
}

// execSchema runs a single DDL statement, wrapping errors with the schema name.
func execSchema(name, sql string) error {
	if _, err := schemaDB().Exec(sql); err != nil {
		return fmt.Errorf("failed to create %s: %w", name, err)
	}
	return nil
}

func execSchemaWithRetry(executor csvImportExecutor, name, query string, attempts int, delay time.Duration, sleep func(time.Duration)) error {
	_, err := execWithRetry(executor, query, nil, attempts, delay, sleep)
	if err != nil {
		return fmt.Errorf("failed to create %s: %w", name, err)
	}
	return nil
}

func execWithRetry(executor csvImportExecutor, query string, args []interface{}, attempts int, delay time.Duration, sleep func(time.Duration)) (sql.Result, error) {
	for attempt := 1; attempt <= attempts; attempt++ {
		result, err := executor.Exec(query, args...)
		if err != nil {
			if !isRetryableSchemaError(err) || attempt == attempts {
				return nil, fmt.Errorf("database initialization statement failed after %d attempt(s): %w", attempt, err)
			}
			wait := cappedRetryDelay(delay, attempt)
			logger.S.Warnf("transient database lock during initialization (attempt %d/%d); retrying in %s: %v", attempt, attempts, wait, err)
			sleep(wait)
			continue
		}
		return result, nil
	}
	return nil, fmt.Errorf("database initialization statement has invalid retry count %d", attempts)
}

func cappedRetryDelay(initial time.Duration, attempt int) time.Duration {
	const maximum = 10 * time.Second
	wait := initial
	if wait <= 0 {
		return 0
	}
	for n := 1; n < attempt && wait < maximum; n++ {
		if wait > maximum/2 {
			return maximum
		}
		wait *= 2
	}
	if wait > maximum {
		return maximum
	}
	return wait
}

func isRetryableSchemaError(err error) bool {
	var pqErr *pq.Error
	if !errors.As(err, &pqErr) {
		return false
	}
	return pqErr.Code == "55P03" || pqErr.Code == "40P01" || pqErr.Code == "40001"
}

// seedHubRegion seeds the default spawn region so the players.current_region FK
// (default 'tan_thu_coc_nam_cuong') is satisfied on a fresh database before the
// admin imports Region.csv. The CSV import overwrites/extends this row.
//
// The parent region ('dai_vuc_nam_cuong') only exists after the CSV import, so
// the FK target is resolved with a subquery instead of a literal: setting the
// literal on a fresh database violates regions_parent_id_fkey and aborts boot.
func seedHubRegion() error {
	if _, err := schemaDB().Exec(`
	INSERT INTO regions (id, name, description, width, height, min_rank, max_rank, is_active, zone_type, min_x, min_y, max_x, max_y, entry_x, entry_y, pool_weights, atlas_x, atlas_y, updated_at, parent_id)
	VALUES ('tan_thu_coc_nam_cuong', 'Tân Thủ Cốc Nam Cương', 'Thung lũng khởi đầu thanh bình cho các tân thủ Cổ Sư học tập luyện cổ và chiến đấu.', 1000, 1000, 1, 2, true, 'SAFE_ZONE', 0, 0, 1000, 1000, 500, 500, '{"cell_type_weights":{"Empty":60,"Monster":60,"Resource":1}}', 2000, 1000, NOW(), (SELECT id FROM regions WHERE id = 'dai_vuc_nam_cuong'))
	ON CONFLICT (id) DO UPDATE SET parent_id = (SELECT id FROM regions WHERE id = 'dai_vuc_nam_cuong') WHERE regions.parent_id IS NULL OR regions.parent_id = '';`); err != nil {
		return err
	}
	if _, err := schemaDB().Exec(`INSERT INTO region_world_maps (region_id, world_map_id) VALUES ('tan_thu_coc_nam_cuong', 'world_map') ON CONFLICT (region_id) DO NOTHING`); err != nil {
		return err
	}
	return nil
}

// seedStarterSpatialRealm seeds the canonical Reverend Insanity secret realms &
// inheritance grounds on a fresh database. ON CONFLICT DO NOTHING preserves admin edits.
func seedStarterSpatialRealm() error {
	queries := []struct {
		query string
		args  []any
	}{
		// 1. Regions
		{`INSERT INTO regions
			(id,name,description,width,height,min_rank,max_rank,is_active,zone_type,min_x,min_y,max_x,max_y,entry_x,entry_y,pool_weights,paths,rules)
			VALUES
			('realm_qingmu_valley','Thanh Mộc Cốc','Bí cảnh bản đồ khởi đầu, nơi người mới có thể khám phá tài nguyên và đối đầu dã trư.',20,20,1,2,TRUE,'SECRET_REALM',1000,1000,1019,1019,1000,1000,'{"cell_type_weights":{"Monster":30,"Resource":40,"Empty":30},"resources":["ginseng","jade_stone"],"wild_gus":[]}'::jsonb,'[]'::jsonb,'{"max_allowed_rank":2,"pvp_mode":"SAFE_ZONE","allow_teleport":false,"max_players":10,"lifetime_seconds":3600,"death_penalty":"EVICT"}'::jsonb),
			('realm_hoa_tuu_cave','Hoa Tửu Mật Đạo','Mật đạo sâu trong lòng đất Thanh Mao Sơn do Hoa Tửu Hành Giả lưu lại, cất giấu Tửu Trùng và cơ quan bẫy rập.',30,30,1,2,TRUE,'SECRET_REALM',1100,1100,1129,1129,1100,1100,'{"cell_type_weights":{"Monster":30,"Resource":20,"Empty":50},"resources":["ginseng"],"wild_gus":[]}'::jsonb,'[]'::jsonb,'{"max_allowed_rank":2,"pvp_mode":"SAFE_ZONE","allow_teleport":false,"max_players":1,"lifetime_seconds":7200,"death_penalty":"EVICT"}'::jsonb),
			('realm_bach_cot_hall','Bạch Cốt Động','Động phủ cất giấu truyền thừa Bạch Cốt Chân Nhân, rải rác vạn bộ hài cốt và gai xương ma đạo.',30,30,3,4,TRUE,'SECRET_REALM',2000,2000,2029,2029,2000,2000,'{"cell_type_weights":{"Monster":40,"Resource":10,"Empty":50},"resources":["jade_stone"],"wild_gus":[]}'::jsonb,'[]'::jsonb,'{"max_allowed_rank":4,"pvp_mode":"FREE_PK","allow_teleport":false,"max_players":4,"lifetime_seconds":10800,"death_penalty":"EVICT"}'::jsonb),
			('realm_three_kings_sanctum','Tam Vương Phúc Địa','Phúc địa thượng cổ của Tam Vương (Bá Vương, Khốc Vu, Cừu Cửu). Tranh đoạt cơ duyên chính ma khốc liệt.',40,40,4,5,TRUE,'SECRET_REALM',3000,3000,3039,3039,3000,3000,'{"cell_type_weights":{"Monster":30,"Resource":20,"Empty":50},"resources":[],"wild_gus":[]}'::jsonb,'[]'::jsonb,'{"max_allowed_rank":5,"pvp_mode":"FREE_PK","allow_teleport":false,"max_players":30,"lifetime_seconds":14400,"death_penalty":"EVICT"}'::jsonb),
			('realm_dang_hon_summit','Đãng Hồn Sơn','Thiên địa bí cảnh đệ nhất Hồn Đạo trong Hồ Tiên Phúc Địa, gió Đãng Hồn vù vù thổi, Can Đảm Cổ sinh sôi nảy nở.',40,40,6,9,TRUE,'SECRET_REALM',4000,4000,4039,4039,4000,4000,'{"cell_type_weights":{"Monster":40,"Resource":20,"Empty":40},"resources":[],"wild_gus":[]}'::jsonb,'[]'::jsonb,'{"max_allowed_rank":9,"pvp_mode":"FREE_PK","allow_teleport":false,"max_players":20,"lifetime_seconds":21600,"death_penalty":"EVICT"}'::jsonb),
			('aperture_tribulation','Tiên Khiếu Độ Kiếp','Bản đồ Tiên Khiếu nơi Cổ Tiên nghênh tiếp thiên kiếp địa tai thời gian thực.',40,40,6,9,TRUE,'TRIBULATION',0,0,40,40,20,20,'{}'::jsonb,'[]'::jsonb,'{"pvp_mode":"SAFE_ZONE"}'::jsonb),
			('aperture_interior','Tiên Khiếu','Tiểu thế giới Tiên Khiếu độc lập của Cổ Tiên.',40,40,6,9,TRUE,'APERTURE',0,0,40,40,10,10,'{}'::jsonb,'[]'::jsonb,'{"pvp_mode":"SAFE_ZONE"}'::jsonb)
			ON CONFLICT (id) DO NOTHING`, nil},

		// 2. Map linkages
		{`INSERT INTO region_world_maps(region_id,world_map_id)
			VALUES
			('realm_qingmu_valley','world_map'),
			('realm_hoa_tuu_cave','world_map'),
			('realm_bach_cot_hall','world_map'),
			('realm_three_kings_sanctum','world_map'),
			('realm_dang_hon_summit','world_map'),
			('aperture_tribulation','world_map'),
			('aperture_interior','world_map')
			ON CONFLICT (region_id) DO NOTHING`, nil},

		// 3. Items & Monster templates
		{`INSERT INTO item_dictionary(id,name,item_type,rank,effects,description,path)
			VALUES
			('ginseng','Nhân sâm','Food',1,'{"schema_version":2,"blocks":[]}'::jsonb,'Thức ăn mọc trong mật đạo và rừng sâu.','Wood Path'),
			('jade_stone','Ngọc Thạch','Food',1,'{"schema_version":2,"blocks":[]}'::jsonb,'Ngọc thạch có linh khí, dùng dưỡng thương.','Earth Path')
			ON CONFLICT (id) DO NOTHING`, nil},

		{`INSERT INTO monster_templates(id,name,type,max_hp,base_attack,base_defense,ai_profile,description,is_active,is_capturable)
			VALUES
			('monster_wild_boar','Dã Trư','Normal',60,9,3,'beast_basic','Dã thú phổ biến tại Thanh Mộc Cốc.',TRUE,FALSE),
			('monster_cave_centipede','Địa Huyệt Ngô Công','Normal',85,11,1,'beast_basic','Rết khổng lồ trăm chân đào hầm dưới lòng đất Nam Cương.',TRUE,FALSE),
			('monster_bone_dog','Cốt Thương Dã Khuyển','Normal',85,11,1,'beast_basic','Chó săn biến dị toàn thân mọc gai xương nhọn hoắt tại Bạch Cốt Sơn.',TRUE,FALSE),
			('monster_bone_general','Bạch Cốt Tướng Quân','Elite',175,15,3,'boss_balanced','Thủ vệ khôi lỗi ngưng tụ từ vạn bộ hài cốt của Bạch Cốt Đạo Nhân.',TRUE,FALSE),
			('monster_boar_king','Dã Trư Vương','Elite',175,15,3,'beast_basic','Lợn rừng đầu đàn thân hình hộ pháp mang theo sức mạnh một trư.',TRUE,FALSE),
			('monster_three_kings_boss','Tam Vương Khôi Lỗi','Boss',325,23,6,'boss_balanced','Thần thông cơ quan lưu lại từ truyền thừa Tam Vương Phúc Địa.',TRUE,FALSE),
			('monster_immemorial_soul_beast','Đãng Hồn Thái Cổ Hồn Thú','Elite',350,28,8,'boss_balanced','Hồn thú khổng lồ hấp thụ chấn động của Đãng Hồn Sơn hồn phách vạn trượng.',TRUE,FALSE)
			ON CONFLICT (id) DO NOTHING`, nil},

		// 4. Instance templates (Rules, Scopes, Durations)
		{`INSERT INTO instance_templates
			(id,name,type,scope,required_rank,entry_item,description,rewards,map_data,cooldown_hours,spatial_region_id,duration_minutes,rules)
			VALUES
			('spatial_realm_qingmu_valley','Bí Cảnh Sơ Khai: Thanh Mộc Cốc','SPATIAL_REALM','SHARED',1,'NONE','Một khu rừng linh khí dành cho chuyến thám hiểm đầu tiên. Tìm tài nguyên, chiến đấu với dã trư và trở lại bằng cổng ở phía đông điểm vào.','{}'::jsonb,'[]'::jsonb,0,'realm_qingmu_valley',60,'{"max_allowed_rank":2,"pvp_mode":"SAFE_ZONE","allow_teleport":false,"max_players":10,"lifetime_seconds":3600,"death_penalty":"EVICT"}'::jsonb),
			('spatial_realm_hoa_tuu','Truyền Thừa: Hoa Tửu Mật Đạo','SPATIAL_REALM','SOLO',1,'NONE','Mật đạo lòng đất Thanh Mao Sơn do Hoa Tửu Hành Giả lưu lại trước khi vẫn lạc. Tràn ngập rượu hương, bầy rết ngô công và cơ quan bí mật.','{}'::jsonb,'[]'::jsonb,0,'realm_hoa_tuu_cave',120,'{"max_allowed_rank":2,"pvp_mode":"SAFE_ZONE","allow_teleport":false,"max_players":1,"lifetime_seconds":7200,"death_penalty":"EVICT"}'::jsonb),
			('spatial_realm_bach_cot','Truyền Thừa: Bạch Cốt Động','SPATIAL_REALM','PARTY',3,'NONE','Động phủ bí hiểm dưới chân Bạch Cốt Sơn do Bạch Cốt Chân Nhân lưu lại. Cần vượt qua Bạch Cốt Tướng Quân để kích hoạt đài truyền thừa.','{}'::jsonb,'[]'::jsonb,0,'realm_bach_cot_hall',180,'{"max_allowed_rank":4,"pvp_mode":"FREE_PK","allow_teleport":false,"max_players":4,"lifetime_seconds":10800,"death_penalty":"EVICT"}'::jsonb),
			('spatial_realm_three_kings','Bí Cảnh: Tam Vương Phúc Địa','SPATIAL_REALM','SHARED',4,'NONE','Bí cảnh tranh đoạt chung toàn server trên đỉnh Tam Vương Sơn. Nơi lưu lại truyền thừa của ba đại ma đầu Ngũ chuyển viễn cổ.','{}'::jsonb,'[]'::jsonb,0,'realm_three_kings_sanctum',240,'{"max_allowed_rank":5,"pvp_mode":"FREE_PK","allow_teleport":false,"max_players":30,"lifetime_seconds":14400,"death_penalty":"EVICT"}'::jsonb),
			('spatial_realm_dang_hon','Bí Cảnh Tiên Cấp: Đãng Hồn Sơn - Hồ Tiên','SPATIAL_REALM','SHARED',6,'NONE','Bí cảnh tranh đoạt Tiên Cấp. Cổ Tiên bước lên Đãng Hồn Sơn thu hoạch Can Đảm Cổ, lĩnh ngộ chân truyền Hồ Tiên Phúc Địa.','{}'::jsonb,'[]'::jsonb,0,'realm_dang_hon_summit',360,'{"max_allowed_rank":9,"pvp_mode":"FREE_PK","allow_teleport":false,"max_players":20,"lifetime_seconds":21600,"death_penalty":"EVICT"}'::jsonb)
			ON CONFLICT (id) DO NOTHING`, nil},
	}
	for _, item := range queries {
		if _, err := schemaDB().Exec(item.query, item.args...); err != nil {
			return err
		}
	}

	// 5. World Map Entry Portals & Secret Realm Internal Cells (Exits, Monsters, Altars)
	_, err := schemaDB().Exec(`
		INSERT INTO map_cells(region_id,x,y,cell_type,content_id,metadata,respawn_seconds,is_active)
		VALUES
		-- Starter Realm (Thanh Mộc Cốc)
		('realm_qingmu_valley',1,1,'EXIT_PORTAL','EXIT_SPATIAL_REALM','{"action":"EXIT_SPATIAL_REALM","label":"Cổng trở về"}'::jsonb,0,TRUE),
		('realm_qingmu_valley',2,1,'Monster','monster_wild_boar','{"rank":1}'::jsonb,60,TRUE),
		('realm_qingmu_valley',1,2,'Resource','ginseng','{}'::jsonb,600,TRUE),
		('realm_qingmu_valley',2,2,'Resource','jade_stone','{}'::jsonb,600,TRUE),
		('realm_qingmu_valley',5,5,'Monster','monster_wild_boar','{"rank":1,"name":"Thủ Hộ Dã Trư Vương"}'::jsonb,120,TRUE),
		('realm_qingmu_valley',5,6,'INHERITANCE_ALTAR','altar_qingmu_elder','{"altar_name":"Đài Truyền Thừa: Thanh Mộc Lão Nhân","path":"Wood Path","tier":"MORTAL","guardian_coord":{"x":5,"y":5},"req_rank":1,"req_dao_marks":{},"rewards":{"gus":["GU_BLADE_AURA_1"],"recipes":[],"primeval_stones":1000,"materials":{"ginseng":5},"legacy_text":"Lão phu lưu lại truyền thừa này cho hậu bối hữu duyên bước chân vào Thanh Mộc Cốc..."}}'::jsonb,0,TRUE),

		-- Realm 1: Hoa Tửu Mật Đạo
		('realm_hoa_tuu_cave',1,1,'EXIT_PORTAL','EXIT_SPATIAL_REALM','{"action":"EXIT_SPATIAL_REALM","label":"Cổng trở về Thanh Mao Sơn"}'::jsonb,0,TRUE),
		('realm_hoa_tuu_cave',5,5,'Monster','monster_cave_centipede','{"rank":1}'::jsonb,60,TRUE),
		('realm_hoa_tuu_cave',10,10,'Monster','monster_cave_centipede','{"rank":2,"name":"Thạch Khống Bách Túc Vương"}'::jsonb,120,TRUE),
		('realm_hoa_tuu_cave',10,11,'INHERITANCE_ALTAR','altar_hoa_tuu','{"altar_name":"Đài Truyền Thừa: Hoa Tửu Hành Giả","path":"Food Path","tier":"MORTAL","guardian_coord":{"x":10,"y":10},"req_rank":1,"req_dao_marks":{},"rewards":{"gus":["GU_FOOD_WINE_CAPACITY_2","GU_BLADE_AURA_1"],"recipes":[],"primeval_stones":5000,"materials":{"ginseng":10},"legacy_text":"Cổ Nguyệt nhất tộc tự xưng chính đạo, giả nhân giả nghĩa ép bản tọa vào tuyệt lộ. Hậu bối hữu duyên nếu mở được mật thất này, hãy nhận lấy Tửu Cổ, đột phá gông xiềng mà san bằng Thanh Mao Sơn!"}}'::jsonb,0,TRUE),

		-- Realm 2: Bạch Cốt Động
		('realm_bach_cot_hall',1,1,'EXIT_PORTAL','EXIT_SPATIAL_REALM','{"action":"EXIT_SPATIAL_REALM","label":"Cổng trở về Bạch Cốt Sơn"}'::jsonb,0,TRUE),
		('realm_bach_cot_hall',8,8,'Monster','monster_bone_dog','{"rank":3}'::jsonb,60,TRUE),
		('realm_bach_cot_hall',15,15,'Monster','monster_bone_general','{"rank":4,"name":"Bạch Cốt Tướng Quân"}'::jsonb,180,TRUE),
		('realm_bach_cot_hall',15,16,'INHERITANCE_ALTAR','altar_bach_cot','{"altar_name":"Đài Truyền Thừa: Bạch Cốt Chân Nhân","path":"Bone Path","tier":"MORTAL","guardian_coord":{"x":15,"y":15},"req_rank":3,"req_dao_marks":{"Bone Path":20},"rewards":{"gus":["GU_SHARP_DECISION_2","GU_WIND_DECISION_1"],"recipes":[],"primeval_stones":20000,"materials":{},"dao_marks":{"Bone Path":50},"legacy_text":"Cốt nhục tương liên, ma đạo bất diệt! Luyện hóa cốt tủy đúc thành ma thân, đạp bằng xương trắng vấn đỉnh thương khung!"}}'::jsonb,0,TRUE),

		-- Realm 3: Tam Vương Phúc Địa
		('realm_three_kings_sanctum',1,1,'EXIT_PORTAL','EXIT_SPATIAL_REALM','{"action":"EXIT_SPATIAL_REALM","label":"Cổng trở về Tam Vương Sơn"}'::jsonb,0,TRUE),
		('realm_three_kings_sanctum',10,10,'Monster','monster_boar_king','{"rank":4}'::jsonb,60,TRUE),
		('realm_three_kings_sanctum',20,20,'Monster','monster_three_kings_boss','{"rank":5,"name":"Tam Vương Cơ Quan Khôi Lỗi"}'::jsonb,240,TRUE),
		('realm_three_kings_sanctum',20,21,'INHERITANCE_ALTAR','altar_three_kings_ba_tu','{"altar_name":"Đài Truyền Thừa: Bá Vương Thiết Bá Tú","path":"Strength Path","tier":"MORTAL","guardian_coord":{"x":20,"y":20},"req_rank":4,"req_dao_marks":{},"rewards":{"gus":["GU_SHARP_DECISION_2"],"recipes":[],"primeval_stones":50000,"materials":{},"dao_marks":{"Strength Path":100},"legacy_text":"Lực đạo bất hủ! Nhất lực hàng thập hội, đập vỡ thiên địa càn khôn!"}}'::jsonb,0,TRUE),
		('realm_three_kings_sanctum',25,20,'INHERITANCE_ALTAR','altar_three_kings_khoc_vu','{"altar_name":"Đài Truyền Thừa: Khốc Vu Lão Nhân","path":"Soul Path","tier":"MORTAL","guardian_coord":{"x":20,"y":20},"req_rank":4,"req_dao_marks":{},"rewards":{"gus":["GU_GUTS"],"recipes":[],"primeval_stones":50000,"materials":{},"dao_marks":{"Soul Path":100},"legacy_text":"Hồn phách gào khóc, âm phong thấu cốt! Vạn quỷ nghe lệnh, chấp chưởng u minh!"}}'::jsonb,0,TRUE),

		-- Realm 4: Đãng Hồn Sơn - Hồ Tiên
		('realm_dang_hon_summit',1,1,'EXIT_PORTAL','EXIT_SPATIAL_REALM','{"action":"EXIT_SPATIAL_REALM","label":"Cổng trở về Hồ Tiên Phúc Địa"}'::jsonb,0,TRUE),
		('realm_dang_hon_summit',15,15,'Monster','monster_immemorial_soul_beast','{"rank":6}'::jsonb,120,TRUE),
		('realm_dang_hon_summit',25,25,'Monster','monster_immemorial_soul_beast','{"rank":7,"name":"Thái Cổ Đãng Hồn Thú Hoàng"}'::jsonb,300,TRUE),
		('realm_dang_hon_summit',25,26,'INHERITANCE_ALTAR','altar_hu_immortal','{"altar_name":"Đài Chân Truyền Tiên Cấp: Hồ Tiên - Đãng Hồn Sơn","path":"Soul Path","tier":"IMMORTAL","guardian_coord":{"x":25,"y":25},"req_rank":6,"req_dao_marks":{"Soul Path":100},"rewards":{"gus":["GU_GUTS"],"recipes":[],"primeval_stones":0,"immortal_stones":500,"materials":{},"dao_marks":{"Soul Path":500},"legacy_text":"Đãng Hồn Sơn rung động, Can Đảm Cổ vô song! Hồ Tiên ta lưu lại phúc địa cho Cổ Tiên hữu duyên chấp chưởng thiên địa bí cảnh, tráng đại thần hồn vạn trượng!"}}'::jsonb,0,TRUE)
		ON CONFLICT (region_id,x,y) DO NOTHING`)
	if err != nil {
		return err
	}
	return seedSpatialRealmEntryPortals(schemaDB())
}

// seedSpatialRealmEntryPortals places the shared spatial-realm entrances on the
// world map. Their host regions come from Region.csv, which may not be imported
// yet on a fresh database; the EXISTS guard skips the rows until it is, and
// seedRegionsFromCSV calls this again after the import.
func seedSpatialRealmEntryPortals(exec csvImportExecutor) error {
	_, err := exec.Exec(`
	INSERT INTO map_cells(region_id,x,y,cell_type,content_id,metadata,respawn_seconds,is_active)
	SELECT v.region_id, v.x, v.y, 'ENTRY_PORTAL', v.content_id, v.metadata::jsonb, 0, TRUE
	FROM (VALUES
		('thanh_mao_son',525,525,'spatial_realm_hoa_tuu','{"action":"ENTER_SPATIAL_REALM","template_id":"spatial_realm_hoa_tuu","label":"Phúc Địa Giới Môn Trận: Hoa Tửu Mật Đạo"}'),
		('bach_cot_son',525,525,'spatial_realm_bach_cot','{"action":"ENTER_SPATIAL_REALM","template_id":"spatial_realm_bach_cot","label":"Phúc Địa Giới Môn Trận: Bạch Cốt Động"}'),
		('three_kings_mountain',525,525,'spatial_realm_three_kings','{"action":"ENTER_SPATIAL_REALM","template_id":"spatial_realm_three_kings","label":"Phúc Địa Giới Môn Trận: Tam Vương Phúc Địa"}'),
		('hu_tien_phuc_dia',525,525,'spatial_realm_dang_hon','{"action":"ENTER_SPATIAL_REALM","template_id":"spatial_realm_dang_hon","label":"Phúc Địa Giới Môn Trận: Đãng Hồn Sơn"}')
	) AS v(region_id, x, y, content_id, metadata)
	WHERE EXISTS (SELECT 1 FROM regions r WHERE r.id = v.region_id)
	ON CONFLICT (region_id,x,y) DO NOTHING`)
	return err
}

// seedSystemPlayers seeds the two reserved system accounts used by the
// global/world/sect chat channels and automated notifications.
func seedSystemPlayers() error {
	if _, err := schemaDB().Exec(`
	INSERT INTO players (id, username, password_hash, rank, sub_rank, aptitude_type, aptitude_percent, current_mana, max_mana, primeval_stones, immortal_stones, hp, base_hp, current_region, x, y, email, ref_code, is_admin)
	VALUES ('00000000-0000-0000-0000-000000000000', 'Bảo Hoàng Thiên', '', 6, 1, 'Giáp', 99, 100, 100, 0, 0, 100, 100, 'tan_thu_coc_nam_cuong', 50, 50, 'system@guworld.local', 'REF-SYSTEM', true)
	ON CONFLICT (id) DO NOTHING;`); err != nil {
		return err
	}
	if _, err := schemaDB().Exec(`
	INSERT INTO players (id, username, password_hash, rank, sub_rank, aptitude_type, aptitude_percent, current_mana, max_mana, primeval_stones, immortal_stones, hp, base_hp, current_region, x, y, email, ref_code, is_admin)
	VALUES ('11111111-1111-1111-1111-111111111111', 'Hệ thống', '', 6, 1, 'Giáp', 99, 100, 100, 0, 0, 100, 100, 'tan_thu_coc_nam_cuong', 50, 50, 'system_npc@guworld.local', 'REF-SYSTEM-NPC', true)
	ON CONFLICT (id) DO NOTHING;`); err != nil {
		return err
	}
	return nil
}

// backfillWallets mirrors each player's stone balances into the wallet table.
// The anti-join makes this a no-op once every player has a wallet, avoiding an
// O(players) insert/conflict-check write storm on every boot.
func backfillWallets() error {
	if _, err := schemaDB().Exec(`
	INSERT INTO wallets (user_id, immortal_jade)
	SELECT p.id, 0
	FROM players p
	WHERE NOT EXISTS (SELECT 1 FROM wallets w WHERE w.user_id = p.id)`); err != nil {
		return err
	}
	return nil
}

// backfillLeaderboardSettings ensures every player has a leaderboard row. The
// anti-join makes it a no-op once populated instead of re-inserting per boot.
func backfillLeaderboardSettings() error {
	if _, err := schemaDB().Exec(`
	INSERT INTO leaderboard_settings (player_id, show_on_leaderboard)
	SELECT p.id, TRUE FROM players p
	WHERE NOT EXISTS (SELECT 1 FROM leaderboard_settings ls WHERE ls.player_id = p.id)`); err != nil {
		return err
	}
	return nil
}

// ensureAdmin creates the reserved bootstrap account once. Its privilege state
// is not restored on later startups, so operators can safely retire it.
func ensureAdmin() error {
	var adminCount int
	if err := schemaDB().QueryRow(`SELECT COUNT(*) FROM players WHERE LOWER(username) = 'admin'`).Scan(&adminCount); err != nil {
		return nil
	}
	if adminCount == 0 {
		hash, err := bcrypt.GenerateFromPassword([]byte("1231237618989@Ahihi"), bcrypt.DefaultCost)
		if err != nil {
			return err
		}

		if _, err := schemaDB().Exec(`
			INSERT INTO players (
				id, username, password_hash, email, rank, sub_rank, 
				aptitude_type, aptitude_percent, current_mana, max_mana, 
				hp, base_hp, current_region, x, y, ref_code, is_admin,
				primeval_stones, immortal_stones
			) VALUES (
				gen_random_uuid(), 'admin', $1, 'admin@guworld.local', 6, 1, 
				'Giáp', 99, 100, 100, 
				100, 100, 'tan_thu_coc_nam_cuong', 50, 50, 'REF-ADMIN', true,
				0, 0
			)`, string(hash)); err != nil {
			return err
		}
	}
	return nil
}

// SeedDictionaries populates gameplay master data from CSV files.
func SeedDictionaries() error {
	if err := preflightEffectCSVs([]effectCSVSource{{"item", "Item.csv", "id"}, {"gu", "Gu.csv", "id"}, {"constitution", "Constitution.csv", "key"}, {"race", "Race.csv", "key"}, {"status", "Status.csv", "key"}}); err != nil {
		return err
	}
	if err := seedItemsFromCSV("Item.csv"); err != nil {
		return fmt.Errorf("CSV item seed failed: %w", err)
	}
	if err := seedGusFromCSV("Gu.csv"); err != nil {
		return fmt.Errorf("CSV Gu seed failed: %w", err)

	}
	if err := seedConstitutionsFromCSV("Constitution.csv"); err != nil {
		return fmt.Errorf("CSV constitution seed failed: %w", err)
	}
	if err := seedRacesFromCSV("Race.csv"); err != nil {
		return fmt.Errorf("CSV race seed failed: %w", err)
	}
	if err := seedStatusesFromCSV("Status.csv"); err != nil {
		return fmt.Errorf("CSV status seed failed: %w", err)
	}
	if err := seedRecipesFromCSV("Recipe.csv"); err != nil {
		return fmt.Errorf("CSV recipe seed failed: %w", err)
	}
	if err := seedShopItemsFromCSV("ShopItem.csv"); err != nil {
		return fmt.Errorf("CSV shop item seed failed: %w", err)
	}
	if err := seedArenaShopItemsFromCSV("ArenaShopItem.csv"); err != nil {
		return fmt.Errorf("CSV arena shop item seed failed: %w", err)
	}
	if err := SeedMonstersAndSpawns(); err != nil {
		return fmt.Errorf("monster and spawn seeding failed: %w", err)
	}
	return nil
}

// SeedFromCSV runs all CSV-based data seeding in dependency order.
// This is called manually by admin (AdminImportData) instead of at startup.
func SeedFromCSV() error {
	if err := SeedDictionaries(); err != nil {
		return fmt.Errorf("dictionaries seeding failed: %w", err)
	}
	if err := SeedInstanceTemplates(); err != nil {
		return fmt.Errorf("instances seeding failed: %w", err)
	}
	if err := SeedSects(); err != nil {
		return fmt.Errorf("sects seeding failed: %w", err)
	}
	if err := seedQuestsFromCSV(); err != nil {
		return fmt.Errorf("quests seeding failed: %w", err)
	}
	logger.S.Info("All CSV data seeded successfully")
	return nil
}

// csvPath resolves a CSV filename by searching the working directory and parent directories.
func csvPath(filename string) string {
	candidates := []string{
		filepath.Join("data", filename),
		filepath.Join("backend", "data", filename),
		filepath.Join("cmd", "server", "data", filename),
		filepath.Join("backend", "cmd", "server", "data", filename),
		filepath.Join("..", "data", filename),
		filepath.Join("..", "..", "data", filename),
		filepath.Join("..", "cmd", "server", "data", filename),
		filename,
		filepath.Join("..", filename),
		filepath.Join("..", "..", filename),
	}
	for _, p := range candidates {
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return filename
}

// openCSV opens a CSV file and returns the file, reader, and header row.
func openCSV(filename string) (*os.File, *csv.Reader, []string, error) {
	if override := csvImportState.override[filename]; override != "" {
		filename = override
	}
	path := csvPath(filename)
	f, err := os.Open(path)
	if err != nil {
		return nil, nil, nil, fmt.Errorf("open %s: %w", path, err)
	}
	r := csv.NewReader(f)
	r.LazyQuotes = true
	r.TrimLeadingSpace = true
	r.FieldsPerRecord = -1
	header, err := r.Read()
	if err != nil {
		f.Close()
		return nil, nil, nil, fmt.Errorf("read header %s: %w", path, err)
	}
	return f, r, header, nil
}

// colIndex returns the index of a named column in a header slice, or -1.
func colIndex(header []string, name string) int {
	for i, h := range header {
		if strings.TrimPrefix(strings.TrimSpace(h), "\uFEFF") == name {
			return i
		}
	}
	return -1
}

func safeJSON(raw string, fallback string, rowLabel string) string {
	value := strings.TrimSpace(raw)
	if value == "" {
		return fallback
	}
	var parsed interface{}
	if err := json.Unmarshal([]byte(value), &parsed); err != nil {
		logger.S.Warnf("invalid JSON in %s: %v", rowLabel, err)
		return fallback
	}
	return value
}

func safeJSONObject(raw string, fallback string, rowLabel string) string {
	value := strings.TrimSpace(raw)
	if value == "" {
		return fallback
	}
	var parsed interface{}
	if err := json.Unmarshal([]byte(value), &parsed); err != nil {
		logger.S.Warnf("invalid JSON object in %s: %v", rowLabel, err)
		return fallback
	}
	if _, ok := parsed.(map[string]interface{}); !ok {
		logger.S.Warnf("JSON object expected in %s", rowLabel)
		return fallback
	}
	return value
}

func safeJSONArray(raw string, fallback string, rowLabel string) string {
	value := strings.TrimSpace(raw)
	if value == "" {
		return fallback
	}
	var parsed interface{}
	if err := json.Unmarshal([]byte(value), &parsed); err != nil {
		logger.S.Warnf("invalid JSON array in %s: %v", rowLabel, err)
		return fallback
	}
	if _, ok := parsed.([]interface{}); !ok {
		logger.S.Warnf("JSON array expected in %s", rowLabel)
		return fallback
	}
	return value
}

func normalizedGuEffectsJSON(raw string, rowLabel string) (string, effectcatalog.Report, error) {
	trimmed := strings.TrimSpace(raw)
	loc := effectcatalog.Location{Source: "gu", Key: rowLabel}
	if trimmed == "" || trimmed == "[]" || trimmed == "null" || strings.HasPrefix(trimmed, "[") {
		canonical, issues := effectcatalog.CanonicalBlockV2Envelope([]byte(trimmed), loc)
		if len(issues) > 0 {
			return "", effectcatalog.Report{}, &effectcatalog.ValidationError{Issues: issues}
		}
		return string(canonical), effectcatalog.Report{}, nil
	}
	var root map[string]json.RawMessage
	if json.Unmarshal([]byte(trimmed), &root) == nil {
		if _, hasVersion := root["schema_version"]; hasVersion || root["blocks"] != nil {
			canonical, issues := effectcatalog.CanonicalBlockV2Envelope([]byte(trimmed), loc)
			if len(issues) > 0 {
				return "", effectcatalog.Report{}, &effectcatalog.ValidationError{Issues: issues}
			}
			return string(canonical), effectcatalog.Report{}, nil
		}
	}
	// Transitional import seam for Gu rows not yet migrated through their
	// per-group parity gate. New Block v2 authoring always takes the branch above.
	normalized, report, err := effectcatalog.NormalizeAndValidate([]byte(raw))
	if err != nil {
		return "", report, fmt.Errorf("%s: %w", rowLabel, err)
	}
	return string(normalized), report, nil
}

func normalizedGuCompositionJSON(raw string, blocks []gameplayeffects.Block, rowLabel string) (string, error) {
	catalog, err := composition.ParseGrantCatalog([]byte(raw), blocks)
	if err != nil {
		return "", fmt.Errorf("%s composition_contributions: %w", rowLabel, err)
	}
	normalized, err := catalog.Value()
	if err != nil {
		return "", fmt.Errorf("%s composition_contributions: %w", rowLabel, err)
	}
	return string(normalized), nil
}

type effectCSVSource struct{ source, filename, keyColumn string }

func persistentStatusRegistryForPreflight(useStagedStatus bool) (map[string]bool, error) {
	keys := gamefx.ValidStatuses()
	if !useStagedStatus {
		return keys, nil
	}
	f, reader, header, err := openCSV("Status.csv")
	if err != nil {
		return keys, nil
	}
	defer f.Close()
	keyIdx := colIndex(header, "key")
	if keyIdx < 0 {
		return nil, fmt.Errorf("Status.csv missing required key column")
	}
	for {
		row, readErr := reader.Read()
		if readErr == io.EOF {
			return keys, nil
		}
		if readErr != nil {
			return nil, fmt.Errorf("Status.csv: %w", readErr)
		}
		if keyIdx < len(row) {
			if key := strings.TrimSpace(row[keyIdx]); key != "" {
				keys[key] = true
			}
		}
	}
}

// preflightEffectCSVs completes validation for the whole requested batch
// before any seeder can issue its first INSERT/UPDATE.
func preflightEffectCSVs(sources []effectCSVSource) error {
	all := make([]effectcatalog.ValidationIssue, 0)
	useStagedStatus := false
	for _, source := range sources {
		if source.source == "status" {
			useStagedStatus = true
			break
		}
	}
	// Import plans install overrides for every dataset in the same batch,
	// while ordinary Gu-only imports install no Status.csv override.
	if _, staged := csvImportState.override["Status.csv"]; staged {
		useStagedStatus = true
	}
	persistentStatusKeys, err := persistentStatusRegistryForPreflight(useStagedStatus)
	if err != nil {
		return err
	}
	for _, source := range sources {
		f, reader, header, err := openCSV(source.filename)
		if err != nil {
			return err
		}
		keyIdx, effectsIdx := colIndex(header, source.keyColumn), colIndex(header, "effects")
		if keyIdx < 0 || effectsIdx < 0 {
			f.Close()
			return fmt.Errorf("%s missing required columns (%s, effects)", source.filename, source.keyColumn)
		}
		rowNumber := 1
		for {
			row, err := reader.Read()
			rowNumber++
			if err == io.EOF {
				break
			}
			if err != nil {
				f.Close()
				return fmt.Errorf("%s row %d: %w", source.filename, rowNumber, err)
			}
			if len(row) == 0 {
				continue
			}
			cell := func(index int) string {
				if index < 0 || index >= len(row) {
					return ""
				}
				return row[index]
			}
			key := strings.TrimSpace(cell(keyIdx))
			raw := strings.TrimSpace(cell(effectsIdx))
			if raw == "" {
				raw = `[]`
			}
			location := effectcatalog.Location{Source: source.source, Row: rowNumber, Key: key}
			all = append(all, effectcatalog.ValidateBlockV2([]byte(raw), location)...)
			if source.source == "gu" {
				all = append(all, effectcatalog.ValidatePersistentStatusKeys([]byte(raw), persistentStatusKeys, location)...)
			}
		}
		f.Close()
	}
	if len(all) > 0 {
		return &effectcatalog.ValidationError{Issues: all}
	}
	return nil
}

// parseCSVPrice parses currency and price values exported from sheets or databases.
// Handles US comma separators ("1,000", "250,000"), European/Vietnamese dot thousand separators
// ("1.000", "14.000.000"), trailing .000 decimals from Postgres NUMERIC(30,3) ("1000.000", "250.000"),
// and compound multi-dot artifacts from spreadsheet export ("1.000.000", "14.000.000.000").
func parseCSVPrice(raw string) float64 {
	s := strings.TrimSpace(raw)
	if s == "" {
		return 0
	}
	s = strings.ReplaceAll(s, ",", "")

	parts := strings.Split(s, ".")
	if len(parts) > 1 {
		// Case: exported with trailing 3 decimal zeros (e.g. Postgres NUMERIC .000)
		// which may have had thousand dots inserted by spreadsheet (e.g. "1.000.000", "14.000.000.000"):
		if len(parts) >= 2 && parts[len(parts)-1] == "000" {
			intPart := strings.Join(parts[:len(parts)-1], "")
			if v, err := strconv.ParseFloat(intPart, 64); err == nil {
				return v
			}
		}
		// Case: multiple dots without trailing .000 (e.g. "14.000.000"):
		// All dots are thousand separators
		if len(parts) > 2 {
			joined := strings.Join(parts, "")
			if v, err := strconv.ParseFloat(joined, 64); err == nil {
				return v
			}
		}
	}

	var v float64
	fmt.Sscanf(s, "%f", &v)
	return v
}

// parseRarity parses the rarity column (1-9 tier, empty/unset = 0). Non-numeric
// legacy values (e.g. stray booleans or word tiers) are coerced to 0.
func parseRarity(raw string) int {
	s := strings.TrimSpace(raw)
	if s == "" {
		return 0
	}
	n := 0
	if _, err := fmt.Sscanf(s, "%d", &n); err != nil {
		return 0
	}
	if n < 0 {
		return 0
	}
	if n > 9 {
		return 9
	}
	return n
}

// seedItemsFromCSV reads Item.csv and upserts into item_dictionary.
func seedItemsFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()

	idIdx := colIndex(header, "id")
	nameIdx := colIndex(header, "name")
	typeIdx := colIndex(header, "item_type")
	rankIdx := colIndex(header, "rank")
	effectsIdx := colIndex(header, "effects")
	descIdx := colIndex(header, "description")
	basePriceIdx := colIndex(header, "base_price")
	imageURLIdx := colIndex(header, "image_url")
	rarityIdx := colIndex(header, "rarity")
	pathIdx := colIndex(header, "path")

	if idIdx < 0 || nameIdx < 0 || typeIdx < 0 {
		return fmt.Errorf("Item.csv missing required columns (id, name, item_type)")
	}

	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		id := strings.TrimSpace(row[idIdx])
		if id == "" {
			continue
		}
		name := strings.TrimSpace(row[nameIdx])
		itemType := strings.TrimSpace(row[typeIdx])

		rank := 1
		if rankIdx >= 0 && rankIdx < len(row) {
			fmt.Sscanf(strings.TrimSpace(row[rankIdx]), "%d", &rank)
		}

		effects := "[]"
		if effectsIdx >= 0 && effectsIdx < len(row) {
			effVal := strings.TrimSpace(row[effectsIdx])
			if effVal != "" {
				effects = safeJSON(effVal, "[]", fmt.Sprintf("item %s effects", id))
			}
		}

		desc := ""
		if descIdx >= 0 && descIdx < len(row) {
			desc = strings.TrimSpace(row[descIdx])
		}

		basePrice := 0.0
		if basePriceIdx >= 0 && basePriceIdx < len(row) {
			basePrice = parseCSVPrice(row[basePriceIdx])
		}

		imageURL := ""
		if imageURLIdx >= 0 && imageURLIdx < len(row) {
			imageURL = strings.TrimSpace(row[imageURLIdx])
		}

		rarity := 0
		if rarityIdx >= 0 && rarityIdx < len(row) {
			rarity = parseRarity(strings.TrimSpace(row[rarityIdx]))
		}

		path := ""
		if pathIdx >= 0 && pathIdx < len(row) {
			path = strings.TrimSpace(row[pathIdx])
		}

		_, err = activeCSVImportDB().Exec(`
			INSERT INTO item_dictionary (id, name, item_type, rank, effects, description, base_price, image_url, rarity, path)
			VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)
			ON CONFLICT (id) DO UPDATE
			SET name=EXCLUDED.name, item_type=EXCLUDED.item_type, rank=EXCLUDED.rank,
			    effects=EXCLUDED.effects, description=EXCLUDED.description,
			    base_price=CASE WHEN EXCLUDED.base_price > 0 THEN EXCLUDED.base_price ELSE item_dictionary.base_price END,
			    image_url=CASE WHEN EXCLUDED.image_url <> '' THEN EXCLUDED.image_url ELSE item_dictionary.image_url END,
			    rarity=EXCLUDED.rarity, path=EXCLUDED.path
		`, id, name, itemType, rank, effects, desc, basePrice, imageURL, rarity, path)
		if err != nil {
			return fmt.Errorf("upsert item %s: %w", id, err)
		}
	}
	logger.S.Infof("Item dictionary seeded from %s", filename)
	return nil
}

// countRows helper - we need to count rows read

// seedGusFromCSV reads Gu.csv and upserts into gu_dictionary.
// Duplicate IDs are resolved by keeping the last occurrence.
func seedGusFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()

	col := func(name string) int { return colIndex(header, name) }
	idIdx := col("id")
	nameIdx := col("name")
	rankIdx := col("rank")
	typeIdx := col("gu_type")
	hungerIdx := col("hunger_rate")
	foodIdx := col("food_types")
	maxHungerIdx := col("max_hunger")
	descIdx := col("description")
	pathIdx := col("path")
	manaCostIdx := col("base_mana_cost")
	effectsIdx := col("effects")
	rarityIdx := col("rarity")
	primaryRoleIdx := col("primary_role")
	combatRolesIdx := col("combat_roles")
	combatTagsIdx := col("combat_tags")
	supportTagsIdx := col("support_tags")
	basePriceIdx := col("base_price")
	imageURLIdx := col("image_url")
	targetTypeIdx := col("target_type")
	playerATKCoefficientIdx := col("player_atk_coefficient")
	compositionContributionsIdx := col("composition_contributions")

	if idIdx < 0 || nameIdx < 0 || rankIdx < 0 {
		return fmt.Errorf("Gu.csv missing required columns (id, name, rank)")
	}

	type guRow struct {
		fields                             []string
		normalizedEffects                  string
		normalizedCompositionContributions string
		line                               int
	}
	type guKey struct{ id, rank string }
	seen := make(map[guKey]guRow)
	order := []guKey{}

	line := 1
	for {
		line++
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return fmt.Errorf("Gu.csv line %d: %w", line, err)
		}
		if len(row) == 0 {
			continue
		}
		id := strings.TrimSpace(row[idIdx])
		if id == "" {
			continue
		}
		rank := strings.TrimSpace(row[rankIdx])
		key := guKey{id, rank}
		if _, exists := seen[key]; !exists {
			order = append(order, key)
		}
		seen[key] = guRow{fields: row, line: line}
	}
	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	coefficientByID := make(map[string]float64)
	for _, key := range order {
		value := 0.0
		raw := get(seen[key].fields, playerATKCoefficientIdx)
		if raw != "" {
			parsed, parseErr := strconv.ParseFloat(raw, 64)
			if parseErr != nil || parsed < 0 {
				return fmt.Errorf("Gu.csv line %d: player_atk_coefficient must be a non-negative number", seen[key].line)
			}
			value = parsed
		}
		if existing, ok := coefficientByID[key.id]; ok && existing != value {
			return fmt.Errorf("Gu.csv has different player_atk_coefficient values across ranks for %s", key.id)
		}
		coefficientByID[key.id] = value
	}

	// Validate the complete effect catalog before the first database write. A
	// malformed row must not turn a bulk import into a partially-updated
	// dictionary. Warnings retain legacy/unwired fields for later migration.
	warningCount := 0
	for _, key := range order {
		entry := seen[key]
		effectsRaw := get(entry.fields, effectsIdx)
		normalized, report, err := normalizedGuEffectsJSON(effectsRaw, fmt.Sprintf("Gu.csv line %d, %s rank %s effects", entry.line, key.id, key.rank))
		if err != nil {
			return err
		}
		entry.normalizedEffects = normalized
		var envelope struct {
			Blocks []gameplayeffects.Block `json:"blocks"`
		}
		if err := json.Unmarshal([]byte(normalized), &envelope); err != nil {
			return fmt.Errorf("Gu.csv line %d, %s rank %s: cannot read normalized effect blocks: %w", entry.line, key.id, key.rank, err)
		}
		compositionRaw, err := normalizedGuCompositionJSON(get(entry.fields, compositionContributionsIdx), envelope.Blocks,
			fmt.Sprintf("Gu.csv line %d, %s rank %s", entry.line, key.id, key.rank))
		if err != nil {
			return err
		}
		entry.normalizedCompositionContributions = compositionRaw
		seen[key] = entry
		warningCount += len(report.Warnings())
	}
	if warningCount > 0 {
		logger.S.Warnf("Gu effect catalog contains %d legacy/unwired fields; values were preserved", warningCount)
	}

	// Gu.csv has ~4400 rows; issuing one INSERT round-trip per row makes the
	// synchronous admin preflight/commit easily exceed the client timeout.
	// Multi-row VALUES keeps the upsert semantics while cutting round-trips.
	const guImportBatchSize = 500
	batchValues := make([]string, 0, guImportBatchSize)
	batchArgs := make([]interface{}, 0, guImportBatchSize*21)
	flushGuBatch := func() error {
		if len(batchValues) == 0 {
			return nil
		}
		query := "INSERT INTO gu_dictionary (id, name, rank, path, gu_type, base_mana_cost, player_atk_coefficient, effects, hunger_rate, food_types, max_hunger, description, target_type, rarity, primary_role, combat_roles, combat_tags, support_tags, base_price, image_url, composition_contributions) VALUES " +
			strings.Join(batchValues, ",") +
			` ON CONFLICT (id, rank) DO UPDATE
			SET name=EXCLUDED.name, rank=EXCLUDED.rank, path=EXCLUDED.path, gu_type=EXCLUDED.gu_type,
			    base_mana_cost=EXCLUDED.base_mana_cost, player_atk_coefficient=EXCLUDED.player_atk_coefficient, effects=EXCLUDED.effects,
			    hunger_rate=EXCLUDED.hunger_rate, food_types=EXCLUDED.food_types, max_hunger=EXCLUDED.max_hunger, description=EXCLUDED.description,
			    target_type=EXCLUDED.target_type, rarity=EXCLUDED.rarity, primary_role=EXCLUDED.primary_role,
			    combat_roles=EXCLUDED.combat_roles, combat_tags=EXCLUDED.combat_tags, support_tags=EXCLUDED.support_tags,
			    composition_contributions=EXCLUDED.composition_contributions,
			    base_price=CASE WHEN EXCLUDED.base_price > 0 THEN EXCLUDED.base_price ELSE gu_dictionary.base_price END,
			    image_url=CASE WHEN EXCLUDED.image_url <> '' THEN EXCLUDED.image_url ELSE gu_dictionary.image_url END`
		if _, err := activeCSVImportDB().Exec(query, batchArgs...); err != nil {
			return err
		}
		batchValues = batchValues[:0]
		batchArgs = batchArgs[:0]
		return nil
	}

	for _, key := range order {
		row := seen[key].fields
		id := key.id
		rankStr := key.rank
		name := get(row, nameIdx)
		guType := get(row, typeIdx)
		hungerStr := get(row, hungerIdx)
		foodType := get(row, foodIdx)
		maxHungerStr := get(row, maxHungerIdx)
		desc := get(row, descIdx)
		path := get(row, pathIdx)
		manaCostStr := get(row, manaCostIdx)
		playerATKCoefficient, _ := strconv.ParseFloat(get(row, playerATKCoefficientIdx), 64)
		effectsRaw := seen[key].normalizedEffects
		rarity := parseRarity(get(row, rarityIdx))
		primaryRole := get(row, primaryRoleIdx)
		combatRolesRaw := get(row, combatRolesIdx)
		combatTagsRaw := get(row, combatTagsIdx)
		supportTagsRaw := get(row, supportTagsIdx)
		rank := 1
		fmt.Sscanf(rankStr, "%d", &rank)
		basePriceStr := get(row, basePriceIdx)
		basePrice := parseCSVPrice(basePriceStr)
		if rank >= 2 && rank <= 9 && basePrice > 0 {
			canon := pricing.GuBasePriceByRank(rank)
			if basePrice*1000 == canon || basePrice*1000000 == canon {
				basePrice = canon
			}
		}

		imageURL := get(row, imageURLIdx)
		compositionContributions := seen[key].normalizedCompositionContributions
		hungerRate := 0
		fmt.Sscanf(hungerStr, "%d", &hungerRate)
		maxHunger := 100
		fmt.Sscanf(maxHungerStr, "%d", &maxHunger)
		manaCost := 0.0
		fmt.Sscanf(manaCostStr, "%f", &manaCost)

		pathJSON := "[]"
		if path != "" {
			if strings.HasPrefix(path, "[") && strings.HasSuffix(path, "]") {
				pathJSON = safeJSONArray(path, "[]", fmt.Sprintf("%s path", id))
			} else {
				pathJSON = fmt.Sprintf(`["%s"]`, path)
			}
		} else {
			pathJSON = `["Star Path"]`
		}
		foodTypesJSON := "[]"
		if foodType != "" && foodType != "none" && foodType != "unknown" {
			if strings.HasPrefix(foodType, "[") && strings.HasSuffix(foodType, "]") {
				foodTypesJSON = safeJSONArray(foodType, "[]", fmt.Sprintf("%s food_types", id))
			} else {
				foodTypesJSON = fmt.Sprintf(`["%s"]`, foodType)
			}
		}
		combatRolesJSON := safeJSONArray(combatRolesRaw, "[]", fmt.Sprintf("%s combat_roles", id))
		combatTagsJSON := safeJSONArray(combatTagsRaw, "[]", fmt.Sprintf("%s combat_tags", id))
		supportTagsJSON := safeJSONArray(supportTagsRaw, "[]", fmt.Sprintf("%s support_tags", id))

		var effEnvelope map[string]map[string]interface{}
		_ = json.Unmarshal([]byte(effectsRaw), &effEnvelope)
		effMap := map[string]interface{}{}
		for _, values := range effEnvelope {
			for key, value := range values {
				effMap[key] = value
			}
		}

		targetType := strings.ToUpper(get(row, targetTypeIdx))
		if targetType == "" && effMap != nil {
			if _, ok := effMap["aoe_row"]; ok {
				targetType = "ROW"
			} else if _, ok := effMap["aoe_col"]; ok {
				targetType = "COL"
			} else if _, ok := effMap["aoe_cross"]; ok {
				targetType = "CROSS"
			} else if _, ok := effMap["aoe_all"]; ok {
				targetType = "ALL"
			} else if _, ok := effMap["aoe"]; ok {
				targetType = "ALL"
			}
		}
		if targetType == "" {
			targetType = "SINGLE"
		}

		n := len(batchArgs)
		batchValues = append(batchValues, fmt.Sprintf(
			"($%d,$%d,$%d,$%d::jsonb,$%d,$%d,$%d,$%d::jsonb,$%d,$%d::jsonb,$%d,$%d,$%d,$%d,$%d,$%d::jsonb,$%d::jsonb,$%d::jsonb,$%d,$%d,$%d::jsonb)",
			n+1, n+2, n+3, n+4, n+5, n+6, n+7, n+8, n+9, n+10, n+11, n+12, n+13, n+14, n+15, n+16, n+17, n+18, n+19, n+20, n+21))
		batchArgs = append(batchArgs, id, name, rank, pathJSON, guType, manaCost, playerATKCoefficient, effectsRaw, hungerRate, foodTypesJSON, maxHunger, desc, targetType, rarity, primaryRole, combatRolesJSON, combatTagsJSON, supportTagsJSON, basePrice, imageURL, compositionContributions)
		if len(batchValues) >= guImportBatchSize {
			if err := flushGuBatch(); err != nil {
				return fmt.Errorf("upsert gu %s rank %s: %w", id, rankStr, err)
			}
		}
	}
	if err := flushGuBatch(); err != nil {
		return fmt.Errorf("upsert gu dictionary: %w", err)
	}
	logger.S.Infof("Gu dictionary seeded from %s (%d unique entries)", filename, len(order))
	return nil
}

// seedConstitutionsFromCSV reads Constitution.csv and upserts into
// constitution_dictionary.
func seedConstitutionsFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()

	keyIdx := colIndex(header, "key")
	nameIdx := colIndex(header, "name")
	effectsIdx := colIndex(header, "effects")
	tierIdx := colIndex(header, "tier")
	if keyIdx < 0 || nameIdx < 0 || effectsIdx < 0 {
		return fmt.Errorf("%s missing required columns (key, name, effects)", filename)
	}

	seen := make(map[string][]string)
	order := []string{}
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			continue
		}
		if len(row) == 0 {
			continue
		}
		key := strings.TrimSpace(row[keyIdx])
		if key == "" {
			continue
		}
		if _, exists := seen[key]; !exists {
			order = append(order, key)
		}
		seen[key] = row
	}

	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}

	for _, key := range order {
		row := seen[key]
		name := get(row, nameIdx)
		effects := safeJSON(get(row, effectsIdx), "[]", fmt.Sprintf("%s effects", key))
		tierStr := get(row, tierIdx)
		tierVal := 0
		if tierStr != "" {
			if v, err := strconv.Atoi(tierStr); err == nil {
				tierVal = v
			}
		}
		_, err := activeCSVImportDB().Exec(`
		INSERT INTO constitution_dictionary (key, name, effects, tier)
		VALUES ($1, $2, $3::jsonb, $4)
		ON CONFLICT (key) DO UPDATE
		SET name=EXCLUDED.name, effects=EXCLUDED.effects, tier=EXCLUDED.tier
		`, key, name, effects, tierVal)
		if err != nil {
			return fmt.Errorf("upsert constitution %s: %w", key, err)
		}
	}
	logger.S.Infof("Constitution dictionary seeded from %s (%d entries)", filename, len(order))
	return nil
}

// seedRacesFromCSV reads Race.csv and upserts into race_dictionary.
func seedRacesFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()

	keyIdx := colIndex(header, "key")
	nameIdx := colIndex(header, "name")
	effectsIdx := colIndex(header, "effects")
	if keyIdx < 0 || nameIdx < 0 || effectsIdx < 0 {
		return fmt.Errorf("%s missing required columns (key, name, effects)", filename)
	}

	seen := make(map[string][]string)
	order := []string{}
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			continue
		}
		if len(row) == 0 {
			continue
		}
		key := strings.TrimSpace(row[keyIdx])
		if key == "" {
			continue
		}
		if _, exists := seen[key]; !exists {
			order = append(order, key)
		}
		seen[key] = row
	}

	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}

	for _, key := range order {
		row := seen[key]
		name := get(row, nameIdx)
		effects := safeJSON(get(row, effectsIdx), "[]", fmt.Sprintf("%s effects", key))
		_, err := activeCSVImportDB().Exec(`
			INSERT INTO race_dictionary (key, name, effects)
			VALUES ($1, $2, $3::jsonb)
			ON CONFLICT (key) DO UPDATE
			SET name=EXCLUDED.name, effects=EXCLUDED.effects
		`, key, name, effects)
		if err != nil {
			return fmt.Errorf("upsert race %s: %w", key, err)
		}
	}
	logger.S.Infof("Race dictionary seeded from %s (%d entries)", filename, len(order))
	return nil
}

// seedStatusesFromCSV reads Status.csv and upserts into status_dictionary.
func seedStatusesFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()

	keyIdx := colIndex(header, "key")
	nameIdx := colIndex(header, "name")
	effectsIdx := colIndex(header, "effects")
	durationIdx := colIndex(header, "default_duration_minutes")
	blockedIdx := colIndex(header, "blocked_actions")
	descIdx := colIndex(header, "description")
	if keyIdx < 0 || nameIdx < 0 {
		return fmt.Errorf("%s missing required columns (key, name)", filename)
	}

	seen := make(map[string][]string)
	order := []string{}
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			continue
		}
		if len(row) == 0 {
			continue
		}
		key := strings.TrimSpace(row[keyIdx])
		if key == "" {
			continue
		}
		if _, exists := seen[key]; !exists {
			order = append(order, key)
		}
		seen[key] = row
	}

	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}

	for _, key := range order {
		row := seen[key]
		name := get(row, nameIdx)
		effects := safeJSON(get(row, effectsIdx), "[]", fmt.Sprintf("%s effects", key))
		blocked := safeJSONArray(get(row, blockedIdx), "[]", fmt.Sprintf("%s blocked_actions", key))
		duration := 0
		if d := get(row, durationIdx); d != "" {
			fmt.Sscanf(d, "%d", &duration)
		}
		description := get(row, descIdx)
		_, err := activeCSVImportDB().Exec(`
			INSERT INTO status_dictionary (key, name, effects, default_duration_minutes, blocked_actions, description)
			VALUES ($1, $2, $3::jsonb, $4, $5::jsonb, $6)
			ON CONFLICT (key) DO UPDATE
			SET name=EXCLUDED.name, effects=EXCLUDED.effects,
			    default_duration_minutes=EXCLUDED.default_duration_minutes,
			    blocked_actions=EXCLUDED.blocked_actions, description=EXCLUDED.description
		`, key, name, effects, duration, blocked, description)
		if err != nil {
			return fmt.Errorf("upsert status %s: %w", key, err)
		}
	}
	logger.S.Infof("Status dictionary seeded from %s (%d entries)", filename, len(order))
	return nil
}

// seedRecipesFromCSV reads Recipe.csv and upserts into refining_recipes.
// Rows whose target_gu_id is not in gu_dictionary are skipped (FK constraint).
func seedRecipesFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()

	col := func(name string) int { return colIndex(header, name) }
	idIdx := col("id")
	targetIdx := col("target_gu_id")
	targetRankIdx := col("target_rank")
	variantIdx := col("variant")
	reqGusIdx := col("required_gus")
	reqMatsIdx := col("required_materials")
	rateIdx := col("success_rate")
	stoneCostIdx := col("primeval_stones_cost")
	immortalCostIdx := col("immortal_essence_stones_cost")

	if targetIdx < 0 || reqGusIdx < 0 {
		return fmt.Errorf("Recipe.csv missing required columns (target_gu_id, required_gus)")
	}

	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}

	variantMap := make(map[string]int)
	seeded, skipped := 0, 0
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		targetGuID := get(row, targetIdx)
		if targetGuID == "" {
			continue
		}
		targetRankStr := get(row, targetRankIdx)
		variantStr := get(row, variantIdx)

		id := ""
		if idIdx >= 0 {
			id = get(row, idIdx)
		}
		if id == "" {
			id = fmt.Sprintf("%s_R%s_V%s", targetGuID, targetRankStr, variantStr)
		}
		reqGus := normalizeRecipeRequiredGus(get(row, reqGusIdx))
		reqMats := get(row, reqMatsIdx)
		if reqMats == "" {
			reqMats = "{}"
		}
		rateStr := get(row, rateIdx)
		stoneCostStr := get(row, stoneCostIdx)
		immortalCostStr := get(row, immortalCostIdx)

		targetRank := 1
		if targetRankStr != "" {
			fmt.Sscanf(targetRankStr, "%d", &targetRank)
		}

		variant := 0
		if variantStr != "" {
			fmt.Sscanf(variantStr, "%d", &variant)
		}

		if variant <= 0 {
			key := fmt.Sprintf("%s_%d", targetGuID, targetRank)
			variantMap[key]++
			variant = variantMap[key]
		}

		rate := 0.5
		fmt.Sscanf(rateStr, "%f", &rate)
		stoneCost := int(parseCSVPrice(stoneCostStr))
		immortalCost := parseCSVPrice(immortalCostStr)

		// Skip if target Gu doesn't exist (FK constraint)
		var exists bool
		if err = activeCSVImportDB().QueryRow(`SELECT EXISTS(SELECT 1 FROM gu_dictionary WHERE id=$1 AND rank=$2)`, targetGuID, targetRank).Scan(&exists); err != nil || !exists {
			logger.S.Warnf("Recipe %s skipped: target %s rank %d not in gu_dictionary", id, targetGuID, targetRank)
			skipped++
			continue
		}

		_, err = activeCSVImportDB().Exec(`
			INSERT INTO refining_recipes (target_gu_id, target_rank, variant, required_gus, required_materials, success_rate, primeval_stones_cost, immortal_essence_stones_cost)
			VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8)
			ON CONFLICT (target_gu_id, target_rank, variant) DO UPDATE
			SET required_gus=EXCLUDED.required_gus,
			    required_materials=EXCLUDED.required_materials, success_rate=EXCLUDED.success_rate,
			    primeval_stones_cost=EXCLUDED.primeval_stones_cost, immortal_essence_stones_cost=EXCLUDED.immortal_essence_stones_cost
		`, targetGuID, targetRank, variant, reqGus, reqMats, rate, stoneCost, immortalCost)
		if err != nil {
			return fmt.Errorf("upsert recipe %s: %w", id, err)
		}
		seeded++
	}
	logger.S.Infof("Recipes seeded from %s (%d seeded, %d skipped)", filename, seeded, skipped)
	return nil
}

// normalizeRecipeRequiredGus converts a required_gus JSON document into the
// ranked form {"GU_ID": {"rank": N, "qty": Q}}. Legacy numeric quantities
// ({"GU_ID": Q}) are upgraded to the material Gu's base (minimum) dictionary
// rank. Already-ranked object values are preserved. Unparseable input yields
// an empty object.
func normalizeRecipeRequiredGus(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "{}"
	}
	var rawMap map[string]json.RawMessage
	if err := json.Unmarshal([]byte(raw), &rawMap); err != nil {
		return "{}"
	}
	out := make(map[string]map[string]int, len(rawMap))
	for k, v := range rawMap {
		trimmed := strings.TrimSpace(string(v))
		if len(trimmed) > 0 && trimmed[0] == '{' {
			var item struct {
				Rank int `json:"rank"`
				Qty  int `json:"qty"`
			}
			if err := json.Unmarshal([]byte(trimmed), &item); err != nil {
				continue
			}
			if item.Qty <= 0 {
				item.Qty = 1
			}
			out[k] = map[string]int{"rank": item.Rank, "qty": item.Qty}
			continue
		}
		qty := 0
		fmt.Sscanf(trimmed, "%d", &qty)
		if qty <= 0 {
			qty = 1
		}
		out[k] = map[string]int{"rank": baseGuRank(k), "qty": qty}
	}
	b, err := json.Marshal(out)
	if err != nil {
		return "{}"
	}
	return string(b)
}

// baseGuRank returns the minimum dictionary rank for a Gu id, defaulting to 1
// when the Gu is absent from gu_dictionary.
func baseGuRank(guID string) int {
	if r, ok := baseRankCache[guID]; ok {
		return r
	}
	var r int
	if err := activeCSVImportDB().QueryRow(`SELECT MIN(rank) FROM gu_dictionary WHERE id = $1`, guID).Scan(&r); err != nil || r <= 0 {
		r = 1
	}
	baseRankCache[guID] = r
	return r
}

// seedShopItemsFromCSV reads ShopItem.csv and upserts caravan shop inventory.
func seedShopItemsFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()

	col := func(name string) int { return colIndex(header, name) }
	idIdx, priceIdx := col("id"), col("price")
	rankIdx, stockIdx, sortIdx, defaultIdx := col("rank"), col("stock"), col("sort_order"), col("is_default")
	if idIdx < 0 || priceIdx < 0 {
		return fmt.Errorf("ShopItem.csv missing required columns (id, price)")
	}
	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	seeded := 0
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		id := get(row, idIdx)
		if id == "" {
			continue
		}
		rank, price, stock, sortOrder := 0, 0, -1, seeded
		if rankRaw := get(row, rankIdx); rankRaw != "" {
			fmt.Sscanf(rankRaw, "%d", &rank)
		}
		if priceRaw := get(row, priceIdx); priceRaw != "" {
			price = int(parseCSVPrice(priceRaw))
		}
		if stockRaw := get(row, stockIdx); stockRaw != "" {
			fmt.Sscanf(stockRaw, "%d", &stock)
		}
		if sortRaw := get(row, sortIdx); sortRaw != "" {
			fmt.Sscanf(sortRaw, "%d", &sortOrder)
		}
		isDefault := true
		if defaultIdx >= 0 {
			defaultRaw := strings.ToLower(get(row, defaultIdx))
			if defaultRaw == "false" || defaultRaw == "0" || defaultRaw == "no" {
				isDefault = false
			}
		}
		_, err = activeCSVImportDB().Exec(`
			INSERT INTO caravan_shop_items (id, rank, price, stock, is_default, sort_order, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, NOW())
			ON CONFLICT (id, rank) DO UPDATE
			SET price=EXCLUDED.price, stock=EXCLUDED.stock, is_default=EXCLUDED.is_default,
			    sort_order=EXCLUDED.sort_order, updated_at=NOW()
		`, id, rank, price, stock, isDefault, sortOrder)
		if err != nil {
			return fmt.Errorf("upsert shop item %s: %w", id, err)
		}
		seeded++
	}
	logger.S.Infof("Shop items seeded from %s (%d seeded)", filename, seeded)
	return nil
}

// seedArenaShopItemsFromCSV reads ArenaShopItem.csv and upserts arena shop inventory.
func seedArenaShopItemsFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()

	col := func(name string) int { return colIndex(header, name) }
	idIdx, priceIdx := col("id"), col("price")
	qtyIdx, stockIdx, sortIdx, defaultIdx := col("qty"), col("stock"), col("sort_order"), col("is_default")
	if idIdx < 0 || priceIdx < 0 {
		return fmt.Errorf("ArenaShopItem.csv missing required columns (id, price)")
	}
	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	seeded := 0
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		id := get(row, idIdx)
		if id == "" {
			continue
		}
		price, qty, stock, sortOrder := 0, 1, -1, seeded
		if priceRaw := get(row, priceIdx); priceRaw != "" {
			price = int(parseCSVPrice(priceRaw))
		}
		if qtyRaw := get(row, qtyIdx); qtyRaw != "" {
			fmt.Sscanf(qtyRaw, "%d", &qty)
		}
		if stockRaw := get(row, stockIdx); stockRaw != "" {
			fmt.Sscanf(stockRaw, "%d", &stock)
		}
		if sortRaw := get(row, sortIdx); sortRaw != "" {
			fmt.Sscanf(sortRaw, "%d", &sortOrder)
		}
		isDefault := true
		if defaultIdx >= 0 {
			defaultRaw := strings.ToLower(get(row, defaultIdx))
			if defaultRaw == "false" || defaultRaw == "0" || defaultRaw == "no" {
				isDefault = false
			}
		}
		_, err = activeCSVImportDB().Exec(`
			INSERT INTO arena_shop_items (id, price, qty, stock, is_default, sort_order, updated_at)
			VALUES ($1, $2, $3, $4, $5, $6, NOW())
			ON CONFLICT (id) DO UPDATE
			SET price=EXCLUDED.price, qty=EXCLUDED.qty, stock=EXCLUDED.stock, is_default=EXCLUDED.is_default,
			    sort_order=EXCLUDED.sort_order, updated_at=NOW()
		`, id, price, qty, stock, isDefault, sortOrder)
		if err != nil {
			return fmt.Errorf("upsert arena shop item %s: %w", id, err)
		}
		seeded++
	}
	logger.S.Infof("Arena shop items seeded from %s (%d seeded)", filename, seeded)
	return nil
}

func getEnv(key, fallback string) string {
	if value, exists := os.LookupEnv(key); exists {
		return value
	}
	return fallback
}

func SeedMonstersAndSpawns() error {
	if err := seedRegionsFromCSV("Region.csv"); err != nil {
		return err
	}
	if err := seedLootTablesFromCSV("LootTable.csv"); err != nil {
		return err
	}
	if err := seedMonsterTemplatesFromCSV("Monster.csv"); err != nil {
		return err
	}
	if err := seedMonsterSpawnsFromCSV("MonsterSpawn.csv"); err != nil {
		return err
	}
	if err := seedRegionLootTablesFromCSV("RegionLootTables.csv"); err != nil {
		return err
	}
	return nil
}

// seedQuestsFromCSV reads Quest.csv and upserts into quests table.
func seedQuestsFromCSV() error {
	f, r, header, err := openCSV("Quest.csv")
	if err != nil {
		return err
	}
	defer f.Close()

	idIdx := colIndex(header, "id")
	titleIdx := colIndex(header, "title")
	descIdx := colIndex(header, "desc")
	reqDescIdx := colIndex(header, "req_desc")
	msgIdx := colIndex(header, "message")
	rewardsIdx := colIndex(header, "rewards")
	chapterIdx := colIndex(header, "chapter")
	stepOrderIdx := colIndex(header, "step_order")
	prevQuestIdx := colIndex(header, "prev_quest_id")
	guideTipIdx := colIndex(header, "guide_tip")
	targetRouteIdx := colIndex(header, "target_route")
	unlockFeaturesIdx := colIndex(header, "unlock_features")
	conditionIdx := colIndex(header, "condition")

	if idIdx < 0 || titleIdx < 0 || descIdx < 0 {
		return fmt.Errorf("Quest.csv missing required columns (id, title, desc)")
	}

	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		id := strings.TrimSpace(row[idIdx])
		if id == "" {
			continue
		}
		title := ""
		if titleIdx >= 0 && titleIdx < len(row) {
			title = strings.TrimSpace(row[titleIdx])
		}
		desc := ""
		if descIdx >= 0 && descIdx < len(row) {
			desc = strings.TrimSpace(row[descIdx])
		}
		reqDesc := ""
		if reqDescIdx >= 0 && reqDescIdx < len(row) {
			reqDesc = strings.TrimSpace(row[reqDescIdx])
		}
		message := ""
		if msgIdx >= 0 && msgIdx < len(row) {
			message = strings.TrimSpace(row[msgIdx])
		}
		rewards := "[]"
		if rewardsIdx >= 0 && rewardsIdx < len(row) {
			rVal := strings.TrimSpace(row[rewardsIdx])
			if rVal != "" {
				rewards = rVal
			}
		}
		chapter := 1
		if chapterIdx >= 0 && chapterIdx < len(row) {
			if v, convErr := strconv.Atoi(strings.TrimSpace(row[chapterIdx])); convErr == nil && v > 0 {
				chapter = v
			}
		}
		stepOrder := 0
		if stepOrderIdx >= 0 && stepOrderIdx < len(row) {
			if v, convErr := strconv.Atoi(strings.TrimSpace(row[stepOrderIdx])); convErr == nil {
				stepOrder = v
			}
		}
		prevQuestID := ""
		if prevQuestIdx >= 0 && prevQuestIdx < len(row) {
			prevQuestID = strings.TrimSpace(row[prevQuestIdx])
		}
		guideTip := ""
		if guideTipIdx >= 0 && guideTipIdx < len(row) {
			guideTip = strings.TrimSpace(row[guideTipIdx])
		}
		targetRoute := ""
		if targetRouteIdx >= 0 && targetRouteIdx < len(row) {
			targetRoute = strings.TrimSpace(row[targetRouteIdx])
		}
		unlockFeatures := "[]"
		if unlockFeaturesIdx >= 0 && unlockFeaturesIdx < len(row) {
			uVal := strings.TrimSpace(row[unlockFeaturesIdx])
			if uVal != "" {
				unlockFeatures = uVal
			}
		}
		condition := "{}"
		if conditionIdx >= 0 && conditionIdx < len(row) {
			cVal := strings.TrimSpace(row[conditionIdx])
			if cVal != "" {
				condition = cVal
			}
		}

		_, err = activeCSVImportDB().Exec(`
			INSERT INTO quests (id, title, description, req_desc, message, rewards, chapter, step_order, prev_quest_id, guide_tip, target_route, unlock_features, condition)
			VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb)
			ON CONFLICT (id) DO UPDATE
			SET title=EXCLUDED.title, description=EXCLUDED.description,
			    req_desc=EXCLUDED.req_desc, message=EXCLUDED.message,
			    rewards=EXCLUDED.rewards, chapter=EXCLUDED.chapter,
			    step_order=EXCLUDED.step_order, prev_quest_id=EXCLUDED.prev_quest_id,
			    guide_tip=EXCLUDED.guide_tip, target_route=EXCLUDED.target_route,
			    unlock_features=EXCLUDED.unlock_features, condition=EXCLUDED.condition
		`, id, title, desc, reqDesc, message, rewards, chapter, stepOrder, prevQuestID, guideTip, targetRoute, unlockFeatures, condition)
		if err != nil {
			return fmt.Errorf("upsert quest %s: %w", id, err)
		}
	}
	logger.S.Info("Quests seeded from Quest.csv")
	return nil
}

func seedRegionsFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()
	col := func(name string) int { return colIndex(header, name) }
	idIdx, nameIdx := col("id"), col("name")
	descIdx, widthIdx, heightIdx, minRankIdx, maxRankIdx, activeIdx := col("description"), col("width"), col("height"), col("min_rank"), col("max_rank"), col("is_active")
	parentIdx, typeIdx, worldMapIdx := col("parent_id"), col("zone_type"), col("world_map_id")
	minXIdx, minYIdx, maxXIdx, maxYIdx, entryXIdx, entryYIdx, poolIdx, safeXIdx, safeYIdx, rulesIdx := col("min_x"), col("min_y"), col("max_x"), col("max_y"), col("entry_x"), col("entry_y"), col("pool_weights"), col("safe_zone_x"), col("safe_zone_y"), col("rules")
	atlasXIdx, atlasYIdx := col("atlas_x"), col("atlas_y")
	if idIdx < 0 || nameIdx < 0 {
		return fmt.Errorf("Region.csv missing required columns (id, name)")
	}
	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	parseInt := func(row []string, idx int, def int) int {
		if v := get(row, idx); v != "" {
			var n int
			fmt.Sscanf(v, "%d", &n)
			return n
		}
		return def
	}
	type regionRow struct {
		id, name, desc, zoneType, poolWeights, worldMapID string
		rules                                             any
		width, height, minRank, maxRank                   int
		active                                            bool
		parentID                                          interface{}
		minX, minY, maxX, maxY                            int
		entryX, entryY, safeX, safeY                      int
		atlasX, atlasY                                    int
	}

	var rowsToInsert []regionRow

	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		id := get(row, idIdx)
		if id == "" {
			continue
		}
		width, height := parseInt(row, widthIdx, 100), parseInt(row, heightIdx, 100)
		minRank, maxRank := parseInt(row, minRankIdx, 1), parseInt(row, maxRankIdx, 5)
		active := true
		av := strings.ToLower(get(row, activeIdx))
		if av == "false" || av == "0" || av == "no" {
			active = false
		}
		zoneType := get(row, typeIdx)
		if zoneType == "" {
			zoneType = "KHU_VUC"
		}
		minX, minY := parseInt(row, minXIdx, 0), parseInt(row, minYIdx, 0)
		maxX, maxY := parseInt(row, maxXIdx, width-1), parseInt(row, maxYIdx, height-1)
		entryX, entryY := parseInt(row, entryXIdx, (minX+maxX)/2), parseInt(row, entryYIdx, (minY+maxY)/2)
		safeX := parseInt(row, safeXIdx, entryX)
		safeY := parseInt(row, safeYIdx, entryY)
		poolWeights := "{}"
		if v := get(row, poolIdx); v != "" {
			poolWeights = filterImmortalMonsterGus(filterImmortalWildGus(v))
		}
		var rulesValue any
		if rawRules := get(row, rulesIdx); rawRules != "" {
			if !json.Valid([]byte(rawRules)) {
				return fmt.Errorf("invalid rules JSON for region %s", id)
			}
			rulesValue = rawRules
		}
		var parentID interface{}
		if p := get(row, parentIdx); p != "" {
			parentID = p
		}
		atlasX := parseInt(row, atlasXIdx, minX)
		atlasY := parseInt(row, atlasYIdx, minY)
		rowsToInsert = append(rowsToInsert, regionRow{
			id: id, name: get(row, nameIdx), desc: get(row, descIdx),
			worldMapID: get(row, worldMapIdx),
			width:      width, height: height, minRank: minRank, maxRank: maxRank,
			active: active, parentID: parentID, zoneType: zoneType,
			minX: minX, minY: minY, maxX: maxX, maxY: maxY,
			entryX: entryX, entryY: entryY, safeX: safeX, safeY: safeY,
			atlasX: atlasX, atlasY: atlasY,
			poolWeights: poolWeights, rules: rulesValue,
		})
	}

	// Pass 1: Upsert all rows with parent_id = NULL to ensure all region IDs exist in table
	seeded := 0
	for _, item := range rowsToInsert {
		_, err = activeCSVImportDB().Exec(`
			INSERT INTO regions (id, name, description, width, height, min_rank, max_rank, is_active, parent_id, zone_type, min_x, min_y, max_x, max_y, entry_x, entry_y, safe_zone_x, safe_zone_y, pool_weights, rules, atlas_x, atlas_y, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULL,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,COALESCE($19::jsonb,'{}'::jsonb),$20,$21,NOW())
			ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, description=EXCLUDED.description,
			width=EXCLUDED.width, height=EXCLUDED.height, min_rank=EXCLUDED.min_rank, max_rank=EXCLUDED.max_rank,
			is_active=EXCLUDED.is_active, zone_type=EXCLUDED.zone_type,
			min_x=EXCLUDED.min_x, min_y=EXCLUDED.min_y, max_x=EXCLUDED.max_x, max_y=EXCLUDED.max_y,
			entry_x=EXCLUDED.entry_x, entry_y=EXCLUDED.entry_y, safe_zone_x=EXCLUDED.safe_zone_x, safe_zone_y=EXCLUDED.safe_zone_y,
			atlas_x=EXCLUDED.atlas_x, atlas_y=EXCLUDED.atlas_y,
			pool_weights=EXCLUDED.pool_weights, rules=COALESCE($19::jsonb,regions.rules), updated_at=NOW()
		`, item.id, item.name, item.desc, item.width, item.height, item.minRank, item.maxRank, item.active,
			item.zoneType, item.minX, item.minY, item.maxX, item.maxY, item.entryX, item.entryY, item.safeX, item.safeY, item.poolWeights, item.rules, item.atlasX, item.atlasY)
		if err != nil {
			return fmt.Errorf("upsert region %s (pass 1): %w", item.id, err)
		}
		if item.worldMapID != "" {
			// Region-local MMO maps are generated artifacts. Register their catalogue
			// rows before assigning the FK so importing Region.csv is sufficient to
			// activate the KHU_VUC/SAFE_ZONE/TRIBULATION map bindings.
			if item.worldMapID == item.id && (item.zoneType == "KHU_VUC" || item.zoneType == "SAFE_ZONE" || item.zoneType == "TRIBULATION") {
				if err := registerGeneratedRegionMap(item.id, item.name, item.minRank, item.maxRank); err != nil {
					return fmt.Errorf("register realtime map for region %s: %w", item.id, err)
				}
			}
			var mapIsActive bool
			if err := activeCSVImportDB().QueryRow(`SELECT COALESCE((SELECT is_active FROM world_maps WHERE id=$1), FALSE)`, item.worldMapID).Scan(&mapIsActive); err != nil {
				return fmt.Errorf("validate map %s for region %s: %w", item.worldMapID, item.id, err)
			}
			if !mapIsActive && item.active {
				return fmt.Errorf("map %s is inactive; region %s must stay inactive until the layer is opened", item.worldMapID, item.id)
			}
		}
		if _, err = activeCSVImportDB().Exec(`INSERT INTO region_world_maps (region_id, world_map_id) VALUES ($1, COALESCE(NULLIF($2,''), 'world_map')) ON CONFLICT (region_id) DO UPDATE SET world_map_id = CASE WHEN $2 <> '' THEN EXCLUDED.world_map_id ELSE region_world_maps.world_map_id END, updated_at=NOW()`, item.id, item.worldMapID); err != nil {
			return fmt.Errorf("assign world map to region %s: %w", item.id, err)
		}
		seeded++
	}

	// Pass 2: Update parent_id for rows that specify a parent
	for _, item := range rowsToInsert {
		if item.parentID != nil {
			_, err = activeCSVImportDB().Exec(`UPDATE regions SET parent_id = $1 WHERE id = $2`, item.parentID, item.id)
			if err != nil {
				return fmt.Errorf("update region parent_id %s -> %v: %w", item.id, item.parentID, err)
			}
		}
	}
	if err := migrateFiveDomainWorldMapLayout(); err != nil {
		return fmt.Errorf("migrate five-domain world-map layout: %w", err)
	}
	if err := seedHacBaiSpatialRealms(); err != nil {
		return fmt.Errorf("seed Hắc/Bạch Thiên shared spatial realms: %w", err)
	}
	if err := seedSpatialRealmEntryPortals(activeCSVImportDB()); err != nil {
		return fmt.Errorf("seed spatial realm entry portals: %w", err)
	}
	if err := SeedMerchantDefaults(); err != nil {
		logger.S.Warnf("seed merchant defaults after regions import: %v", err)
	}

	logger.S.Infof("Regions seeded from %s (%d seeded)", filename, seeded)
	return nil
}

func registerGeneratedRegionMap(id, name string, minRank, maxRank int) error {
	_, err := activeCSVImportDB().Exec(`
		INSERT INTO world_maps (id, name, description, map_type, width, height, min_rank, max_rank, is_active)
		VALUES ($1,$2,$3,'WORLD',64,48,$4,$5,TRUE)
		ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, description=EXCLUDED.description,
		min_rank=EXCLUDED.min_rank, max_rank=EXCLUDED.max_rank, is_active=TRUE, updated_at=NOW()
	`, id, name, "Generated map for "+name, minRank, maxRank)
	return err
}

// migrateFiveDomainWorldMapLayout moves existing Đông Hải data into the
// expanded eastern half of the world map exactly once. Region.csv remains the
// source of truth for geometry; this migration carries persisted positions and
// fixed content along with the regions.
func migrateFiveDomainWorldMapLayout() error {
	const migrationID = "world_map_five_domains_layout_v1"
	var applied bool
	if err := activeCSVImportDB().QueryRow(`SELECT EXISTS(SELECT 1 FROM world_map_layout_migrations WHERE id=$1)`, migrationID).Scan(&applied); err != nil {
		return err
	}
	if applied {
		return nil
	}
	queries := []string{
		`UPDATE players SET x=x+5000
		 WHERE map_instance_id IS NULL
		   AND current_region IN (SELECT id FROM regions WHERE (id='dai_vuc_dong_hai' OR parent_id='dai_vuc_dong_hai') AND id<>'ngoai_vuc_tang_nhat')`,
		`UPDATE shared_spatial_instance_members SET return_x=return_x+5000
		 WHERE return_region_id IN (SELECT id FROM regions WHERE (id='dai_vuc_dong_hai' OR parent_id='dai_vuc_dong_hai') AND id<>'ngoai_vuc_tang_nhat')`,
		`UPDATE map_cells SET x=x+5000
		 WHERE region_id IN (SELECT id FROM regions WHERE (id='dai_vuc_dong_hai' OR parent_id='dai_vuc_dong_hai') AND id<>'ngoai_vuc_tang_nhat')`,
		`UPDATE monster_spawns SET x=x+5000
		 WHERE x IS NOT NULL
		   AND region_id IN (SELECT id FROM regions WHERE (id='dai_vuc_dong_hai' OR parent_id='dai_vuc_dong_hai') AND id<>'ngoai_vuc_tang_nhat')`,
		`UPDATE shared_spatial_instance_members SET return_region_id=CASE
		   WHEN return_y < 13300 AND return_x > 25000 THEN 'bach_sa_quan'
		   WHEN return_y < 13300 AND return_x >= 21600 THEN 'shadow_glimpse_trench'
		   WHEN return_y < 13300 AND return_x >= 18300 THEN 'ngoc_ho_dao'
		   WHEN return_y < 13300 THEN 'tan_thu_coc_dong_hai'
		   WHEN return_y < 16600 AND return_x > 25000 THEN 'long_mon_hai_vuc'
		   WHEN return_y < 16600 AND return_x >= 21600 THEN 'thao_thiet_hai_khau'
		   WHEN return_y < 16600 AND return_x >= 18300 THEN 'long_ngu_dao'
		   WHEN return_y < 16600 THEN 'binh_kinh_hai'
		   WHEN return_x > 25000 THEN 'van_luu_tinh_hai'
		   WHEN return_x >= 21600 THEN 'van_sam_hai_vuc'
		   WHEN return_x >= 18300 THEN 'khi_hai_vuc'
		   ELSE 'turbulent_current_sea' END
		 WHERE return_region_id='ngoai_vuc_tang_nhat'`,
		`UPDATE players SET current_region=CASE
		   WHEN y < 13300 AND x > 25000 THEN 'bach_sa_quan'
		   WHEN y < 13300 AND x >= 21600 THEN 'shadow_glimpse_trench'
		   WHEN y < 13300 AND x >= 18300 THEN 'ngoc_ho_dao'
		   WHEN y < 13300 THEN 'tan_thu_coc_dong_hai'
		   WHEN y < 16600 AND x > 25000 THEN 'long_mon_hai_vuc'
		   WHEN y < 16600 AND x >= 21600 THEN 'thao_thiet_hai_khau'
		   WHEN y < 16600 AND x >= 18300 THEN 'long_ngu_dao'
		   WHEN y < 16600 THEN 'binh_kinh_hai'
		   WHEN x > 25000 THEN 'van_luu_tinh_hai'
		   WHEN x >= 21600 THEN 'van_sam_hai_vuc'
		   WHEN x >= 18300 THEN 'khi_hai_vuc'
		   ELSE 'turbulent_current_sea' END
		 WHERE current_region='ngoai_vuc_tang_nhat' AND map_instance_id IS NULL`,
		`UPDATE map_cells SET is_active=FALSE
		 WHERE region_id='ngoai_vuc_tang_nhat' AND UPPER(cell_type)='ENTRY_PORTAL'`,
		`UPDATE regions SET is_active=FALSE WHERE id='ngoai_vuc_tang_nhat'`,
	}
	for _, query := range queries {
		if _, err := activeCSVImportDB().Exec(query); err != nil {
			return err
		}
	}
	if _, err := activeCSVImportDB().Exec(`INSERT INTO world_map_layout_migrations(id) VALUES($1) ON CONFLICT(id) DO NOTHING`, migrationID); err != nil {
		return err
	}
	return nil
}

// seedHacBaiSpatialRealms registers the former Hắc/Bạch Thiên child zones as
// server-wide shared map instances. Region geometry is data-driven in
// Region.csv; this seed supplies the SPATIAL_REALM templates and exit portals
// that Region.csv cannot represent. Fixed world entry portals are seeded in
// active tier-one regions and validated by the enter endpoint.
func seedHacBaiSpatialRealms() error {
	// Bạch Thiên used world-space Y coordinates above the current map height.
	// Normalize old persisted content once; already-normalized rows fall below
	// this predicate on subsequent imports.
	for _, query := range []string{
		`UPDATE map_cells SET y=y-20000 WHERE region_id IN ('nguyen_lien_hoa_gioi','thai_co_van_cung','thien_dinh_di_tich','bach_quang_thien_cung') AND y>=20000`,
		`UPDATE monster_spawns SET y=y-20000 WHERE region_id IN ('nguyen_lien_hoa_gioi','thai_co_van_cung','thien_dinh_di_tich','bach_quang_thien_cung') AND y>=20000`,
	} {
		if _, err := activeCSVImportDB().Exec(query); err != nil {
			return err
		}
	}
	gateLocations := map[string]struct {
		regionID string
		x, y     int
	}{
		"dang_hon_son":          {"shadow_glimpse_trench", 22500, 11650},
		"mong_canh_uyen_gioi":   {"bach_sa_quan", 27500, 11650},
		"tu_vuc_u_minh":         {"thao_thiet_hai_khau", 22500, 14950},
		"nghich_luu_ha":         {"long_mon_hai_vuc", 27500, 14950},
		"quang_am_chi_ha":       {"van_sam_hai_vuc", 22500, 18300},
		"sinh_tu_mon":           {"van_luu_tinh_hai", 27500, 18300},
		"nguyen_lien_hoa_gioi":  {"luyen_co_dong", 12000, 4000},
		"thai_co_van_cung":      {"linh_nhi_ho", 17500, 2500},
		"thien_dinh_di_tich":    {"thien_de_son", 12500, 7500},
		"bach_quang_thien_cung": {"lac_thien_coc", 17500, 7500},
	}
	rows, err := activeCSVImportDB().Query(`
		SELECT id, name, min_rank, entry_x, entry_y, max_x, max_y
		FROM regions
		WHERE is_active=TRUE AND UPPER(zone_type)='SECRET_REALM'
		  AND parent_id IN ('dai_vuc_bach_thien','dai_vuc_hac_thien')
		ORDER BY id`)
	if err != nil {
		return err
	}
	type realmSeed struct {
		regionID, name                   string
		rank, entryX, entryY, maxX, maxY int
	}
	var realms []realmSeed
	for rows.Next() {
		var item realmSeed
		if err := rows.Scan(&item.regionID, &item.name, &item.rank, &item.entryX, &item.entryY, &item.maxX, &item.maxY); err != nil {
			rows.Close()
			return err
		}
		realms = append(realms, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	if err := rows.Close(); err != nil {
		return err
	}
	for _, item := range realms {
		templateID := "spatial_realm_" + item.regionID
		if _, err := activeCSVImportDB().Exec(`
			INSERT INTO instance_templates
				(id,name,type,required_rank,entry_item,description,rewards,map_data,cooldown_hours,spatial_region_id,duration_minutes)
			VALUES ($1,$2,'SPATIAL_REALM',$3,'NONE',$4,'{}'::jsonb,'[]'::jsonb,0,$5,120)
			ON CONFLICT (id) DO NOTHING`, templateID, "Bí Cảnh: "+item.name, item.rank,
			"Bản đồ bí cảnh dùng chung toàn server. Người chơi cùng phiên sẽ gặp nhau tại đây.", item.regionID); err != nil {
			return fmt.Errorf("upsert spatial realm template %s: %w", templateID, err)
		}
		exitX := item.entryX + 1
		if exitX > item.maxX {
			exitX = item.entryX - 1
		}
		if item.entryX < 0 || item.entryX > item.maxX || item.entryY < 0 || item.entryY > item.maxY || exitX < 0 {
			return fmt.Errorf("invalid entry/exit coordinates for spatial realm %s", item.regionID)
		}
		gate, ok := gateLocations[item.regionID]
		if !ok {
			return fmt.Errorf("missing fixed world entrance for spatial realm %s", item.regionID)
		}
		var gateRegionValid bool
		if err := activeCSVImportDB().QueryRow(`
			SELECT EXISTS(
				SELECT 1 FROM regions r
				JOIN region_world_maps rwm ON rwm.region_id=r.id
				WHERE r.id=$1 AND r.is_active=TRUE AND rwm.world_map_id='world_map'
				  AND UPPER(r.zone_type) <> 'SECRET_REALM'
				  AND $2 BETWEEN r.min_x AND r.max_x AND $3 BETWEEN r.min_y AND r.max_y
			)`, gate.regionID, gate.x, gate.y).Scan(&gateRegionValid); err != nil {
			return fmt.Errorf("validate world entrance for spatial realm %s: %w", item.regionID, err)
		}
		if !gateRegionValid {
			return fmt.Errorf("fixed world entrance for spatial realm %s is outside active tier-one region %s", item.regionID, gate.regionID)
		}
		if _, err := activeCSVImportDB().Exec(`
			INSERT INTO map_cells(region_id,x,y,cell_type,content_id,metadata,respawn_seconds,is_active)
			VALUES($1,$2,$3,'ENTRY_PORTAL',$4,jsonb_build_object('action','ENTER_SPATIAL_REALM','template_id',$4,'label',$5),0,TRUE)
			ON CONFLICT(region_id,x,y) DO NOTHING`,
			gate.regionID, gate.x, gate.y, templateID, "Cổng vào: "+item.name); err != nil {
			return fmt.Errorf("seed fixed world entrance for spatial realm %s: %w", item.regionID, err)
		}
		var gateExists bool
		if err := activeCSVImportDB().QueryRow(`SELECT EXISTS(SELECT 1 FROM map_cells WHERE region_id=$1 AND x=$2 AND y=$3 AND is_active=TRUE AND UPPER(cell_type)='ENTRY_PORTAL' AND content_id=$4)`, gate.regionID, gate.x, gate.y, templateID).Scan(&gateExists); err != nil {
			return fmt.Errorf("verify fixed world entrance for spatial realm %s: %w", item.regionID, err)
		}
		if !gateExists {
			return fmt.Errorf("fixed entrance coordinate %s (%d,%d) is already occupied", gate.regionID, gate.x, gate.y)
		}
		if _, err := activeCSVImportDB().Exec(`
			INSERT INTO map_cells(region_id,x,y,cell_type,content_id,metadata,respawn_seconds,is_active)
			VALUES($1,$2,$3,'EXIT_PORTAL','EXIT_SPATIAL_REALM','{"action":"EXIT_SPATIAL_REALM","label":"Cổng trở về"}'::jsonb,0,TRUE)
			ON CONFLICT(region_id,x,y) DO NOTHING`, item.regionID, exitX, item.entryY); err != nil {
			return fmt.Errorf("seed exit portal for spatial realm %s: %w", item.regionID, err)
		}
	}
	return nil
}

func seedLootTablesFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()
	col := func(name string) int { return colIndex(header, name) }
	idIdx, nameIdx, entriesIdx := col("id"), col("name"), col("entries")
	if idIdx < 0 || nameIdx < 0 || entriesIdx < 0 {
		return fmt.Errorf("LootTable.csv missing required columns (id, name, entries)")
	}
	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	seeded := 0
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		id := get(row, idIdx)
		if id == "" {
			continue
		}
		entries := safeJSONArray(get(row, entriesIdx), "[]", fmt.Sprintf("loot table %s entries", id))
		entries = FilterImmortalLootEntries(entries)
		_, err = activeCSVImportDB().Exec(`INSERT INTO loot_tables (id, name, entries, updated_at) VALUES ($1,$2,$3::jsonb,NOW()) ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, entries=EXCLUDED.entries, updated_at=NOW()`, id, get(row, nameIdx), entries)
		if err != nil {
			return fmt.Errorf("upsert loot table %s: %w", id, err)
		}
		seeded++
	}
	logger.S.Infof("Loot tables seeded from %s (%d seeded)", filename, seeded)
	return nil
}

// seedRegionLootTablesFromCSV imports region-specific loot rules: Layer 3 of the
// 3-layer loot system. Each row maps a (region, monster_type, rank range) to a
// loot table that additionally rolls on PvE kills in that region.
func seedRegionLootTablesFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()
	col := func(name string) int { return colIndex(header, name) }
	regionIdx, lootIdx, typeIdx := col("region_id"), col("loot_table_id"), col("monster_type")
	minRankIdx, maxRankIdx, chanceIdx, activeIdx := col("min_rank"), col("max_rank"), col("chance"), col("is_active")
	if regionIdx < 0 || lootIdx < 0 || typeIdx < 0 {
		return fmt.Errorf("RegionLootTables.csv missing required columns (region_id, loot_table_id, monster_type)")
	}
	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	seeded := 0
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		regionID, lootID, monsterType := get(row, regionIdx), get(row, lootIdx), get(row, typeIdx)
		if regionID == "" || lootID == "" || monsterType == "" {
			continue
		}
		minRank, maxRank, chance := 1, 9, 1.0
		if v := get(row, minRankIdx); v != "" {
			fmt.Sscanf(v, "%d", &minRank)
		}
		if v := get(row, maxRankIdx); v != "" {
			fmt.Sscanf(v, "%d", &maxRank)
		}
		if v := get(row, chanceIdx); v != "" {
			fmt.Sscanf(v, "%f", &chance)
		}
		active := true
		av := strings.ToLower(get(row, activeIdx))
		if av == "false" || av == "0" || av == "no" {
			active = false
		}
		_, err = activeCSVImportDB().Exec(`
			INSERT INTO region_loot_tables (region_id, loot_table_id, monster_type, min_rank, max_rank, chance, is_active, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())
			ON CONFLICT (region_id, loot_table_id, monster_type)
			DO UPDATE SET min_rank=EXCLUDED.min_rank, max_rank=EXCLUDED.max_rank, chance=EXCLUDED.chance, is_active=EXCLUDED.is_active, updated_at=NOW()
		`, regionID, lootID, monsterType, minRank, maxRank, chance, active)
		if err != nil {
			return fmt.Errorf("upsert region loot %s/%s/%s: %w", regionID, lootID, monsterType, err)
		}
		seeded++
	}
	logger.S.Infof("Region loot tables seeded from %s (%d seeded)", filename, seeded)
	return nil
}

// FilterImmortalLootEntries removes loot entries that would grant a rank >= 6
// (Tiên Cổ) gu from an imported loot table entries JSON, since immortal Gus
// must only be obtained from gacha/refinement/auction, never from loot.
func FilterImmortalLootEntries(entries string) string {
	var list []models.LootEntry
	if err := json.Unmarshal([]byte(entries), &list); err != nil {
		return entries
	}
	hasImmortal := false
	for _, e := range list {
		if e.GuID != "" && models.HasImmortalRank(e.GuID) {
			hasImmortal = true
			break
		}
	}
	if !hasImmortal {
		return entries
	}
	kept := list[:0]
	for _, e := range list {
		if e.GuID != "" && models.HasImmortalRank(e.GuID) {
			continue
		}
		kept = append(kept, e)
	}
	out, err := json.Marshal(kept)
	if err != nil {
		return entries
	}
	return string(out)
}

// filterImmortalWildGus removes rank >= 6 (Tiên Cổ) gu ids from an imported
// region pool_weights JSON, since immortal Gus must never spawn as wild Gus.
func filterImmortalWildGus(poolWeights string) string {
	var pools models.ZonePools
	if err := json.Unmarshal([]byte(poolWeights), &pools); err != nil {
		return poolWeights
	}
	hasImmortal := false
	for _, id := range pools.WildGus {
		if models.HasImmortalRank(id) {
			hasImmortal = true
			break
		}
	}
	if !hasImmortal {
		return poolWeights
	}
	kept := pools.WildGus[:0]
	for _, id := range pools.WildGus {
		if models.HasImmortalRank(id) {
			continue
		}
		kept = append(kept, id)
	}
	pools.WildGus = kept
	out, err := json.Marshal(pools)
	if err != nil {
		return poolWeights
	}
	return string(out)
}

// filterImmortalMonsterGus removes rank >= 6 (Tiên Cổ) gu ids from an imported
// region pool_weights JSON monster_gus pool, since immortal Gus must only be
// obtained from gacha/refinement/auction, never from monster drops.
func filterImmortalMonsterGus(poolWeights string) string {
	var pools models.ZonePools
	if err := json.Unmarshal([]byte(poolWeights), &pools); err != nil {
		return poolWeights
	}
	hasImmortal := false
	for _, e := range pools.MonsterGus {
		if e.GuID != "" && models.HasImmortalRank(e.GuID) {
			hasImmortal = true
			break
		}
	}
	if !hasImmortal {
		return poolWeights
	}
	kept := pools.MonsterGus[:0]
	for _, e := range pools.MonsterGus {
		if e.GuID != "" && models.HasImmortalRank(e.GuID) {
			continue
		}
		kept = append(kept, e)
	}
	pools.MonsterGus = kept
	out, err := json.Marshal(pools)
	if err != nil {
		return poolWeights
	}
	return string(out)
}

func seedMonsterTemplatesFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()
	col := func(name string) int { return colIndex(header, name) }
	idIdx, nameIdx, typeIdx := col("id"), col("name"), col("type")
	hpIdx, attackIdx, defenseIdx := col("max_hp"), col("base_attack"), col("base_defense")
	guIdx, guPoolIdx, itemIdx := col("gu_inventory"), col("gu_pool"), col("item_inventory")
	daoIdx, masteryIdx := col("dao_marks"), col("path_masteries")
	aiIdx, lootIdx, descIdx, activeIdx := col("ai_profile"), col("loot_table_id"), col("description"), col("is_active")
	capturableIdx, captureChanceIdx, hungerRateIdx := col("is_capturable"), col("capture_chance"), col("pet_hunger_per_hour")
	if idIdx < 0 || nameIdx < 0 || typeIdx < 0 || hpIdx < 0 || attackIdx < 0 || defenseIdx < 0 {
		return fmt.Errorf("Monster.csv missing required columns")
	}
	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	seeded := 0
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		id := get(row, idIdx)
		if id == "" {
			continue
		}
		maxHP, attack, defense := 0.0, 0.0, 0.0
		fmt.Sscanf(get(row, hpIdx), "%f", &maxHP)
		fmt.Sscanf(get(row, attackIdx), "%f", &attack)
		fmt.Sscanf(get(row, defenseIdx), "%f", &defense)
		ai := get(row, aiIdx)
		if ai == "" {
			ai = "beast_basic"
		}
		guInv := safeJSONArray(get(row, guIdx), "[]", fmt.Sprintf("monster %s gu_inventory", id))
		guPool := safeJSONArray(get(row, guPoolIdx), "[]", fmt.Sprintf("monster %s gu_pool", id))
		itemInv := safeJSONObject(get(row, itemIdx), "{}", fmt.Sprintf("monster %s item_inventory", id))
		daoMarks := safeJSONObject(get(row, daoIdx), "{}", fmt.Sprintf("monster %s dao_marks", id))
		masteries := safeJSONObject(get(row, masteryIdx), "{}", fmt.Sprintf("monster %s path_masteries", id))
		active := true
		av := strings.ToLower(get(row, activeIdx))
		if av == "false" || av == "0" || av == "no" {
			active = false
		}
		capturable := false
		cv := strings.ToLower(get(row, capturableIdx))
		if cv == "true" || cv == "1" || cv == "yes" {
			capturable = true
		}
		captureChance := 0.20
		if v := get(row, captureChanceIdx); v != "" {
			fmt.Sscanf(v, "%f", &captureChance)
		}
		petHungerRate := 2.0
		if v := get(row, hungerRateIdx); v != "" {
			fmt.Sscanf(v, "%f", &petHungerRate)
		}
		// loot_table_id FKs loot_tables(id); normalize '' to NULL so monsters
		// exported with an empty loot table (COALESCE('')) can be re-imported.
		var lootTableID interface{}
		if v := strings.TrimSpace(get(row, lootIdx)); v != "" {
			lootTableID = v
		}
		_, err = activeCSVImportDB().Exec(`
			INSERT INTO monster_templates (id, name, type, max_hp, base_attack, base_defense, gu_inventory, gu_pool, item_inventory, dao_marks, path_masteries, ai_profile, loot_table_id, description, is_active, is_capturable, capture_chance, pet_hunger_per_hour, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,$12,$13,$14,$15,$16,$17,$18,NOW())
			ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, type=EXCLUDED.type,
			max_hp=EXCLUDED.max_hp, base_attack=EXCLUDED.base_attack, base_defense=EXCLUDED.base_defense,
			gu_inventory=EXCLUDED.gu_inventory, gu_pool=EXCLUDED.gu_pool, item_inventory=EXCLUDED.item_inventory, dao_marks=EXCLUDED.dao_marks, path_masteries=EXCLUDED.path_masteries,
			ai_profile=EXCLUDED.ai_profile, loot_table_id=EXCLUDED.loot_table_id, description=EXCLUDED.description, is_active=EXCLUDED.is_active,
			is_capturable=EXCLUDED.is_capturable, capture_chance=EXCLUDED.capture_chance, pet_hunger_per_hour=EXCLUDED.pet_hunger_per_hour, updated_at=NOW()
		`, id, get(row, nameIdx), get(row, typeIdx), maxHP, attack, defense, guInv, guPool, itemInv, daoMarks, masteries, ai, lootTableID, get(row, descIdx), active, capturable, captureChance, petHungerRate)
		if err != nil {
			return fmt.Errorf("upsert monster %s: %w", id, err)
		}
		seeded++
	}
	logger.S.Infof("Monster templates seeded from %s (%d seeded)", filename, seeded)
	return nil
}

func seedMonsterSpawnsFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()
	col := func(name string) int { return colIndex(header, name) }
	regionIdx, monsterIdx := col("region_id"), col("monster_id")
	xIdx, yIdx, modeIdx, chanceIdx := col("x"), col("y"), col("spawn_mode"), col("chance")
	respawnIdx, minRankIdx, maxRankIdx, bossIdx, activeIdx := col("respawn_seconds"), col("min_rank"), col("max_rank"), col("is_boss_spawn"), col("is_active")
	if regionIdx < 0 || monsterIdx < 0 {
		return fmt.Errorf("MonsterSpawn.csv missing required columns (region_id, monster_id)")
	}
	if _, err := activeCSVImportDB().Exec(`
		DELETE FROM monster_spawns a USING monster_spawns b
		WHERE a.ctid < b.ctid AND a.region_id = b.region_id AND a.monster_id = b.monster_id;
		CREATE UNIQUE INDEX IF NOT EXISTS idx_monster_spawns_region_monster ON monster_spawns (region_id, monster_id);
	`); err != nil {
		return fmt.Errorf("ensure unique index on monster_spawns: %w", err)
	}
	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	seeded := 0
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		regionID, monsterID := get(row, regionIdx), get(row, monsterIdx)
		if regionID == "" || monsterID == "" {
			continue
		}
		var x, y interface{}
		if v := get(row, xIdx); v != "" {
			var n int
			fmt.Sscanf(v, "%d", &n)
			x = n
		}
		if v := get(row, yIdx); v != "" {
			var n int
			fmt.Sscanf(v, "%d", &n)
			y = n
		}
		mode, chance, respawn, minRank, maxRank := get(row, modeIdx), 1.0, 300, 1, 9
		if mode == "" {
			mode = "Random"
		}
		if v := get(row, chanceIdx); v != "" {
			fmt.Sscanf(v, "%f", &chance)
		}
		if v := get(row, respawnIdx); v != "" {
			fmt.Sscanf(v, "%d", &respawn)
		}
		if v := get(row, minRankIdx); v != "" {
			fmt.Sscanf(v, "%d", &minRank)
		}
		if v := get(row, maxRankIdx); v != "" {
			fmt.Sscanf(v, "%d", &maxRank)
		}
		boss := false
		bv := strings.ToLower(get(row, bossIdx))
		if bv == "true" || bv == "1" || bv == "yes" {
			boss = true
		}
		active := true
		av := strings.ToLower(get(row, activeIdx))
		if av == "false" || av == "0" || av == "no" {
			active = false
		}
		_, err = activeCSVImportDB().Exec(`
			INSERT INTO monster_spawns (region_id, monster_id, x, y, spawn_mode, chance, respawn_seconds, min_rank, max_rank, is_boss_spawn, is_active)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
			ON CONFLICT (region_id, monster_id) DO UPDATE SET
				x=EXCLUDED.x, y=EXCLUDED.y, spawn_mode=EXCLUDED.spawn_mode, chance=EXCLUDED.chance,
				respawn_seconds=EXCLUDED.respawn_seconds, min_rank=EXCLUDED.min_rank, max_rank=EXCLUDED.max_rank,
				is_boss_spawn=EXCLUDED.is_boss_spawn, is_active=EXCLUDED.is_active, updated_at=NOW()
		`, regionID, monsterID, x, y, mode, chance, respawn, minRank, maxRank, boss, active)
		if err != nil {
			return fmt.Errorf("insert monster spawn %s/%s: %w", regionID, monsterID, err)
		}
		seeded++
	}
	logger.S.Infof("Monster spawns seeded from %s (%d read)", filename, seeded)
	return nil
}

// seedMapCellsFromCSV reads MapCell.csv and upserts persistent shared cells
// (bosses, high-tier resources, safe points) into map_cells.
func seedMapCellsFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()
	col := func(name string) int { return colIndex(header, name) }
	regionIdx, xIdx, yIdx := col("region_id"), col("x"), col("y")
	typeIdx, contentIdx, metaIdx, respawnIdx, activeIdx := col("cell_type"), col("content_id"), col("metadata"), col("respawn_seconds"), col("is_active")
	if regionIdx < 0 || xIdx < 0 || yIdx < 0 || typeIdx < 0 {
		return fmt.Errorf("MapCell.csv missing required columns (region_id, x, y, cell_type)")
	}
	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	parseInt := func(row []string, idx int, def int) int {
		if v := get(row, idx); v != "" {
			var n int
			fmt.Sscanf(v, "%d", &n)
			return n
		}
		return def
	}
	seeded := 0
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		x, y := parseInt(row, xIdx, -1), parseInt(row, yIdx, -1)
		cellType := get(row, typeIdx)
		if cellType == "" || x < 0 || y < 0 {
			continue
		}
		meta := get(row, metaIdx)
		if meta == "" {
			meta = "{}"
		}
		respawn := parseInt(row, respawnIdx, 300)
		active := true
		av := strings.ToLower(get(row, activeIdx))
		if av == "false" || av == "0" || av == "no" {
			active = false
		}
		_, err = activeCSVImportDB().Exec(`
			INSERT INTO map_cells (region_id, x, y, cell_type, content_id, metadata, respawn_seconds, is_active)
			VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)
			ON CONFLICT (region_id, x, y) DO UPDATE SET cell_type=EXCLUDED.cell_type,
			content_id=EXCLUDED.content_id, metadata=EXCLUDED.metadata, respawn_seconds=EXCLUDED.respawn_seconds,
			is_active=EXCLUDED.is_active
		`, get(row, regionIdx), x, y, cellType, get(row, contentIdx), meta, respawn, active)
		if err != nil {
			return fmt.Errorf("upsert map cell %d,%d: %w", x, y, err)
		}
		seeded++
	}
	logger.S.Infof("Map cells seeded from %s (%d seeded)", filename, seeded)
	return nil
}

// dreamRealmPaths lists the 44 lưu phái (path) canonical keys with their
// Vietnamese display names. Keys must match the lowercase path keys used in
// players.path_masteries and Gu.csv (see docs/CANH_GIOI_DAO_NGAN.md).
var dreamRealmPaths = []struct {
	Key string // lowercase path key, e.g. "fire"
	VN  string // Vietnamese display name, e.g. "Hỏa Đạo"
}{
	// Ngũ hành & Tự nhiên
	{"metal", "Kim Đạo"},
	{"wood", "Mộc Đạo"},
	{"water", "Thủy Đạo"},
	{"fire", "Hỏa Đạo"},
	{"earth", "Thổ Đạo"},
	{"wind", "Phong Đạo"},
	{"lightning", "Lôi Đạo"},
	{"ice", "Băng Tuyết Đạo"},
	{"cloud", "Vân Đạo"},
	{"light", "Quang Đạo"},
	{"dark", "Ám Đạo"},
	{"star", "Tinh Đạo"},
	{"sound", "Âm Đạo"},

	// Không - Thời gian & Vũ trụ
	{"space", "Vũ Đạo"},
	{"time", "Trụ Đạo"},
	{"heaven", "Thiên Đạo"},

	// Quy tắc & Kỹ nghệ
	{"rule", "Luật Đạo"},
	{"refinement", "Luyện Đạo"},
	{"formation", "Trận Đạo"},
	{"qi", "Khí Đạo"},

	// Cơ thể, Tinh thần & Xã hội
	{"strength", "Lực Đạo"},
	{"soul", "Hồn Đạo"},
	{"wisdom", "Trí Đạo"},
	{"emotion", "Tình Đạo"},
	{"transformation", "Biến Hóa Đạo"},
	{"enslavement", "Nô Đạo"},
	{"information", "Tín Đạo"},
	{"blood", "Huyết Đạo"},
	{"poison", "Độc Đạo"},
	{"bone", "Cốt Đạo"},
	{"human", "Nhân Đạo"},
	{"dream", "Mộng Đạo"},
	{"food", "Thực Đạo"},
	{"luck", "Vận Đạo"},

	// Vũ khí, Sát phạt & Đặc thù
	{"sword", "Kiếm Đạo"},
	{"blade", "Đao Đạo"},
	{"theft", "Thâu Đạo"},
	{"phantom", "Huyễn Đạo"},
	{"painting", "Họa Đạo"},
	{"killing", "Sát Đạo"},
}

var pathMaterialIDs = map[string]bool{
	// Ngũ hành & Tự nhiên
	"metal": true, "wood": true, "water": true, "fire": true, "earth": true,
	"wind": true, "lightning": true, "ice": true, "cloud": true,
	"light": true, "dark": true, "star": true, "sound": true,

	// Vũ trụ, Quy tắc & Kỹ nghệ
	"space": true, "time": true, "heaven": true,
	"rule": true, "refinement": true, "formation": true, "qi": true,

	// Cơ thể, Tinh thần & Xã hội
	"strength": true, "soul": true, "wisdom": true, "emotion": true,
	"transformation": true, "enslavement": true, "information": true,
	"blood": true, "poison": true, "bone": true, "human": true,
	"food": true, "luck": true,

	// Vũ khí, Sát phạt & Đặc thù
	"sword": true, "blade": true, "theft": true, "phantom": true,
	"painting": true, "killing": true,
}

// pathMaterialID returns the reward material id for a path key, falling back
// to guts_gu when the path has no dedicated *_path_material item.
func pathMaterialID(pathKey string) string {
	if pathMaterialIDs[pathKey] {
		return pathKey + "_path_material"
	}
	return "guts_gu"
}

// pathVN returns the Vietnamese display name for a path key, falling back to
// the key itself for unknown paths.
func pathVN(pathKey string) string {
	for _, p := range dreamRealmPaths {
		if p.Key == pathKey {
			return p.VN
		}
	}
	return pathKey
}

// buildDreamRealmMapData builds a generic DREAM_REALM stage tree themed to a
// given lưu phái. Content is template-generated for now; dynamic per-path
// storytelling can replace it later.
func buildDreamRealmMapData(pathKey, pathVN string) string {
	mat := pathMaterialID(pathKey)
	return fmt.Sprintf(`[
		{
			"stage_index": 0,
			"description": "Đạo hữu chìm vào giấc mộng huyền ảo của %s. Hồn phách lơ lửng giữa vô vàn tinh quang đại đạo, mỗi bước lĩnh ngộ đều tiêu hao Hồn Lực. Trước mặt có hai con đường:",
			"options": [
				{"text": "Tĩnh tâm nhập định, cảm nhận đại đạo (Tiêu hao 15 Soul HP)", "next_stage": 1, "requirements": {}},
				{"text": "Mạnh dạn lao sâu vào ảo cảnh thử thách (Tiêu hao 25 Soul HP)", "next_stage": 2, "requirements": {}}
			]
		},
		{
			"stage_index": 1,
			"description": "Một khối linh khí %s ngưng tụ thành cự thú chặn đường. Cần hồn phách kiên cường hoặc tài liệu tương ứng để hóa giải.",
			"options": [
				{"text": "Dùng lực hồn phách trấn áp (Yêu cầu Soul HP >= 40)", "next_stage": 3, "requirements": {"min_soul_hp": 40}},
				{"text": "Tế lễ tài liệu để cự thú rút lui (Mất 1 %s)", "next_stage": 3, "requirements": {"material_id": "%s", "amount": 1}}
			]
		},
		{
			"stage_index": 2,
			"description": "Ảo cảnh đảo lộn, hồn phách bị phản phệ dữ dội. Đạo hữu phải quyết định nhanh:",
			"options": [
				{"text": "Ổn định tâm thần, chịu đựng phản phệ (Mất 20 Soul HP)", "next_stage": 3, "requirements": {}},
				{"text": "Rút lui khỏi mộng cảnh ngay lập tức (Thất bại)", "next_stage": -2, "requirements": {}}
			]
		},
		{
			"stage_index": 3,
			"description": "Cuối cùng đạo hữu chạm tới hạch tâm đại đạo của %s. Tinh quang Chân Ý dâng trào, chỉ cần hấp thụ là hoàn thành truyền thừa:",
			"options": [
				{"text": "Nhập định hấp thụ Chân Ý và rời Mộng Cảnh", "next_stage": -1, "requirements": {}}
			]
		}
	]`, pathVN, pathVN, mat, mat, pathVN)
}

// buildSecretRealmMapData builds a generic SECRET_REALM stage tree themed to a
// given lưu phái. Unlike dream realms it drains normal HP instead of Soul HP.
func buildSecretRealmMapData(pathKey, pathVN string) string {
	mat := pathMaterialID(pathKey)
	return fmt.Sprintf(`[
		{
			"stage_index": 0,
			"description": "Đạo hữu lần theo cổ địa đồ tìm vào bí cảnh của %s. Không khí âm u nặng nề, vô số cấm chế cổ xưa đang ẩn nấp trong bóng tối:",
			"options": [
				{"text": "Cẩn thận men theo vách đá tìm lối đi an toàn (Mất 20 HP)", "next_stage": 1, "requirements": {}},
				{"text": "Liều mình xông thẳng qua vùng cấm chế (Mất 40 HP)", "next_stage": 2, "requirements": {}}
			]
		},
		{
			"stage_index": 1,
			"description": "Một trận đồ cổ của %s phát sáng chặn ngang đường đi. Cần sức mạnh cơ thể hoặc tài liệu quý để phá trận:",
			"options": [
				{"text": "Dùng sức mạnh đập vỡ trận nhãn (Mất 25 HP)", "next_stage": 3, "requirements": {}},
				{"text": "Hiến tế tài liệu để trận đồ tự tan (Mất 1 %s)", "next_stage": 3, "requirements": {"material_id": "%s", "amount": 1}}
			]
		},
		{
			"stage_index": 2,
			"description": "Thủ hộ linh chấn nộ phá ải mà lao tới! Chiến đấu ác liệt đến kiệt sức:",
			"options": [
				{"text": "Liều mình chống trả đến cùng (Mất 35 HP)", "next_stage": 3, "requirements": {}},
				{"text": "Rút lui khỏi bí cảnh ngay lập tức (Thất bại)", "next_stage": -2, "requirements": {}}
			]
		},
		{
			"stage_index": 3,
			"description": "Cổ điện cuối cùng hiện ra, cơ duyên của %s nằm trong bảo rương cổ xưa giữa đại điện:",
			"options": [
				{"text": "Mở bảo rương nhận cơ duyên và rời bí cảnh", "next_stage": -1, "requirements": {}}
			]
		}
	]`, pathVN, pathVN, mat, mat, pathVN)
}

// seedDreamRealmsFromCSV seeds DREAM_REALM instance templates from
// DreamRealm.csv. Each row maps 1:1 to an instance_templates record. When
// map_data is empty it is generated from the path key; rewards fall back to
// {} when empty. Path-specific rows are id "dream_realm_<path>".
func seedDreamRealmsFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()
	col := func(name string) int { return colIndex(header, name) }
	idIdx, nameIdx := col("id"), col("name")
	pathIdx, typeIdx := col("path"), col("type")
	rankIdx, entryIdx := col("required_rank"), col("entry_item")
	descIdx, rewardsIdx, mapIdx, cdIdx := col("description"), col("rewards"), col("map_data"), col("cooldown_hours")
	if idIdx < 0 || nameIdx < 0 {
		return fmt.Errorf("%s missing required columns (id, name)", filename)
	}
	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	seeded := 0
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		id := get(row, idIdx)
		if id == "" {
			continue
		}
		pathKey := get(row, pathIdx)
		mapData := get(row, mapIdx)
		if mapData == "" {
			mapData = buildDreamRealmMapData(pathKey, pathVN(pathKey))
		}
		rewards := safeJSONObject(get(row, rewardsIdx), "{}", filename+":"+id+":rewards")
		rank := 3
		if v, err := strconv.Atoi(get(row, rankIdx)); err == nil && v > 0 {
			rank = v
		}
		cd := 24
		if v, err := strconv.Atoi(get(row, cdIdx)); err == nil && v > 0 {
			cd = v
		}
		rtype := get(row, typeIdx)
		if rtype == "" {
			rtype = "DREAM_REALM"
		}
		_, err = activeCSVImportDB().Exec(`
			INSERT INTO instance_templates (id, name, type, required_rank, entry_item, description, rewards, map_data, cooldown_hours)
			VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)
			ON CONFLICT (id) DO UPDATE SET
				name=EXCLUDED.name, type=EXCLUDED.type, required_rank=EXCLUDED.required_rank,
				entry_item=EXCLUDED.entry_item, description=EXCLUDED.description,
				rewards=EXCLUDED.rewards, map_data=EXCLUDED.map_data, cooldown_hours=EXCLUDED.cooldown_hours
		`, id, get(row, nameIdx), rtype, rank, get(row, entryIdx), get(row, descIdx), rewards, mapData, cd)
		if err != nil {
			return fmt.Errorf("failed to seed dream realm %s: %w", id, err)
		}
		seeded++
	}
	logger.S.Infof("Dream realms seeded from %s (%d seeded)", filename, seeded)
	return nil
}

func SeedInstanceTemplates() error {
	templates := []struct {
		ID            string
		Name          string
		Type          string
		ReqRank       int
		EntryItem     string
		Description   string
		Rewards       string
		MapData       string
		CooldownHours int
	}{
		{
			ID:            "dungeon_flower_wine",
			Name:          "Truyền Thừa Hoa Tửu Hành Giả",
			Type:          "INHERITANCE_DEMONIC",
			ReqRank:       1,
			EntryItem:     "NONE",
			Description:   "Di tích động đá ẩn mật của Hoa Tửu Hành Giả lưu lại từ trăm năm trước, ẩn chứa cơ duyên Moonlight Gu và nguy cơ tử vong.",
			Rewards:       `{"materials": {"guts_gu": 2, "green_bamboo_wine": 1}, "primeval_stones": 100, "attainment": {"path": "Star Path", "amount": 10}}`,
			CooldownHours: 24,
			MapData: `[
				{
					"stage_index": 0,
					"description": "Đạo hữu tiến vào mật thất tối tăm bên vách đá. Phía trước có hai cửa đá dẫn sâu vào lòng đất: cửa bên trái bốc lên mùi thơm trà nhẹ, cửa bên phải dán đầy tàn cốt.",
					"options": [
						{"text": "Đi sang ngả rẽ bên trái (Cửa Trà)", "next_stage": 1, "requirements": {}},
						{"text": "Đi sang ngả rẽ bên phải (Cửa Tàn Cốt)", "next_stage": 2, "requirements": {}}
					]
				},
				{
					"stage_index": 1,
					"description": "Một vách đá xám lớn đổ sụp chắn ngang lối đi của đạo hữu. Để phá vỡ tảng đá này, đạo hữu cần sức mạnh cơ thể lớn hoặc một lượng rượu xanh để làm mềm khe nứt.",
					"options": [
						{"text": "Dùng sức mạnh đập đá (Lệch hệ / Sát thương 20 HP)", "next_stage": 3, "requirements": {}},
						{"text": "Tiêu hao 1 bình Rượu Xanh (Green Bamboo Wine) để hòa tan vách đá", "next_stage": 3, "requirements": {"material_id": "green_bamboo_wine", "amount": 1}}
					]
				},
				{
					"stage_index": 2,
					"description": "Một đàn dã thú lao ra từ trong bóng tối tấn công đạo hữu! Đàn dã thú cắn xé cơ thể làm đạo hữu tổn thất nặng nề.",
					"options": [
						{"text": "Quay lại ngả rẽ bên trái", "next_stage": 1, "requirements": {}},
						{"text": "Liều mình chống trả (Mất 40 HP)", "next_stage": 3, "requirements": {}}
					]
				},
				{
					"stage_index": 3,
					"description": "Đạo hữu bước vào chính điện, trên bục đá là bộ xương khô của Hoa Tửu Hành Giả. Dưới đất là một hàng chữ khắc: 'Người kế nghiệp ta phải dập đầu lạy ta ba lạy!'",
					"options": [
						{"text": "Kính cẩn lạy bộ xương 3 lạy", "next_stage": 4, "requirements": {}},
						{"text": "Khám xét trực tiếp bộ xương khô để tìm bảo vật", "next_stage": 5, "requirements": {}}
					]
				},
				{
					"stage_index": 4,
					"description": "Bộ xương khô đột ngột sụp xuống, vách ngăn phía dưới mở ra hé lộ Moonlight Gu và rương Nguyên Thạch. Đạo hữu đã thành công kế thừa y bát Hoa Tửu Hành Giả!",
					"options": [
						{"text": "Thu nhận phần thưởng và kết thúc mộng cảnh", "next_stage": -1, "requirements": {}}
					]
				},
				{
					"stage_index": 5,
					"description": "Hoa Tửu Hành Giả đã giấu độc phấn trên xương! Đạo hữu trúng độc tố chấn động cơ thể thất bại thảm hại.",
					"options": [
						{"text": "Chấp nhận thất bại và rời khỏi truyền thừa", "next_stage": -2, "requirements": {}}
					]
				}
			]`,
		},
	}

	// Dream realms (Mộng Cảnh) are data-driven from DreamRealm.csv. Each row
	// maps 1:1 to an instance_templates record; empty map_data is generated
	// from the path key. See docs/guides/GAME_DATA.md.
	if err := seedDreamRealmsFromCSV("DreamRealm.csv"); err != nil {
		return err
	}

	// Bí cảnh (SECRET_REALM): combat-style instances rewarding Đạo Ngân.
	secretRealms := []struct {
		Key     string
		VN      string
		ID      string
		Name    string
		Desc    string
		Rewards string
	}{
		{"sword", "Kiếm Đạo", "secret_realm_sword_mountain", "Bí Cảnh Kiếm Sơn",
			"Vết tích tàn dư của đại trận Kiếm Tông cổ đại, nơi vô số kiếm ấn ngủ vùi chờ người hữu duyên.",
			`{"dao_marks": {"sword": 500}, "primeval_stones": 200, "materials": {"sword_path_material": 10}}`},
		{"fire", "Hỏa Đạo", "secret_realm_fire_cave", "Bí Cảnh Hỏa Huyệt",
			"Động dung nham nóng bỏng từng là lò luyện của Hỏa Tổ, linh hỏa muôn đời không tắt.",
			`{"dao_marks": {"fire": 500}, "primeval_stones": 200, "materials": {"fire_path_material": 10}}`},
		{"water", "Thủy Đạo", "secret_realm_water_palace", "Bí Cảnh Thủy Cung",
			"Long cung chìm sâu dưới đáy biển, chứa đựng thủy tinh đại đạo của Thủy Thần cổ xưa.",
			`{"dao_marks": {"water": 500}, "primeval_stones": 200, "materials": {"water_path_material": 10}}`},
	}

	for _, s := range secretRealms {
		templates = append(templates, struct {
			ID            string
			Name          string
			Type          string
			ReqRank       int
			EntryItem     string
			Description   string
			Rewards       string
			MapData       string
			CooldownHours int
		}{
			ID:            s.ID,
			Name:          s.Name,
			Type:          "SECRET_REALM",
			ReqRank:       4,
			EntryItem:     pathMaterialID(s.Key),
			Description:   s.Desc,
			Rewards:       s.Rewards,
			MapData:       buildSecretRealmMapData(s.Key, s.VN),
			CooldownHours: 48,
		})
	}

	for _, t := range templates {
		_, err := activeCSVImportDB().Exec(`
			INSERT INTO instance_templates (id, name, type, required_rank, entry_item, description, rewards, map_data, cooldown_hours)
			VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)
			ON CONFLICT (id) DO UPDATE SET
				name=EXCLUDED.name, type=EXCLUDED.type, required_rank=EXCLUDED.required_rank,
				entry_item=EXCLUDED.entry_item, description=EXCLUDED.description,
				rewards=EXCLUDED.rewards, map_data=EXCLUDED.map_data, cooldown_hours=EXCLUDED.cooldown_hours
		`, t.ID, t.Name, t.Type, t.ReqRank, t.EntryItem, t.Description, t.Rewards, t.MapData, t.CooldownHours)
		if err != nil {
			return fmt.Errorf("failed to seed instance %s: %w", t.ID, err)
		}
	}
	return nil
}

func SeedSects() error {
	// Sect data is now managed entirely through the Admin panel.
	// No CSV seeding is performed on startup.
	if err := seedSectMissionsFromCSV("SectMission.csv"); err != nil {
		return err
	}
	return nil
}

// Function removed: Sect data is now managed through Admin panel only.
// CSV seeding for sects has been discontinued, along with the legacy
// sects.vault_* JSON backfill into the relational vault tables.

func seedSectMissionsFromCSV(filename string) error {
	f, r, header, err := openCSV(filename)
	if err != nil {
		return err
	}
	defer f.Close()
	col := func(name string) int { return colIndex(header, name) }
	sectIdIdx, titleIdx := col("sect_id"), col("title")
	descIdx, typeIdx := col("description"), col("mission_type")
	targetIdIdx, targetAmtIdx := col("target_id"), col("target_amount")
	rewardIdx, rankIdx := col("reward_contribution"), col("required_member_rank")
	if sectIdIdx < 0 || titleIdx < 0 {
		return fmt.Errorf("SectMission.csv missing required columns (sect_id, title)")
	}
	get := func(row []string, idx int) string {
		if idx < 0 || idx >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[idx])
	}
	getInt := func(row []string, idx int, def int) int {
		v := get(row, idx)
		if v == "" {
			return def
		}
		n := def
		fmt.Sscanf(v, "%d", &n)
		return n
	}
	seeded := 0
	for {
		row, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(row) == 0 {
			continue
		}
		sectId := get(row, sectIdIdx)
		if sectId == "" {
			continue
		}
		_, err = activeCSVImportDB().Exec(`
			INSERT INTO sect_missions (sect_id, title, description, mission_type, target_id, target_amount, reward_contribution, required_member_rank)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			ON CONFLICT DO NOTHING
		`, sectId, get(row, titleIdx), get(row, descIdx), get(row, typeIdx),
			get(row, targetIdIdx), getInt(row, targetAmtIdx, 1),
			getInt(row, rewardIdx, 0), get(row, rankIdx))
		if err != nil {
			return fmt.Errorf("failed to seed mission %s: %w", get(row, titleIdx), err)
		}
		seeded++
	}
	logger.S.Infof("Seeded %d sect missions from %s", seeded, filename)
	return nil
}

// CheckImmortalGuExists verifies if a specific Immortal Gu (id) exists anywhere in the world,
// by matching the same gu_id at any rank >= 6 (a tiên cổ is unique by id: different rank of the
// same id still counts as a duplicate). Excludes instances whose InstanceID is in
// excludeInstanceIDs (being consumed in a refine). Sources scanned:
//  1. player_gu — every player's inventory
//  2. auction — ACTIVE Gu listings
//  3. sects.vault_gu — sect vault (kho tông môn)
//  4. map_ground_drops — unexpired death loot on the world map
func CheckImmortalGuExists(tx *sql.Tx, guID string, rank int, excludeInstanceIDs []string) (bool, error) {
	var runner interface {
		QueryRow(query string, args ...any) *sql.Row
	}

	if tx != nil {
		runner = tx
		var lockOk bool
		var err error
		err = tx.QueryRow(`SELECT pg_try_advisory_xact_lock(hashtext('refine_immortal_gu_' || $1))`, guID).Scan(&lockOk)
		if err != nil {
			return false, err
		}
		if !lockOk {
			return false, nil
		}
	} else if DB != nil {
		runner = DB
	} else {
		return false, nil
	}

	var exists bool

	// 1. Kiểm tra trong bảng phụ player_gu (toàn bộ cổ của mọi người chơi)
	err := runner.QueryRow(`
		SELECT EXISTS(
			SELECT 1 FROM player_gu
			WHERE gu_id = $1
			  AND gu_rank >= 6
			  AND ($2::text[] IS NULL OR cardinality($2::text[]) = 0 OR NOT (id = ANY($2::text[])))
		)
	`, guID, pq.Array(excludeInstanceIDs)).Scan(&exists)
	if err != nil {
		return false, err
	}
	if exists {
		return true, nil
	}

	// 2. Kiểm tra trên sàn giao dịch/đấu giá (auction) và chợ public buyback_orders dạng sell
	err = runner.QueryRow(`
		SELECT EXISTS(
			SELECT 1 FROM auction,
			jsonb_array_elements(
				CASE 
					WHEN jsonb_typeof(item_data) = 'array' THEN item_data 
					ELSE '[]'::jsonb 
				END
			) AS elem
			WHERE LOWER(item_type) = 'gu'
			  AND UPPER(status) = 'ACTIVE'
			  AND end_time > NOW()
			  AND elem->>'gu_id' = $1::text
			  AND CASE WHEN elem->>'rank' ~ '^[0-9]+$' THEN (elem->>'rank')::int ELSE 0 END >= 6
			UNION
			SELECT 1 FROM buyback_orders
			WHERE LOWER(item_type) = 'gu'
			  AND UPPER(status) = 'ACTIVE'
			  AND end_time > NOW()
			  AND UPPER(order_type) = 'SELL'
			  AND item_target->>'gu_id' = $1::text
			  AND CASE WHEN item_target->>'rank' ~ '^[0-9]+$' THEN (item_target->>'rank')::int ELSE 0 END >= 6
		)
	`, guID).Scan(&exists)
	if err != nil {
		return false, err
	}
	if exists {
		return true, nil
	}

	// 3. Unexpired death drops. These instances have already been removed from
	// player_gu, but remain real Gu until the ground drop expires or is looted.
	err = runner.QueryRow(`
		SELECT EXISTS(
			SELECT 1
			FROM map_ground_drops d
			CROSS JOIN LATERAL jsonb_array_elements(
				CASE WHEN jsonb_typeof(d.loot_data->'gus') = 'array'
				     THEN d.loot_data->'gus' ELSE '[]'::jsonb END
			) elem
			WHERE d.expires_at > NOW()
			  AND elem->>'gu_id' = $1
			  AND CASE WHEN elem->>'rank' ~ '^[0-9]+$' THEN (elem->>'rank')::int ELSE 0 END >= 6
			  AND ($2::text[] IS NULL OR cardinality($2::text[]) = 0 OR NOT (elem->>'instance_id' = ANY($2::text[])))
		)
	`, guID, pq.Array(excludeInstanceIDs)).Scan(&exists)
	if err != nil {
		return false, err
	}
	if exists {
		return true, nil
	}

	// 4. Kiểm tra trong kho tông môn (sect_vault_gu)
	err = runner.QueryRow(`
		SELECT EXISTS(
			SELECT 1 FROM sect_vault_gu
			WHERE gu_id = $1 AND rank >= 6 AND quantity > 0
		)
	`, guID).Scan(&exists)
	if err != nil {
		return false, err
	}

	return exists, nil
}

// GetExistingImmortalGuIDs returns the set of gu_ids that currently have at least one
// rank >= 6 (Immortal Gu) instance anywhere in the world: any player's player_gu,
// unexpired ACTIVE auction listings, unexpired ground drops, or the sect vault.
func GetExistingImmortalGuIDs(ctx context.Context, q interface {
	QueryContext(context.Context, string, ...any) (*sql.Rows, error)
}) (map[string]bool, error) {
	rows, err := q.QueryContext(ctx, `
		SELECT DISTINCT gu_id FROM player_gu WHERE gu_rank >= 6
		UNION
		SELECT DISTINCT elem->>'gu_id' FROM auction,
			jsonb_array_elements(
				CASE 
					WHEN jsonb_typeof(item_data) = 'array' THEN item_data 
					ELSE '[]'::jsonb 
				END
			) AS elem
			WHERE LOWER(item_type) = 'gu' AND UPPER(status) = 'ACTIVE' AND end_time > NOW()
			  AND CASE WHEN elem->>'rank' ~ '^[0-9]+$' THEN (elem->>'rank')::int ELSE 0 END >= 6
		UNION
		SELECT DISTINCT item_target->>'gu_id'
		FROM buyback_orders
		WHERE LOWER(item_type) = 'gu' AND UPPER(status) = 'ACTIVE'
		  AND UPPER(order_type) = 'SELL' AND end_time > NOW()
		  AND CASE WHEN item_target->>'rank' ~ '^[0-9]+$' THEN (item_target->>'rank')::int ELSE 0 END >= 6
		UNION
		SELECT DISTINCT elem->>'gu_id'
		FROM map_ground_drops d
		CROSS JOIN LATERAL jsonb_array_elements(
			CASE WHEN jsonb_typeof(d.loot_data->'gus') = 'array'
			     THEN d.loot_data->'gus' ELSE '[]'::jsonb END
		) elem
		WHERE d.expires_at > NOW()
		  AND CASE WHEN elem->>'rank' ~ '^[0-9]+$' THEN (elem->>'rank')::int ELSE 0 END >= 6
		UNION
		SELECT DISTINCT gu_id FROM sect_vault_gu WHERE rank >= 6 AND quantity > 0
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	existing := make(map[string]bool)
	for rows.Next() {
		var guID string
		if err := rows.Scan(&guID); err == nil {
			existing[guID] = true
		}
	}
	return existing, rows.Err()
}

// writeCSV is a helper that runs a SQL query and writes the result as a CSV file.
func writeCSV(filename string, columns []string, query string) error {
	f, err := os.Create(filename)
	if err != nil {
		return fmt.Errorf("create %s: %w", filename, err)
	}
	defer f.Close()

	w := csv.NewWriter(f)
	defer w.Flush()

	if err := w.Write(columns); err != nil {
		return fmt.Errorf("write header %s: %w", filename, err)
	}

	rows, err := DB.Query(query)
	if err != nil {
		return fmt.Errorf("query %s: %w", filename, err)
	}
	defer rows.Close()

	for rows.Next() {
		vals := make([]interface{}, len(columns))
		ptrs := make([]interface{}, len(columns))
		for i := range vals {
			ptrs[i] = &vals[i]
		}
		if err := rows.Scan(ptrs...); err != nil {
			return fmt.Errorf("scan %s: %w", filename, err)
		}
		row := make([]string, len(columns))
		for i, v := range vals {
			if v == nil {
				row[i] = ""
			} else {
				switch val := v.(type) {
				case []byte:
					row[i] = string(val)
				case string:
					row[i] = val
				default:
					row[i] = fmt.Sprint(val)
				}
			}
		}
		if err := w.Write(row); err != nil {
			return fmt.Errorf("write row %s: %w", filename, err)
		}
	}
	return w.Error()
}

// ensureDataDir creates the data directory if it doesn't exist.
func ensureDataDir() {
	if err := os.MkdirAll("data", 0755); err != nil {
		logger.S.Warnf("failed to create data directory: %v", err)
	}
	for _, d := range []string{"storage/images/gu", "storage/images/item"} {
		if err := os.MkdirAll(d, 0755); err != nil {
			logger.S.Warnf("failed to create %s: %v", d, err)
		}
	}
}

// ExportToCSV exports every dataset from the same registry used by individual exports.
func ExportToCSV() error {
	for _, dataset := range Datasets() {
		if dataset.Export == nil {
			continue
		}
		if err := dataset.Export(); err != nil {
			return fmt.Errorf("export dataset %s: %w", dataset.Key, err)
		}
	}
	logger.S.Info("All CSV data exported successfully")
	return nil
}

// AvailableTables returns UI-supported dataset keys from the canonical registry.
func AvailableTables() []string {
	var tables []string
	for _, dataset := range Datasets() {
		if dataset.UISupported {
			tables = append(tables, dataset.Key)
		}
	}
	return tables
}

// TableImport imports a single table from its CSV file.
func TableImport(table string) error {
	dataset, ok := DatasetByKey(table)
	if !ok || dataset.Import == nil {
		return fmt.Errorf("unknown table %q: dataset does not support import", table)
	}
	if dataset.Preflight == nil {
		return fmt.Errorf("dataset %q does not declare preflight behavior", table)
	}
	if err := dataset.Preflight(); err != nil {
		return err
	}
	return dataset.Import()
}

// TableExport exports a single table to its CSV file.
type exportDef struct {
	filename string
	columns  []string
	query    string
}

var individualExportDefs = map[string]exportDef{
	"item": {
		filename: "Item.csv",
		columns:  []string{"id", "name", "item_type", "rank", "effects", "description", "base_price", "image_url", "rarity", "path"},
		query:    `SELECT id, name, item_type, rank, COALESCE(effects::text,'[]'), COALESCE(description,''), CASE WHEN COALESCE(base_price,0) = 0 THEN '0' ELSE TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM base_price::text)) END, COALESCE(image_url,''), CASE WHEN COALESCE(rarity,0) = 0 THEN '' ELSE rarity::text END, COALESCE(path,'') FROM item_dictionary ORDER BY id`,
	},
	"gu": {
		filename: "Gu.csv",
		columns:  []string{"id", "name", "rank", "gu_type", "hunger_rate", "food_types", "max_hunger", "description", "path", "base_mana_cost", "effects", "target_type", "rarity", "primary_role", "combat_roles", "combat_tags", "support_tags", "base_price", "image_url", "player_atk_coefficient", "composition_contributions"},
		query:    `SELECT id, name, rank, gu_type, COALESCE(hunger_rate,0), COALESCE(food_types::text,'[]'), COALESCE(max_hunger,100), COALESCE(description,''), COALESCE(path::text,'[]'), COALESCE(base_mana_cost,0), COALESCE(effects::text,'[]'), COALESCE(target_type,'SINGLE'), CASE WHEN COALESCE(rarity,0) = 0 THEN '' ELSE rarity::text END, COALESCE(primary_role,''), COALESCE(combat_roles::text,'[]'), COALESCE(combat_tags::text,'[]'), COALESCE(support_tags::text,'[]'), CASE WHEN COALESCE(base_price,0) = 0 THEN '0' ELSE TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM base_price::text)) END, COALESCE(image_url,''), COALESCE(player_atk_coefficient,0), COALESCE(composition_contributions::text,'{"schema_version":1,"grants":[]}') FROM gu_dictionary ORDER BY id`,
	},
	"constitution": {
		filename: "Constitution.csv",
		columns:  []string{"key", "name", "effects"},
		query:    `SELECT key, name, COALESCE(effects::text,'[]') FROM constitution_dictionary ORDER BY key`,
	},
	"race": {
		filename: "Race.csv",
		columns:  []string{"key", "name", "effects"},
		query:    `SELECT key, name, COALESCE(effects::text,'[]') FROM race_dictionary ORDER BY key`,
	},
	"status": {
		filename: "Status.csv",
		columns:  []string{"key", "name", "effects", "default_duration_minutes", "blocked_actions", "description"},
		query:    `SELECT key, name, COALESCE(effects::text,'[]'), COALESCE(default_duration_minutes,0), COALESCE(blocked_actions::text,'[]'), COALESCE(description,'') FROM status_dictionary ORDER BY key`,
	},
	"recipe": {
		filename: "Recipe.csv",
		columns:  []string{"id", "target_gu_id", "target_rank", "variant", "required_gus", "required_materials", "success_rate", "primeval_stones_cost", "immortal_essence_stones_cost"},
		query:    `SELECT ('recipe_' || target_gu_id || '_' || target_rank::text || '_' || variant::text) AS id, target_gu_id, target_rank, variant, COALESCE(required_gus::text,'[]'), COALESCE(required_materials::text,'{}'), COALESCE(success_rate,0), COALESCE(primeval_stones_cost,0), COALESCE(immortal_essence_stones_cost,0) FROM refining_recipes ORDER BY target_gu_id, target_rank, variant`,
	},
	"refine_stage": {
		filename: "RefineStage.csv",
		columns: []string{
			"rank", "duration_seconds", "step_count", "minigame_count", "window_seconds",
			"accuracy_max_bonus", "death_penalty", "mastery_multiplier_max",
			"tap_half_width", "tap_period_ms", "sequence_length", "sequence_display_ms",
			"sequence_input_ms", "order_item_count", "choice_option_count", "minigame_weights",
		},
		query: `SELECT rank, duration_seconds, step_count, minigame_count, window_seconds,
		       accuracy_max_bonus, death_penalty, mastery_multiplier_max,
		       tap_half_width, tap_period_ms, sequence_length, sequence_display_ms,
		       sequence_input_ms, order_item_count, choice_option_count,
		       COALESCE(minigame_weights::text,'{}')
		FROM refine_stage_templates ORDER BY rank`,
	},
	"refine_decision": {
		filename: "RefineDecision.csv",
		columns:  []string{"id", "situation", "option_1", "option_2", "option_3", "correct_index", "neutral_index", "explanation"},
		query:    `SELECT id, situation, option_1, option_2, COALESCE(option_3,''), correct_index, neutral_index, COALESCE(explanation,'') FROM refine_decisions ORDER BY id`,
	},
	"shop_item": {
		filename: "ShopItem.csv",
		columns:  []string{"id", "rank", "price", "stock", "is_default", "sort_order"},
		query:    `SELECT id, rank, price, COALESCE(stock,-1), is_default, COALESCE(sort_order,0) FROM caravan_shop_items ORDER BY id, rank`,
	},
	"arena_shop_item": {
		filename: "ArenaShopItem.csv",
		columns:  []string{"id", "price", "qty", "stock", "is_default", "sort_order"},
		query:    `SELECT id, price, COALESCE(qty,1), COALESCE(stock,-1), is_default, COALESCE(sort_order,0) FROM arena_shop_items ORDER BY id`,
	},
	"region": {
		filename: "Region.csv",
		columns:  []string{"id", "name", "description", "width", "height", "min_rank", "max_rank", "is_active", "parent_id", "zone_type", "min_x", "min_y", "max_x", "max_y", "entry_x", "entry_y", "pool_weights", "rules", "world_map_id", "atlas_x", "atlas_y"},
		query:    `SELECT r.id, r.name, COALESCE(r.description,''), COALESCE(r.width,100), COALESCE(r.height,100), COALESCE(r.min_rank,1), COALESCE(r.max_rank,5), COALESCE(r.is_active,true), COALESCE(r.parent_id,''), COALESCE(r.zone_type,'KHU_VUC'), COALESCE(r.min_x,0), COALESCE(r.min_y,0), COALESCE(r.max_x,0), COALESCE(r.max_y,0), COALESCE(r.entry_x,0), COALESCE(r.entry_y,0), COALESCE(r.pool_weights::text,'{}'), COALESCE(r.rules::text,'{}'), COALESCE(rwm.world_map_id,'world_map'), COALESCE(r.atlas_x,0), COALESCE(r.atlas_y,0) FROM regions r LEFT JOIN region_world_maps rwm ON rwm.region_id=r.id ORDER BY r.id`,
	},
	"public_aperture_site": {
		filename: "PublicApertureSite.csv",
		columns:  []string{"site_key", "region_id", "x", "y", "aperture_rank", "grade", "area_size", "dao_marks", "is_active"},
		query:    `SELECT site_key, region_id, x, y, aperture_rank, grade, area_size, COALESCE(dao_marks::text,'{}'), is_active FROM public_aperture_site_configs ORDER BY site_key`,
	},
	"loot_table": {
		filename: "LootTable.csv",
		columns:  []string{"id", "name", "entries"},
		query:    `SELECT id, name, COALESCE(entries::text,'[]') FROM loot_tables ORDER BY id`,
	},
	"region_loot": {
		filename: "RegionLootTables.csv",
		columns:  []string{"region_id", "loot_table_id", "monster_type", "min_rank", "max_rank", "chance", "is_active"},
		query:    `SELECT region_id, loot_table_id, monster_type, min_rank, max_rank, chance, is_active FROM region_loot_tables ORDER BY region_id, monster_type, loot_table_id`,
	},
	"monster": {
		filename: "Monster.csv",
		columns:  []string{"id", "name", "type", "max_hp", "base_attack", "base_defense", "gu_inventory", "item_inventory", "dao_marks", "path_masteries", "ai_profile", "loot_table_id", "description", "is_active", "gu_pool"},
		query:    `SELECT id, name, type, max_hp, base_attack, base_defense, COALESCE(gu_inventory::text,'[]'), COALESCE(item_inventory::text,'{}'), COALESCE(dao_marks::text,'{}'), COALESCE(path_masteries::text,'{}'), COALESCE(ai_profile,'beast_basic'), COALESCE(loot_table_id,''), COALESCE(description,''), COALESCE(is_active,true), COALESCE(gu_pool::text,'[]') FROM monster_templates ORDER BY id`,
	},
	"monster_spawn": {
		filename: "MonsterSpawn.csv",
		columns:  []string{"region_id", "monster_id", "x", "y", "spawn_mode", "chance", "respawn_seconds", "min_rank", "max_rank", "is_boss_spawn", "is_active"},
		query:    `SELECT region_id, monster_id, x, y, COALESCE(spawn_mode,'Random'), COALESCE(chance,1.0), COALESCE(respawn_seconds,300), COALESCE(min_rank,1), COALESCE(max_rank,9), COALESCE(is_boss_spawn,false), COALESCE(is_active,true) FROM monster_spawns ORDER BY region_id, monster_id`,
	},
	"map_cell": {
		filename: "MapCell.csv",
		columns:  []string{"region_id", "x", "y", "cell_type", "content_id", "metadata", "respawn_seconds", "is_active"},
		query:    `SELECT region_id, x, y, cell_type, COALESCE(content_id,''), COALESCE(metadata::text,'{}'), COALESCE(respawn_seconds,300), COALESCE(is_active,true) FROM map_cells ORDER BY x, y`,
	},
	"sect": {
		filename: "Sect.csv",
		columns:  []string{"id", "name", "description", "region", "vault_gu", "vault_materials", "vault_recipes"},
		query:    `SELECT id, name, COALESCE(description,''), COALESCE(region,''), COALESCE(vault_gu::text,'[]'), COALESCE(vault_materials::text,'{}'), COALESCE(vault_recipes::text,'[]') FROM sects ORDER BY id`,
	},
	"sect_mission": {
		filename: "SectMission.csv",
		columns:  []string{"sect_id", "title", "description", "mission_type", "target_id", "target_amount", "reward_contribution", "required_member_rank"},
		query:    `SELECT sect_id, title, COALESCE(description,''), COALESCE(mission_type,'GATHER'), COALESCE(target_id,''), COALESCE(target_amount,1), COALESCE(reward_contribution,0), COALESCE(required_member_rank,'NGOAI_MON') FROM sect_missions ORDER BY sect_id, title`,
	},
	"quest": {
		filename: "Quest.csv",
		columns:  []string{"id", "title", "desc", "req_desc", "message", "rewards", "chapter", "step_order", "prev_quest_id", "guide_tip", "target_route", "unlock_features", "condition"},
		query:    `SELECT id, title, description, req_desc, message, COALESCE(rewards::text,'[]'), chapter, step_order, prev_quest_id, guide_tip, target_route, COALESCE(unlock_features::text,'[]'), COALESCE(condition::text,'{}') FROM quests ORDER BY chapter, step_order, id`,
	},
	"dream_realm": {
		filename: "DreamRealm.csv",
		columns:  []string{"id", "name", "path", "type", "required_rank", "entry_item", "description", "rewards", "map_data", "cooldown_hours"},
		query:    `SELECT id, name, CASE WHEN id LIKE 'dream_realm_%' THEN substring(id from 13) ELSE '' END, type, required_rank, entry_item, COALESCE(description,''), COALESCE(rewards::text,'{}'), COALESCE(map_data::text,'[]'), cooldown_hours FROM instance_templates WHERE type='DREAM_REALM' ORDER BY id`,
	},
}

func TableExport(table string) error {
	dataset, ok := DatasetByKey(table)
	if !ok || dataset.Export == nil {
		return fmt.Errorf("unknown table %q: dataset does not support export", table)
	}
	return dataset.Export()
}
