import { defineConfig } from '@playwright/test';
import { chromium as specAddressChromium, request as specAddressRequest } from '@playwright/test';
import { createConnection as specAddressConnect } from 'node:net';

// A project's own spec that names a fixed local address (a helper's 'http://localhost:4321', read from no variable)
// reaches nothing: QA serves the app on a fresh port each run. So a test's own call to a local address on another port
// where nothing listens goes to the app, where the spec meant it to go. A port that answers is left alone, and nothing
// the app's own pages request is moved.
const SPEC_ADDRESS_LOCAL_HOSTS = ['localhost', '127.0.0.1', '0.0.0.0', '[::1]'];
const specAddressWrapped = new WeakSet();
const specAddressNoted = new Set();
function specAddressAnswers(hostname, port) {
  const hosts = hostname === 'localhost' ? ['127.0.0.1', '::1'] : [hostname === '[::1]' ? '::1' : hostname === '0.0.0.0' ? '127.0.0.1' : hostname];
  return Promise.all(hosts.map((host) => new Promise((done) => {
    const socket = specAddressConnect({ host, port });
    const settle = (answered) => {
      socket.destroy();
      done(answered);
    };
    socket.setTimeout(1000, () => settle(false));
    socket.once('connect', () => settle(true));
    socket.once('error', () => settle(false));
  }))).then((answers) => answers.includes(true));
}
async function specAddressMoved(address) {
  if (typeof address !== 'string' || !/^http:\/\//i.test(address)) return address;
  let url;
  try {
    url = new URL(address);
  } catch {
    return address;
  }
  const port = Number(url.port || 80);
  if (!SPEC_ADDRESS_LOCAL_HOSTS.includes(url.hostname) || port === Number(PORT)) return address;
  if (await specAddressAnswers(url.hostname, port)) return address;
  const app = 'http://127.0.0.1:' + PORT;
  if (!specAddressNoted.has(url.origin)) {
    specAddressNoted.add(url.origin);
    process.stdout.write('[engine] nothing listens at ' + url.origin + ', so the spec call goes to the app at ' + app + ' (QA serves the app on a fresh port each run)\n');
  }
  return address.replace(/^http:\/\/[^/?#]*/i, app);
}
async function specAddressOptions(options) {
  return options && typeof options.baseURL === 'string' ? { ...options, baseURL: await specAddressMoved(options.baseURL) } : options;
}
function specAddressClient(client) {
  if (!client || specAddressWrapped.has(client)) return client;
  specAddressWrapped.add(client);
  const fetchAs = client.fetch.bind(client);
  client.fetch = async (target, options) => fetchAs(await specAddressMoved(target), options);
  return client;
}
function specAddressPage(page) {
  if (!page || specAddressWrapped.has(page)) return page;
  specAddressWrapped.add(page);
  const gotoAs = page.goto.bind(page);
  page.goto = async (address, options) => gotoAs(await specAddressMoved(address), options);
  return page;
}
const specAddressNewRequestContext = specAddressRequest.newContext.bind(specAddressRequest);
specAddressRequest.newContext = async (options) => specAddressClient(await specAddressNewRequestContext(await specAddressOptions(options)));
const specAddressLaunch = specAddressChromium.launch.bind(specAddressChromium);
specAddressChromium.launch = async (launchOptions) => {
  const browser = await specAddressLaunch(launchOptions);
  const newContextAs = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await newContextAs(await specAddressOptions(options));
    specAddressClient(context.request);
    context.on('page', specAddressPage);
    const newPageAs = context.newPage.bind(context);
    context.newPage = async () => specAddressPage(await newPageAs());
    return context;
  };
  return browser;
};
import { chromium, request as apiRequest } from '@playwright/test';
import fs from 'node:fs';

// A signed-in spec's API calls are signed in, whatever session type the app uses.
const REQUEST_SESSION_FILE = '.qa/auth/request-session.json';
function recordedSession() {
  try {
    return JSON.parse(fs.readFileSync(REQUEST_SESSION_FILE, 'utf8'));
  } catch {
    return null;
  }
}
const names = (headers, name) => Object.keys(headers || {}).some((key) => key.toLowerCase() === name);
// A call that names the session header (or Authorization) with NO value asks to be signed out for that one call: the
// empty header is left out and the saved session is not added, so the call carries no session header at all.
const isEmptyHeader = (value) => value === '' || value === null || value === undefined;
const emptiedSessionHeaders = (headers, name) =>
  Object.keys(headers || {}).filter((key) => (key.toLowerCase() === name || key.toLowerCase() === 'authorization') && isEmptyHeader(headers[key]));
function holdsSession(state, recorded) {
  return (state.origins || []).some((origin) =>
    (origin.localStorage || []).some((entry) => String(entry.value).includes(recorded.token)));
}
// A client that signs in itself stays signed in, as a cookie jar makes it on a cookie app: only the sign-in call the app's
// own client was seen making, answered 2xx, and only a field named for a session holding a value shaped like the token
// that client sent. Nothing found: the client stays as it was, and its test says so.
const SESSION_FIELD = /token|jwt|session|bearer|access/i;
const NOT_THE_SESSION_FIELD = /refresh|expir|type|csrf|xsrf/i;
const sameShape = (value, token) => value.split('.').length === token.split('.').length &&
  value.length * 2 >= token.length && value.length <= token.length * 2;
// The context's CURRENT token, read where the app's own client keeps it (the place the sign-in step recorded: one origin,
// one localStorage key, the whole value or one JSON field). A page that signed in as someone else, or a token the app
// rotated, is then carried as that page's own client sends it, as a cookie jar follows the page on a cookie app. Never
// another origin, key or field, never a cookie, and only a value shaped like the recorded token; anything else is null.
function currentToken(state, place, token) {
  const found = [];
  for (const origin of state.origins || []) {
    if (origin.origin !== place.origin) continue;
    for (const entry of origin.localStorage || []) {
      if (entry.name !== place.key) continue;
      let value = String(entry.value);
      if (place.path.length > 0) {
        try {
          value = place.path.reduce((at, name) => (at !== null && typeof at === 'object' ? at[name] : undefined), JSON.parse(value));
        } catch {
          value = undefined;
        }
      }
      found.push(value);
    }
  }
  const value = found.length === 1 ? found[0] : null;
  return typeof value === 'string' && !/\s/.test(value) && sameShape(value, token) ? value : null;
}
const placeOf = (recorded) => {
  const place = recorded.place;
  return place && typeof place.origin === 'string' && typeof place.key === 'string' && Array.isArray(place.path) &&
    place.path.every((name) => typeof name === 'string') ? place : null;
};
function tokenIn(value, token, field) {
  if (typeof value === 'string') return SESSION_FIELD.test(field) && !NOT_THE_SESSION_FIELD.test(field) && sameShape(value, token) ? value : null;
  if (value === null || typeof value !== 'object') return null;
  for (const [name, item] of Object.entries(value)) {
    const found = tokenIn(item, token, name);
    if (found !== null) return found;
  }
  return null;
}
async function tokenFromSignIn(recorded, response, options) {
  if (!recorded.signInPath || !response.ok() || String((options && options.method) || '').toUpperCase() !== 'POST') return null;
  if (new URL(response.url()).pathname !== recorded.signInPath) return null;
  return tokenIn(await response.json().catch(() => null), recorded.token, '');
}
// A client that signs out through its own API calls is signed out, as a cookie jar makes it when the app clears the
// cookie: a sign-out call answered 2xx ends what this client carries, even on an app that does not revoke the token.
const SIGN_OUT_PATH = /(^|\/)(log-?out|sign-?out|log-?off)(\/|$)/i;
const SESSION_PATH = /(^|\/)sessions?(\/(current|me))?\/?$/i;
function signsOut(response, options) {
  if (!response.ok()) return false;
  const method = String((options && options.method) || 'GET').toUpperCase();
  const path = new URL(response.url()).pathname;
  return (['POST', 'DELETE', 'GET'].includes(method) && SIGN_OUT_PATH.test(path)) || (method === 'DELETE' && SESSION_PATH.test(path));
}
// G8: a browser context's own sign-in through its request shows on its pages, once, where the app's own client keeps its
// token (SEED_IN_PAGE_SOURCE in the engine's harness module says why and what is never written).
const SEED_IN_PAGE = "(arg) => {\n  try {\n    if (location.origin !== arg.origin) return false;\n    if (!arg.unset) localStorage.setItem(arg.key, arg.token);\n    else if (localStorage.getItem(arg.key) === arg.token) localStorage.removeItem(arg.key);\n    return true;\n  } catch {\n    return false;\n  }\n}";
const seedCall = (arg) => '(' + SEED_IN_PAGE + ')(' + JSON.stringify(arg) + ')';
const originOf = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};
async function intoOpenPages(context, arg) {
  for (const page of context.pages()) {
    if (originOf(page.url()) === arg.origin) await page.evaluate(seedCall(arg)).catch(() => undefined);
  }
}
// The next document on that origin runs it once: the script is withdrawn as soon as a page has landed there.
async function onNextPageOnce(context, arg) {
  const script = await context.addInitScript(seedCall(arg));
  const watched = [];
  let live = true;
  const withdraw = async () => {
    if (!live) return;
    live = false;
    context.off('page', watch);
    for (const page of watched) page.off('framenavigated', landed);
    await script.dispose().catch(() => undefined);
  };
  function landed(frame) {
    if (frame === frame.page().mainFrame() && originOf(frame.url()) === arg.origin) withdraw();
  }
  function watch(page) {
    watched.push(page);
    page.on('framenavigated', landed);
  }
  context.on('page', watch);
  for (const page of context.pages()) watch(page);
  return withdraw;
}
async function showOnPages(context, arg, previous) {
  if (previous !== null && previous.withdraw) await previous.withdraw();
  if (arg === null) return null;
  await intoOpenPages(context, arg);
  return { arg, withdraw: await onNextPageOnce(context, arg).catch(() => null) };
}
let toldNotSeeded = false;
function notSeeded() {
  if (toldNotSeeded) return;
  toldNotSeeded = true;
  console.log('[engine sign-in] token place is JSON and not reproducible from the sign-in answer: a context that signs in through its own request is not signed in on its pages (not seeded)');
}
function carrySession(client, readState, contextOptions, pagesOf) {
  const plainFetch = client.fetch.bind(client);
  let signedInItself = null;
  let signedOut = false;
  let shown = null;
  client.fetch = async (target, options) => {
    const recorded = recordedSession();
    const emptied = recorded === null ? [] : emptiedSessionHeaders(options && options.headers, recorded.name);
    if (emptied.length > 0) {
      const headers = { ...options.headers };
      for (const key of emptied) delete headers[key];
      return plainFetch(target, { ...options, headers });
    }
    if (recorded === null || names(options && options.headers, recorded.name) ||
        names(contextOptions && contextOptions.extraHTTPHeaders, recorded.name)) return plainFetch(target, options);
    let value = signedInItself;
    if (value === null && !signedOut) {
      const state = await readState().catch(() => ({ origins: [] }));
      // Where the app keeps its token is known: the context's own token there, or nothing (a context with nothing there
      // stays bare). Not known: the recorded token, when the context holds it, as before.
      const place = placeOf(recorded);
      if (place !== null) {
        const current = currentToken(state, place, recorded.token);
        if (current !== null) value = recorded.value.replace(recorded.token, () => current);
      } else if (holdsSession(state, recorded)) value = recorded.value;
    }
    const response = await plainFetch(target, value === null ? options : { ...options, headers: { ...(options && options.headers), [recorded.name]: value } });
    const token = await tokenFromSignIn(recorded, response, options);
    if (token !== null) {
      signedInItself = recorded.value.replace(recorded.token, () => token);
      signedOut = false;
      const place = placeOf(recorded);
      if (pagesOf && place !== null && place.path.length > 0) notSeeded();
      else if (pagesOf && place !== null) shown = await showOnPages(pagesOf, { origin: place.origin, key: place.key, token }, shown).catch(() => null);
    } else if (signsOut(response, options)) {
      signedInItself = null;
      signedOut = true;
      if (pagesOf && shown !== null) {
        const unset = { ...shown.arg, unset: true };
        shown = await showOnPages(pagesOf, unset, shown).catch(() => null);
      }
    }
    return response;
  };
  return client;
}
import { test as signedOutOwnTest } from '@playwright/test';

// In a test whose own title says signed out, a request context the spec or a support module makes itself, naming no
// storageState, starts with no session. A context that signs in itself still carries its own.
const SIGNED_OUT_TITLE = new RegExp("\\b(?:signed\\s+out|signed-out|anonymous|unauthenticated|logged\\s+out|without\\s+a\\s+session)\\b", 'i');
function signedOutOwnContext(options) {
  try {
    if (options === null || typeof options !== 'object' || 'storageState' in options) return false;
    const title = signedOutOwnTest.info().title;
    return typeof title === 'string' && SIGNED_OUT_TITLE.test(title);
  } catch {
    return false;
  }
}
const plainRequestContext = apiRequest.newContext.bind(apiRequest);
apiRequest.newContext = async (options) => {
  if (signedOutOwnContext(options)) options = { ...options, storageState: { cookies: [], origins: [] } };
  const context = await plainRequestContext(options);
  return carrySession(context, () => context.storageState(), options);
};
const plainLaunch = chromium.launch.bind(chromium);
chromium.launch = async (options) => {
  const browser = await plainLaunch(options);
  const plainBrowserContext = browser.newContext.bind(browser);
  browser.newContext = async (contextOptions) => {
    const context = await plainBrowserContext(contextOptions);
    carrySession(context.request, () => context.storageState(), contextOptions, context);
    return context;
  };
  return browser;
};
import { chromium as clarificationChromium, test as clarificationTest } from '@playwright/test';
import { createHash as clarificationHash } from 'node:crypto';
import { mkdirSync as clarificationMkdir, realpathSync as clarificationRealpath, writeFileSync as clarificationWrite } from 'node:fs';
import clarificationPath from 'node:path';

// CL-1 A: a test whose title carries @clarification:CL-n leaves the page it ended on (the last one it closes) in
// <capture directory>/clarifications/<CL-n>/, for the review of that answer. Never fails a test.
const CLARIFICATION_PAGES = 'clarifications';
const CLARIFICATION_TAG = /@clarification:(CL-\d+)/g;
const clarificationOpenedBy = new WeakMap();
const clarificationClosing = new WeakSet();
function clarificationRunningTest() {
  try {
    return clarificationTest.info();
  } catch {
    return null;
  }
}
function clarificationRoot(info) {
  try {
    return clarificationRealpath(info.config.configFile ? clarificationPath.dirname(info.config.configFile) : process.cwd());
  } catch {
    return process.cwd();
  }
}
async function clarificationCapture(page) {
  try {
    const info = clarificationRunningTest();
    if (info === null || clarificationOpenedBy.get(page) !== info.testId || page.isClosed()) return false;
    const titles = info.titlePath.slice(1).filter((title) => title !== '');
    const ids = [...new Set([...titles.join(' ').matchAll(CLARIFICATION_TAG)].map((match) => match[1]))];
    const url = page.url();
    if (ids.length === 0 || url === '' || url === 'about:blank') return false;
    let timer;
    const html = await Promise.race([
      page.content(),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), 5000);
      }),
    ]).finally(() => clearTimeout(timer));
    if (typeof html !== 'string') return false;
    const root = clarificationRoot(info);
    const file = clarificationPath.relative(root, clarificationRealpath(info.file)).split(clarificationPath.sep).join('/');
    const title = titles.join(' › ');
    const stem = clarificationHash('sha256').update(file + '\n' + title).digest('hex').slice(0, 16);
    const shots = process.env.ENGINE_QA_CAPTURE_DIRECTORY || clarificationPath.join(root, '.qa', 'shots');
    for (const id of ids) {
      const dir = clarificationPath.join(shots, CLARIFICATION_PAGES, id);
      clarificationMkdir(dir, { recursive: true });
      clarificationWrite(clarificationPath.join(dir, stem + '.html'), html);
      clarificationWrite(clarificationPath.join(dir, stem + '.json'), JSON.stringify({ file, title, url }) + '\n');
    }
    return true;
  } catch {
    return false;
  }
}
function clarificationTrack(context) {
  try {
    const remember = (page) => {
      if (clarificationOpenedBy.has(page)) return;
      const info = clarificationRunningTest();
      clarificationOpenedBy.set(page, info === null ? null : info.testId);
      const plainPageClose = page.close.bind(page);
      page.close = async (options) => {
        if (!clarificationClosing.has(page)) {
          clarificationClosing.add(page);
          await clarificationCapture(page);
        }
        return plainPageClose(options);
      };
    };
    for (const page of context.pages()) remember(page);
    context.on('page', remember);
    const plainNewPage = context.newPage.bind(context);
    context.newPage = async (...args) => {
      const page = await plainNewPage(...args);
      remember(page);
      return page;
    };
    const plainContextClose = context.close.bind(context);
    context.close = async (options) => {
      for (const page of context.pages().filter((open) => !clarificationClosing.has(open)).reverse()) {
        clarificationClosing.add(page);
        if (await clarificationCapture(page)) break;
      }
      return plainContextClose(options);
    };
  } catch {
    // Best effort: an object without these methods works exactly as it did.
  }
  return context;
}
const clarificationPlainLaunch = clarificationChromium.launch.bind(clarificationChromium);
clarificationChromium.launch = async (launchOptions) => {
  const browser = await clarificationPlainLaunch(launchOptions);
  try {
    const plainNewContext = browser.newContext.bind(browser);
    browser.newContext = async (contextOptions) => clarificationTrack(await plainNewContext(contextOptions));
  } catch {
    // Best effort: a browser without newContext works exactly as it did.
  }
  return browser;
};

// ENGINE-OWNED acceptance harness (QAV-01) — regenerated before every web acceptance gate; do not edit.
// Hand edits are overwritten. The project's own specs still run; they are supporting evidence, and the
// engine spec below is what decides the verdict.
const PORT = Number(process.env.PORT) || 4321;

export default defineConfig({
  testDir: './e2e',
  // E2 — ONE sign-in before any spec, as the seeded admin, saved to .qa/auth/state.json. A spec opts
  // in with test.use({ storageState: '.qa/auth/state.json' }); every other spec runs signed out, as before.
  // Inside a spec that opts in, browser.newContext() starts from the same session: a signed-out check
  // there opens browser.newContext({ storageState: { cookies: [], origins: [] } }).
  // This config is replaced before every run: a globalSetup, projects or storageState written
  // into it by hand never runs.
  globalSetup: './e2e/sign-in.engine.js',
  // Files run in the order of their paths, whatever the order of these patterns: the project's own
  // specs under e2e/features first, then the engine's exams (e2e/required-routes.engine.spec.js, then
  // e2e/smoke.engine.spec.js).
  testMatch: [/smoke\.engine\.spec\.js$/, /e2e\/.*\.spec\.[cm]?[jt]sx?$/],
  timeout: 120000,
  expect: { timeout: 30000 },
  fullyParallel: false,
  workers: 1,
  // 'list' names every test individually, which is what makes per-test attribution possible at all —
  // a roll-up reporter is why a failed suite could only ever say "the suite did not pass".
  reporter: [['list']],
  use: {
    headless: true,
    baseURL: `http://127.0.0.1:${PORT}`,
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `npm run build:app && npm start`,
    url: `http://127.0.0.1:${PORT}`,
    timeout: 180000,
    // Tell the app which port this config is waiting on. A server that reads `process.env.PORT` —
    // which the seeded full-stack entry does — then binds exactly PORT, instead of the capture's
    // ephemeral value while Playwright waits somewhere else. HOST matches the address waited on, as
    // the engine's own boot sets it (WP1 1f): an inherited HOST must not move the app elsewhere.
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
    // The app server's own output, prefixed [WebServer] in the suite log (boot-probe diagnosis).
    stdout: 'pipe',
    stderr: 'pipe',
    // Never adopt a server already on the port: a leaked preview from another project would be graded
    // as if it were this app, and every finding would be garbage.
    reuseExistingServer: false,
    // Set by the fix loop alone, and only when the engine's build stamp proves the build on disk is this tree's: the
    // app is then started, not built again. Unset (QA's capture, every gate): the command above builds it from source.
    ...(process.env.ENGINE_QA_WEB_SERVER_COMMAND ? { command: process.env.ENGINE_QA_WEB_SERVER_COMMAND } : {}),
  },
});

// Where the app really is, for the project's own specs that build page addresses themselves (a helper that
// reads E2E_BASE_URL and falls back to a fixed port) instead of following use.baseURL. The capture serves the
// app on a fresh port each run, so such a fallback pointed at nothing. Set here, after the config above, so
// the app server's env is exactly what it was; the test processes read these.
for (const name of ["E2E_BASE_URL","PLAYWRIGHT_TEST_BASE_URL","PLAYWRIGHT_BASE_URL","BASE_URL"]) {
  process.env[name] = `http://127.0.0.1:${PORT}`;
}
