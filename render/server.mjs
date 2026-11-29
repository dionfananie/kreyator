// Kreyator render service. Runs inside the Cloudflare Container (or `docker run`
// locally) and turns one HTML motion piece into an MP4 with group-c-render.
//
//   GET  /health   -> 200 "ok"
//   POST /render   -> body { html, durationSec, fps?, qa?, audioBase64?, audioExt? }
//                     200 video/mp4, with timings and QA in X-Render-* headers
//
// One render at a time per instance: a second request gets 429 so the caller
// can retry. The Worker owns job state; this service is stateless.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import { renderGroupC } from "./group-c-render/src/index.mjs";

const PORT = Number(process.env.PORT ?? 8080);
const TOKEN = process.env.RENDER_TOKEN ?? "";
const MAX_BODY = 25 * 1024 * 1024;
const MAX_SECONDS = 180;
const here = path.dirname(fileURLToPath(import.meta.url));
const fontDir = path.join(here, "node_modules", "@fontsource");

// Fonts the piece templates ask for by family name; injected so templates stay path-free.
const FONT_CSS = `<style>
@font-face{font-family:Anton;src:url(file://${fontDir}/anton/files/anton-latin-400-normal.woff2)}
@font-face{font-family:Inter;font-weight:500;src:url(file://${fontDir}/inter/files/inter-latin-500-normal.woff2)}
@font-face{font-family:Inter;font-weight:800;src:url(file://${fontDir}/inter/files/inter-latin-800-normal.woff2)}
@font-face{font-family:'Permanent Marker';src:url(file://${fontDir}/permanent-marker/files/permanent-marker-latin-400-normal.woff2)}
@font-face{font-family:Kalam;font-weight:400;src:url(file://${fontDir}/kalam/files/kalam-latin-400-normal.woff2)}
@font-face{font-family:Kalam;font-weight:700;src:url(file://${fontDir}/kalam/files/kalam-latin-700-normal.woff2)}
</style>`;

let busy = false;

const json = (res, status, body) => {
	res.writeHead(status, { "Content-Type": "application/json" });
	res.end(JSON.stringify(body));
};

function readBody(req) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		let size = 0;
		req.on("data", (c) => {
			size += c.length;
			if (size > MAX_BODY) {
				reject(Object.assign(new Error("body too large"), { status: 413 }));
				req.destroy();
				return;
			}
			chunks.push(c);
		});
		req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
		req.on("error", reject);
	});
}

async function render(input) {
	const id = randomUUID();
	const dir = path.join(os.tmpdir(), `render-${id}`);
	fs.mkdirSync(dir, { recursive: true });
	try {
		const pieceHtml = path.join(dir, "piece.html");
		fs.writeFileSync(pieceHtml, input.html.replace("</head>", `${FONT_CSS}</head>`));
		let audio;
		if (input.audioBase64) {
			audio = path.join(dir, `voice.${input.audioExt === "wav" ? "wav" : "mp3"}`);
			fs.writeFileSync(audio, Buffer.from(input.audioBase64, "base64"));
		}
		const outFile = path.join(dir, "final.mp4");
		const t0 = Date.now();
		const r = await renderGroupC({
			pieceHtml,
			outFile,
			audio,
			width: 1080,
			height: 1920,
			fps: input.fps ?? 30,
			duration: input.durationSec,
			stills: input.qa === false ? false : undefined,
			x264: { preset: "medium", crf: 20, threads: Math.max(1, os.cpus().length), lookahead: 10 },
			workers: 1,
			log: (m) => console.log(`[${id.slice(0, 8)}] ${m}`),
		});
		return {
			bytes: fs.readFileSync(outFile),
			meta: {
				ms: Date.now() - t0,
				exportMs: Math.round(r.export?.ms ?? 0),
				composeMs: Math.round(r.compose?.ms ?? 0),
				frames: r.compose?.frames ?? 0,
				pass: r.pass,
				qaMin: r.qa?.stills?.min ?? null,
				warnings: r.warnings?.length ?? 0,
			},
		};
	} finally {
		fs.rmSync(dir, { recursive: true, force: true });
	}
}

http
	.createServer(async (req, res) => {
		try {
			if (req.method === "GET" && req.url === "/health") return void res.end("ok");
			if (req.method !== "POST" || req.url !== "/render") return json(res, 404, { error: "not found" });
			if (TOKEN && req.headers["x-render-token"] !== TOKEN) return json(res, 401, { error: "bad token" });
			if (busy) return json(res, 429, { error: "busy" });

			const input = JSON.parse(await readBody(req));
			if (typeof input.html !== "string" || !input.html.includes("window.render"))
				return json(res, 400, { error: "html with window.render(t) is required" });
			const d = Number(input.durationSec);
			if (!Number.isFinite(d) || d <= 0 || d > MAX_SECONDS)
				return json(res, 400, { error: `durationSec must be 0-${MAX_SECONDS}` });

			busy = true;
			try {
				const { bytes, meta } = await render({ ...input, durationSec: d });
				res.writeHead(200, {
					"Content-Type": "video/mp4",
					"Content-Length": bytes.length,
					"X-Render-Ms": meta.ms,
					"X-Render-Export-Ms": meta.exportMs,
					"X-Render-Compose-Ms": meta.composeMs,
					"X-Render-Frames": meta.frames,
					"X-Render-Qa-Pass": String(meta.pass),
					"X-Render-Qa-Min": meta.qaMin ?? "",
					"X-Render-Warnings": meta.warnings,
				});
				res.end(bytes);
			} finally {
				busy = false;
			}
		} catch (err) {
			console.error(err);
			if (!res.headersSent) json(res, err.status ?? 500, { error: String(err.message ?? err).slice(0, 500) });
		}
	})
	.listen(PORT, () => console.log(`render service on :${PORT}`));
