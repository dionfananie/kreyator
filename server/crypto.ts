export const newId = () => crypto.randomUUID();

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function aesKey(secret: string) {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
	return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** AES-GCM with a fresh IV per value. The key is derived from a Worker secret. */
export async function encryptSecret(secret: string, plain: string) {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const data = await crypto.subtle.encrypt(
		{ name: "AES-GCM", iv },
		await aesKey(secret),
		new TextEncoder().encode(plain),
	);
	return { iv: b64(iv), ciphertext: b64(new Uint8Array(data)) };
}

export async function decryptSecret(
	secret: string,
	value: { iv: string; ciphertext: string },
) {
	const data = await crypto.subtle.decrypt(
		{ name: "AES-GCM", iv: unb64(value.iv) },
		await aesKey(secret),
		unb64(value.ciphertext),
	);
	return new TextDecoder().decode(data);
}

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
