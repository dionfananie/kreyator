// Chrome via Rustwright, plus a raw CDP session on the page target for what the alpha
// Node binding lacks (fixed viewport, transparent background, clipped PNG captures).
import fs from 'node:fs';

const CANDIDATES = [
  process.env.RUSTWRIGHT_CHROMIUM,
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

export function findChrome(explicit) {
  if (explicit) return explicit;
  for (const p of CANDIDATES) if (fs.existsSync(p)) return p;
  return undefined; // let rustwright resolve its own
}

export async function openPage(url, { width, height, chromePath, args = [] } = {}) {
  const { chromium } = await import('rustwright');
  const executablePath = findChrome(chromePath);
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none', `--window-size=${width},${height}`, ...args],
  });
  const page = await browser.newPage();
  const ws = new WebSocket(browser.wsEndpoint());
  await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      const { ok, bad } = pending.get(d.id);
      pending.delete(d.id);
      d.error ? bad(new Error(`${d.error.message || ''} ${JSON.stringify(d.error)}`)) : ok(d.result);
    }
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, bad) => {
    const i = ++id;
    pending.set(i, { ok, bad });
    ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  await page.goto(url, { waitUntil: 'load' });
  const { targetInfos } = await send('Target.getTargets');
  const targets = targetInfos.filter((t) => t.type === 'page' && t.url === url);
  if (!targets.length) throw new Error(`page target for ${url} not found`);
  let session = null;
  for (const tgt of targets) {
    const { sessionId } = await send('Target.attachToTarget', { targetId: tgt.targetId, flatten: true });
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
    session = sessionId;
  }
  const cdp = (method, params = {}) => send(method, params, session);
  // Evaluate an expression in the page and return its JSON value (works for large payloads).
  const evaluate = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`page error: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result.value;
  };
  await evaluate(`(async () => {
    await Promise.all([...document.fonts].map((f) => f.load().catch(() => {})));
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
    return true;
  })()`);
  const capture = async (clip) =>
    Buffer.from((await cdp('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false, clip: { ...clip, scale: 1 } })).data, 'base64');
  const close = async () => { try { ws.close(); } catch {} await browser.close(); };
  return { browser, page, cdp, evaluate, capture, close };
}
