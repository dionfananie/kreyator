// Injected into the piece page by exportLayers(). Plain browser JS; defines window.__gc.
// 1. simulate(): run render(t) for every frame from 0, find which elements it changes, record a timeline.
// 2. analyze(): on a fresh load, build the paint tree (nodes, raster runs, shapes, images) from the DOM.
// 3. prepare()/shift()/unprepare(): show one raster run at rest so Node can capture it as a PNG.
(() => {
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'LINK', 'META', 'NOSCRIPT', 'TITLE', 'HEAD']);
  const SHAPES = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon']);
  const BASE_CONT = ['transform', 'opacity', 'clip-path', 'display', 'visibility'];
  const SHAPE_CONT = ['stroke-dasharray', 'stroke-dashoffset', 'fill', 'stroke', 'stroke-width', 'fill-opacity', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin'];
  const REPLACED = new Set(['IMG', 'CANVAS', 'VIDEO', 'IFRAME', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'OBJECT', 'EMBED', 'PROGRESS', 'METER']);
  const warnings = [];
  const warn = (m) => { if (!warnings.includes(m)) warnings.push(m); };

  const isShape = (e) => e instanceof SVGElement && SHAPES.has(e.localName);
  const isSvgRoot = (e) => e instanceof SVGSVGElement && !e.ownerSVGElement;
  const inSvg = (e) => e instanceof SVGElement && !isSvgRoot(e);
  const elements = () => [...document.body.querySelectorAll('*')].filter((e) => !SKIP.has(e.tagName.toUpperCase()));

  // Stable key: unique id, else element-index path from <body>.
  function keyOf(e) {
    if (e.id) { try { if (document.querySelectorAll('#' + CSS.escape(e.id)).length === 1) return '#' + e.id; } catch {} }
    const parts = [];
    for (let n = e; n && n !== document.body; n = n.parentElement) parts.unshift([...n.parentElement.children].indexOf(n));
    return 'p:' + parts.join('.');
  }
  const byKey = (k) => (k.startsWith('#') ? document.getElementById(k.slice(1)) : k.slice(2).split('.').reduce((n, i) => n.children[+i], document.body));

  const scratch = document.createElement('div');
  const parseCache = new Map();
  function parseCss(text) {
    if (parseCache.has(text)) return parseCache.get(text);
    scratch.style.cssText = text || '';
    const m = {};
    for (let i = 0; i < scratch.style.length; i++) { const n = scratch.style.item(i); m[n] = scratch.style.getPropertyValue(n); }
    parseCache.set(text, m);
    return m;
  }
  const attrsOf = (e) => { const o = {}; for (const a of e.attributes) if (a.name !== 'style') o[a.name] = a.value; return o; };

  // ---------------------------------------------------------------- 1. simulate
  function simulate({ frames, fps, renderExpr, maxStates }) {
    const fn = new Function('t', 'f', renderExpr);
    const all = elements();
    const init = new Map(all.map((e) => [e, { css: e.getAttribute('style') || '', html: e.innerHTML, attrs: attrsOf(e) }]));
    const changes = new Map(); // el -> { style: [[f, css]], html: [[f, html]], attrs: [[f, json]] }
    const ch = (e) => { if (!changes.has(e)) changes.set(e, { style: [], html: [], attrs: [] }); return changes.get(e); };
    const created = new Set();
    const obs = new MutationObserver(() => {});
    obs.observe(document.body, { subtree: true, attributes: true, childList: true, characterData: true });
    const t0 = performance.now();
    for (let f = 0; f < frames; f++) {
      fn(f / fps, f);
      const seen = new Map();
      for (const r of obs.takeRecords()) {
        let e = r.target.nodeType === 1 ? r.target : r.target.parentElement;
        if (!e || !init.has(e)) {
          // nodes created by render(t) itself: charge the change to the nearest original ancestor
          while (e && !init.has(e)) e = e.parentElement;
          if (!e) continue;
          created.add(keyOf(e));
          seen.set(e, (seen.get(e) || new Set()).add('html'));
          continue;
        }
        const s = seen.get(e) || new Set();
        if (r.type === 'attributes') s.add(r.attributeName === 'style' ? 'style' : 'attrs');
        else s.add('html');
        seen.set(e, s);
      }
      for (const [e, s] of seen) {
        const c = ch(e);
        if (s.has('style')) c.style.push([f, e.getAttribute('style') || '']);
        if (s.has('html')) c.html.push([f, e.innerHTML]);
        if (s.has('attrs')) c.attrs.push([f, JSON.stringify(attrsOf(e))]);
      }
    }
    obs.disconnect();
    const simMs = performance.now() - t0;
    for (const k of created) warn(`render(t) creates or replaces child nodes inside ${k}; it is treated as discrete states of that element`);

    const out = {};
    for (const [e, c] of changes) {
      const key = keyOf(e);
      const kind = isShape(e) ? 'shape' : e instanceof HTMLImageElement ? 'img' : 'box';
      const iv = init.get(e);
      // per-property change lists, starting with the initial value at frame -1
      const seq = [[-1, parseCss(iv.css)], ...c.style.map(([f, css]) => [f, parseCss(css)])];
      const names = new Set(); for (const [, m] of seq) for (const n in m) names.add(n);
      const props = {};
      for (const n of names) {
        const list = [];
        for (const [f, m] of seq) { const v = m[n] ?? ''; if (!list.length || list.at(-1)[1] !== v) list.push([f, v]); }
        if (list.length > 1) props[n] = list;
      }
      const htmlList = [[-1, iv.html], ...c.html].filter((x, i, a) => i === 0 || x[1] !== a[i - 1][1]);
      const attrList = [[-1, JSON.stringify(iv.attrs)], ...c.attrs].filter((x, i, a) => i === 0 || x[1] !== a[i - 1][1]);
      const contNames = new Set(kind === 'shape' ? [...BASE_CONT, ...SHAPE_CONT] : BASE_CONT);
      const cont = {}, disc = {};
      for (const [n, l] of Object.entries(props)) (contNames.has(n) ? cont : disc)[n] = l;
      if (kind === 'shape' && cont.transform) { disc.transform = cont.transform; delete cont.transform; }
      const hasHtml = htmlList.length > 1, hasAttrs = attrList.length > 1;
      if (!Object.keys(cont).length && !Object.keys(disc).length && !hasHtml && !hasAttrs) continue;
      const rec = { key, kind, tag: e.tagName.toLowerCase(), cont };
      if (Object.keys(disc).length || hasHtml || hasAttrs) {
        // discrete states: every distinct combination of non-geometric values (text, colours, classes...)
        const evs = [];
        for (const [n, l] of Object.entries(disc)) for (const [f, v] of l) evs.push([f, 'p', n, v]);
        if (hasHtml) for (const [f, v] of htmlList) evs.push([f, 'h', null, v]);
        if (hasAttrs) for (const [f, v] of attrList) evs.push([f, 'a', null, v]);
        evs.sort((a, b) => a[0] - b[0]);
        const cur = { props: {}, html: null, attrs: null };
        const states = [], index = new Map(), timeline = [];
        for (let i = 0; i < evs.length;) {
          const f = evs[i][0];
          for (; i < evs.length && evs[i][0] === f; i++) {
            const [, k, n, v] = evs[i];
            if (k === 'p') cur.props[n] = v; else if (k === 'h') cur.html = v; else cur.attrs = v;
          }
          const s = JSON.stringify(cur);
          if (!index.has(s)) {
            if (states.length >= maxStates) throw new Error(`${key}: more than ${maxStates} discrete states (${[...Object.keys(disc), hasHtml ? 'text/html' : '', hasAttrs ? 'attributes' : ''].filter(Boolean).join(', ')}). Use transform/opacity/clip-path for continuous motion, or raise maxStates.`);
            index.set(s, states.length);
            states.push({ props: { ...cur.props }, html: hasHtml ? cur.html : undefined, attrs: hasAttrs ? JSON.parse(cur.attrs) : undefined });
          }
          const idx = index.get(s);
          if (!timeline.length || timeline.at(-1)[1] !== idx) timeline.push([f, idx]);
        }
        rec.states = states;
        rec.stateTimeline = timeline;
        rec.discNames = Object.keys(disc);
      }
      if (kind === 'shape' && rec.states) warn(`${key}: SVG shape with non-geometric changes (${rec.discNames.join(', ') || 'text'}) is not supported; it is drawn with its initial values`);
      // most common shown display value (to lay the element out at rest)
      if (cont.display) {
        const cnt = {};
        cont.display.forEach(([f, v], i) => { if (v && v !== 'none') { const next = cont.display[i + 1]?.[0] ?? frames; cnt[v] = (cnt[v] || 0) + (next - Math.max(f, 0)); } });
        rec.displayShown = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || 'block';
      }
      out[key] = rec;
    }
    return { dyn: out, simMs, warnings: warnings.slice() };
  }

  // ---------------------------------------------------------------- 2. analyze
  let SPECS = [], DYN = {}, ORIG = new Map();
  const rectOf = (r) => ({ l: r.left, t: r.top, w: r.width, h: r.height });
  const px = (v) => parseFloat(v) || 0;
  function paddingBox(e) {
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    const bl = px(cs.borderLeftWidth), bt = px(cs.borderTopWidth), br = px(cs.borderRightWidth), bb = px(cs.borderBottomWidth);
    return { l: r.left + bl, t: r.top + bt, w: r.width - bl - br, h: r.height - bt - bb };
  }
  function contentBox(e) {
    const p = paddingBox(e), cs = getComputedStyle(e);
    const pl = px(cs.paddingLeft), pt = px(cs.paddingTop), pr = px(cs.paddingRight), pb = px(cs.paddingBottom);
    return { l: p.l + pl, t: p.t + pt, w: p.w - pl - pr, h: p.h - pt - pb };
  }
  function isStackingContext(e, cs = getComputedStyle(e)) {
    if (cs.position !== 'static' && cs.zIndex !== 'auto') return true;
    if (cs.position === 'fixed' || cs.position === 'sticky') return true;
    const pd = e.parentElement && getComputedStyle(e.parentElement).display;
    if (/flex|grid/.test(pd || '') && cs.zIndex !== 'auto') return true;
    if (+cs.opacity < 1 || cs.transform !== 'none' || cs.translate !== 'none' || cs.rotate !== 'none' || cs.scale !== 'none') return true;
    if (cs.filter !== 'none' || cs.mixBlendMode !== 'normal' || cs.isolation === 'isolate' || cs.clipPath !== 'none' || (cs.mask && cs.mask !== 'none')) return true;
    if (/transform|opacity|filter/.test(cs.willChange)) return true;
    if (/paint|layout|strict|content/.test(cs.contain)) return true;
    return false;
  }
  function hasOwnPaint(e) {
    if (inSvg(e) || isSvgRoot(e)) {
      if (!isSvgRoot(e)) return false;
    } else if (REPLACED.has(e.tagName)) return true;
    const cs = getComputedStyle(e);
    const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return c === 'transparent' ? 0 : 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? +p[3] : 1; };
    if (alpha(cs.backgroundColor) > 0 || cs.backgroundImage !== 'none' || cs.boxShadow !== 'none') return true;
    for (const s of ['Top', 'Right', 'Bottom', 'Left']) if (px(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none' && cs['border' + s + 'Style'] !== 'hidden') return true;
    if (cs.outlineStyle !== 'none' && px(cs.outlineWidth) > 0) return true;
    for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) return true;
    if (cs.content && cs.content !== 'none' && cs.content !== 'normal') return true;
    return false;
  }
  function order(e, idx) {
    if (inSvg(e)) return [1, 0, idx];
    const cs = getComputedStyle(e);
    const positioned = cs.position !== 'static';
    const flexItem = /flex|grid/.test(getComputedStyle(e.parentElement).display);
    if ((positioned || flexItem) && cs.zIndex !== 'auto') { const z = +cs.zIndex; return [z < 0 ? 0 : z === 0 ? 2 : 3, z, idx]; }
    if (positioned || isStackingContext(e, cs) || NODEISH.has(e)) return [2, 0, idx];
    return [1, 0, idx];
  }
  const NODEISH = new Set();

  function analyze({ dyn, width, height }) {
    DYN = dyn;
    const dynEl = new Map(Object.keys(dyn).map((k) => [byKey(k), dyn[k]]));
    for (const [e, d] of dynEl) if (!e) throw new Error(`element ${d.key} not found after reload`);
    const all = elements();
    const treeIdx = new Map(all.map((e, i) => [e, i]));
    // ancestors of dynamic elements
    const hasDyn = new Set();
    for (const e of dynEl.keys()) for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) hasDyn.add(a);
    const displayOnly = (d) => !d.states && Object.keys(d.cont).every((n) => n === 'display' || n === 'visibility');
    // decide nodes with the original styles
    const isNode = new Map();
    for (const e of all) {
      const d = dynEl.get(e);
      const sc = (hasDyn.has(e) || d) && (isSvgRoot(e) || isStackingContext(e));
      isNode.set(e, (d && !displayOnly(d)) || !!sc);
    }
    for (const [e, v] of isNode) if (v) NODEISH.add(e);
    // rest values of each node / dynamic element, read with the animated inline values removed
    const nodeInfo = new Map();
    for (const e of all) {
      const d = dynEl.get(e);
      if (!isNode.get(e) && !d) continue;
      if (d) for (const n of Object.keys(d.cont)) e.style.removeProperty(n);
      const cs = getComputedStyle(e);
      const info = { css: { transform: cs.transform, opacity: +cs.opacity, display: cs.display, visibility: cs.visibility } };
      if (cs.translate !== 'none' || cs.rotate !== 'none' || cs.scale !== 'none') warn(`${keyOf(e)}: CSS translate/rotate/scale properties are ignored; use transform`);
      if (isNode.get(e) && (cs.filter !== 'none' || cs.mixBlendMode !== 'normal')) warn(`${keyOf(e)}: filter / mix-blend-mode on an animated element is not supported`);
      if (d?.kind === 'shape') {
        info.paint = { fill: cs.fill, stroke: cs.stroke, strokeWidth: cs.strokeWidth, lineCap: cs.strokeLinecap, lineJoin: cs.strokeLinejoin, miter: cs.strokeMiterlimit,
          dash: cs.strokeDasharray, dashOffset: cs.strokeDashoffset, fillOpacity: cs.fillOpacity, strokeOpacity: cs.strokeOpacity, fillRule: cs.fillRule };
        if (/url\(/.test(cs.fill + cs.stroke)) warn(`${keyOf(e)}: gradient/pattern paint on an animated SVG shape is not supported`);
        if (e.hasAttribute('pathLength')) warn(`${keyOf(e)}: pathLength is ignored`);
      }
      nodeInfo.set(e, info);
    }
    // put everything at rest: nodes untransformed and opaque, toggled elements shown
    for (const e of all) {
      const d = dynEl.get(e);
      if (isNode.get(e)) {
        for (const [n, v] of [['transform', 'none'], ['translate', 'none'], ['rotate', 'none'], ['scale', 'none'], ['opacity', '1'], ['clip-path', 'none']]) e.style.setProperty(n, v, 'important');
      }
      if (d?.cont.display) e.style.setProperty('display', d.displayShown || 'block', 'important');
      if (d?.cont.visibility) e.style.setProperty('visibility', 'visible', 'important');
    }
    // geometry of nodes
    const nodeGeo = (e) => {
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      const [ox, oy] = cs.transformOrigin.split(' ').map(px);
      const g = { box: rectOf(r), origin: [r.left + ox, r.top + oy] };
      if (inSvg(e) || isSvgRoot(e)) { const b = e.getBoundingClientRect(); g.origin = [b.left + b.width / 2, b.top + b.height / 2]; }
      return g;
    };
    const clipOf = (e) => {
      if (e === document.body || e === document.documentElement || inSvg(e)) return null;
      const cs = getComputedStyle(e);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') return null;
      if (px(cs.borderTopLeftRadius) + px(cs.borderTopRightRadius) + px(cs.borderBottomLeftRadius) + px(cs.borderBottomRightRadius) > 0) warn(`${keyOf(e)}: rounded overflow clip is drawn as a rectangle`);
      return paddingBox(e);
    };

    SPECS = [];
    const specOf = (parts, owner, vis, clips) => { const id = SPECS.length; SPECS.push({ id, parts, owner, vis, clips }); return id; };

    function participants(parent, vis, clips) {
      const out = [];
      for (const c of parent.children) {
        if (SKIP.has(c.tagName.toUpperCase())) continue;
        const d = dynEl.get(c);
        if (!d && getComputedStyle(c).display === 'none') continue;
        if (isNode.get(c)) { out.push({ type: 'node', el: c, ord: order(c, treeIdx.get(c)), vis, clips }); continue; }
        if (hasDyn.has(c) || d) {
          const cvis = d && (d.cont.display || d.cont.visibility) ? [...vis, keyOf(c)] : vis;
          if (hasOwnPaint(c)) out.push({ type: 'own', el: c, ord: order(c, treeIdx.get(c)), vis: cvis, clips });
          const cl = clipOf(c);
          out.push(...participants(c, cvis, cl ? [...clips, cl] : clips));
          continue;
        }
        out.push({ type: 'unit', el: c, ord: order(c, treeIdx.get(c)), vis, clips });
      }
      return out;
    }
    const cmp = (a, b) => a.ord[0] - b.ord[0] || a.ord[1] - b.ord[1] || a.ord[2] - b.ord[2];
    function items(list, owner) {
      list.sort(cmp);
      const res = [];
      for (const p of list) {
        if (p.type === 'node') { res.push({ node: buildNode(p.el), vis: p.vis, clips: p.clips }); continue; }
        const part = { key: keyOf(p.el), own: p.type === 'own' };
        const last = res.at(-1);
        if (last && last.raster !== undefined && JSON.stringify(last.vis) === JSON.stringify(p.vis) && JSON.stringify(last.clips) === JSON.stringify(p.clips)) SPECS[last.raster].parts.push(part);
        else res.push({ raster: specOf([part], owner, p.vis, p.clips), vis: p.vis, clips: p.clips });
      }
      return res;
    }
    function buildNode(e) {
      const d = dynEl.get(e), info = nodeInfo.get(e);
      const key = keyOf(e);
      const node = { key, kind: 'ctx', dynamic: !!d, ...nodeGeo(e), css: info.css };
      if (d?.kind === 'shape') {
        const m = e.getScreenCTM();
        node.kind = 'shape';
        node.shape = { d: shapePath(e), ctm: [m.a, m.b, m.c, m.d, m.e, m.f], paint: info.paint };
        return node;
      }
      if (d?.kind === 'img' && !d.states && /^(file:|data:)/.test(e.currentSrc || e.src)) {
        const cs = getComputedStyle(e);
        node.kind = 'img';
        node.img = { src: e.currentSrc || e.src, fit: cs.objectFit, pos: cs.objectPosition, content: contentBox(e), natural: [e.naturalWidth, e.naturalHeight] };
        return node;
      }
      if (d?.states && [...e.querySelectorAll('*')].some((x) => dynEl.has(x))) warn(`${key}: element with discrete states contains animated children; children are drawn as part of each state`);
      const owner = d?.states ? key : null;
      // a stateful element may only get paint in some states (e.g. a background colour set by render)
      const list = d?.states || hasOwnPaint(e) ? [{ type: 'own', el: e, ord: [-1, 0, 0], vis: [], clips: [] }] : [];
      const cl = clipOf(e);
      list.push(...participants(e, [], cl ? [cl] : []));
      node.items = items(list, owner);
      return node;
    }
    function shapePath(e) {
      const a = (n) => +e.getAttribute(n) || 0;
      switch (e.localName) {
        case 'path': return e.getAttribute('d') || '';
        case 'circle': { const cx = a('cx'), cy = a('cy'), r = a('r'); return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`; }
        case 'ellipse': { const cx = a('cx'), cy = a('cy'), rx = a('rx'), ry = a('ry'); return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`; }
        case 'rect': { const x = a('x'), y = a('y'), w = a('width'), h = a('height'); let rx = a('rx'), ry = a('ry'); if (!e.hasAttribute('ry')) ry = rx; if (!e.hasAttribute('rx')) rx = ry; rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
          return rx || ry ? `M${x + rx} ${y}h${w - 2 * rx}a${rx} ${ry} 0 0 1 ${rx} ${ry}v${h - 2 * ry}a${rx} ${ry} 0 0 1 ${-rx} ${ry}h${-(w - 2 * rx)}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}v${-(h - 2 * ry)}a${rx} ${ry} 0 0 1 ${rx} ${-ry}z` : `M${x} ${y}h${w}v${h}h${-w}z`; }
        case 'line': return `M${a('x1')} ${a('y1')}L${a('x2')} ${a('y2')}`;
        case 'polyline': case 'polygon': { const p = (e.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number); let s = ''; for (let i = 0; i + 1 < p.length; i += 2) s += (i ? 'L' : 'M') + p[i] + ' ' + p[i + 1]; return s + (e.localName === 'polygon' ? 'z' : ''); }
      }
      return '';
    }

    const rootList = participants(document.body, [], []);
    const root = { key: null, kind: 'ctx', items: items(rootList, null) };
    const cs = getComputedStyle(document.documentElement), bs = getComputedStyle(document.body);
    const bgAlpha = (c) => !/rgba\(.*,\s*0\)$/.test(c) && c !== 'transparent';
    const background = bgAlpha(cs.backgroundColor) ? cs.backgroundColor : bgAlpha(bs.backgroundColor) ? bs.backgroundColor : 'rgb(255, 255, 255)';
    if (cs.backgroundImage !== 'none' || bs.backgroundImage !== 'none') warn('background-image on html/body is not captured; put it on a full-frame element');

    // export mode: transparent page, everything hidden unless marked
    const st = document.createElement('style');
    st.id = '__gc_style';
    st.textContent = `html,body{background:transparent!important}
body *{visibility:hidden!important}
body [data-gcs],body [data-gcs] *{visibility:visible!important}
body [data-gco]{visibility:visible!important}`;
    document.head.appendChild(st);
    const rest = {};
    for (const [e, d] of dynEl) rest[d.key] = nodeInfo.get(e).css;
    return { root, specs: SPECS, background, rest, warnings: warnings.slice() };
  }

  // ---------------------------------------------------------------- 3. capture helpers
  let ACTIVE = null;
  function applyState(key, s) {
    const e = byKey(key), st = DYN[key].states[s];
    for (const [n, v] of Object.entries(st.props)) v === '' ? e.style.removeProperty(n) : e.style.setProperty(n, v);
    if (st.html !== undefined && st.html !== null && e.innerHTML !== st.html) e.innerHTML = st.html;
    if (st.attrs) { for (const a of [...e.attributes]) if (a.name !== 'style' && !(a.name in st.attrs)) e.removeAttribute(a.name); for (const [n, v] of Object.entries(st.attrs)) if (n !== 'style') e.setAttribute(n, v); }
  }
  async function prepare(id, state) {
    const spec = SPECS[id];
    if (spec.owner !== null && state !== null) {
      applyState(spec.owner, state);
      // newly inserted images must be decoded before capture
      await Promise.all([...byKey(spec.owner).querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
    }
    const els = spec.parts.map((p) => ({ e: byKey(p.key), own: p.own }));
    for (const { e, own } of els) e.setAttribute(own ? 'data-gco' : 'data-gcs', '');
    let L = Infinity, T = Infinity, R = -Infinity, B = -Infinity, pad = 24;
    const add = (r) => { if (!r.width && !r.height) return; L = Math.min(L, r.left); T = Math.min(T, r.top); R = Math.max(R, r.right); B = Math.max(B, r.bottom); };
    const extent = (x) => {
      const cs = getComputedStyle(x);
      for (const sh of [cs.boxShadow, cs.textShadow]) if (sh && sh !== 'none') for (const part of sh.split(/,(?![^(]*\))/)) { const n = (part.match(/-?[\d.]+px/g) || []).map(px); pad = Math.max(pad, 24 + Math.max(Math.abs(n[0] || 0), Math.abs(n[1] || 0)) + (n[2] || 0) + Math.max(0, n[3] || 0)); }
      if (x instanceof SVGGraphicsElement && cs.stroke !== 'none') { const m = x.getScreenCTM(); const k = m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1; pad = Math.max(pad, 24 + px(cs.strokeWidth) * k); }
    };
    for (const { e, own } of els) {
      add(e.getBoundingClientRect()); extent(e);
      if (own) { const rg = document.createRange(); for (const n of e.childNodes) if (n.nodeType === 3) { rg.selectNodeContents(n); for (const r of rg.getClientRects()) add(r); } continue; }
      for (const c of e.querySelectorAll('*')) { add(c.getBoundingClientRect()); extent(c); }
      const rg = document.createRange(); rg.selectNodeContents(e); for (const r of rg.getClientRects()) add(r);
    }
    // top-most marked elements are the ones we shift when the run lies outside the viewport
    const roots = els.map((x) => x.e).filter((e) => !els.some((o) => o.e !== e && o.e.contains(e)));
    ACTIVE = { spec, els, roots, saved: [] };
    if (L === Infinity) return { empty: true };
    return { L: Math.floor(L - pad), T: Math.floor(T - pad), R: Math.ceil(R + pad), B: Math.ceil(B + pad) };
  }
  function shift(dx, dy) {
    const a = ACTIVE;
    if (!a.saved.length) {
      for (const e of a.roots) {
        a.saved.push([e, 'translate', e.style.getPropertyValue('translate'), e.style.getPropertyPriority('translate')]);
        for (let p = e.parentElement; p; p = p.parentElement) {
          const cs = getComputedStyle(p);
          if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
            for (const n of ['overflow-x', 'overflow-y']) a.saved.push([p, n, p.style.getPropertyValue(n), p.style.getPropertyPriority(n)]);
            p.style.setProperty('overflow-x', 'visible', 'important'); p.style.setProperty('overflow-y', 'visible', 'important');
          }
        }
      }
    }
    for (const e of a.roots) e.style.setProperty('translate', `${dx}px ${dy}px`, 'important');
    return true;
  }
  function unprepare() {
    const a = ACTIVE;
    if (!a) return true;
    for (const [e, n, v, p] of a.saved.reverse()) v ? e.style.setProperty(n, v, p) : e.style.removeProperty(n);
    for (const { e } of a.els) { e.removeAttribute('data-gcs'); e.removeAttribute('data-gco'); }
    // nodes keep translate:none at rest
    for (const { e } of a.els) if (NODEISH.has(e)) e.style.setProperty('translate', 'none', 'important');
    ACTIVE = null;
    return true;
  }
  window.__gc = { simulate, analyze, prepare, shift, unprepare, keyOf };
})();
