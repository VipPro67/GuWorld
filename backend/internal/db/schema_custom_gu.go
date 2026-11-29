package db

func schemaCustomGu() error {
	if err := execSchema("custom_gu_definitions", `
	CREATE TABLE IF NOT EXISTS custom_gu_definitions (
		id VARCHAR(50) NOT NULL,
		rank INTEGER NOT NULL,
		name VARCHAR(120) NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		creator_player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		creator_name VARCHAR(100) NOT NULL DEFAULT '',
		path JSONB NOT NULL DEFAULT '[]'::jsonb,
		gu_type VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
		base_mana_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
		cooldown INTEGER NOT NULL DEFAULT 0,
		effects JSONB NOT NULL DEFAULT '{}'::jsonb,
		target_type VARCHAR(30) NOT NULL DEFAULT 'TARGET',
		primary_role VARCHAR(30) NOT NULL DEFAULT 'ATTACK',
		combat_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
		power_budget DOUBLE PRECISION NOT NULL DEFAULT 0,
		power_load DOUBLE PRECISION NOT NULL DEFAULT 0,
		structure_hash VARCHAR(64) NOT NULL DEFAULT '',
		created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
		PRIMARY KEY (id, rank)
	);
	CREATE UNIQUE INDEX IF NOT EXISTS uq_custom_gu_structure_rank
		ON custom_gu_definitions(structure_hash, rank)
		WHERE structure_hash <> '';
	CREATE UNIQUE INDEX IF NOT EXISTS uq_custom_gu_name_rank
		ON custom_gu_definitions(LOWER(name), rank);
	CREATE INDEX IF NOT EXISTS idx_custom_gu_creator
		ON custom_gu_definitions(creator_player_id, created_at DESC);
	`); err != nil {
		return err
	}

	if err := execSchema("custom_refining_recipes", `
	CREATE TABLE IF NOT EXISTS custom_refining_recipes (
		id VARCHAR(100) PRIMARY KEY,
		creator_player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		target_gu_id VARCHAR(50) NOT NULL,
		target_rank INTEGER NOT NULL,
		required_gus JSONB NOT NULL DEFAULT '[]'::jsonb,
		required_materials JSONB NOT NULL DEFAULT '{}'::jsonb,
		success_rate DOUBLE PRECISION NOT NULL DEFAULT 0.5,
		primeval_stones_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
		immortal_essence_stones_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
		created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
		FOREIGN KEY (target_gu_id, target_rank) REFERENCES custom_gu_definitions(id, rank) ON DELETE CASCADE
	);
	CREATE INDEX IF NOT EXISTS idx_custom_recipes_target
		ON custom_refining_recipes(target_gu_id, target_rank);
	`); err != nil {
		return err
	}

	if err := execSchema("player_effect_fragments", `
	CREATE TABLE IF NOT EXISTS player_effect_fragments (
		player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		fragment_key VARCHAR(80) NOT NULL,
		source_gu_id VARCHAR(50) NOT NULL DEFAULT '',
		unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
		PRIMARY KEY (player_id, fragment_key)
	);
	`); err != nil {
		return err
	}

	return nil
}
