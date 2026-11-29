-- OAuth connectors (Tebar first). Kreyator registers itself with the
-- provider once per redirect URI (dynamic client registration) and keeps the
-- client id here. Each sign-in attempt keeps its PKCE verifier and state for
-- ten minutes; the tokens it earns go to connector_secrets, encrypted.

create table oauth_clients (
	provider text not null,
	redirect_uri text not null,
	client_id text not null,
	created_at integer not null,
	primary key (provider, redirect_uri)
);

create table oauth_states (
	state text primary key,
	user_id text not null references "user" (id) on delete cascade,
	provider text not null,
	code_verifier text not null,
	redirect_uri text not null,
	return_to text not null default '/settings',
	expires_at integer not null
);
create index oauth_states_expiry_idx on oauth_states (expires_at);
