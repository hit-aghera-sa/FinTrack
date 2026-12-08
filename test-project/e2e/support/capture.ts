// ENGINE-OWNED: e2e/support/capture.ts (role screens, 23 Nov 2026). Written by the engine before every check; never edit it.
// The three helpers every spec imports: settle, captureFeature, captureRoute.
// @ts-nocheck
import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createHash } from 'node:crypto';

const SHOTS_DIR = path.join(process.cwd(), '.qa', 'shots');

// Resolves when the screen has finished loading.
async function settle(page) {
  await page.waitForLoadState('domcontentloaded').catch(() => undefined);
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => undefined);
  await page.waitForTimeout(400);
}

// The route slug the acceptance grader matches (captureNameForRoute): `/patients/:id` -> `patients-id`.
function routeSlug(route) {
  return String(route).split('#')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// Up to 200 visible elements' computed-style facts, the viewport and the address (CAPTURE ARTIFACTS).
async function collectStyles(page) {
  return page.evaluate(() => {
    const elements = [];
    for (const node of Array.from(globalThis.document.querySelectorAll('*'))) {
      if (elements.length >= 200) break;
      const rect = node.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      const style = globalThis.getComputedStyle(node);
      if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') continue;
      elements.push({ tag: node.tagName.toLowerCase(), x: rect.x, y: rect.y, w: rect.width, h: rect.height,
        color: style.color, backgroundColor: style.backgroundColor, fontFamily: style.fontFamily,
        fontSize: style.fontSize, fontWeight: style.fontWeight, borderRadius: style.borderRadius });
    }
    return { url: globalThis.location.href, viewport: { width: globalThis.innerWidth, height: globalThis.innerHeight }, elements };
  });
}

async function writeShots(page, name) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  fs.writeFileSync(path.join(SHOTS_DIR, name + '.html'), await page.content());
  fs.writeFileSync(path.join(SHOTS_DIR, name + '.png'), await page.screenshot({ fullPage: true }));
  fs.writeFileSync(path.join(SHOTS_DIR, name + '.styles.json'), JSON.stringify(await collectStyles(page)));
}

// The test this call runs in, or null outside one.
function currentTest() {
  try { return test.info(); } catch { return null; }
}

// The address a page stands at: its path, or a hash route's path when the app routes by hash.
function standingPath(url) {
  if ((url.pathname === '/' || url.pathname === '') && url.hash.startsWith('#/')) return url.hash.slice(1).split('?')[0];
  return url.pathname;
}

// The route check's own address rule (its <route-arrival> text, verbatim): a parameter segment is a real record,
// never a placeholder, a create form or a sign-in screen.
const SIGN_IN_SEGMENT = /^(login|log-in|log_in|signin|sign-in|sign_in|auth|authenticate|sso)$/i;
function splitRoute(route) {
  try {
    const url = new URL(route, 'http://capture.invalid');
    return { path: url.pathname.replace(/\/+$/, '') || '/', state: url.search + url.hash };
  } catch { return null; }
}
const PARAM_SEGMENT = /^(?::[A-Za-z_][\w-]*|\[[^\]/]+\]|\{[^}/]+\})$/;
const NOT_A_RECORD = /^(new|create|add)$/i;
function pathSegments(path) {
  return path.split('/').filter((segment) => segment !== '').map((segment) => {
    try { return decodeURIComponent(segment); } catch { return segment; }
  });
}
function isRoutePattern(route) {
  const split = splitRoute(route);
  return split !== null && pathSegments(split.path).some((segment) => PARAM_SEGMENT.test(segment));
}
function matchesRoutePattern(pattern, observed) {
  const want = splitRoute(pattern);
  const got = splitRoute(observed);
  if (!want || !got) return false;
  const wanted = pathSegments(want.path);
  const given = pathSegments(got.path);
  if (wanted.length !== given.length) return false;
  let sawParameter = false;
  for (let index = 0; index < wanted.length; index++) {
    if (PARAM_SEGMENT.test(wanted[index])) {
      sawParameter = true;
      const value = given[index];
      if (PARAM_SEGMENT.test(value) || NOT_A_RECORD.test(value) || SIGN_IN_SEGMENT.test(value)) return false;
    } else if (wanted[index] !== given[index]) return false;
  }
  return sawParameter;
}
function routeArrival(requested, observed, requiredRoutes) {
  const want = splitRoute(requested);
  const got = splitRoute(observed);
  if (!want || !got) return requested === observed ? 'exact' : 'elsewhere';
  if (pathSegments(want.path).some((segment) => PARAM_SEGMENT.test(segment))) {
    if (!matchesRoutePattern(requested, observed)) return 'elsewhere';
    return want.state === '' || want.state === got.state ? 'pattern_match' : 'elsewhere';
  }
  if (want.path === got.path && want.state === got.state) return 'exact';
  if (want.state !== '') return 'elsewhere';
  if (want.path === got.path) return 'default_state';
  if (got.path.split('/').some((segment) => SIGN_IN_SEGMENT.test(segment))) return 'elsewhere';
  if (want.path === '/') {
    return (requiredRoutes || []).some((route) => { const r = splitRoute(route); return r !== null && r.path === got.path; }) ? 'root_redirect' : 'elsewhere';
  }
  return got.path.startsWith(want.path + '/') ? 'index_redirect' : 'elsewhere';
}

// Does the address stand on this route?
function routeMatches(route, address) {
  if (isRoutePattern(route)) return matchesRoutePattern(route, address);
  const want = splitRoute(route);
  const got = splitRoute(address);
  return want !== null && got !== null && pathSegments(want.path).join('/') === pathSegments(got.path).join('/');
}

// <mockup-match> ENGINE-OWNED (mockup match S0): measure each approved mockup screen this exam opens against the app,
// in this browser, signed in as this exam is, at the same address. Inputs come from the capture; absent, nothing runs.
const mockupMatch = (() => { try { return JSON.parse(process.env.ENGINE_QA_MOCKUP_MATCH || 'null'); } catch { return null; } })();
const MOCKUP_ORIGIN = 'http://mockup.invalid';
const MOCKUP_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:";
const MOCKUP_LAYOUT_HARVEST = "() => { var FIELDS = [\"display\",\"position\",\"flexDirection\",\"justifyContent\",\"alignItems\",\"gap\",\"color\",\"backgroundColor\",\"backgroundImage\",\"opacity\",\"fontFamily\",\"fontSize\",\"fontWeight\",\"fontStyle\",\"lineHeight\",\"letterSpacing\",\"textAlign\",\"textTransform\",\"textDecorationLine\",\"paddingTop\",\"paddingRight\",\"paddingBottom\",\"paddingLeft\",\"marginTop\",\"marginRight\",\"marginBottom\",\"marginLeft\",\"borderTopWidth\",\"borderRightWidth\",\"borderBottomWidth\",\"borderLeftWidth\",\"borderTopStyle\",\"borderTopColor\",\"borderRightColor\",\"borderBottomColor\",\"borderLeftColor\",\"borderTopLeftRadius\",\"borderTopRightRadius\",\"borderBottomRightRadius\",\"borderBottomLeftRadius\",\"boxShadow\",\"outlineStyle\",\"overflowX\",\"overflowY\",\"whiteSpace\",\"listStyleType\",\"cursor\"]; var LIMIT = 4000; var doc = globalThis.document; var win = globalThis; function classesOf(el) { return ((el.getAttribute && el.getAttribute(\"class\")) || \"\").trim().split(/\\s+/).filter(Boolean); } function seg(el) { var s = el.tagName.toLowerCase(); if (el.id) s += \"#\" + el.id;   var c = classesOf(el); if (c.length > 0) s += \".\" + c[0]; return s; } function classedAncestors(el) { var parts = []; var p = el.parentElement;   while (p && p !== doc.body && p !== doc.documentElement) { if (classesOf(p).length > 0) parts.unshift(seg(p)); p = p.parentElement; }   return parts; } function ownText(el) { var tag = el.tagName.toLowerCase();   if (tag === \"textarea\") return String(el.value).replace(/\\s+/g, \" \").trim().slice(0, 120);   if (tag === \"input\") { var ty = (el.getAttribute(\"type\") || \"text\").toLowerCase();     return ty === \"checkbox\" || ty === \"radio\" || ty === \"file\" ? \"\" : String(el.value).replace(/\\s+/g, \" \").trim().slice(0, 120); }   if (tag === \"select\") { var o = el.options && el.selectedIndex >= 0 ? el.options[el.selectedIndex] : null;     return o ? String(o.text).replace(/\\s+/g, \" \").trim().slice(0, 120) : \"\"; }   var t = \"\"; for (var i = 0; i < el.childNodes.length; i++) { var n = el.childNodes[i];   if (n.nodeType === 3) t += n.nodeValue; else if (n.nodeType === 1) t += \" \"; } return t.replace(/\\s+/g, \" \").trim().slice(0, 120); } var clear = new Map(); function transparent(el) { if (!el || el === doc.documentElement) return false;   if (clear.has(el)) return clear.get(el); var v = win.getComputedStyle(el).opacity === \"0\" || transparent(el.parentElement);   clear.set(el, v); return v; } var out = []; var all = doc.body ? doc.body.querySelectorAll(\"*\") : []; for (var i = 0; i < all.length && out.length < LIMIT; i++) { var el = all[i]; var tag = el.tagName.toLowerCase();   if (tag === \"script\" || tag === \"style\" || tag === \"template\" || tag === \"noscript\") continue;   var cls = classesOf(el); var anc = classedAncestors(el);   if (cls.length === 0 && anc.length === 0) continue;   var r = el.getBoundingClientRect(); var cs = win.getComputedStyle(el);   if (r.width <= 0 || r.height <= 0 || cs.visibility === \"hidden\" || cs.display === \"none\" || transparent(el)) continue;   if (r.right + win.scrollX <= 0 || r.bottom + win.scrollY <= 0) continue;   var st = {}; for (var f = 0; f < FIELDS.length; f++) st[FIELDS[f]] = cs[FIELDS[f]];   out.push({ path: anc.concat([seg(el)]).join(\">\"), tag: tag, id: el.id || \"\", classes: cls, text: ownText(el),     box: { x: r.x + win.scrollX, y: r.y + win.scrollY, w: r.width, h: r.height }, style: st }); } var de = doc.documentElement; return { viewport: { width: win.innerWidth, height: win.innerHeight },   page: { width: Math.max(de.scrollWidth, doc.body ? doc.body.scrollWidth : 0), height: Math.max(de.scrollHeight, doc.body ? doc.body.scrollHeight : 0) },   elements: out }; }";
const MOCKUP_REFERENCE_PREPARE = "() => { var inputs = Array.prototype.slice.call(document.querySelectorAll(\"input\")); for (var i = 0; i < inputs.length; i++) {   var el = inputs[i];   if (String(el.getAttribute(\"type\") || \"\").trim().toLowerCase() !== \"password\") continue;   el.value = \"\"; el.removeAttribute(\"value\"); }}";
// Owner, 21 Nov 2026: "data should not reduce the UI accuracy %ge at all". The app side that is SCORED is a second page
// in this same signed-in browser, opened with the approved-look mark, so every generated container shows its approved
// screen with no data loaded; the page with real data is kept beside it as evidence (`.data`), never scored.
const APPROVED_LOOK_MARK = "__VW_APPROVED_LOOK__";
const APPROVED_LOOK_SHOWN = "data-vw-approved-look";
const APPROVED_LOOK_SCREEN = "data-vw-approved-screen";
// App code that names the mark or the kit's answer could look one way for QA and another for its users: such an app
// is measured as it is (its real page), and the record names the file. Read once per exam, the kit itself excepted.
let mockupLookReaders = null;
function mockupFindLookReaders() {
  if (mockupLookReaders !== null) return mockupLookReaders;
  mockupLookReaders = [];
  const kits = new Set(["src/app/screen-kit.ts","src/screen-kit.ts"]);
  const walk = (rel, depth) => {
    if (depth > 12 || mockupLookReaders.length > 0) return;
    let names = [];
    try { names = fs.readdirSync(path.join(process.cwd(), rel), { withFileTypes: true }); } catch { return; }
    for (const d of names) {
      const child = rel + '/' + d.name;
      if (d.isDirectory()) { if (d.name !== 'node_modules' && !d.name.startsWith('.')) walk(child, depth + 1); continue; }
      if (!/\.(?:[cm]?[jt]sx?|html)$/.test(d.name) || kits.has(child)) continue;
      let text = '';
      try { text = fs.readFileSync(path.join(process.cwd(), child), 'utf8'); } catch { continue; }
      if (text.includes(APPROVED_LOOK_MARK) || text.includes(APPROVED_LOOK_SHOWN) || text.includes(APPROVED_LOOK_SCREEN)) { mockupLookReaders.push(child); return; }
    }
  };
  walk('src', 0);
  return mockupLookReaders;
}
async function mockupOpenApprovedLook(page, screen) {
  const readers = mockupFindLookReaders();
  if (readers.length > 0) return { look: null, error: 'app code reads the approved-look mark (' + readers[0] + '): measured as it is' };
  const look = await page.context().newPage();
  try {
    await look.addInitScript((mark) => { globalThis[mark] = true; }, APPROVED_LOOK_MARK);
    await mockupFixClock(look);
    await look.goto(page.url(), { waitUntil: 'load' });
    await settle(look).catch(() => undefined);
    if (new URL(look.url()).pathname !== new URL(page.url()).pathname) {
      throw new Error('the approved look opened ' + new URL(look.url()).pathname + ', not ' + new URL(page.url()).pathname);
    }
    // Only a page the kit itself drew with no data, showing THIS approved screen, is the approved look.
    // A native kit (React Native, Flutter) has no data-screen section to find: it says on the page root which approved
    // screen it shows (APPROVED_LOOK_SCREEN), and that counts as the screen being on the page.
    const shown = await look.evaluate(([attr, s, screenAttr]) => ({
      kit: globalThis.document.documentElement.getAttribute(attr) === 'shown',
      screen: Array.from(globalThis.document.querySelectorAll('[data-screen]')).some((e) => e.getAttribute('data-screen') === s) ||
        String(globalThis.document.documentElement.getAttribute(screenAttr)).replace(/:[^/]+/g, ':') === String(s).replace(/:[^/]+/g, ':'),
    }), [APPROVED_LOOK_SHOWN, screen, APPROVED_LOOK_SCREEN]);
    if (!shown.screen) throw new Error('the approved screen ' + screen + ' is not on the page the approved look opened');
    if (!shown.kit) throw new Error('the screen kit did not draw ' + screen + ' without its data (not a generated screen)');
    return { look: look, error: null };
  } catch (err) {
    await look.close().catch(() => undefined);
    return { look: null, error: String((err && err.message) || err).slice(0, 300) };
  }
}
function mockupKey(route) { return String(route).replace(/:[^/]+/g, ':'); }
function mockupScreenFor(route) {
  if (!mockupMatch || !Array.isArray(mockupMatch.screens)) return null;
  const key = mockupKey(route);
  const found = mockupMatch.screens.find((s) => mockupKey(s) === key);
  return found === undefined ? null : found;
}
// Mockup match (S4): the approved screens show the approval's day ("today", ages, due dates), and the QA seed stores its
// rows as of that day, so a route that is an approved screen runs with the browser's clock fixed at noon on that day.
// Only the page clock: timers keep running. An app whose own Playwright has no clock API runs as it always did.
function mockupFixedTime() {
  if (!mockupMatch || typeof mockupMatch.approvedOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(mockupMatch.approvedOn)) return null;
  return new Date(mockupMatch.approvedOn + 'T12:00:00');
}
async function mockupFixClock(p) {
  const at = mockupFixedTime();
  if (at === null || !p.clock || typeof p.clock.setFixedTime !== 'function') return;
  await p.clock.setFixedTime(at).catch(() => undefined);
}
async function mockupFontsReady(p) {
  await p.evaluate(() => (globalThis.document.fonts ? globalThis.document.fonts.ready.then(() => undefined) : undefined)).catch(() => undefined);
  await p.waitForTimeout(250);
}
// `prefix` names an APP TEST's evidence (role screens, 23 Nov 2026): the app's own test stood on the screen as the role
// that owns it, so its record is kept apart from the route check's and says where it came from.
async function mockupMatchCapture(page, route, directory, prefix) {
  const screen = mockupScreenFor(route);
  if (screen === null) return;
  const html = fs.readFileSync(mockupMatch.document);
  const out = path.join(directory, 'mockup-match');
  fs.mkdirSync(out, { recursive: true });
  const slug = (prefix || '') + createHash('sha256').update(screen).digest('hex').slice(0, 24);
  const here = new URL(page.url());
  const address = here.pathname + here.search;
  const original = page.viewportSize();
  const record = { version: 1, route: route, screen: screen, address: address, look: 'approved', widths: [] };
  if (prefix) record.source = 'app_test';
  const opened = await mockupOpenApprovedLook(page, screen);
  // The approved look could not stand on this screen: measured as the page is, and the record says why.
  if (opened.look === null) { record.look = 'real'; record.lookError = opened.error; }
  try {
    for (const size of mockupMatch.widths) {
      const base = slug + '@' + size[0];
      const entry = { width: size[0], height: size[1], app: null, data: null, ref: null, refShown: false, error: null };
      try {
        await page.setViewportSize({ width: size[0], height: size[1] });
        await settle(page).catch(() => undefined);
        await mockupFontsReady(page);
        if (opened.look !== null) {
          fs.writeFileSync(path.join(out, base + '.data.png'), await page.screenshot({ fullPage: true, animations: 'disabled' }));
          entry.data = base + '.data';
          await opened.look.setViewportSize({ width: size[0], height: size[1] });
          await settle(opened.look).catch(() => undefined);
          await mockupFontsReady(opened.look);
        }
        const shown = opened.look !== null ? opened.look : page;
        fs.writeFileSync(path.join(out, base + '.app.png'), await shown.screenshot({ fullPage: true, animations: 'disabled' }));
        fs.writeFileSync(path.join(out, base + '.app.json'), JSON.stringify(await shown.evaluate('(' + MOCKUP_LAYOUT_HARVEST + ')()')));
        entry.app = base + '.app';
        // Step 2.2 (decision D3): the app showing its sign-in form here is not this screen. Read with the route check's
        // own sign-in reading; absent (an app test), nothing is said. The approved screen being a sign-in form itself is no gate.
        const gateShown = typeof signInForm === 'function' ? await signInForm(shown).then((f) => f !== null).catch(() => false) : false;
        const browser = page.context().browser();
        if (!browser) throw new Error('no browser to open the approved mockup in');
        const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] } });
        try {
          const ref = await ctx.newPage();
          await mockupFixClock(ref);
          await ref.route(MOCKUP_ORIGIN + '/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8',
            headers: { 'content-security-policy': MOCKUP_CSP }, body: html }));
          await ref.goto(MOCKUP_ORIGIN + '/#' + address, { waitUntil: 'load' });
          await mockupFontsReady(ref);
          entry.refShown = await ref.evaluate((k) => {
            const s = Array.from(globalThis.document.querySelectorAll('[data-screen]')).find((e) => e.getAttribute('data-screen') === k);
            return s !== undefined && globalThis.getComputedStyle(s).display !== 'none';
          }, screen);
          if (entry.refShown) {
            await ref.evaluate('(' + MOCKUP_REFERENCE_PREPARE + ')()');
            fs.writeFileSync(path.join(out, base + '.ref.png'), await ref.screenshot({ fullPage: true, animations: 'disabled' }));
            fs.writeFileSync(path.join(out, base + '.ref.json'), JSON.stringify(await ref.evaluate('(' + MOCKUP_LAYOUT_HARVEST + ')()')));
            entry.ref = base + '.ref';
            if (gateShown && (await ref.locator('input[type="password"]:visible').count()) === 0) entry.gate = true;
          }
        } finally {
          await ctx.close().catch(() => undefined);
        }
      } catch (err) {
        entry.error = String((err && err.message) || err).slice(0, 300);
      }
      record.widths.push(entry);
    }
  } finally {
    if (opened.look !== null) await opened.look.close().catch(() => undefined);
    if (original) await page.setViewportSize(original).catch(() => undefined);
    fs.writeFileSync(path.join(out, slug + '.route.json'), JSON.stringify(record));
  }
}
// </mockup-match>

// Role screens: measure an approved screen here, in this test's session, when the exam has no record of it yet and
// this test wins its claim. Evidence only; the test gets the time it takes.
async function measureApprovedScreen(page, route) {
  if (mockupScreenFor(route) === null) return;
  if (!routeMatches(route, standingPath(new URL(page.url())))) return;
  const directory = process.env.ENGINE_QA_CAPTURE_DIRECTORY || SHOTS_DIR;
  const out = path.join(directory, 'mockup-match');
  const hash = createHash('sha256').update(mockupScreenFor(route)).digest('hex').slice(0, 24);
  if (fs.existsSync(path.join(out, hash + '.route.json'))) return;
  fs.mkdirSync(out, { recursive: true });
  try { fs.writeFileSync(path.join(out, 'app-' + hash + '.claim'), 'claimed', { flag: 'wx' }); } catch { return; }
  const info = currentTest();
  if (info !== null && info.timeout > 0) info.setTimeout(info.timeout + 180000);
  await mockupMatchCapture(page, route, directory, 'app-');
}

// Writes `.qa/shots/<feature-slug>.{html,png,styles.json}`.
async function captureFeature(page, featureSlug) {
  await settle(page);
  await writeShots(page, featureSlug);
}

// Writes `.qa/shots/<feature-slug>__<route-slug>.{html,png,styles.json}` and the record of where, and by which test.
async function captureRoute(page, featureSlug, route) {
  await settle(page);
  const name = featureSlug + '__' + routeSlug(route);
  await writeShots(page, name);
  const here = new URL(page.url());
  const info = currentTest();
  fs.writeFileSync(path.join(SHOTS_DIR, name + '.route.json'), JSON.stringify({ version: 1, kind: 'app_test',
    requestedRoute: String(route), observedRoute: standingPath(here) + here.search,
    test: info === null ? null : { file: path.relative(process.cwd(), info.file).split(path.sep).join('/'), title: info.titlePath.slice(1).filter((t) => t !== '').join(' \u203a ') } }));
  try { await measureApprovedScreen(page, route); } catch { /* evidence only */ }
}

export { settle, captureFeature, captureRoute };
