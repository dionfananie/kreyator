export const newId = () => crypto.randomUUID();

export async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(value),
	);
	return [...new Uint8Array(digest)]
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
}

/** URL-safe random token with the given prefix, e.g. `krr_...`. */
export function randomToken(prefix: string, bytes = 32): string {
	const buf = crypto.getRandomValues(new Uint8Array(bytes));
	const b64 = btoa(String.fromCharCode(...buf))
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=+$/, "");
	return `${prefix}${b64}`;
}

/** Short pairing code people can type: 8 chars, no look-alike letters. */
export function pairingCode(): string {
	const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
	const buf = crypto.getRandomValues(new Uint8Array(8));
	const chars = [...buf].map((b) => alphabet[b % alphabet.length]).join("");
	return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}
