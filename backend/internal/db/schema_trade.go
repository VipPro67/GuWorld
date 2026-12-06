package db

// Trading / social economy schema: auction, trades and parties.
// parties is split into schemaParties (created before players so
// players.party_id can FK inline); its leader FK is added by schemaPlayers.
// auction.item_data is polymorphic JSONB (Gu array / Material id / Recipe).

func schemaParties() error {
	if err := execSchema("parties", `
	CREATE TABLE IF NOT EXISTS parties (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		leader_id UUID NOT NULL,
		members JSONB NOT NULL DEFAULT '[]',
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		formation JSONB NOT NULL DEFAULT '[]'
	);`); err != nil {
		return err
	}
	return nil
}

func schemaTrade() error {
	if err := execSchema("auction", `
	CREATE TABLE IF NOT EXISTS auction (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		seller_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		item_type VARCHAR(20) NOT NULL,
		item_data JSONB NOT NULL,
		quantity BIGINT NOT NULL,
		currency VARCHAR(20) NOT NULL,
		start_price NUMERIC(30,3) NOT NULL,
		current_price NUMERIC(30,3) NOT NULL,
		highest_bidder_id UUID REFERENCES players(id) ON DELETE SET NULL,
		end_time TIMESTAMP WITH TIME ZONE NOT NULL,
		status VARCHAR(20) NOT NULL DEFAULT 'active',
		listing_type VARCHAR(20) NOT NULL DEFAULT 'AUCTION',
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		duration_hours INTEGER NOT NULL DEFAULT 24,
		target_buyer_id UUID DEFAULT NULL
	);`); err != nil {
		return err
	}
	if err := execSchema("auction_seller_idx", `
	CREATE INDEX IF NOT EXISTS idx_auction_seller ON auction (seller_id);`); err != nil {
		return err
	}
	if err := execSchema("auction_bidder_idx", `
	CREATE INDEX IF NOT EXISTS idx_auction_bidder ON auction (highest_bidder_id);`); err != nil {
		return err
	}
	if err := execSchema("auction_status_endtime_buyer_idx", `
	CREATE INDEX IF NOT EXISTS idx_auction_status_endtime_buyer ON auction (status, end_time, target_buyer_id);`); err != nil {
		return err
	}

	if err := execSchema("trades", `
	CREATE TABLE IF NOT EXISTS trades (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		sender_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		receiver_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		sender_offer JSONB NOT NULL DEFAULT '{"primeval_stones":0,"immortal_stones":0,"gus":[],"materials":{}}',
		receiver_offer JSONB NOT NULL DEFAULT '{"primeval_stones":0,"immortal_stones":0,"gus":[],"materials":{}}',
		sender_locked BOOLEAN NOT NULL DEFAULT false,
		receiver_locked BOOLEAN NOT NULL DEFAULT false,
		sender_confirmed BOOLEAN NOT NULL DEFAULT false,
		receiver_confirmed BOOLEAN NOT NULL DEFAULT false,
		status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);`); err != nil {
		return err
	}
	if err := execSchema("trades_sender_idx", `
	CREATE INDEX IF NOT EXISTS idx_trades_sender ON trades (sender_id);`); err != nil {
		return err
	}
	if err := execSchema("trades_receiver_idx", `
	CREATE INDEX IF NOT EXISTS idx_trades_receiver ON trades (receiver_id);`); err != nil {
		return err
	}
	if err := execSchema("trades_status_idx", `
	CREATE INDEX IF NOT EXISTS idx_trades_status ON trades (status);`); err != nil {
		return err
	}

	if err := execSchema("party_invitations", `
	CREATE TABLE IF NOT EXISTS party_invitations (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		party_id UUID NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
		inviter_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		invitee_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
		UNIQUE (party_id, invitee_id)
	);`); err != nil {
		return err
	}
	if err := execSchema("party_invitations_invitee_idx", `
	CREATE INDEX IF NOT EXISTS idx_party_invitations_invitee ON party_invitations (invitee_id, status);`); err != nil {
		return err
	}

	if err := execSchema("buyback_orders", `
	CREATE TABLE IF NOT EXISTS buyback_orders (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		buyer_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		order_type VARCHAR(10) NOT NULL DEFAULT 'BUY',
		item_type VARCHAR(20) NOT NULL,
		item_target JSONB NOT NULL,
		item_data JSONB DEFAULT NULL,
		unit_price NUMERIC(30,3) NOT NULL,
		quantity_requested BIGINT NOT NULL,
		quantity_filled BIGINT NOT NULL DEFAULT 0,
		currency VARCHAR(20) NOT NULL DEFAULT 'primeval',
		upfront_fee NUMERIC(30,3) NOT NULL DEFAULT 0,
		total_locked NUMERIC(30,3) NOT NULL DEFAULT 0,
		status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
		duration_hours INTEGER NOT NULL DEFAULT 72,
		end_time TIMESTAMP WITH TIME ZONE NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);`); err != nil {
		return err
	}
	if err := execSchema("buyback_buyer_idx", `
	CREATE INDEX IF NOT EXISTS idx_buyback_buyer ON buyback_orders (buyer_id);`); err != nil {
		return err
	}
	if err := execSchema("buyback_status_end_time_idx", `
	CREATE INDEX IF NOT EXISTS idx_buyback_status_end_time ON buyback_orders (status, end_time);`); err != nil {
		return err
	}

	if err := execSchema("trade_offers", `
	CREATE TABLE IF NOT EXISTS trade_offers (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		creator_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		offered_data JSONB NOT NULL DEFAULT '{"primeval_stones":0,"immortal_stones":0,"gus":[],"materials":{}}',
		requested_data JSONB NOT NULL DEFAULT '{"primeval_stones":0,"immortal_stones":0,"gus":[],"materials":{}}',
		status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
		duration_hours INTEGER NOT NULL DEFAULT 168,
		end_time TIMESTAMP WITH TIME ZONE NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);`); err != nil {
		return err
	}
	if err := execSchema("trade_offers_creator_idx", `
	CREATE INDEX IF NOT EXISTS idx_trade_offers_creator ON trade_offers (creator_id);`); err != nil {
		return err
	}
	if err := execSchema("trade_offers_player_idx", `
	CREATE INDEX IF NOT EXISTS idx_trade_offers_player ON trade_offers (player_id);`); err != nil {
		return err
	}
	if err := execSchema("trade_offers_status_end_time_idx", `
	CREATE INDEX IF NOT EXISTS idx_trade_offers_status_end_time ON trade_offers (status, end_time);`); err != nil {
		return err
	}

	if err := execSchema("bounty_orders", `
	CREATE TABLE IF NOT EXISTS bounty_orders (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		creator_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
		bounty_type VARCHAR(30) NOT NULL,
		target_player_id UUID REFERENCES players(id) ON DELETE SET NULL,
		target_username VARCHAR(100) NOT NULL DEFAULT '',
		currency VARCHAR(20) NOT NULL DEFAULT 'primeval',
		reward_amount NUMERIC(30,3) NOT NULL,
		upfront_fee NUMERIC(30,3) NOT NULL DEFAULT 0,
		total_locked NUMERIC(30,3) NOT NULL DEFAULT 0,
		note TEXT NOT NULL DEFAULT '',
		status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
		fulfilled_by UUID REFERENCES players(id) ON DELETE SET NULL,
		fulfilled_at TIMESTAMP WITH TIME ZONE,
		duration_hours INTEGER NOT NULL DEFAULT 72,
		expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
		created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
	);`); err != nil {
		return err
	}
	if err := execSchema("bounty_orders_status_expires_idx", `
	CREATE INDEX IF NOT EXISTS idx_bounty_orders_status_expires ON bounty_orders (status, expires_at);`); err != nil {
		return err
	}
	if err := execSchema("bounty_orders_target_idx", `
	CREATE INDEX IF NOT EXISTS idx_bounty_orders_target ON bounty_orders (target_player_id, bounty_type, status);`); err != nil {
		return err
	}
	if err := execSchema("bounty_orders_creator_idx", `
	CREATE INDEX IF NOT EXISTS idx_bounty_orders_creator ON bounty_orders (creator_id, status);`); err != nil {
		return err
	}
	if err := execSchema("bounty_orders_cooldown_idx", `
	CREATE INDEX IF NOT EXISTS idx_bounty_orders_cooldown ON bounty_orders (fulfilled_by, target_player_id, bounty_type, fulfilled_at);`); err != nil {
		return err
	}

	execSchema("deprecate_market_listings", `UPDATE auction SET status = 'cancelled' WHERE listing_type = 'MARKET' AND status = 'active';`)

	return nil
}
