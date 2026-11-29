// Builds the HTML motion piece the render service turns into an MP4, in the
// look of the item's video template (the Kreyator skills):
//   biografi   - editorial motion graphic: cream paper, framed cards, Anton tags, colour wipes
//   vox        - newsprint collage: torn paper, serif headlines, yellow highlighter, red stamp, 12 fps
//   whiteboard - dry-erase board: marker lettering written on, blue underline, felt-eraser changes
//
// group-c-render contract: window.render(t) is deterministic and animated
// elements only change transform, opacity, display and textContent. Colours,
// gradients, clip-paths and shadows stay on static elements, so every element
// exports once as a layer. Fonts (Anton, Inter, Permanent Marker, Kalam) are
// injected by the render service; serif text uses the system Noto Serif.

import type { TemplateLook } from "../../app/features/studio/types";

export interface PieceScene {
	narration: string;
	onScreenText: string;
	visual: string;
	seconds: number;
}

export interface PieceInput {
	title: string;
	scenes: PieceScene[];
	/** Render look of the video template. */
	look?: TemplateLook;
	/** Kept for older callers; the look decides the motion. */
	styleId?: string;
	cameraMotion?: string;
	/** Subtitle cues timed from the voice over; else spread by word count. */
	cues?: [number, number, string][];
}

export const FPS = 30;

const esc = (s: string) =>
	s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Subtitle cues: narration split into short chunks, timed by word count within the scene. */
function cuesFor(scenes: PieceScene[], starts: number[]) {
	const cues: [number, number, string][] = [];
	scenes.forEach((s, i) => {
		const words = s.narration.trim().split(/\s+/).filter(Boolean);
		if (!words.length) return;
		const chunks: string[] = [];
		for (let w = 0; w < words.length; w += 5) chunks.push(words.slice(w, w + 5).join(" "));
		const a = starts[i] + 0.1;
		const span = Math.max(0.5, s.seconds - 0.2);
		let t = a;
		for (const c of chunks) {
			const d = (span * c.split(" ").length) / words.length;
			cues.push([+t.toFixed(2), +(t + d).toFixed(2), c]);
			t += d;
		}
	});
	return cues;
}

/** The scene's on-screen words; falls back to the first words of its narration. */
function headline(s: PieceScene) {
	const t = s.onScreenText.trim();
	if (t) return t;
	return s.narration.trim().split(/\s+/).slice(0, 4).join(" ").replace(/[.,!?;:]+$/, "");
}

const size = (text: string, big: number, steps: [number, number][]) => {
	for (const [len, px] of steps) if (text.length <= len) return px;
	return big;
};

/** First words of the narration, for a secondary label. */
const excerpt = (s: PieceScene, words = 7) => {
	const w = s.narration.trim().split(/\s+/);
	return w.slice(0, words).join(" ") + (w.length > words ? "…" : "");
};

// Motion helpers shared by every look (only transform/opacity are written).
const HELPERS = `
const $=id=>document.getElementById(id);
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const P=(t,a,d)=>clamp((t-a)/d);
const eo=x=>1-Math.pow(1-x,3);
const eio=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
const eb=x=>{const c1=1.70158,c3=c1+1;return 1+c3*Math.pow(x-1,3)+c1*Math.pow(x-1,2)};
function S(id,{x=0,y=0,s=1,sx=null,r=0,o=1}={}){const e=$(id);if(!e)return;e.style.transform=\`translate(\${x}px,\${y}px) scale(\${sx===null?s:sx},\${s}) rotate(\${r}deg)\`;e.style.opacity=o;}
function pop(id,t,a,{r=0,d=.45}={}){const p=P(t,a,d);S(id,{s:p<=0?.6:.6+.4*eb(p),r,o:p>0?1:0});}
function slide(id,t,a,{dx=0,dy=60,d=.5,r=0}={}){const p=eo(P(t,a,d));S(id,{x:dx*(1-p),y:dy*(1-p),o:p,r});}
function sceneOf(t){for(let i=1;i<=N;i++){if(t>=B[i-1]&&t<B[i])return i;}return N;}
function subs(t,y=14){const c=CUES.find(c=>t>=c[0]&&t<c[1]);$('sub').style.display=c?'block':'none';if(c){$('subt').textContent=c[2];const p=eo(P(t,c[0],.18));S('subt',{y:y*(1-p),o:p});}}
`;

interface Built {
	css: string;
	body: string;
	script: string;
}

// ------------------------------------------------------------- biografi

function biografi(scenes: PieceScene[], title: string): Built {
	const tags = ["y", "k", "r", "w"];
	const cards = ["#111111", "#E8402C", "#2B2B31", "#1F3A5F"];
	const T = esc(title.toUpperCase());
	const body = scenes
		.map((s, i) => {
			const n = i + 1;
			const last = i === scenes.length - 1;
			const h = esc(headline(s).toUpperCase());
			const badge = i === 0 ? "HOOK" : last ? "FOLLOW" : String(n).padStart(2, "0");
			const initial = esc((title.trim()[0] ?? "K").toUpperCase());
			return `<div class="scene${last ? " cta" : ""}" id="s${n}">
  <div class="big abs" id="s${n}bg">${T} · ${T}</div>
  <div class="card abs" id="s${n}card"><div class="fill" style="background:linear-gradient(160deg,${cards[i % cards.length]},#3a3a3a)"></div><div class="mono">${initial}</div><div class="credit">${esc(excerpt(s, 6))}</div></div>
  <div class="tag ${tags[i % tags.length]} abs" id="s${n}t" style="font-size:${size(h, 64, [[10, 120], [18, 96], [28, 80]])}px">${h}</div>
  <div class="chip abs" id="s${n}c">${badge}</div>
</div>`;
		})
		.join("\n");
	return {
		css: `
html,body,#stage{background:#F1EDE4}
.scene.cta{background:#FFD21F}
.big{left:-60px;top:250px;font-family:Anton;font-size:330px;line-height:.92;color:#E4DDCD;white-space:nowrap;text-transform:uppercase}
.card{left:170px;top:420px;width:740px;height:720px;overflow:hidden;border:12px solid #fff;box-shadow:0 30px 60px rgba(0,0,0,.28)}
.card .fill{position:absolute;inset:0}
.card .mono{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-family:Anton;font-size:520px;color:rgba(255,255,255,.14)}
.card .credit{position:absolute;left:0;bottom:0;right:0;padding:10px 16px;background:rgba(0,0,0,.55);color:#fff;font:500 24px Inter}
.tag{left:70px;top:1180px;max-width:940px;font-family:Anton;text-transform:uppercase;padding:12px 28px 4px;line-height:1;white-space:normal}
.y{background:#FFD21F;color:#111}.k{background:#111;color:#FFD21F}.r{background:#E8402C;color:#fff}.w{background:#fff;color:#111;border:6px solid #111}
.chip{left:70px;top:300px;font:800 36px Inter;padding:12px 26px;border-radius:999px;border:4px solid #111;background:#fff;color:#111}
#sub{position:absolute;left:60px;right:60px;top:1395px;text-align:center}
#sub span{display:inline-block;background:#111;color:#fff;font:800 50px/1.18 Inter;padding:14px 26px;border-radius:14px;max-width:960px}
.wipe{position:absolute;top:-200px;left:-210px;width:1500px;height:2320px}
.grain{position:absolute;inset:0;opacity:.07;background-image:radial-gradient(#000 1px,transparent 1.4px);background-size:7px 7px}`,
		body: `${body}
<div class="grain"></div>
<div id="sub"><span id="subt"></span></div>
<div class="wipe" id="w0" style="background:#FFD21F"></div><div class="wipe" id="w1" style="background:#111"></div><div class="wipe" id="w2" style="background:#E8402C"></div>`,
		script: `
function render(t){
  const cur=sceneOf(t);
  for(let i=1;i<=N;i++)$('s'+i).style.display=i===cur?'block':'none';
  let w=null;for(let i=1;i<N;i++){if(Math.abs(t-B[i])<.28){w=i;break;}}
  for(let k=0;k<3;k++)S('w'+k,{x:-3000,o:0});
  if(w){const q=(t-B[w]+.28)/.56;const dir=w%2?1:-1;const x=q<.5?(-1600+1600*eio(q*2)):(1600*eio((q-.5)*2));S('w'+((w-1)%3),{x:x*dir,r:8*dir});}
  subs(t);
  const a=B[cur-1],d=B[cur]-a,k=clamp((t-a)/d),id='s'+cur;
  S(id+'bg',{x:-220*k});
  const cp=P(t,a+.1,.6);S(id+'card',{y:80*(1-eo(cp)),s:(cp<=0?.92:.92+.08*eo(cp))*(1+.04*k),r:cur%2?-1.5:1.5,o:cp>0?1:0});
  slide(id+'t',t,a+.45,{dx:cur%2?-600:600,dy:0,r:-2});
  if(t>a+1)$(id+'t').style.transform+=\` translateY(\${Math.sin((t-a-1)*2)*6}px)\`;
  pop(id+'c',t,a+.2,{r:cur%2?-3:3});
}`,
	};
}

// ------------------------------------------------------------------ vox

function vox(scenes: PieceScene[], title: string): Built {
	const torn = (seed: number) => {
		// A fixed, irregular torn edge (static clip-path on the sheet).
		const pts: string[] = [];
		const n = 14;
		for (let i = 0; i <= n; i++) pts.push(`${((i / n) * 100).toFixed(1)}% ${(((seed * 7 + i * 13) % 5) * 0.9).toFixed(1)}%`);
		for (let i = n; i >= 0; i--) pts.push(`${((i / n) * 100).toFixed(1)}% ${(100 - ((seed * 5 + i * 11) % 5) * 0.9).toFixed(1)}%`);
		return `polygon(${pts.join(",")})`;
	};
	const body = scenes
		.map((s, i) => {
			const n = i + 1;
			const last = i === scenes.length - 1;
			const h = esc(headline(s).toUpperCase());
			const words = h.split(" ");
			const key = words.length > 1 ? words.pop()! : words[0];
			const lead = words.length && words[0] !== key ? words.join(" ") + " " : "";
			const stamp = i === 0 ? "SIMAK" : last ? "FOLLOW" : "";
			const fs = size(h, 64, [[10, 110], [18, 92], [30, 76]]);
			return `<div class="scene" id="s${n}"><div class="cam" id="s${n}cam">
  <div class="card abs" id="s${n}h" style="left:70px;top:330px;width:940px"><b class="sheet" style="clip-path:${torn(n)}"></b><div class="txt"><span class="h" style="font-size:${fs}px">${lead}<span class="kw"><i class="hl" id="s${n}hl"><b class="sheet y"></b></i><span class="kt">${key}</span></span></span></div></div>
  <div class="card abs" id="s${n}d" style="left:${i % 2 ? 300 : 110}px;top:${i % 2 ? 760 : 820}px;width:660px"><b class="sheet kraftish" style="clip-path:${torn(n + 3)}"></b><div class="txt"><span class="s it" style="font-size:40px">${esc(excerpt(s, 8))}</span></div></div>
  <div class="tape abs" id="s${n}tp" style="left:${i % 2 ? 840 : 140}px;top:${i % 2 ? 735 : 795}px"></div>
  ${stamp ? `<div class="stamp abs" id="s${n}st" style="left:${last ? 300 : 560}px;top:1110px">${stamp}</div>` : `<div class="num abs" id="s${n}st" style="left:820px;top:1150px">${String(n).padStart(2, "0")}</div>`}
</div></div>`;
		})
		.join("\n");
	void title;
	return {
		css: `
html,body,#stage{background:#efe6d2}
.paper{position:absolute;inset:0;background:radial-gradient(ellipse at 30% 20%,rgba(255,255,255,.35),transparent 60%),repeating-linear-gradient(0deg,rgba(90,70,40,.035) 0 2px,transparent 2px 6px),#efe6d2}
.cam{position:absolute;inset:0;transform-origin:540px 900px}
.card{filter:drop-shadow(5px 10px 7px rgba(55,38,10,.34))}
.sheet{position:absolute;inset:0;background:#fbf7ee;display:block}
.sheet.y{background:#ffd84a}.sheet.kraftish{background:#e9dcc0}
.txt{position:relative;padding:28px 34px 24px;text-align:center}
.h{font-family:'Noto Serif',Georgia,serif;font-weight:700;line-height:1.04;color:#141414;text-transform:uppercase;letter-spacing:-1px}
.s{font-family:'Noto Serif',Georgia,serif;color:#141414}.it{font-style:italic}
.kw{position:relative;display:inline-block}
.kw .hl{position:absolute;left:-14px;right:-14px;top:36%;bottom:2%;transform-origin:0 50%}
.kw .kt{position:relative}
.stamp{color:#d6261c;border:9px solid #d6261c;font:700 92px/1 'Noto Serif',Georgia,serif;padding:14px 30px 8px;letter-spacing:3px;white-space:nowrap;background:rgba(251,247,238,.35)}
.num{font:700 120px/1 'Noto Serif',Georgia,serif;color:#d6261c}
.tape{width:150px;height:46px;background:rgba(226,211,168,.9)}
#sub{position:absolute;left:60px;right:60px;top:1560px;text-align:center}
#sub span{display:inline-block;background:#1f1d1a;color:#fbf7ee;font:700 44px/1.22 'Noto Serif',Georgia,serif;padding:12px 26px;max-width:960px}
#wipe{position:absolute;left:-260px;top:-340px;width:1600px;height:2600px}
#wipe .sheet{background:#e6d8b8 repeating-linear-gradient(90deg,transparent 0 46px,rgba(80,70,50,.13) 46px 300px,transparent 300px 340px)}
.grain{position:absolute;inset:0;opacity:.09;background-image:radial-gradient(#3a2a10 .8px,transparent 1.2px);background-size:5px 5px}`,
		body: `<div class="paper"></div>
${body}
<div class="grain"></div>
<div id="sub"><span id="subt"></span></div>
<div id="wipe"><b class="sheet"></b></div>`,
		script: `
const STEP=1/12; // stop-motion: motion moves on twos at 12 fps
function render(t0){
  const t=Math.floor(t0/STEP)*STEP;
  const cur=sceneOf(t0);
  for(let i=1;i<=N;i++)$('s'+i).style.display=i===cur?'block':'none';
  let w=null;for(let i=1;i<N;i++){if(Math.abs(t-B[i])<.3){w=i;break;}}
  if(w){const q=(t-B[w]+.3)/.6;const y=q<.5?(2600-2600*eio(q*2)):(-2600*eio((q-.5)*2));S('wipe',{y,r:w%2?3:-3});}else S('wipe',{y:-4000,o:0});
  subs(t0,0);
  const a=B[cur-1],d=B[cur]-a,k=clamp((t-a)/d),id='s'+cur;
  const moves=[{s:1+.08*k},{x:-50*k,s:1.06},{s:1.1-.08*k},{x:50*k,s:1.06}];
  S(id+'cam',moves[(cur-1)%4]);
  const hp=P(t,a+.05,.35);S(id+'h',{y:-40*(1-eo(hp)),r:cur%2?-1.2:1,o:hp>0?1:0});
  const lp=P(t,a+.6,.5);S(id+'hl',{sx:eo(lp),o:lp>0?1:0});
  const dp=P(t,a+.9,.35);S(id+'d',{x:(cur%2?1:-1)*500*(1-eo(dp)),r:cur%2?2:-2,o:dp>0?1:0});
  pop(id+'tp',t,a+1.2,{r:cur%2?-8:8});
  const sp=P(t,a+1.5,.25);S(id+'st',{s:sp<=0?1.8:1.8-.8*eo(sp),r:-6,o:sp>0?1:0});
}`,
	};
}

// ----------------------------------------------------------- whiteboard

function whiteboard(scenes: PieceScene[], title: string): Built {
	const inks = ["#1b1b1b", "#1f5fbf", "#c8231d", "#1d8a3a"];
	const body = scenes
		.map((s, i) => {
			const n = i + 1;
			const last = i === scenes.length - 1;
			const h = esc(headline(s));
			const fs = size(h, 72, [[10, 128], [18, 104], [30, 86]]);
			const hasNum = /\d/.test(h);
			// Approximate written width, for the eraser-cover and pen.
			const hw = Math.min(940, Math.round(h.length * fs * 0.56));
			const label = esc(excerpt(s, 7));
			const lw = Math.min(900, Math.round(label.length * 52 * 0.48));
			return `<div class="scene" id="s${n}">
  <div class="abs head" id="s${n}h" style="top:420px;font-size:${fs}px;color:${hasNum ? "#c8231d" : inks[0]}">${h}</div>
  <div class="abs cover" id="s${n}hc" style="top:400px;width:${hw + 60}px;height:${Math.round(fs * 2.6)}px"></div>
  ${hasNum || last ? `<div class="abs ring" id="s${n}r" style="top:${400 - 20}px;width:${hw + 120}px;height:${Math.round(fs * 1.6) + 80}px"></div>` : ""}
  <div class="abs under" id="s${n}u" style="top:${420 + Math.round(fs * 1.25)}px;width:${Math.min(hw, 900)}px;background:${inks[1]}"></div>
  <div class="abs arrow" id="s${n}a" style="top:${520 + Math.round(fs * 1.4)}px"><i></i><b></b></div>
  <div class="abs label" id="s${n}l" style="top:${720 + Math.round(fs * 1.4)}px">${label}</div>
  <div class="abs cover" id="s${n}lc" style="top:${700 + Math.round(fs * 1.4)}px;width:${lw + 60}px;height:180px"></div>
  <div class="abs pen" id="s${n}pen" data-hw="${hw}" data-lw="${lw}"><i></i><b></b></div>
</div>`;
		})
		.join("\n");
	void title;
	return {
		css: `
html,body,#stage{background:#f3f4f1}
/* Flat board where text is written (the write-on covers use the same colour); the ceiling-light sheen stays above it. */
.board{position:absolute;inset:0;background:radial-gradient(ellipse 620px 220px at 760px 120px,rgba(255,255,255,.9),rgba(255,255,255,0)),linear-gradient(180deg,#f3f4f1 0 75%,#eceee9)}
.ghost{position:absolute;border-radius:40px;background:#9aa0a6;opacity:.07;filter:blur(6px)}
.head{left:80px;width:940px;font-family:'Permanent Marker',cursive;line-height:1.18;white-space:normal}
.label{left:90px;width:900px;font-family:Kalam,cursive;font-weight:700;font-size:52px;line-height:1.25;color:#1b1b1b}
.cover{left:60px;background:#f3f4f1}
.under{left:80px;height:12px;border-radius:8px;transform-origin:0 50%}
.ring{left:30px;border:9px solid #c8231d;border-radius:50%}
.arrow{left:140px;width:360px;height:60px;transform-origin:0 50%}
.arrow i{position:absolute;left:0;top:26px;width:320px;height:10px;border-radius:6px;background:#c8231d}
.arrow b{position:absolute;right:0;top:8px;width:0;height:0;border-left:44px solid #c8231d;border-top:22px solid transparent;border-bottom:22px solid transparent}
.pen{left:0;top:0;width:60px;height:300px;transform-origin:30px 290px}
.pen i{position:absolute;left:14px;top:40px;width:34px;height:230px;border-radius:12px;background:linear-gradient(90deg,#20232a,#3a3f48)}
.pen b{position:absolute;left:20px;top:260px;width:22px;height:34px;border-radius:0 0 10px 10px;background:#1b1b1b}
.eraser{position:absolute;left:0;top:0;width:420px;height:200px;border-radius:18px;background:linear-gradient(180deg,#3b4a63 0 64%,#d9d2c4 64%)}
#sub{position:absolute;left:60px;right:60px;top:1460px;text-align:center}
#sub span{display:inline-block;background:rgba(255,255,255,.92);border:5px solid #1b1b1b;color:#1b1b1b;font:700 50px/1.2 Kalam,cursive;padding:12px 26px;border-radius:18px;max-width:960px}`,
		body: `<div class="board"></div>
<div class="ghost" style="left:120px;top:1180px;width:520px;height:46px"></div><div class="ghost" style="left:560px;top:260px;width:380px;height:38px"></div><div class="ghost" style="left:200px;top:1300px;width:300px;height:30px"></div>
${body}
<div id="sub"><span id="subt"></span></div>
<div class="eraser" id="er"></div>`,
		script: `
function write(id,cover,pen,t,a,d,top,width){
  const p=P(t,a,d);S(cover,{x:p*(width+80),o:p<1?1:0});
  if(p>0&&p<1){const wob=Math.sin(t*40)*6;S(pen,{x:60+p*width+wob,y:top-240+Math.sin(t*25)*10,r:18});return true;}
  return false;
}
function render(t){
  const cur=sceneOf(t);
  for(let i=1;i<=N;i++)$('s'+i).style.display=i===cur?'block':'none';
  let w=null;for(let i=1;i<N;i++){if(Math.abs(t-B[i])<.35){w=i;break;}}
  if(w){const q=(t-B[w]+.35)/.7;S('er',{x:-450+1500*q,y:500+Math.sin(q*Math.PI*3)*260,r:-8});}else S('er',{x:-900,o:0});
  subs(t,0);
  const a=B[cur-1],d=B[cur]-a,id='s'+cur;
  const head=$(id+'h'),hc=$(id+'hc'),pen=id+'pen';
  const hw=+$(pen).dataset.hw,lw=+$(pen).dataset.lw;
  const top=parseFloat(head.style.top);
  const hd=Math.min(1.4,Math.max(.6,d*.3));
  let writing=write(id+'h',id+'hc',pen,t,a+.1,hd,top,hw);
  const u=P(t,a+.15+hd,.35);S(id+'u',{sx:eio(u),o:u>0?1:0});
  if($(id+'r')){const rp=P(t,a+hd+.5,.4);S(id+'r',{s:rp<=0?.5:.5+.5*eb(rp),r:-4,o:rp>0?1:0});}
  const ap=P(t,a+hd+.4,.4);S(id+'a',{sx:eo(ap),r:12,o:ap>0?1:0});
  const ltop=parseFloat($(id+'l').style.top);
  writing=write(id+'l',id+'lc',pen,t,a+hd+.7,Math.min(1.6,d*.35),ltop,lw)||writing;
  if(!writing)S(pen,{x:1200,y:400,o:0});
}`,
	};
}

const LOOKS: Record<TemplateLook, (s: PieceScene[], title: string) => Built> = { biografi, vox, whiteboard };

export function buildPiece(input: PieceInput) {
	const scenes = input.scenes
		.filter((s) => s.seconds > 0)
		.map((s) => ({ ...s, seconds: Math.min(30, Math.max(1.5, s.seconds)) }));
	if (!scenes.length) throw new Error("storyboard has no scenes");
	const starts: number[] = [];
	let acc = 0;
	for (const s of scenes) {
		starts.push(+acc.toFixed(3));
		acc += s.seconds;
	}
	const duration = +acc.toFixed(3);
	const bounds = [...starts, duration];
	const cues = input.cues?.length ? input.cues : cuesFor(scenes, starts);
	const look = (input.look && LOOKS[input.look] ? input.look : "biografi") as TemplateLook;
	const built = LOOKS[look](scenes, input.title);

	const html = `<!doctype html>
<html><head><meta charset="utf-8">
<style>
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1920px;overflow:hidden}
#stage{position:absolute;inset:0;overflow:hidden}
.abs{position:absolute;will-change:transform,opacity}
.scene{position:absolute;inset:0;display:none}
${built.css}
</style></head>
<body><div id="stage">
${built.body}
</div>
<script>
${HELPERS}
const B=${JSON.stringify(bounds)};
const N=${scenes.length};
window.DURATION=${duration};
window.CUES=${JSON.stringify(cues)};
${built.script}
window.render=render;
render(0);
</script>
</body></html>`;

	return { html, durationSec: duration, look };
}
