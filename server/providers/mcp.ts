// Minimal MCP client over Streamable HTTP, for providers whose OAuth tokens are
// meant for their MCP server (Tebar, ElevenLabs). Only what Kreyator needs:
// initialize, tools/list, and one tools/call per session.

interface RpcResult {
	status: number;
	body: { result?: Record<string, unknown>; error?: { message?: string } };
}

export async function mcpSession(url: string, token: string) {
	const headers: Record<string, string> = {
		Authorization: `Bearer ${token}`,
		"Content-Type": "application/json",
		Accept: "application/json, text/event-stream",
		"MCP-Protocol-Version": "2025-06-18",
	};
	let id = 0;
	const rpc = async (method: string, params: object = {}): Promise<RpcResult> => {
		const res = await fetch(url, {
			method: "POST",
			headers,
			body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
			signal: AbortSignal.timeout(30_000),
		});
		const sid = res.headers.get("Mcp-Session-Id");
		if (sid) headers["Mcp-Session-Id"] = sid;
		const text = await res.text();
		// Streamable HTTP may answer as SSE; take the JSON of the last data line.
		const json = text.trim().startsWith("{")
			? text
			: (text.split("\n").filter((l) => l.startsWith("data:")).at(-1)?.slice(5).trim() ?? "{}");
		let body: RpcResult["body"] = {};
		try {
			body = JSON.parse(json || "{}");
		} catch {
			body = {};
		}
		return { status: res.status, body };
	};
	const init = await rpc("initialize", {
		protocolVersion: "2025-06-18",
		capabilities: {},
		clientInfo: { name: "Kreyator", version: "0.1" },
	});
	if (init.status !== 200 || !init.body.result)
		throw new Error(init.body.error?.message ?? `HTTP ${init.status}`);
	await fetch(url, {
		method: "POST",
		headers,
		body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
		signal: AbortSignal.timeout(20_000),
	}).catch(() => undefined);
	return {
		async listTools() {
			const r = await rpc("tools/list");
			if (r.status !== 200 || !r.body.result) throw new Error(r.body.error?.message ?? `HTTP ${r.status}`);
			return (r.body.result.tools as unknown[] | undefined) ?? [];
		},
		/** Calls one tool and returns its text content joined. */
		async callTool(name: string, args: Record<string, unknown> = {}) {
			const r = await rpc("tools/call", { name, arguments: args });
			if (r.status !== 200 || !r.body.result) throw new Error(r.body.error?.message ?? `HTTP ${r.status}`);
			const content = (r.body.result.content as { type?: string; text?: string }[] | undefined) ?? [];
			if (r.body.result.isError) throw new Error(content.map((c) => c.text).join(" ").slice(0, 200) || "tool error");
			return {
				text: content.filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n"),
				structured: r.body.result.structuredContent as unknown,
			};
		},
	};
}

/** Read-only check: initialize, then list tools. Never calls a tool. */
export async function probeMcp(url: string, token: string) {
	try {
		const s = await mcpSession(url, token);
		return { ok: true as const, tools: (await s.listTools()).length };
	} catch (err) {
		return { ok: false as const, error: err instanceof Error ? err.message.slice(0, 120) : "unreachable" };
	}
}
