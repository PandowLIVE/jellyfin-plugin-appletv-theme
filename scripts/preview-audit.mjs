#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const cssText = fs.readFileSync(path.join(root, 'Jellyfin.Plugin.AppleTVTheme', 'Web', 'appletv-theme.css'), 'utf8');
const jsText = fs.readFileSync(path.join(root, 'Jellyfin.Plugin.AppleTVTheme', 'Web', 'appletv-theme.js'), 'utf8');

const CHROME = process.env.CHROME || 'chromium';
const JELLYFIN_URL = process.env.JELLYFIN_URL || 'http://localhost:8096/web/index.html';
const JELLYFIN_USER = process.env.JELLYFIN_USER || '';
const JELLYFIN_PASS = process.env.JELLYFIN_PASS || '';
const OUT_DIR = process.env.OUT_DIR || path.join(root, 'screenshots');

fs.mkdirSync(OUT_DIR, { recursive: true });

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jf-preview-'));
const port = 9244;
const proc = spawn(
  CHROME,
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--window-size=1440,900',
    'about:blank'
  ],
  { stdio: 'ignore' }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  let targets;
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      targets = await r.json();
      if (targets.length) break;
    } catch {}
    await sleep(200);
  }
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));

  let mid = 1;
  const pending = new Map();
  const runtimeErrors = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Runtime.exceptionThrown') {
      runtimeErrors.push(msg.params?.exceptionDetails?.text || 'Exception');
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = mid++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  const evalJS = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(JSON.stringify(res.exceptionDetails));
    }
    return res.result?.value;
  };

  return { ws, send, evalJS, runtimeErrors };
}

(async () => {
  const { ws, send, evalJS, runtimeErrors } = await connect();

  try {
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 2,
      mobile: false
    });

    // Block Branding/Css so ElegantFin doesn't pollute preview (non-destructive, browser-local only)
    await send('Fetch.enable', { patterns: [{ urlPattern: '*Branding/Css*' }, { urlPattern: '*ElegantFin*' }] });
    ws.addEventListener('message', async (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === 'Fetch.requestPaused') {
        await send('Fetch.fulfillRequest', {
          requestId: msg.params.requestId,
          responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'text/css' }],
          body: Buffer.from('/* Blocked ElegantFin in local preview */').toString('base64')
        }).catch(() => {});
      }
    });

    await send('Page.navigate', { url: JELLYFIN_URL });
    await sleep(4000);

    // Login using JELLYFIN_USER / JELLYFIN_PASS if provided and login form is shown
    const needsLogin = await evalJS('!!document.querySelector("#txtManualName")');
    if (needsLogin && JELLYFIN_USER) {
      await evalJS(`(() => {
        const setVal = (el, v) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        setVal(document.querySelector('#txtManualName'), ${JSON.stringify(JELLYFIN_USER)});
        setVal(document.querySelector('#txtManualPassword'), ${JSON.stringify(JELLYFIN_PASS)});
        document.querySelector('button[type=submit]').click();
      })()`);
      await sleep(5500);
    }

    const injectTheme = async (mode) => {
      await evalJS(`(() => {
        // Remove any lingering Branding / ElegantFin styles
        document.querySelectorAll('style, link[rel=stylesheet]').forEach((el) => {
          const t = el.textContent || '';
          const h = el.getAttribute('href') || '';
          if (t.includes('ElegantFin') || h.includes('ElegantFin') || h.includes('Branding/Css')) {
            el.remove();
          }
        });
        let st = document.getElementById('appletv-theme-css');
        if (!st) {
          st = document.createElement('style');
          st.id = 'appletv-theme-css';
        }
        st.textContent = ${JSON.stringify(cssText)};
        document.head.appendChild(st);

        if (!window.__appleTvThemeLoaded) {
          const sc = document.createElement('script');
          sc.textContent = ${JSON.stringify(jsText)};
          document.body.appendChild(sc);
        }

        const html = document.documentElement;
        html.classList.remove('layout-desktop', 'layout-mobile', 'layout-tv');
        html.classList.add(${JSON.stringify(mode)});
      })()`);
      await sleep(700);
    };

    const captureAndCheck = async (fileName, mode, hash, afterNav) => {
      if (hash) {
        await evalJS(`location.hash = ${JSON.stringify(hash)}`);
        await sleep(3200);
      }
      await injectTheme(mode);
      if (afterNav) {
        await evalJS(afterNav);
        await sleep(1600);
      }
      const metrics = await evalJS(`(() => {
        const doc = document.documentElement;
        const overflowX = doc.scrollWidth - doc.clientWidth;
        const tabbar = document.getElementById('atv-mobile-tabbar');
        const tabbarRect = tabbar && getComputedStyle(tabbar).display !== 'none' ? tabbar.getBoundingClientRect() : null;
        const hiddenTech = Array.from(document.querySelectorAll('.quality-overlay-container, .genre-overlay-container, .language-overlay-container, .awards-overlay-container, .je-tag-host, .mediaInfoItem-fileSize')).filter(el => getComputedStyle(el).display !== 'none').length;
        const bgBtn = !!document.querySelector('.bg-headerButton');
        const sbBtn = !!document.querySelector('.sb-headerButton');
        return {
          hash: location.hash,
          mode: doc.className,
          overflowX,
          hiddenTechVisibleCount: hiddenTech,
          bgHeaderVisible: bgBtn,
          sbHeaderVisible: sbBtn,
          tabbarHeight: tabbarRect ? Math.round(tabbarRect.height) : 0
        };
      })()`);

      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      const outPath = path.join(OUT_DIR, fileName);
      fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
      console.log(`${fileName}: ${JSON.stringify(metrics)}`);
      return metrics;
    };

    // Find a real movie ID from Home
    await evalJS(`location.hash = '#/home'`);
    await sleep(3000);
    const movieId = await evalJS(`(() => {
      const c = document.querySelector('#indexPage .card[data-type="Movie"]');
      return c ? c.getAttribute('data-id') : null;
    })()`);

    // ---- DESKTOP (1440x900) ----
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
    await captureAndCheck('desktop-home.png', 'layout-desktop', '#/home');
    if (movieId) {
      await captureAndCheck('desktop-details.png', 'layout-desktop', `#/details?id=${movieId}`);
    }
    await captureAndCheck('desktop-search.png', 'layout-desktop', '#/search');
    await captureAndCheck('desktop-bettergroup.png', 'layout-desktop', '#/bettergroup');
    await captureAndCheck('desktop-seerr-discover.png', 'layout-desktop', '#/seerr');
    await captureAndCheck('desktop-seerr-modal.png', 'layout-desktop', '#/seerr', `(() => {
      const c = document.querySelector('.sb-card[data-sb-status="3"], .sb-card[data-sb-status="2"], .sb-card:not([data-sb-status="5"])') || document.querySelector('.sb-card');
      if (c) c.click();
    })()`);
    await evalJS(`(() => { const cl = document.querySelector('.sb-close'); if (cl) cl.click(); })()`);
    await captureAndCheck('desktop-seerr-requests.png', 'layout-desktop', '#/seerr?tab=requests');
    await captureAndCheck('desktop-settings.png', 'layout-desktop', '#/mypreferencesmenu');

    // ---- MOBILE (390x844) ----
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await captureAndCheck('mobile-home.png', 'layout-mobile', '#/home');
    if (movieId) {
      await captureAndCheck('mobile-details.png', 'layout-mobile', `#/details?id=${movieId}`);
    }
    await captureAndCheck('mobile-bettergroup.png', 'layout-mobile', '#/bettergroup');
    await evalJS(`location.hash = '#/seerr'`);
    await sleep(3600);
    await captureAndCheck('mobile-seerr-modal.png', 'layout-mobile', null, `(() => {
      const c = document.querySelector('.sb-card[data-sb-status="3"], .sb-card[data-sb-status="2"], .sb-card:not([data-sb-status="5"])') || document.querySelector('.sb-card');
      if (c) c.click();
    })()`);
    await evalJS(`(() => { const cl = document.querySelector('.sb-close'); if (cl) cl.click(); })()`);

    // ---- TV (1920x1080) ----
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await captureAndCheck('tv-home.png', 'layout-tv', '#/home', `(() => {
      const card = document.querySelector('#indexPage .card a, #indexPage .card');
      if (card) card.focus();
    })()`);
    if (movieId) {
      await captureAndCheck('tv-details.png', 'layout-tv', `#/details?id=${movieId}`, `(() => {
        const play = document.querySelector('.btnPlay');
        if (play) play.focus();
      })()`);
    }
    await captureAndCheck('tv-bettergroup.png', 'layout-tv', '#/bettergroup', `(() => {
      const pick = document.querySelector('.bg-pick-card');
      if (pick) pick.focus();
    })()`);
    await captureAndCheck('tv-seerr-discover.png', 'layout-tv', '#/seerr', `(() => {
      const c = document.querySelector('.sb-card');
      if (c) c.focus();
    })()`);

    console.log('Runtime errors:', runtimeErrors.length, runtimeErrors);
  } finally {
    ws.close();
    proc.kill();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
})();
