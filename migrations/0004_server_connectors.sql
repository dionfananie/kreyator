-- Connectors move to the server: product keys live in Worker secrets, so the
-- runner tables go. connector_status is rebuilt without its runner link.
-- Tebar posts to the user's own social accounts, so its key is the user's:
-- stored encrypted (AES-GCM) in connector_secrets, never sent back to the browser.

drop table runner_jobs;
drop table connector_status;
drop table runner_pairings;
drop table runners;

create table connector_status (
	user_id text not null references "user" (id) on delete cascade,
	provider text not null,
	state text not null check (state in ('connected', 'signed_out', 'error')),
	method text not null check (method in ('product', 'user_key')),
	detail text,
	checked_at integer not null,
	primary key (user_id, provider)
);

create table connector_secrets (
	user_id text not null references "user" (id) on delete cascade,
	provider text not null,
	iv text not null,
	ciphertext text not null,
	created_at integer not null,
	primary key (user_id, provider)
);
