import { chromium, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

// ENGINE-OWNED sign-in step (E2) — regenerated before every web acceptance gate; do not edit.
// Signs in ONCE as the seeded admin and saves the session for the specs that opt in:
//   test.use({ storageState: '.qa/auth/state.json' });
// Inside a file that opts in, browser.newContext() starts from the same session: a signed-out check
// there opens browser.newContext({ storageState: { cookies: [], origins: [] } }).
const SESSION_FILE = '.qa/auth/state.json';
const REQUEST_SESSION_FILE = '.qa/auth/request-session.json';
const NO_SESSION = JSON.stringify({ cookies: [], origins: [] });
// The whole step is bounded: an app that never answers costs the suite this long, once, and no more.
const SETUP_LIMIT = 90000;
const authGated = process.env.ENGINE_QA_APP_AUTH_GATED === 'true';
const adminEmail = process.env.APP_INITIAL_ADMIN_EMAIL || '';
const adminPassword = process.env.APP_INITIAL_ADMIN_PASSWORD || '';
// F95 (r1-12): the vendor stand-in, when this test has one: a HOSTED sign-in (Auth0, Google, Microsoft, Cognito, Apple)
// opens its sign-in page, and the step presses Approve there (hostedSignInOnce).
const standinURL = process.env.VENDOR_STANDIN_URL || '';
let declaredAuthRoutes = [];
try {
  const named = JSON.parse(process.env.ENGINE_QA_CAPTURE_AUTH_ROUTES || '[]');
  if (Array.isArray(named)) declaredAuthRoutes = named;
} catch {
  declaredAuthRoutes = [];
}
// ── the required-routes exam's own sign-in, verbatim ──────────────────────────────────────────────
const SIGN_IN_SEGMENT = /^(login|log-in|log_in|signin|sign-in|sign_in|auth|authenticate|sso)$/i;
// Where the app's sign-in form may be when the page the app sent the visitor to does not hold one: the
// conventional pages first, then any page the app itself names. A server API route is never a page —
// there is no form on it — so one is never opened, whoever names it.
// OR-02 bend (owner, 29 Nov 2026): an app with an access contract declares its sign-in once (access-contract.json, engine-
// owned). The exam then signs in at the DECLARED address, never at a guessed one, and looks for no other page.
const declaredAccess = (() => {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'access-contract.json'), 'utf8'));
    return parsed && parsed.version === 1 && parsed.signIn && parsed.signIn.api && typeof parsed.signIn.api.path === 'string' ? parsed : null;
  } catch {
    return null;
  }
})();
// The contract's sign-in address, with the two values the capture holds: the session lands in this page's context.
async function declaredSignIn(page) {
  const res = await page.context().request.post(declaredAccess.signIn.api.path, { data: { email: adminEmail, password: adminPassword }, timeout: 2 * STEP_LIMIT });
  if (res.ok()) return { outcome: 'accepted', said: '', answered: '', stayed: false, mark: '', blind: false };
  let said = '';
  try {
    const body = await res.json();
    said = String((body && body.error && body.error.message) || (body && body.message) || '');
  } catch {
    said = '';
  }
  return { outcome: 'rejected', said, answered: 'POST ' + declaredAccess.signIn.api.path + ' answered ' + res.status(), stayed: false, mark: '', blind: false };
}
function signInPages() {
  if (declaredAccess !== null) return [declaredAccess.signIn.page];
  const pages = ['/login', '/sign-in', '/signin'];
  for (const named of declaredAuthRoutes) {
    if (typeof named !== 'string' || !named.startsWith('/') || named.startsWith('//')) continue;
    if (named.split('/').some((segment) => /^(api|graphql|trpc|rpc|rest|v\d+)$/i.test(segment))) continue;
    if (!pages.includes(named)) pages.push(named);
  }
  return pages;
}
// Every wait of the sign-in check has its own limit: an app that never answers costs seconds, not the test.
const STEP_LIMIT = 10000;
// The screen a visitor is looking at: the path, plus the hash when the app routes by hash (/#/login).
function screenOf(url) {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  return url.hash.startsWith('#/') ? path + url.hash.split('?')[0] : path;
}
function namesSignIn(url) {
  return screenOf(url).split(/[/#]+/).some((segment) => SIGN_IN_SEGMENT.test(segment));
}
// The app's sign-in form, recognised by what it IS: a form holding exactly one visible password field. Two
// or more is a sign-up or a change of password, and so is a field marked new-password or a form whose
// button says "Sign up". Null when the page shows none — or is between two documents, when nothing can
// be said about it yet.
async function signInForm(page) {
  try {
    const shown = 'input[type="password"]:visible';
    if ((await page.locator(shown).count()) === 0) return null;
    const forms = page.locator('form', { has: page.locator(shown) });
    const scopes = [];
    const count = await forms.count();
    for (let index = 0; index < count; index++) scopes.push(forms.nth(index));
    // A form built without a form element: the page is the form.
    if (scopes.length === 0) scopes.push(page.locator('body'));
    for (const scope of scopes) {
      const fields = scope.locator(shown);
      if ((await fields.count()) !== 1) continue;
      if (/new-password/i.test((await fields.first().getAttribute('autocomplete')) || '')) continue;
      const submit = await submitControl(scope, fields.first());
      if (submit !== null && SIGN_UP_WORDS.test(submit.label)) continue;
      // What the form is made of: its controls and its buttons' words, never a value. It tells the app's
      // sign-in form from another form with one password field — an admin's "create user" screen.
      const mark = await scope.evaluate((node) => Array.from(node.querySelectorAll('input, select, textarea, button'))
        .map((control) => [control.tagName, control.getAttribute('type') || '', control.getAttribute('name') || '', control.id || '',
          control.tagName === 'BUTTON' ? String(control.innerText || '').replace(/\s+/g, ' ').trim() : ''].join(':')).join('|'));
      return { scope, password: fields.first(), mark };
    }
  } catch {
    // between two documents
  }
  return null;
}
// What the app is saying to the visitor: alerts, live regions and anything it styles as an error. A
// wrapper that holds the form's own controls is not a message.
const SAID = '[role="alert"]:visible, [role="status"]:visible, [aria-live]:visible, [class*="error" i]:visible, ' +
  '[class*="invalid" i]:visible, [class*="danger" i]:visible, [data-testid*="error" i]:visible';
async function saidOnScreen(page) {
  try {
    return await page.locator(SAID).evaluateAll((nodes) => nodes
      .filter((node) => node.querySelector('input, button, select, textarea') === null)
      .map((node) => String(node.innerText || '').replace(/\s+/g, ' ').trim())
      .filter((text) => text !== ''));
  } catch { return []; }
}
// The app's words go into a build brief: whole, on one line, and never the credential that was typed.
function scrub(text) {
  let out = String(text).replace(/\s+/g, ' ').trim();
  if (adminPassword !== '') out = out.split(adminPassword).join('[redacted]');
  if (adminEmail !== '') out = out.split(adminEmail).join('[the seeded email]');
  return out;
}
// Presses the filled form's button and WATCHES what the app does — the step the capture used to skip.
// MEASURED (stage 2026-10-01, Ledger V1): twelve routes failed with "the sign-in did not establish a
// session the app accepts" while the app itself was answering "Username or password is incorrect.". The
// capture had clicked the button and assumed the rest. Two different things can happen, and they have
// two different owners:
//   'rejected' — the app is still showing its sign-in screen (with its own words, when it gives any);
//   'accepted' — the app left its sign-in screen: the form is gone, or a DIFFERENT form stands there and
//                nothing was refused (the screen behind the gate may hold a password field of its own).
//                Whether the app KEPT the session is settled by the caller, which opens the route again.
// A sign-in answered with a redirect to another screen, which then bounces straight back to the form
// with nothing said and nothing refused, was accepted too: the app let the visitor through and lost them.
// N9 — what the browser holds for the app: its cookies and its two stores, by name. A sign-in leaves
// something here; a refusal, as a rule, does not.
async function heldState(page) {
  try {
    const held = new Map();
    for (const cookie of await page.context().cookies()) held.set('cookie:' + cookie.name, String(cookie.value));
    const stores = await page.evaluate(() => {
      const entries = (store) => Object.keys(store).map((key) => [key, String(store.getItem(key))]);
      return { local: entries(globalThis.localStorage), session: entries(globalThis.sessionStorage) };
    });
    for (const [key, value] of stores.local) held.set('local:' + key, value);
    for (const [key, value] of stores.session) held.set('session:' + key, value);
    return held;
  } catch {
    return null;
  }
}
// Something new the app put in the browser that could be a session: a new or changed entry long enough to
// be a token, and not merely the email the capture typed (a form that remembers the last email does that
// whether or not the sign-in worked).
function gainedSession(before, after) {
  if (before === null || after === null) return false;
  for (const [key, value] of after) {
    if (before.get(key) === value) continue;
    if (value.length < 16 || value.trim() === adminEmail) continue;
    return true;
  }
  return false;
}
// The words of a refusal, in whatever form the app says it.
const REFUSAL_WORDS = /incorrect|invalid|wrong|not (?:correct|valid|recogni[sz]ed|match)|(?:does|did)(?:n['’]t| not) match|fail|denied|unauthori[sz]ed|forbidden|locked|too many|try again|unable|could not|couldn['’]t|error|expired|disabled|not found|unknown|required/i;
// The press is watched against the form the capture found AND the same form as it stands once the capture has typed
// into it (the typed mark, read by fillAndPress): neither is the app's answer. Flutter's web engine names the field it
// edits for autofill ("email", "current-password"), so typing alone changes the form (MEASURED, stage F2, 17 Nov 2026).
async function pressAndWatch(page, mark, press, typed = mark) {
  const attempt = { outcome: 'rejected', said: '', answered: '', stayed: false, mark, blind: false };
  const startedOn = screenOf(new URL(page.url()));
  const heldBefore = await heldState(page);
  const refusals = [];
  let movedOn = false;
  const sameForm = (shown) => shown !== null && (shown.mark === mark || shown.mark === typed);
  // A DIFFERENT form that still asks for the password, with nothing refused: the app may have answered, or may only
  // have re-drawn its form while the sign-in still runs. Set from the last look only.
  let changed = false;
  const onResponse = (response) => {
    try {
      const request = response.request();
      if (request.method() === 'GET') return;
      const status = response.status();
      if (status >= 400) {
        refusals.push(request.method() + ' ' + new URL(response.url()).pathname + ' answered ' + status);
      } else if (status >= 300) {
        const location = response.headers()['location'];
        if (!location) return;
        const sentTo = new URL(location, response.url());
        if (screenOf(sentTo) !== startedOn && !namesSignIn(sentTo)) movedOn = true;
      }
    } catch {
      // a response that cannot be read says nothing
    }
  };
  const saidBefore = await saidOnScreen(page);
  page.on('response', onResponse);
  try {
    await press();
    const deadline = Date.now() + STEP_LIMIT;
    while (Date.now() < deadline) {
      await page.waitForTimeout(250);
      let shown = await signInForm(page);
      changed = false;
      if (!sameForm(shown)) {
        // The form is gone or changed, or the page is between two documents. Let it finish, then look again.
        await page.waitForLoadState('load', { timeout: STEP_LIMIT }).catch(() => undefined);
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined);
        shown = await signInForm(page);
        if (shown === null) { attempt.outcome = 'accepted'; break; }
        if (!sameForm(shown) && refusals.length === 0) {
          // A changed form that still asks for the password is accepted once the app shows it has moved on: another
          // screen, or a session it has left in the browser. Accepted at once, the capture left the page while a Flutter
          // app was still signing in, cut that sign-in off, and filed "did not keep the session" on routes that keep it
          // (stage F2, 17 Nov 2026, 2 vCPUs at load 6; reproduced with the browser's CPU slowed 6 times). Still changed
          // when the step's limit runs out: accepted, as before (below).
          if (screenOf(new URL(page.url())) !== startedOn || gainedSession(heldBefore, await heldState(page))) {
            attempt.outcome = 'accepted';
            break;
          }
          changed = true;
        }
      }
      const answered = refusals.length > 0 || movedOn;
      // The app's words can land a moment after its answer.
      if (answered) await page.waitForTimeout(500);
      const said = (await saidOnScreen(page)).find((text) => !saidBefore.includes(text));
      if (said !== undefined) attempt.said = scrub(said);
      // While a changed form may still be signing in, only a refusal ends the watch early.
      if (answered || (attempt.said !== '' && (!changed || REFUSAL_WORDS.test(attempt.said)))) break;
    }
  } finally {
    page.off('response', onResponse);
  }
  if (refusals.length > 0) attempt.answered = refusals[refusals.length - 1];
  // A form that changed and stayed changed to the step's limit, nothing refused: accepted, as it always was.
  if (attempt.outcome === 'rejected' && changed && refusals.length === 0 && !REFUSAL_WORDS.test(attempt.said)) {
    attempt.outcome = 'accepted';
  }
  if (attempt.outcome === 'rejected' && attempt.said === '' && refusals.length === 0 && movedOn) attempt.outcome = 'accepted';
  // N9 — a sign-in page that STAYS after a successful sign-in: the form remains (to switch account) and the
  // app says so beside it ("✓ Signed in as Clinic Administrator"). Read as a refusal, every gated screen
  // was captured signed out (Clinic, stage build of 2026-09-28). Accepted only when nothing was refused,
  // what the app said is not a refusal, and the app left a session in the browser.
  if (attempt.outcome === 'rejected' && refusals.length === 0 && !REFUSAL_WORDS.test(attempt.said) &&
      gainedSession(heldBefore, await heldState(page))) {
    attempt.outcome = 'accepted';
  }
  attempt.stayed = attempt.outcome === 'accepted' && screenOf(new URL(page.url())) === startedOn;
  return attempt;
}
function rejectedMessage(attempt) {
  return 'the app rejected the seeded credential: the capture filled the sign-in form with ' +
    'APP_INITIAL_ADMIN_EMAIL and APP_INITIAL_ADMIN_PASSWORD, and the app still showed its sign-in screen' +
    (attempt.said !== '' ? ', saying "' + attempt.said + '"' : '') +
    (attempt.answered !== '' ? ' (' + attempt.answered + ')' : '') +
    // Only the password was typed: the refusal may be of the form, not of the credential.
    (attempt.blind ? ' — no field for the email or username was found in the form, so only the password was typed' : '');
}
const SESSION_NOT_KEPT = 'the app accepted the sign-in but did not keep the session: it left its sign-in ' +
  'screen after the seeded admin credential was submitted, and then sent this protected route back to it';
// The fields and the button are found INSIDE the form that holds the password field, by what they are.
// The capture used to take the first field and the first button on the whole page: a "Company code"
// field above the email received the email, a "Sign in with Google" button above the form received the
// click, and a hidden field standing first was waited on until the test's whole budget ran out.
const TEXT_FIELD = 'input:visible:not([type="password"]):not([type="hidden"]):not([type="checkbox"])' +
  ':not([type="radio"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="file"])';
const SIGN_IN_WORDS = /^(sign[ -]?in|log[ -]?in|continue|next|submit|enter)\b/i;
const SIGN_UP_WORDS = /sign[ -]?up|register|create (an |my |your |a new |new )?account|join|get started/i;
const PROVIDER_WORDS = /google|github|gitlab|facebook|apple|microsoft|twitter|linkedin|okta|auth0|cognito|keycloak|onelogin|\bsso\b|passkey|magic link/i;
// A sign-in through ANOTHER service the list above does not name: "Sign in with Zitadel", "Log in using Acme ID",
// "Continue via Workspace". Never one through the app's own fields: "Sign in with email", "… with your password",
// "… using a code". Such a button only loses a tie (submitControl): on its own it is still the one pressed.
const VIA_ANOTHER_WORDS = /^(?:sign[ -]?in|log[ -]?in|continue)\s+(?:with|using|via|through)\s+(?!(?:your\s+|an?\s+|the\s+)?(?:e-?mail|password|passcode|user ?name|phone|mobile|number|code|otp|link|account|credentials?)\b)\S/i;
// The identifier field: what the form itself says first (autocomplete, type), then its name, its label
// and its placeholder, and — when nothing names it — the text field nearest above the password.
async function identityField(form) {
  const texts = form.scope.locator(TEXT_FIELD);
  const hints = [
    form.scope.locator('[autocomplete~="username" i], [autocomplete~="email" i]'),
    form.scope.locator('[type="email"]'),
    form.scope.locator('[name*="email" i], [id*="email" i]'),
    form.scope.locator('[name*="user" i], [name*="login" i], [id*="user" i], [id*="login" i]'),
    form.scope.getByLabel(/e-?mail|user ?name|login/i),
    form.scope.getByPlaceholder(/e-?mail|user ?name|login/i),
  ];
  for (const hint of hints) {
    const named = texts.and(hint);
    if ((await named.count()) > 0) return named.first();
  }
  const above = form.password.locator('xpath=preceding::input[not(@type) or @type="text" or @type="email" or @type="tel"][1]');
  if ((await above.count()) > 0 && (await above.first().isVisible())) return above.first();
  return null;
}
// The control that submits: a submit button of the form, or a button worded as a sign-in — never simply
// the first one. A provider button and a show-password toggle are buttons too. Among equals, one that can be
// pressed beats one that cannot, the form's own sign-in beats one through another service, and then the one
// after the anchor field wins.
//
// MEASURED (stage "Recruitment & Applicant Tracking Flutter", 24 Nov 2026, every QA pass): the screen showed "Sign in"
// and, after it, a greyed-out "Sign in with Auth0" (not set up). Flutter draws no <form>, so neither was a submit and
// both scored the same; the later one won, the press waited out its limit on a disabled button, and every protected
// route ran signed out. A real <form>'s submit outranks both, which is why a web app never met it. Only a TIE is
// decided differently: a greyed-out control with the better score is still chosen — many forms keep their button
// greyed out until they are filled in, and the press waits for it.
async function submitControl(scope, anchor) {
  const controls = scope.locator('button:visible, input[type="submit"]:visible, [role="button"]:visible');
  // The anchor was counted a moment ago: if it is gone already, the page is changing — say so at once.
  const handle = await anchor.elementHandle({ timeout: 1000 });
  try {
    const best = await controls.evaluateAll((nodes, given) => {
      const worded = new RegExp(given.words, 'i');
      const provider = new RegExp(given.providers, 'i');
      const elsewhere = new RegExp(given.elsewhere, 'i');
      // The score first; then a control that can be pressed; then the form's own sign-in; equal throughout, the later.
      const beats = (mine, theirs) => {
        for (let at = 0; at < mine.length; at++) if (mine[at] !== theirs[at]) return mine[at] > theirs[at];
        return true;
      };
      let found = null;
      nodes.forEach((node, index) => {
        const label = String(node.innerText || node.value || node.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
        const type = String(node.getAttribute('type') || '').toLowerCase();
        if (provider.test(label) || type === 'reset') return;
        // data-vw-submit: the engine's own mark on an approved screen's control that sends its fields (the screen kit draws
        // no <form>, so the button is type="button" and Enter sends nothing; s-029 replay, 1 Dec 2026).
        const submits = type === 'submit' || node.getAttribute('data-vw-submit') !== null || (type === '' && node.tagName === 'BUTTON' && node.closest('form') !== null);
        const named = worded.test(label);
        if (!submits && !named) return;
        const after = given.anchor !== null && (given.anchor.compareDocumentPosition(node) & 4) !== 0;
        const score = (submits ? 4 : 0) + (named ? 2 : 0) + (after ? 1 : 0);
        const pressable = node.disabled === true || node.getAttribute('aria-disabled') === 'true' ? 0 : 1;
        const rank = [score, pressable, elsewhere.test(label) ? 0 : 1];
        if (found === null || beats(rank, found.rank)) found = { index, label, rank };
      });
      return found;
    }, { anchor: handle, words: SIGN_IN_WORDS.source, providers: PROVIDER_WORDS.source, elsewhere: VIA_ANOTHER_WORDS.source });
    return best === null ? null : { control: controls.nth(best.index), label: best.label };
  } finally {
    if (handle) await handle.dispose().catch(() => undefined);
  }
}
// Presses the chosen control within the step's limit. A press that does not take is said as what it was — the button's
// words, and whether it stayed greyed out — for the caller to report instead of a bare "could not complete the form"
// (stage Recruitment & Applicant Tracking Flutter: four correction cycles read "no sign-in form" while the capture had
// waited on a disabled button). The words are the app's, scrubbed; Playwright's own error is never said.
async function pressControl(chosen) {
  try {
    await chosen.control.click({ timeout: STEP_LIMIT });
  } catch {
    const greyed = await chosen.control.evaluate((node) => node.disabled === true || node.getAttribute('aria-disabled') === 'true',
      undefined, { timeout: 1000 }).catch(() => false);
    const held = new Error('the press did not take');
    held.pressed = 'the capture pressed the button "' + scrub(chosen.label) + '", and it ' +
      (greyed ? 'stayed disabled' : 'did not take the click') + ' for ' + Math.round(STEP_LIMIT / 1000) + ' s';
    throw held;
  }
}
// Typed, then read back. On a busy machine Flutter's web engine swaps in its own editing field as a field takes the
// focus, and a value typed a moment too early lands in the element it replaced: the field stays empty and the app,
// rightly, never signs in (MEASURED, stage F2's own build with the browser's CPU slowed 6 times: the password field
// held nothing and the app said "Enter your password"). Each field is read again once the page has had a moment, and a
// field that does not hold what was typed is typed into again, at most three times in all. Never an error of its own;
// the value read back is compared, never said.
async function typeAndCheck(page, fields) {
  for (const [field, value] of fields) await field.fill(value, { timeout: STEP_LIMIT });
  for (let round = 0; round < 2; round++) {
    await page.waitForTimeout(250);
    let missing = false;
    for (const [field, value] of fields) {
      const held = await field.inputValue({ timeout: STEP_LIMIT }).catch(() => value);
      if (held === value) continue;
      missing = true;
      await field.fill(value, { timeout: STEP_LIMIT });
    }
    if (!missing) return;
  }
}
// Fills the sign-in form and presses its button. Every action has its own limit, and the caller catches
// what they throw: Playwright's timeout error quotes the value it was typing, and that value is the
// credential.
async function fillAndPress(page, form) {
  const identity = await identityField(form);
  const typing = [];
  if (identity !== null && (await identity.isEditable())) typing.push([identity, adminEmail]);
  typing.push([form.password, adminPassword]);
  await typeAndCheck(page, typing);
  // The same form as the typing left it (pressAndWatch): what the capture did to it is never read as the app's answer.
  const typed = await signInForm(page);
  const attempt = await pressAndWatch(page, form.mark, async () => {
    // Chosen after the fields are filled: many forms keep the button disabled, or swap it, until then.
    const submit = await submitControl(form.scope, form.password);
    if (submit !== null) await pressControl(submit);
    else await form.password.press('Enter', { timeout: STEP_LIMIT });
  }, typed !== null ? typed.mark : form.mark);
  attempt.blind = identity === null;
  return attempt;
}
// A sign-in that asks for the identifier first and shows the password field second: fill the first step,
// continue, and wait — within the limit — for the password. Called only on an address that names a
// sign-in screen, so the email is never typed into some other page's form.
async function passwordStep(page) {
  const named = page.locator(TEXT_FIELD).and(page.locator('[autocomplete~="username" i], [autocomplete~="email" i], ' +
    '[type="email"], [name*="email" i], [id*="email" i], [name*="user" i], [name*="login" i], [id*="user" i], [id*="login" i]'));
  if ((await named.count()) === 0) return null;
  const identity = named.first();
  await typeAndCheck(page, [[identity, adminEmail]]);
  const own = identity.locator('xpath=ancestor::form[1]');
  const next = await submitControl((await own.count()) > 0 ? own.first() : page.locator('body'), identity);
  if (next !== null) await pressControl(next);
  else await identity.press('Enter', { timeout: STEP_LIMIT });
  await page.locator('input[type="password"]:visible').first().waitFor({ state: 'visible', timeout: STEP_LIMIT });
  return await signInForm(page);
}
// Form sign-in with the credential the platform minted for THIS app. Never throws: the outcome is 'no_form'
// when no sign-in form could be found or completed, and otherwise what the app did with it.
//
// The form is looked for on the page the app itself sent the visitor to FIRST — the one address known to
// be the app's sign-in screen, and it already carries the app's own return address. The capture used to
// leave that page for a list of the app's server routes (/api/auth/login), where no form can be.
async function signIn(page, baseURL, gate) {
  // OR-02 bend: the declared sign-in, the one way an app with an access contract signs in.
  if (declaredAccess !== null) return await declaredSignIn(page);
  // A page whose form could not be completed is not opened a second time under another name.
  const failedOn = [];
  // The first press that did not take, and on which screen (pressControl): said beside a 'no_form' outcome.
  let pressed = '';
  const heldUp = (error) => {
    if (pressed !== '' || !error || typeof error.pressed !== 'string') return;
    pressed = 'on ' + (failedOn.length > 0 ? failedOn[failedOn.length - 1] : screenOf(new URL(page.url()))) + ' ' + error.pressed;
  };
  try {
    // With no form on display the gate was recognised by its address, so this IS a sign-in address.
    const form = gate.form !== null ? gate.form : await passwordStep(page);
    if (form !== null) {
      failedOn.push(screenOf(new URL(page.url())));
      return await fillAndPress(page, form);
    }
  } catch (error) {
    // the form on this page could not be completed: look for the app's sign-in page
    heldUp(error);
  }
  for (const candidate of signInPages()) {
    try {
      const address = new URL(candidate, baseURL);
      if (failedOn.includes(screenOf(address))) continue;
      const response = await page.goto(address.href, { waitUntil: 'load', timeout: 2 * STEP_LIMIT });
      if (!response || response.status() >= 400) continue;
      await settle(page).catch(() => undefined);
      const form = (await signInForm(page)) || (await passwordStep(page));
      if (form === null) continue;
      failedOn.push(screenOf(new URL(page.url())));
      return await fillAndPress(page, form);
    } catch (error) {
      // try the next page
      heldUp(error);
    }
  }
  return { outcome: 'no_form', said: '', answered: '', stayed: false, mark: '', blind: false, pressed };
}
async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined);
  await expect.poll(() => page.locator('[aria-busy="true"]:visible').count(), { timeout: 10000 }).toBe(0);
}
// ──────────────────────────────────────────────────────────────────────────────────────────────────
function save(state) {
  const directory = path.dirname(SESSION_FILE);
  fs.mkdirSync(directory, { recursive: true });
  // A live session is never source: nothing in this directory may be staged by a git add of the app.
  fs.writeFileSync(path.join(directory, '.gitignore'), '*\n');
  fs.writeFileSync(SESSION_FILE, state, { mode: 0o600 });
}
function forget() {
  for (const file of [SESSION_FILE, REQUEST_SESSION_FILE]) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      // nothing to remove
    }
  }
}
// The header the app's own client sends its session in, when that session is not a cookie: named like a credential,
// and holding a value the saved session holds too. The page it signed in on shows it; if that page asked the API for
// nothing and no cookie explains the session, one reload will. Null when nothing shows it: nothing changes for the app.
const SESSION_HEADER = /auth|token|session|jwt|bearer|credential|api[-_]?key/i;
const NOT_A_SESSION_HEADER = /csrf|xsrf/i;
// G2 (16 Nov 2026): WHERE the app's own client keeps that token, so the carry can follow the token a page holds NOW (a
// page that signed in as someone else, a token the app rotated): one localStorage entry of one origin, holding the token
// as its whole value or as one string field of a JSON value. Anything else, or the token in more than one place: null,
// and the carry follows only the token it recorded, as it did before.
function jsonPathTo(value, token, depth) {
  if (depth > 4 || value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  for (const [name, item] of Object.entries(value)) {
    if (item === token) return [name];
    const deeper = jsonPathTo(item, token, depth + 1);
    if (deeper !== null) return [name, ...deeper];
  }
  return null;
}
function tokenPlace(state, token) {
  const places = [];
  for (const origin of state.origins) {
    for (const entry of origin.localStorage || []) {
      const value = String(entry.value);
      if (!value.includes(token)) continue;
      if (value === token) {
        places.push({ origin: origin.origin, key: entry.name, path: [] });
        continue;
      }
      let parsed = null;
      try {
        parsed = JSON.parse(value);
      } catch {
        parsed = null;
      }
      const path = jsonPathTo(parsed, token, 0);
      places.push(path === null ? null : { origin: origin.origin, key: entry.name, path });
    }
  }
  return places.length === 1 && places[0] !== null ? places[0] : null;
}
async function sessionHeader(page, seen, state) {
  const held = state.origins.flatMap((origin) => origin.localStorage || []).map((entry) => String(entry.value));
  if (held.length === 0) return null;
  const find = () => {
    for (let at = seen.length - 1; at >= 0; at -= 1) {
      for (const [name, value] of Object.entries(seen[at])) {
        if (!SESSION_HEADER.test(name) || NOT_A_SESSION_HEADER.test(name)) continue;
        const token = String(value).split(' ').pop();
        if (token.length >= 16 && held.some((entry) => entry.includes(token))) return { name, value, token };
      }
    }
    return null;
  };
  if (find() === null && state.cookies.length === 0) {
    await page.reload({ waitUntil: 'load', timeout: STEP_LIMIT });
    await settle(page).catch(() => undefined);
  }
  return find();
}
// Why no session was saved — said once, and never with a credential in it.
let said = false;
function say(why) {
  if (said) return;
  said = true;
  console.log('[engine sign-in] no session was saved, so a spec that opts in to ' + SESSION_FILE + ' runs signed out: ' + why);
}
// The app's own sign-in call, finished. Its answer, or a failure before any answer, ends the wait at once, and so does
// a call that has already finished. A call cut off after its answer began is waited out to one step's limit, and no
// wait is longer. When no call carried the password, there is nothing to wait for.
// Why: the app stores the session that call brings back only once it has answered, and 'accepted' can be read
// before then. A button that reads "Signing in" while it waits makes the form a different one at once. MEASURED on
// R3L-2 People Desk, 13 Nov 2026: the state was read while a 784 ms sign-in was still running, so no session was
// saved, and closing the browser cut the call off.
// Not covered, and neither was measured: a password-carrying call the app sends only after the sign-in already reads
// as accepted, and a session the app stores only after a later call.
async function signInAnswered(request) {
  if (request === null) return;
  let timer;
  try {
    await Promise.race([
      request.response().then((response) => (response === null ? null : response.finished())).catch(() => null),
      new Promise((resolve) => {
        timer = setTimeout(resolve, STEP_LIMIT);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
// Signs in through the app's own form. Resolves to { state } or { why }; the browser is the caller's to close.
// OR-02 bend (owner, 29 Nov 2026): an app with an access contract signs in ONE way, the contract's, never by guessing a
// form or an address. Null when the workspace has none (the app keeps today's sign-in step below).
function accessContract() {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'access-contract.json'), 'utf8'));
    return parsed && parsed.version === 1 && parsed.signIn && parsed.signIn.api && typeof parsed.signIn.api.path === 'string' ? parsed : null;
  } catch {
    return null;
  }
}
// The contract's sign-in address, with the seeded admin: the session it sets is the one saved.
async function contractSignInOnce(held, baseURL, access) {
  held.browser = await chromium.launch({ headless: true });
  const context = await held.browser.newContext({ baseURL });
  const res = await context.request.post(access.signIn.api.path, { data: { email: adminEmail, password: adminPassword } });
  if (!res.ok()) {
    return { why: 'the app refused the seeded credential at its declared sign-in address POST ' + access.signIn.api.path +
      ' (' + res.status() + ' ' + scrub((await res.text().catch(() => '')).slice(0, 200)) + ')' };
  }
  const state = await context.storageState();
  if (state.cookies.length === 0) return { why: 'the declared sign-in address answered ' + res.status() + ' and set no session cookie' };
  return { state: JSON.stringify(state), header: null };
}
async function signInOnce(held, baseURL) {
  held.browser = await chromium.launch({ headless: true });
  const context = await held.browser.newContext({ baseURL });
  const page = await context.newPage();
  const origin = new URL(baseURL).origin;
  const seen = [];
  let signInPath = null;
  // The call itself too: the browser's state is read once it has answered (signInAnswered).
  let signInRequest = null;
  page.on('request', (request) => {
    if (!request.url().startsWith(origin + '/')) return;
    seen.push(request.headers());
    // The app's own sign-in call is the one that carried the password. Read from the request: a page that loads anew
    // straight after signing in has already lost the answer's body.
    if (request.method() === 'POST' && (request.postData() || '').includes(adminPassword)) {
      signInPath = new URL(request.url()).pathname;
      signInRequest = request;
    }
  });
  await page.goto(baseURL, { waitUntil: 'load', timeout: 2 * STEP_LIMIT });
  await settle(page).catch(() => undefined);
  const form = await signInForm(page);
  // The entry page is public and shows no sign-in form: the sign-in page is found by its name, from a
  // blank page — so the seeded email is never typed into some other form the public page holds.
  if (form === null && !namesSignIn(new URL(page.url()))) await page.goto('about:blank');
  const attempt = await signIn(page, baseURL, { away: false, form });
  if (attempt.outcome === 'no_form') {
    return { why: 'no sign-in form could be completed on the entry page or at /login, /sign-in, /signin' +
      (declaredAuthRoutes.length > 0 ? ', ' + declaredAuthRoutes.filter((named) => typeof named === 'string').join(', ') : '') +
      (attempt.pressed ? ' — ' + attempt.pressed : '') };
  }
  if (attempt.outcome === 'rejected') return { why: rejectedMessage(attempt) };
  await signInAnswered(signInRequest);
  await settle(page).catch(() => undefined);
  const state = await context.storageState();
  const carried = state.cookies.length + state.origins.reduce((count, origin) => count + (origin.localStorage || []).length, 0);
  if (carried === 0) {
    return { why: 'the app accepted the sign-in and left neither a cookie nor a localStorage entry — a session kept ' +
      'only in memory or in sessionStorage cannot be saved, so such a spec signs in itself' };
  }
  const header = await sessionHeader(page, seen, state).catch(() => null);
  if (header !== null) {
    header.signInPath = signInPath;
    const place = tokenPlace(state, header.token);
    if (place !== null) header.place = place;
  }
  return { state: JSON.stringify(state), header };
}
// F95 (r1-12) — A HOSTED SIGN-IN THROUGH THE VENDOR STAND-IN. An app that signs people in with Auth0, Google, Microsoft,
// Cognito or Apple has no password form of its own: its sign-in control (or its sign-in address) sends the browser to the
// vendor's page, here the stand-in's ("Sign in to the app as …", Approve, Decline, Cancel), and the app's server finishes
// the sign-in when the browser comes back. Tried only when the test has the stand-in and the form gave no session: the app's
// entry and its sign-in addresses are opened in turn, its sign-in control followed, Approve pressed on the stand-in's page,
// and the session the app then holds is saved. Resolves to { state } or { why }; the browser is the caller's to close.
// r3-04 (case 10): with APP_INITIAL_ADMIN_EMAIL set, the step signs in as that person (the stand-in page's email field),
// so the saved session is the app's first admin; without it, the stand-in's default person, as before.
// r3-16 (case 13): also "Login with Google", "Log-in with …", "Sign up with …" and "Sign-up"; never "Logout" or "Sign out".
const HOSTED_CONTROL = /^\s*(sign\s*-?\s*in|log\s*-?\s*in|sign\s*-?\s*up|get started|continue with\b.*|(?:sign|log)\s*-?\s*in with\b.*|sign\s*-?\s*up with\b.*)\s*$/i;
async function hostedSignInOnce(held, baseURL, email) {
  if (held.browser === null) held.browser = await chromium.launch({ headless: true });
  const context = await held.browser.newContext({ baseURL });
  const page = await context.newPage();
  const origin = new URL(baseURL).origin;
  const standinHost = new URL(standinURL).host;
  const onStandin = () => {
    try {
      return new URL(page.url()).host === standinHost;
    } catch {
      return false;
    }
  };
  const approve = page.locator('[data-standin-choice="approve"]');
  const named = declaredAuthRoutes.filter((route) => typeof route === 'string' && route.startsWith('/'));
  const entries = [...new Set(['/', ...named, '/login', '/sign-in', '/signin'])];
  let opened = false;
  for (const entry of entries) {
    await page.goto(origin + entry, { waitUntil: 'load', timeout: 2 * STEP_LIMIT }).catch(() => null);
    await settle(page).catch(() => undefined);
    if (!onStandin()) {
      const control = page.getByRole('link', { name: HOSTED_CONTROL }).or(page.getByRole('button', { name: HOSTED_CONTROL })).filter({ visible: true }).first();
      if ((await control.count().catch(() => 0)) === 0) continue;
      await Promise.all([
        page.waitForURL((url) => url.host === standinHost, { timeout: 2 * STEP_LIMIT }).catch(() => null),
        control.click({ timeout: STEP_LIMIT }).catch(() => null),
      ]);
    }
    if (!onStandin()) continue;
    opened = true;
    if ((await approve.count().catch(() => 0)) === 0) continue;
    if (email) {
      const who = page.locator('[data-standin-email]');
      if ((await who.count().catch(() => 0)) > 0) await who.first().fill(email, { timeout: STEP_LIMIT }).catch(() => null);
    }
    await Promise.all([
      page.waitForURL((url) => url.origin === origin, { timeout: 2 * STEP_LIMIT }).catch(() => null),
      approve.first().click({ timeout: STEP_LIMIT }).catch(() => null),
    ]);
    await settle(page).catch(() => undefined);
    const back = new URL(page.url());
    if (back.origin !== origin) {
      // r1-12: an app whose callback is a fixed address (localhost) sends the browser back to another host, where its
      // session cookie stays; say so, in words the fixer can act on.
      const sameApp = back.port === new URL(origin).port && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(back.hostname);
      return {
        why: sameApp
          ? 'the vendor stand-in approved the sign-in and the app sent the browser back to ' + back.host + ', not ' + new URL(origin).host +
            ', where the suite opened it: its sign-in callback is a fixed address, not the one the request came in on'
          : 'the vendor stand-in approved the sign-in and the browser did not come back to the app',
      };
    }
    const state = await context.storageState();
    const appHost = new URL(origin).hostname;
    const own = state.origins.find((entry) => entry.origin === origin);
    const carried = state.cookies.filter((cookie) => cookie.domain.replace(/^\./, '') === appHost).length + (own ? (own.localStorage || []).length : 0);
    if (carried === 0) return { why: 'the app came back from the vendor stand-in\'s sign-in and kept neither a cookie nor a localStorage entry' };
    return { state: JSON.stringify(state), header: null };
  }
  return {
    why: opened
      ? 'the app\'s sign-in opened the vendor stand-in, and no Approve was there to press'
      : 'no sign-in control on the entry page or at /login, /sign-in, /signin opened the vendor stand-in\'s sign-in page',
  };
}
// F95 (r1-12, found on the Snap Box build, 24 Nov 2026) — A TEST ACCOUNT OF ITS OWN. An app whose accounts live at a
// sign-in vendor it reaches through a FORM of its own (Firebase, Supabase) has no seeded login and no hosted page. Tried
// only when the test has the stand-in, no seeded login was supplied and no hosted sign-in opened: the step makes an account
// through the app's own sign-up form (an address unique under example.test and a generated password; the stand-in keeps
// every account it is given) and saves the session the app then holds, IndexedDB included, where a vendor's browser library
// keeps it. Resolves to { state } or { why }; the browser is the caller's to close.
const SIGN_UP_CONTROL = /^\s*(sign\s*-?\s*up|create (an )?account|register|new here\b.*|get started)\s*$/i;
const SIGN_UP_SUBMIT = /^\s*(sign\s*-?\s*up|create (an )?account|register|continue|get started)\s*$/i;
const AWAY_FROM_ACCOUNT_FORMS = /(sign-?up|register|sign-?in|log-?in)/i;
async function selfSignUpOnce(held, baseURL) {
  if (held.browser === null) held.browser = await chromium.launch({ headless: true });
  const context = await held.browser.newContext({ baseURL });
  const page = await context.newPage();
  const origin = new URL(baseURL).origin;
  const unique = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const email = 'qa-' + unique + '@example.test';
  const password = 'Qa' + unique + Math.random().toString(36).slice(2, 10) + 'aZ9#';
  const emailField = () =>
    page.locator('input[type="email"], input[autocomplete="email"], input[name*="email" i], input[placeholder*="email" i]').filter({ visible: true }).first();
  const passwordFields = () => page.locator('input[type="password"]').filter({ visible: true });
  const submitButton = () => page.getByRole('button', { name: SIGN_UP_SUBMIT }).filter({ visible: true }).first();
  const named = declaredAuthRoutes.filter((route) => typeof route === 'string' && route.startsWith('/'));
  const entries = [...new Set(['/sign-up', '/signup', '/register', ...named, '/', '/sign-in', '/login'])];
  let formSeen = false;
  for (const entry of entries) {
    await page.goto(origin + entry, { waitUntil: 'load', timeout: 2 * STEP_LIMIT }).catch(() => null);
    await settle(page).catch(() => undefined);
    // No sign-up form here (a sign-in form, or the entry page): follow the app's own sign-up control, once.
    if ((await emailField().count().catch(() => 0)) === 0 || (await submitButton().count().catch(() => 0)) === 0) {
      const control = page.getByRole('link', { name: SIGN_UP_CONTROL }).or(page.getByRole('button', { name: SIGN_UP_CONTROL })).filter({ visible: true }).first();
      if ((await control.count().catch(() => 0)) === 0) continue;
      await control.click({ timeout: STEP_LIMIT }).catch(() => null);
      await settle(page).catch(() => undefined);
    }
    if ((await emailField().count().catch(() => 0)) === 0 || (await passwordFields().count().catch(() => 0)) === 0) continue;
    if ((await submitButton().count().catch(() => 0)) === 0) continue;
    formSeen = true;
    await emailField().fill(email, { timeout: STEP_LIMIT });
    const fields = await passwordFields().count();
    for (let i = 0; i < fields; i++) await passwordFields().nth(i).fill(password, { timeout: STEP_LIMIT });
    await Promise.all([
      page.waitForURL((url) => url.origin === origin && !AWAY_FROM_ACCOUNT_FORMS.test(url.pathname), { timeout: 2 * STEP_LIMIT }).catch(() => null),
      submitButton().click({ timeout: STEP_LIMIT }).catch(() => null),
    ]);
    await settle(page).catch(() => undefined);
    const at = new URL(page.url());
    if (at.origin !== origin || AWAY_FROM_ACCOUNT_FORMS.test(at.pathname)) {
      return { why: 'the app\'s sign-up form was given a test account and stayed at ' + at.pathname + ' instead of signing it in' };
    }
    const state = await context.storageState({ indexedDB: true });
    const appHost = new URL(origin).hostname;
    const own = state.origins.find((item) => item.origin === origin);
    const carried =
      state.cookies.filter((cookie) => cookie.domain.replace(/^\./, '') === appHost).length +
      (own ? (own.localStorage || []).length + (own.indexedDB || []).length : 0);
    if (carried === 0) return { why: 'the app signed its test account in and kept neither a cookie, a localStorage entry nor an IndexedDB store' };
    return { state: JSON.stringify(state), header: null };
  }
  return {
    why: formSeen
      ? 'the app\'s sign-up form could not be completed'
      : 'no sign-up form (an email field, a password field and a sign-up button) at /sign-up, /signup, /register, the entry page or the sign-in page',
  };
}
// Playwright calls this once before the first spec; the function it returns runs once after the last.
export default async function signInBeforeTheSuite(config) {
  const held = { browser: null };
  let timer;
  try {
    // FIRST, an empty session: a spec that opted in must find a readable file whatever happens below.
    forget();
    save(NO_SESSION);
    // An app with no login: nothing to do, and nothing to say. An app with an access contract always has one.
    const access = accessContract();
    if (!authGated && access === null) return forget;
    const seeded = adminEmail !== '' && adminPassword !== '';
    if (!seeded && standinURL === '') {
      say('this app has a login, and APP_INITIAL_ADMIN_EMAIL / APP_INITIAL_ADMIN_PASSWORD were not both supplied to the suite');
      return forget;
    }
    const project = config && config.projects && config.projects[0];
    const baseURL = (project && project.use && project.use.baseURL) || (config && config.webServer && config.webServer.url) || '';
    if (baseURL === '') {
      say('the suite has no base URL to sign in at');
      return forget;
    }
    const cannotRun = (err) => ({ why: 'the sign-in step could not run (' + scrub(String(err && err.message ? err.message : err).split('\n')[0]) + ')' });
    const bounded = (attempt) => {
      let bound;
      return Promise.race([
        attempt.catch(cannotRun),
        new Promise((resolve) => {
          bound = setTimeout(() => resolve({ why: 'the sign-in did not finish within ' + SETUP_LIMIT / 1000 + ' seconds' }), SETUP_LIMIT);
        }),
      ]).finally(() => clearTimeout(bound));
    };
    let result = seeded
      ? await bounded(access !== null ? contractSignInOnce(held, baseURL, access) : signInOnce(held, baseURL))
      : { why: 'APP_INITIAL_ADMIN_EMAIL / APP_INITIAL_ADMIN_PASSWORD were not both supplied' };
    // F95 (r1-12): no session from the app's own form, and the test has the vendor stand-in: a hosted sign-in, through its Approve.
    if (!result.state && standinURL !== '') {
      const hosted = await bounded(hostedSignInOnce(held, baseURL, adminEmail));
      result = hosted.state ? hosted : { why: result.why + '; and a hosted sign-in: ' + hosted.why };
    }
    // F95 (r1-12): still none, no seeded login, and the stand-in: a test account of its own, through the app's sign-up form.
    if (!result.state && standinURL !== '' && !seeded) {
      const ownAccount = await bounded(selfSignUpOnce(held, baseURL));
      result = ownAccount.state ? ownAccount : { why: result.why + '; and a test account of its own: ' + ownAccount.why };
    }
    if (result.state) {
      save(result.state);
      if (result.header) fs.writeFileSync(REQUEST_SESSION_FILE, JSON.stringify(result.header), { mode: 0o600 });
    } else say(result.why);
  } catch (err) {
    say('the sign-in step could not run (' + scrub(String(err && err.message ? err.message : err).split('\n')[0]) + ')');
  } finally {
    if (timer) clearTimeout(timer);
    if (held.browser) await held.browser.close().catch(() => undefined);
  }
  return forget;
}
