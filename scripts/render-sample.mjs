// Renders a sample storyboard through the render service in one template look and saves the MP4.
//   docker run --rm -p 8080:8080 kreyator-render:dev
//   node scripts/render-sample.mjs [biografi|vox|whiteboard] [out.mp4]
// Node 22.6+ loads the TypeScript template builder directly (type stripping).
import fs from "node:fs";

import { buildPiece } from "../server/render/piece.ts";

const look = process.argv[2] ?? "biografi";
const out = process.argv[3] ?? `/tmp/sample-${look}.mp4`;
const url = process.env.RENDER_URL ?? "http://localhost:8080";

const piece = buildPiece({
	title: "Majapahit dalam 30 detik",
	look,
	scenes: [
		{ narration: "Kerajaan ini pernah menguasai hampir seluruh Nusantara.", onScreenText: "Siapa penguasa Nusantara?", visual: "Peta kuno", seconds: 5 },
		{ narration: "Puncaknya terjadi di bawah Hayam Wuruk dan Gajah Mada.", onScreenText: "Hayam Wuruk & Gajah Mada", visual: "Candi bata merah", seconds: 6 },
		{ narration: "Wilayahnya disebut mencapai 98 kerajaan bawahan.", onScreenText: "98 kerajaan", visual: "Prasasti", seconds: 6 },
		{ narration: "Mau tau hal-hal menarik lainnya? Follow bang oppia.", onScreenText: "Follow bang oppia", visual: "Logo kanal", seconds: 4 },
	],
});
fs.writeFileSync(out.replace(/\.mp4$/, ".html"), piece.html);

const t0 = Date.now();
const res = await fetch(`${url}/render`, {
	method: "POST",
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify({ html: piece.html, durationSec: piece.durationSec }),
});
if (!res.ok) {
	console.error(res.status, await res.text());
	process.exit(1);
}
fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
const h = Object.fromEntries([...res.headers].filter(([k]) => k.startsWith("x-render")));
console.log(JSON.stringify({ out, look: piece.look, durationSec: piece.durationSec, wallMs: Date.now() - t0, bytes: fs.statSync(out).size, ...h }));
