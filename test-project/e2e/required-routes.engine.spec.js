import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createHash, randomBytes } from 'node:crypto';

// ENGINE-OWNED: capture addresses only. The independent acceptance oracle grades the contents.
const routes = JSON.parse(process.env.ENGINE_QA_CAPTURE_ROUTES || '[]');
const authGated = process.env.ENGINE_QA_APP_AUTH_GATED === 'true';
const declaredAuthRoutes = JSON.parse(process.env.ENGINE_QA_CAPTURE_AUTH_ROUTES || '[]');
// let, not const: for the one sign-in as the customer it signed up itself, the capture lends these two the customer's
// values (openForItsRole), so the shared sign-in code types only the two values it is given.
let adminEmail = process.env.APP_INITIAL_ADMIN_EMAIL || '';
let adminPassword = process.env.APP_INITIAL_ADMIN_PASSWORD || '';
const haveCredential = authGated && adminEmail !== '' && adminPassword !== '';
// FLB-G — where the app sent the seeded account after its first accepted sign-in: its own home. A required screen
// that, signed in, lands THERE is guarded for another role (the seeded admin is a provider; the screen is a parent's),
// not misrouted: the exam says so, and the attribution files it as advisory.
let signedInHome = null;
// The account's home is learnt INDEPENDENTLY of any required route: where the app sends a signed-in visitor who
// opens its entry, or its sign-in page. The landing after the sign-in itself is never used — an app that returns the
// visitor to the route it asked for (a next parameter) would make that route's own redirect look like the home.
async function discoverSignedInHome(page, baseURL) {
  const origin = new URL(baseURL).origin;
  const probes = [new URL('/', baseURL).href].concat(signInPages().map((p) => new URL(p, baseURL).href));
  for (const href of probes) {
    try {
      const response = await page.goto(href, { waitUntil: 'load', timeout: 2 * STEP_LIMIT });
      if (!response) continue;
      await settle(page).catch(() => undefined);
    } catch {
      continue;
    }
    // An app that moves a signed-in visitor on from its client (after its session request answers) does so
    // just after the page settles: give it a moment before reading where the visitor stands.
    const asked = routeKey(new URL(href));
    await page.waitForURL((at) => routeKey(new URL(at.toString())) !== asked, { timeout: 3000 }).catch(() => undefined);
    const landed = new URL(page.url());
    if (landed.origin !== origin) continue;
    const key = routeKey(landed);
    // Stayed where it was asked, or on an account screen: says nothing about a home.
    if (key === asked || namesAccountEntry(landed)) continue;
    return key;
  }
  return null;
}
function roleHomeMessage(home) {
  return "capture landed on the signed-in account's own home " + home + ': this screen is guarded for another role, and the seeded account cannot open it';
}
// Conventional sign-in entries, used only when the app named none of its own.
const AUTH_ENTRY = /^\/(login|log-in|signin|sign-in|auth|authenticate|session|sessions|account\/login|users\/sign_in)(\/|$)/i;
function routeKey(url) {
  return (url.pathname.replace(/\/+$/, '') || '/') + url.search + url.hash;
}
// <route-arrival> — the same rule as routeArrival() in the engine; a test pins the two together.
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
// </route-arrival>
// <token-route>
// A page the app reaches only through a link it SENDS — a password reset, an email check, an invitation, an
// activation, a magic link. No screen links to one, so when following links finds none, the test below opens it
// with a made-up token instead. A parameter is such a link's token when its name is token, otp or signature, or
// one of those qualified only by words of such a link (:resetToken, :verificationToken, :inviteToken,
// :emailVerificationToken) — or is a code, key or hash qualified only by such words (:resetCode, :inviteCode,
// :verificationCode, :activationKey) — or is :code, :key or :hash under a segment that only such a link has
// (/reset-password/:code, /verify-email/:key, /invitations/accept/:code). Never a parameter named id or …Id, and
// never a token named for a record (:orderToken, :bookingToken, :paymentToken): a record keyed by a token, a code,
// a key or a hash (/coupons/:code, /projects/:key, /files/:hash) is a record, and so is anything under a bare
// /confirm, /verify, /invite or /reset.
const TOKEN_WORD = /^(?:token|tokens|otp|signature)$/;
const LINK_WORD = /^(?:reset|password|verify|verification|invite|invitation|magic|activation|activate|confirm|confirmation|email)$/;
const LINK_KEY = /^(?:code|key|hash)$/;
const LINK_ONLY_SEGMENT = /^(?:reset-password|password-reset|set-password|verify-email|email-verification|confirm-email|activate|activation|magic-link|accept-invite)$/i;
// The words of a parameter's name: resetToken, reset_token and reset-token are all "reset token".
function parameterWords(segment) {
  return segment.replace(/^[:[{]|[\]}]$/g, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter((word) => word !== '');
}
function isTokenParameter(segments, index) {
  if (!PARAM_SEGMENT.test(segments[index])) return false;
  const words = parameterWords(segments[index]);
  if (words.length === 0 || words[words.length - 1] === 'id') return false;
  if (words.some((word) => TOKEN_WORD.test(word))) return words.every((word) => TOKEN_WORD.test(word) || LINK_WORD.test(word));
  if (!LINK_KEY.test(words[words.length - 1])) return false;
  // :resetCode, :inviteCode, :verificationCode, :activationKey — a code, key or hash named only for such a link.
  if (words.length > 1) return words.slice(0, -1).every((word) => LINK_WORD.test(word));
  for (let at = 0; at < index; at++) {
    if (LINK_ONLY_SEGMENT.test(segments[at])) return true;
    if (/^invitations?$/i.test(segments[at]) && at + 1 < index && /^accept$/i.test(segments[at + 1])) return true;
  }
  return false;
}
function isTokenRoute(route) {
  const split = splitRoute(route);
  if (!split) return false;
  const segments = pathSegments(split.path);
  return segments.some((segment, index) => isTokenParameter(segments, index));
}
// The address a made-up token is opened at: each token parameter is 32 hex characters, the shape of a real token,
// derived from the route so that every pass opens the same address (the failure's words are compared between
// passes) and no link the app ever sent can match it. Any OTHER parameter (/orgs/:orgId/invite/:token) is never
// made up: it takes the value a link gave it (patternValues), and without one there is no address — null.
function tokenAddress(route) {
  const split = splitRoute(route);
  if (!split) return null;
  const segments = pathSegments(split.path);
  const out = [];
  for (let index = 0; index < segments.length; index++) {
    if (!PARAM_SEGMENT.test(segments[index])) { out.push(encodeURIComponent(segments[index])); continue; }
    if (isTokenParameter(segments, index)) {
      out.push(createHash('sha256').update('engine-made-up-token ' + route + ' ' + index).digest('hex').slice(0, 32));
      continue;
    }
    const value = patternValues.get(patternKey(segments, index));
    if (value === undefined) return null;
    out.push(encodeURIComponent(value));
  }
  return '/' + out.join('/') + split.state;
}
// </token-route>
// <token-page>
// Does the app show a page of its OWN at a token address? Read from what the page shows (readTokenPage), with the
// record-page check's own words for a wrong page — the not-found screen (C28), the app's error screen, a heading
// that IS a status — written in here from the engine. The app's answer to a made-up token is its own page: its
// message that the link is invalid or has expired, or its form (a new password, a code). Its not-found screen, an
// error screen, a server error, a refusal (401/403), its sign-in screen standing in the page's place and a page that
// renders nothing are not: the route is not mounted, not open to the link's visitor, or the page fails. Null when
// the page is the app's own; otherwise what was seen, and the words it was seen in.
const NOT_FOUND_SCREEN = new RegExp("(?:screen|page|route)\\s+not\\s+found|nothing\\s+(?:lives|is|here|exists)\\s+at|no\\s+(?:route|page|screen)s?\\s+(?:matches|matched|for|at|found)|\\b404\\b\\s*(?:[-—:·|]|not\\s+found|page)", "i");
const ERROR_SCREEN = new RegExp("\\bsomething\\s+went\\s+wrong\\b|\\bunexpected\\s+error\\b|\\ban?\\s+error\\s+(?:has\\s+)?occurred\\b|\\binternal\\s+server\\s+error\\b|\\bserver\\s+error\\b|\\bfailed\\s+to\\s+load\\b|\\b(?:could\\s*not|couldn['’]t|unable\\s+to)\\s+load\\b|\\berror\\s+loading\\b|\\boops\\b", "i");
const STATUS_HEADING = new RegExp("^(?:(?:error|http)\\s*)?(404|50[0-4])(?=\\s*$|\\s*[-–—:|.,!)]|\\s+(?:page\\s+)?(?:not\\s+found|error|internal\\s+server\\s+error|server\\s+error|bad\\s+gateway|service\\s+unavailable|gateway\\s+time-?out|unavailable)\\b)", "i");
// The app's own answer to a link that is no good: a word for the link and a word for its state, close together
// ("This link is invalid or has expired", "Invalid or expired token", "This invitation has already been used").
const INVALID_LINK = /\b(?:link|token|code|invitation|invite|url|request)s?\b[^.!?\n]{0,60}?\b(?:invalid|expired|no\s+longer\s+valid|not\s+valid|already\s+(?:been\s+)?used)\b|\b(?:invalid|expired)\b[^.!?\n]{0,40}?\b(?:link|token|code|invitation|invite|url)s?\b/i;
function tokenPageProblem(seen, status) {
  const statusOf = (text) => { const found = STATUS_HEADING.exec(text); return found ? found[1] : ''; };
  if (typeof status === 'number' && status >= 500) return { kind: 'server_error', text: String(status) };
  const notFound = seen.said.find((text) => NOT_FOUND_SCREEN.test(text) || statusOf(text) === '404');
  if (notFound !== undefined) return { kind: 'not_found', text: notFound };
  const notFoundInMain = NOT_FOUND_SCREEN.exec(seen.main);
  if (notFoundInMain !== null) return { kind: 'not_found', text: notFoundInMain[0] };
  if (seen.said.some((text) => INVALID_LINK.test(text)) || INVALID_LINK.test(seen.main)) return null;
  // A page that refuses its visitor (with no word about the link) is not open to the visitor of a sent link, whose
  // whole point is to be.
  if (status === 401 || status === 403) return { kind: 'refused', text: String(status) };
  // A server that has no such page answers 404 ("Cannot GET /reset-password/…") with whatever words it has.
  if (status === 404) return { kind: 'no_page', text: '404' };
  // The app's sign-in screen standing at the address (seen.signIn, read where the page stayed): what an app shows in
  // place of a page it never mounted, or guards. Only the link's invalid/expired words, above, make it an answer.
  if (seen.signIn === true) return { kind: 'sign_in', text: '' };
  if (seen.fields > 0) return null;
  const error = seen.said.find((text) => ERROR_SCREEN.test(text) || /^50[0-4]$/.test(statusOf(text)));
  if (error !== undefined) return { kind: 'error', text: error };
  if (seen.words === 0 && seen.controls === 0) return { kind: 'blank', text: '' };
  return null;
}
// A made-up token's page that stayed at its address and could not be read at all (readTokenPage failed twice) has
// shown no sign of being the app's own: it fails rather than pass unseen. Null otherwise.
function tokenPageUnread(stayed, seen) {
  return stayed && (seen === null || seen === undefined) ? { kind: 'unread', text: '' } : null;
}
// </token-page>
// What a page shows, read in the browser: its headings and messages (h1–h6, role=heading, alert, status and live
// regions — where the record-page check reads them), and its OWN content outside its navigation, header, footer,
// asides and breadcrumb: the visible words, the controls, and the fields that ask for a password or a code.
async function readTokenPage(page) {
  return await page.evaluate(() => {
    const around = 'nav, header, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"], ' +
      '[aria-label*="breadcrumb" i], [class*="breadcrumb" i], [id*="breadcrumb" i]';
    const shown = (element) => typeof element.checkVisibility === 'function' ? element.checkVisibility() : element.getClientRects().length > 0;
    const flat = (text) => String(text || '').replace(/\s+/g, ' ').trim();
    const said = Array.from(globalThis.document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"], [role="alert"], [role="status"], ' +
      '[aria-live="polite"], [aria-live="assertive"]')).filter(shown).map((element) => flat(element.textContent)).filter((text) => text !== '');
    const parts = [];
    if (globalThis.document.body) {
      const walker = globalThis.document.createTreeWalker(globalThis.document.body, globalThis.NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || parent.closest(around) || parent.closest('script, style, noscript, template') || !shown(parent)) continue;
        const text = flat(node.nodeValue);
        if (text !== '') parts.push(text);
      }
    }
    const main = parts.join(' ');
    const controls = Array.from(globalThis.document.querySelectorAll('input:not([type="hidden"]), select, textarea, button'))
      .filter((element) => element.closest(around) === null && shown(element));
    const fields = controls.filter((element) => element.tagName === 'INPUT' && (
      String(element.getAttribute('type') || '').toLowerCase() === 'password' ||
      /one-time-code/i.test(element.getAttribute('autocomplete') || '') ||
      /code|otp|token|\bpin\b/i.test([element.getAttribute('name'), element.id, element.getAttribute('placeholder'), element.getAttribute('aria-label')].join(' '))));
    return { said, main, words: main.split(' ').filter((word) => /[A-Za-z0-9]/.test(word)).length, controls: controls.length, fields: fields.length };
  });
}
// The failure, when a token address shows no page of the app's own. Its first words, up to the route and its colon,
// are how the engine reads it (TOKEN_PAGE_PHRASE in required-route-attribution.ts; a test pins the two together).
function tokenPageMessage(route, address, problem, landed) {
  const quoted = problem.text === '' ? '' : ' ("' + scrub(problem.text) + '")';
  const what = problem.kind === 'server_error' ? 'the server answered ' + problem.text + ', so the page fails when it is opened'
    : problem.kind === 'no_page' ? 'the server answered 404, so the route is not mounted'
      : problem.kind === 'refused' ? 'the server answered ' + problem.text + ', so the page is not open to a visitor of the link'
      : problem.kind === 'sign_in' ? 'the app showed its sign-in screen in its place, so the page is not mounted or not open to a visitor of the link'
      : problem.kind === 'unread' ? 'the page could not be read (it was still changing after two tries), so nothing showed it is the app\'s own page'
      : problem.kind === 'same_as_no_page' ? 'the app showed its not-found screen — the same page it shows at ' + problem.text +
        ', an address it has no page for — so the route is not mounted'
      : problem.kind === 'sent_as_no_page' ? 'the app showed its not-found screen — it sent the visitor where it sends one of ' + problem.text +
        ', an address it has no page for — so the route is not mounted'
      : problem.kind === 'error' ? 'the app showed an error screen' + quoted + ', so the page fails when it is opened'
        : problem.kind === 'blank' ? 'the page rendered nothing, so the route is not mounted or the page fails before it renders'
          : 'the app showed its not-found screen' + quoted + ', so the route is not mounted';
  return 'the app shows no page of its own at ' + route + ': ' + what + '. The page is reached only from a link the app sends ' +
    '(a password reset, an email check, an invitation), and no screen links to one: the check opened it as ' + address +
    ' with a made-up token' + (landed !== address ? ' (the app sent it on to ' + landed + ')' : '') +
    ', as a visitor with an old or mistyped link would, and expects the page the app shows there — ' +
    'its form, or its message that the link is invalid or has expired.';
}
// A made-up token's address is opened as the visitor of an old link would open it: signed out, once, and never
// signed in on. A form standing there is the page's own (a reset form is never handed the seeded credential), and a
// sign-in screen it is sent on to is never a gate to pass: whether it is the app's answer is tokenHandled's question.
async function openTokenAddress(page, target, opened) {
  await forgetVisitor(page);
  opened.response = await page.goto(target.href, { waitUntil: 'load' });
  await settle(page);
}
// The app's answer at an address it certainly has no page for: a nonsense address as deep as the token route
// (/<hex>/<hex>, the same on every pass), opened signed out, once per worker and depth. An app that never mounted
// the token route answers the made-up token exactly so — its catch-all's page (the home page, a sign-in form, an
// empty shell), or its catch-all's redirect — which no word on the page needs to say. Null when it could not be read.
const noPageSeen = new Map();
function noPageAddress(depth) {
  const segments = [];
  for (let index = 0; index < depth; index++) segments.push(createHash('sha256').update('engine-no-such-page ' + index).digest('hex').slice(0, 32));
  return '/' + segments.join('/');
}
async function readNoPage(page, baseURL, depth) {
  if (noPageSeen.has(depth)) return noPageSeen.get(depth);
  let answer = null;
  try {
    await forgetVisitor(page);
    const target = new URL(noPageAddress(depth), baseURL);
    await page.goto(target.href, { waitUntil: 'load' });
    await settle(page);
    answer = { address: routeKey(target), landed: routeKey(new URL(page.url())), seen: await readTokenPage(page) };
  } catch {
    answer = null;
  }
  noPageSeen.set(depth, answer);
  return answer;
}
// <token-landing>
// Is the made-up token's answer the app's answer at an address it has no page for (readNoPage)? Where the visitor
// stayed: the same headings and main text. Where the app sent it on: the same path and query. Either way the route is
// not mounted, and is said so in the not-found screen's words (so the suite's own capture of a real page of the route
// may still answer it). Null otherwise, and when nothing was read.
function landedAt(key) {
  try {
    const url = new URL(key, 'http://capture.invalid');
    return (url.pathname.replace(/\/+$/, '') || '/') + url.search;
  } catch { return key; }
}
function sameAsNoPage(stayed, landed, seen, noPage, address) {
  if (noPage === null || noPage === undefined) return null;
  // Sent where a catch-all sends — but saying it handled the token (a lasting "link expired" notice, a link-named
  // error): a positive sign wins over the match. The app's reset page may well send a bad token to its sign-in.
  if (!stayed) return landedAt(landed) === landedAt(noPage.landed) && !tokenHandled(landed, seen, address) ? { kind: 'sent_as_no_page', text: noPage.address } : null;
  const print = (shown) => shown === null || shown === undefined ? '' : [...shown.said, shown.main].join('\n');
  return print(seen) !== '' && print(seen) === print(noPage.seen) ? { kind: 'same_as_no_page', text: noPage.address } : null;
}
// A made-up token's visitor sent on to ANOTHER address: did the app say it handled the token? A catch-all that sends
// every unknown address to the sign-in screen or to the home page says nothing, and an app that never mounted its
// reset page must not pass by it. Only a positive sign counts, any one of:
//   · the landing's query or hash names the LINK — token, link, reset, verify, invite, invitation, activation,
//     magic (?error=invalid_link, ?reason=token_expired, ?invite=expired). A guard's signal never does: a return
//     address (next=…) is not read, and session or sign-in words (login_required, session_expired,
//     SessionRequired, unauthorized) void the part they stand in;
//   · the landing page says the link is invalid, expired or used (INVALID_LINK, as at the address itself);
//   · the landing is a forgot-password or reset-request page — no catch-all sends a visitor there.
const LINK_SIGNAL_WORD = /^(?:token|tokens|link|links|reset|verify|verification|invite|invitation|activation|activate|magic)$/;
const GUARD_WORD = /^(?:session|login|logged|logout|signin|signed|unauthorized|unauthorised|unauthenticated|forbidden|auth|authentication|credentials|required)$/;
const RETURN_ADDRESS_KEY = /^(?:next|redirect|redirect_?to|redirect_?url|return|return_?to|return_?url|from|callback|callback_?url|continue|dest|destination|target)$/i;
const FORGOT_PASSWORD_SEGMENT = /^(?:forgot|forgot-password|forgot_password|forgotpassword|forgotten-password|password-forgot|forgot-your-password|recover|recover-password|password-recovery|account-recovery|reset-password|password-reset|request-password-reset)$/i;
function stateWords(text) {
  return String(text).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter((word) => word !== '');
}
function tokenHandled(landed, seen, address) {
  let here;
  try { here = new URL(landed, 'http://capture.invalid'); } catch { return false; }
  // A value that is an ADDRESS — a path, a URL, anything holding the made-up token — is an echo of where the visitor
  // came from (to=, redirect_uri=, r=, goto=, url=, back=, returnPath=…), never a word about the link, whatever its key.
  const madeUp = String(address || '').match(/[0-9a-f]{32}/g) || [];
  const echoes = (value) => /^\s*(?:\/|https?:)/i.test(value) || madeUp.some((hex) => value.includes(hex));
  const parts = [];
  const read = (search) => {
    try {
      for (const [key, value] of new URLSearchParams(search)) if (!RETURN_ADDRESS_KEY.test(key) && !echoes(value)) parts.push(key + ' ' + value);
    } catch { /* unreadable */ }
  };
  read(here.search);
  if (here.hash.startsWith('#/')) {
    const at = here.hash.indexOf('?');
    if (at >= 0) read(here.hash.slice(at));
  } else if (here.hash.length > 1) {
    let hash = here.hash.slice(1);
    try { hash = decodeURIComponent(hash); } catch { /* read as written */ }
    if (!echoes(hash)) parts.push(hash);
  }
  if (parts.some((part) => {
    const words = stateWords(part);
    return words.some((word) => LINK_SIGNAL_WORD.test(word)) && !words.some((word) => GUARD_WORD.test(word));
  })) return true;
  if (seen !== null && seen !== undefined && (seen.said.some((text) => INVALID_LINK.test(text)) || INVALID_LINK.test(seen.main))) return true;
  const path = here.pathname + (here.hash.startsWith('#/') ? here.hash.split('?')[0] : '');
  return path.split(/[/#]+/).some((segment) => FORGOT_PASSWORD_SEGMENT.test(segment));
}
// </token-landing>
// <token-sign-in>
// The app's sign-in screen standing at the token address: the capture's own sign-in form (signInForm), and a page
// that reads as a sign-in — its button or a heading says sign in or log in. A reset form with one password field
// ("New password", "Set password") is the page's own form, never this.
const SIGN_IN_LABEL = /\b(?:sign|log)[ -]?in\b/i;
async function signInScreenHere(page, said) {
  const form = await signInForm(page);
  if (form === null) return false;
  if (said.some((text) => SIGN_IN_LABEL.test(text))) return true;
  try {
    const submit = await submitControl(form.scope, form.password);
    return submit !== null && SIGN_IN_LABEL.test(submit.label);
  } catch {
    return false;
  }
}
// </token-sign-in>
// The failure, when a made-up token's visitor was sent on with no such sign. The same first words as
// tokenPageMessage: a ROUTE failure of the route's own lane, never a sign-in or session failure.
function tokenUnhandledMessage(route, landed) {
  return 'the app shows no page of its own at ' + route + ': opening ' + route + ' with an invalid token went to ' + landed +
    ' without saying the link is invalid. Mount the page at ' + route + " (public, no sign-in) and have it show the app's " +
    'invalid-or-expired-link message, or redirect with an error notice.';
}
// An ADDRESS that names a sign-in screen, wherever in the path the name stands (/admin/login, /en/login,
// /#/login) and whatever query follows it (/login?next=/orders). The address is only the second witness:
// it decides nothing while a sign-in form is on display, and speaks only for a screen that shows none.
function isAuthEntry(key) {
  const here = splitRoute(key);
  if (!here) return false;
  for (const declared of declaredAuthRoutes) {
    if (typeof declared !== 'string') continue;
    const there = splitRoute(declared);
    if (there !== null && there.path === here.path) return true;
  }
  if (AUTH_ENTRY.test(here.path)) return true;
  try { return namesSignIn(new URL(key, 'http://capture.invalid')); } catch { return false; }
}
// <sign-in> — also the suite's own sign-in step (SIGN_IN_SOURCE); a test pins what it needs from outside.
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
// </sign-in>
// A sign-in or sign-up screen that was ASKED FOR by name is the requested screen, not a gate before it.
const SIGN_UP_SEGMENT = /^(signup|sign-up|sign_up|register|registration|join)$/i;
function namesAccountEntry(url) {
  const segments = screenOf(url).split(/[/#]+/).filter((segment) => segment !== '');
  const last = segments.length > 0 ? segments[segments.length - 1] : '';
  return SIGN_IN_SEGMENT.test(last) || SIGN_UP_SEGMENT.test(last);
}
// A form whose button saves a record. Only a button that SAYS so counts: a sign-in form labelled "Continue",
// "Next" or with no words at all is still a sign-in form.
//
// signedIn: the admin's session is already held in this context. A form none of whose controls the submit chooser
// takes (none submits, none reads as a sign-in) then saves when one of its buttons says so, that button is no
// sign-up's, and none reads as a sign-in. MEASURED (local Club Events 2, Flutter with its own backend, 22 Nov 2026,
// three passes): /members/new is the admin's "Add member" form, an email, a starting password and "Add member".
// Flutter draws its buttons as role="button" elements, which the chooser takes only when worded as a sign-in, and gives
// its inputs no name or id, so that form and the sign-in form had the same mark. Opened with the restored session the
// screen showed it; the capture typed the admin's own email and password into it, pressed Enter, read the backend's
// 409 (that email exists) as a refused sign-in, and filed "the app rejected the seeded credential" on a signed-in
// app. Signed out, nothing changes: the form before a gated screen is never read this way.
//
// A password GIVEN TO SOMEONE ELSE marks the screen's own form too (stage Club Events App 2, Flutter with its own
// backend, 23 Nov 2026): the same admin screen was drawn with "Starting password" beside a button worded "Create
// account" — a sign-up's words, so the rule above passed it by and the exam filed the same 409 as a refused sign-in on
// every pass. A sign-in or a sign-up asks for the user's OWN password; a starting, temporary, initial or default one is
// set for another account. Signed in only, and never when any button reads as a sign-in.
// <own-form>
const SAVE_WORDS = /^(save|update|create|add|apply|change|edit|invite)\b/i;
const GIVEN_PASSWORD_WORDS = /\b(starting|temporary|initial|default)\s+password\b/i;
async function savesRatherThanSignsIn(form, signedIn = false) {
  try {
    const submit = await submitControl(form.scope, form.password);
    if (submit !== null || !signedIn) return submit !== null && SAVE_WORDS.test(submit.label) && !SIGN_IN_WORDS.test(submit.label);
    const words = await form.scope.locator('button:visible, input[type="submit"]:visible, [role="button"]:visible').evaluateAll((nodes) =>
      nodes.map((node) => String(node.innerText || node.value || node.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()));
    if (words.some((label) => SIGN_IN_WORDS.test(label))) return false;
    if (words.some((label) => SAVE_WORDS.test(label) && !SIGN_UP_WORDS.test(label))) return true;
    const named = await form.password.evaluate((node) =>
      [node.getAttribute('aria-label'), node.getAttribute('placeholder'), node.getAttribute('name')].filter(Boolean).join(' '));
    return GIVEN_PASSWORD_WORDS.test(String(named || ''));
  } catch {
    return false;
  }
}
// </own-form>
// What stands between the visitor and the requested screen — or null when nothing does.
//
// The sign-in screen is recognised by what is ON it: a visible sign-in form. Recognising it by how its
// address is spelled, and only at the start of the path, missed /admin/login, /en/login, a hash route
// and every form the app shows at the gated screen's OWN address — where the form was then graded as the
// screen. It also took a gated screen merely NAMED like an auth word (/sessions) for a sign-in page.
//   away — the app sent the visitor to another address (what the arrival rule calls 'elsewhere');
//   form — the sign-in form on display, or null when only the address says this is a sign-in screen.
async function signInScreen(page, route, target) {
  const here = new URL(page.url());
  const away = routeArrival(route, routeKey(here), routes) === 'elsewhere';
  const form = await signInForm(page);
  if (form !== null) return !away && namesAccountEntry(target) ? null : { away, form };
  return away && isAuthEntry(routeKey(here)) && !namesAccountEntry(target) ? { away, form: null } : null;
}
// Back to a signed-out visitor: the cookies and the browser's own stores a sign-in left behind.
async function forgetVisitor(page) {
  await page.context().clearCookies().catch(() => undefined);
  await page.evaluate(() => { globalThis.localStorage.clear(); globalThis.sessionStorage.clear(); }).catch(() => undefined);
  // r1-12: and the IndexedDB stores, once a saved session gave them (giveSession), from a blank page as giveSession does,
  // and back to where the page stood. Otherwise nothing more than before.
  if (storesGiven) {
    const here = page.url();
    await page.goto('about:blank').catch(() => undefined);
    await replaceStores(page, { cookies: [], origins: [] }).catch(() => undefined);
    if (here !== 'about:blank') await page.goto(here).catch(() => undefined);
  }
}
// r1-12: set once giveSession has given a saved session's IndexedDB stores to a context, so forgetVisitor clears them too.
let storesGiven = false;
// r1-12: the context's cookies, localStorage and IndexedDB replaced by a saved state, never waiting more than 20 seconds.
async function replaceStores(page, state) {
  let timer;
  try {
    await Promise.race([
      page.context().setStorageState(state),
      new Promise((resolve, refuse) => { timer = setTimeout(() => refuse(new Error('the stores were not replaced within 20 seconds')), 20000); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
// ONE sign-in serves every route. Each route runs in a fresh browser context, and the capture used to
// sign in again in every one of them: an app that limits sign-in attempts (five per fifteen minutes is
// the shape two stage apps shipped on 2026-10-01) answered 429 from the sixth gated route on, and a
// correct app failed its last routes for being careful. The session of the first sign-in the app
// honoured — its cookies and what it put in the browser's own stores — is kept here, in the worker's
// memory only (this exam never writes it to disk: it is a live credential), and carried into each later
// context.
//
// Playwright starts a new worker after a failed test, and this memory goes with the old one: a failing
// route costs the routes after it one more sign-in. Never one per route.
let session = null;
// E2 — the suite now signs in ONCE, in its own step before any spec (e2e/sign-in.engine.js), and saves
// that session for the specs that opt in. This exam opts in too, here: with the step in front of it, its
// own sign-in had become a SECOND attempt in the same run, and an app that limits sign-ins refused it.
// Read at most once per worker, and only when a protected route asks for a session. An absent, empty
// or unreadable file is no session, and a session the app no longer honours is found out below — in
// both cases the exam signs in for itself exactly as before. The exam still writes no session to disk.
let savedSessionRead = false;
function savedSession(origin) {
  if (savedSessionRead) return null;
  savedSessionRead = true;
  try {
    const state = JSON.parse(fs.readFileSync('.qa/auth/state.json', 'utf8'));
    const cookies = Array.isArray(state.cookies) ? state.cookies : [];
    const own = (Array.isArray(state.origins) ? state.origins : []).find((entry) => entry && entry.origin === origin);
    const local = own && Array.isArray(own.localStorage) ? own.localStorage.map((item) => [item.name, item.value]) : [];
    // r1-12: a vendor's browser library keeps its sign-in in IndexedDB (Firebase's does), and the sign-in step saves those
    // stores too. Such a session is kept whole, so giveSession can give it back as it was saved.
    const stores = own && Array.isArray(own.indexedDB) ? own.indexedDB.length : 0;
    if (cookies.length + local.length + stores === 0) return null;
    return stores > 0 ? { origin, cookies, local, session: [], state } : { origin, cookies, local, session: [] };
  } catch {
    return null;
  }
}
// What a sign-in left in this context: its cookies and the browser's own stores. Null when they cannot be read.
async function sessionOf(page) {
  try {
    const stores = await page.evaluate(() => {
      const entries = (store) => Object.keys(store).map((key) => [key, store.getItem(key)]);
      return { local: entries(globalThis.localStorage), session: entries(globalThis.sessionStorage) };
    });
    return { origin: new URL(page.url()).origin, cookies: await page.context().cookies(), local: stores.local, session: stores.session };
  } catch {
    return null;
  }
}
async function keepSession(page) {
  session = await sessionOf(page);
}
// Gives this context a kept session. The page is on the app's own origin, so the browser's stores can be written
// directly. False when there is nothing to give.
async function giveSession(page, kept) {
  if (kept === null) return false;
  // r1-12: a saved session with IndexedDB stores goes back whole, through the browser context, which restores IndexedDB
  // as well as the cookies and the page's stores: Playwright's setStorageState. The cookies and the page's stores alone
  // would leave an app whose vendor library signs in through IndexedDB signed out.
  if (kept.state && typeof page.context().setStorageState === 'function') {
    // MEASURED (Snap Box): an open screen of the app holds its IndexedDB open (Firebase's library keeps a connection),
    // and the stores are not replaced under it; the wait ran out the test. The page leaves for a blank one first (every
    // caller opens the screen again), and returns where it was when the stores could not be given.
    const before = page.url();
    try {
      await page.goto('about:blank');
      await replaceStores(page, kept.state);
      storesGiven = true;
      return true;
    } catch {
      await page.goto(before).catch(() => undefined);
    }
  }
  if (kept.cookies.length + kept.local.length + kept.session.length === 0) return false;
  try {
    if (kept.cookies.length > 0) await page.context().addCookies(kept.cookies);
    if (new URL(page.url()).origin === kept.origin) {
      await page.evaluate((stored) => {
        for (const [key, value] of stored.local) globalThis.localStorage.setItem(key, value);
        for (const [key, value] of stored.session) globalThis.sessionStorage.setItem(key, value);
      }, { local: kept.local, session: kept.session });
    }
    return true;
  } catch {
    return false;
  }
}
// Gives this context the admin's kept session (this worker's, or the one the suite's sign-in step saved). The page is
// on the app's own origin: it is showing the sign-in screen.
async function restoreSession(page) {
  if (session === null) {
    try { session = savedSession(new URL(page.url()).origin); } catch { session = null; }
  }
  return giveSession(page, session);
}
// A screen that asks the visitor to choose a new password: its address says so, or it shows a new
// password and its confirmation. An app that forces the seeded admin to change its password at first
// sign-in sends every gated route here. The capture does NOT complete the step — that would change the
// credential the platform minted, which the app's own specs and the delivered app still use — so the
// route fails as before, and this only lets the failure say what the app asked for.
async function asksForNewPassword(page) {
  try {
    if (/(change|reset|set|update|new)[-_]?password|password[-_]?(change|reset|update|expired)/i.test(screenOf(new URL(page.url())))) return true;
    if ((await page.locator('input[type="password"]:visible').count()) >= 2) return true;
    return (await page.locator('input[type="password"][autocomplete~="new-password" i]:visible').count()) > 0;
  } catch {
    return false;
  }
}
const NEW_PASSWORD_ASKED = 'the app accepted the sign-in and then asked for a new password before it would show ' +
  'this protected route: the seeded admin must change its password at first sign-in, and the capture never changes a credential';
const NO_CREDENTIAL = 'this protected route needs a session, and no seeded admin credential was supplied to the capture';
const NO_FORM = 'this protected route needs a session, and the capture could not complete the app sign-in form at any known entry';
// N6 — THE THIRD GATE: the screen asks for a sign-in WHERE IT STANDS.
//
// A client-rendered screen often neither sends a visitor to the sign-in screen nor shows a sign-in form.
// It stays at its address, asks its API for its data, is refused, and says so ("Your session has
// expired. Please sign in again."). MEASURED (Event Management, stage build of 2026-09-30): /events and
// /reports were captured showing that sentence and graded as the screens, and since the signed-out list
// shows no event, five /events/:eventId/... patterns had no record to open — on a correct app.
//
// The evidence is the app's own refusal, not the wording on the page: while the screen loaded, the app
// answered one of ITS OWN requests 401 or 403. A request that only asks who the visitor is (/api/auth/me,
// /api/session) is not that evidence — a public screen makes it too, and is refused too.
const SESSION_CHECK = /^(auth|session|sessions|me|whoami|account|profile|user|viewer|identity|current-user|csrf|refresh|token|oauth|login|signin|sign-in)$/i;
function watchRefusals(page, origin) {
  const refused = new Set();
  const onResponse = (response) => {
    try {
      const status = response.status();
      if (status !== 401 && status !== 403) return;
      const url = new URL(response.url());
      if (url.origin !== origin) return;
      if (url.pathname.split('/').some((segment) => SESSION_CHECK.test(segment))) return;
      refused.add(response.request().method() + ' ' + url.pathname);
    } catch {
      // a response that cannot be read says nothing
    }
  };
  page.on('response', onResponse);
  return { refused, stop: () => page.off('response', onResponse) };
}
// N7 - THE FOURTH GATE: the screen asks for a sign-in where it stands, and asks its API for nothing.
//
// MEASURED (Book your Ride, production build of 2026-11-02, and replayed on its workspace): /admin/locations/new,
// signed out, showed "Staff sign-in required" with a "Staff log in" link and made no request but the session check. No
// form and no refused request, so it was captured signed out on every pass, while the screens before and after it were
// captured signed in, and graded as missing "Address" and "Time zone" on a correct app.
//
// The evidence is the app's own link: in the screen's main content (never its header, navigation or footer, where a
// public screen offers a log-in link too), an address that names a sign-in screen and carries THIS screen as its return
// address (?next=/admin/locations/new). It is proved as the third gate is: signed in, the screen stands at its own
// address with that link gone.
async function signInPromptHere(page, target) {
  try {
    const hrefs = await page.locator('a[href]:visible').evaluateAll((links) => links
      .filter((link) => link.closest('header, nav, footer, [role="banner"], [role="navigation"], [role="contentinfo"]') === null)
      .map((link) => link.href));
    return hrefs.some((href) => {
      let url;
      try { url = new URL(href); } catch { return false; }
      if (url.origin !== target.origin || !namesSignIn(url)) return false;
      for (const [key, value] of url.searchParams) {
        if (!RETURN_ADDRESS_KEY.test(key)) continue;
        try {
          if (screenOf(new URL(value, target.origin)) === screenOf(target)) return true;
        } catch { /* not an address */ }
      }
      return false;
    });
  } catch {
    return false;
  }
}
// One refused sign-in is not repeated for every such screen: an app that counts attempts would lock.
let ownGateSignInFailed = false;
// The screen was refused its data as a visitor. It is a gated screen only if the SAME requests are
// answered once a session is brought, with the screen still standing at its own address — that is
// proved here, by opening it again signed in. Anything less (no session to bring, the app refuses the
// credential, the requests are refused to the signed-in admin as well, the app passes a signed-in
// visitor on to another address) and the screen is captured as a visitor sees it, exactly as before,
// with no failure of its own: this path never sets opened.problem. stillAsks says whether the screen, opened again,
// still shows the gate (it is given the requests refused this time); unproved is what the capture records when the
// screen is captured as a visitor anyway (N7: it still asks for a sign-in, so its content was never shown).
async function openBehindItsOwnGate(page, baseURL, route, target, opened, visit, stillAsks, unproved = null) {
  const answeredNow = async () => {
    const refusals = watchRefusals(page, target.origin);
    try {
      await visit();
    } finally {
      refusals.stop();
    }
    const here = new URL(page.url());
    if (routeArrival(route, routeKey(here), routes) === 'elsewhere' || screenOf(here) !== screenOf(target)) return false;
    if ((await signInScreen(page, route, target)) !== null) return false;
    return !(await stillAsks(refusals.refused));
  };
  try {
    // The session already held (this worker's, or the one the suite's sign-in step saved) first.
    if (await restoreSession(page)) {
      if (await answeredNow()) { opened.signedIn = true; return; }
      // Not honoured here any more: as if none were held.
      session = null;
      await forgetVisitor(page);
    }
    if (haveCredential && !ownGateSignInFailed) {
      // From a blank page, so the sign-in is looked for on the app's sign-in pages and the seeded email is
      // never typed into a form of the screen that happens to be open.
      await page.goto('about:blank');
      const attempt = await signIn(page, baseURL, { away: true, form: null });
      if (attempt.outcome === 'accepted') {
        const open = await answeredNow();
        // The app accepted the sign-in: its session serves the routes after this one either way.
        await keepSession(page);
        if (open) { opened.signedIn = true; return; }
      } else {
        ownGateSignInFailed = true;
      }
    }
  } catch {
    // whatever went wrong while proving it, the screen is captured as a visitor sees it
  }
  await forgetVisitor(page);
  opened.signedIn = false;
  await visit();
  if (unproved !== null) opened.view = unproved;
}
// Opens a required address as a signed-out visitor FIRST, exactly as before — so a public screen, an app
// with no login and the sign-in page itself cost nothing and look the way a visitor sees them, even
// once a session is held. Only when the app answers with its sign-in screen — or refuses the screen its
// own data (N6, above) — does the capture bring a session: the one it already holds, or — when it holds
// none, or the app no longer honours it — a sign-in. Then it opens the address again.
//
// opened.problem stays null, or becomes the sentence saying why the requested screen was not reached.
async function openRoute(page, baseURL, route, target, opened) {
  const visit = async () => {
    // A hash-only change stays in the same document and answers nothing: the document's own answer stands.
    opened.response = (await page.goto(target.href, { waitUntil: 'load' })) || opened.response;
    await settle(page);
  };
  const refusals = watchRefusals(page, target.origin);
  try {
    await visit();
  } finally {
    refusals.stop();
  }
  if (!authGated) return;
  let gate = await signInScreen(page, route, target);
  if (gate === null) {
    if (refusals.refused.size > 0 && !namesAccountEntry(target)) {
      const refusedAsVisitor = refusals.refused;
      await openBehindItsOwnGate(page, baseURL, route, target, opened, visit, async (refusedNow) => Array.from(refusedAsVisitor).some((request) => refusedNow.has(request)));
    } else if (!namesAccountEntry(target) && (await signInPromptHere(page, target))) {
      await openBehindItsOwnGate(page, baseURL, route, target, opened, visit, () => signInPromptHere(page, target), 'sign_in_prompt');
    }
    return;
  }
  if (!haveCredential) {
    // r1-12 (MEASURED, Snap Box, 24 Nov 2026): no seeded login, but the suite's sign-in step may hold a session of its
    // own, from a test account it made through the app's sign-up form or a hosted sign-in on the vendor stand-in. It is
    // brought, and the screen opened again: open, the screen is captured signed in; still asking for a sign-in, the
    // session is dropped and the screen captured as a visitor sees it, exactly as before.
    if (await restoreSession(page)) {
      opened.signedIn = true;
      await visit();
      const still = await signInScreen(page, route, target);
      if (still === null || (!still.away && (gate.form === null || still.form.mark !== gate.form.mark))) return;
      session = null;
      await forgetVisitor(page);
      opened.signedIn = false;
      await visit();
    }
    // A form at the screen's own address may be the app's own sign-in page. Without a credential there
    // is no telling the two apart, so that capture is left to the oracle, as it always was.
    if (gate.away) opened.problem = NO_CREDENTIAL;
    return;
  }
  // From here on the admin's session is held in this context when one was given: a form at the screen's own address is
  // then read as the signed-in screen's own form when it says so (savesRatherThanSignsIn, Club Events 2).
  const restored = await restoreSession(page);
  if (restored) {
    opened.signedIn = true;
    await visit();
    const still = await signInScreen(page, route, target);
    // Open — or showing a form of the screen's own, different from the sign-in form that stood here.
    if (still === null || (!still.away && (gate.form === null || still.form.mark !== gate.form.mark))) return;
    // The app does not honour the kept session here (it ended, or this address is the app's own sign-in
    // page): sign in afresh, as if none were held.
    gate = still;
  }
  // The form at the screen's own address has a button that SAVES: it is the screen's own form (an admin's "edit
  // user": an email, one optional password, "Save"), shown to a signed-out visitor too — so a restored session
  // changes nothing about it. It is never filled. MEASURED (stage, 2026-10-04, /admin/users/:userId, 5 of 5
  // passes): the capture typed the seeded admin's email and password into it, pressed Save, read the app's
  // "Account saved." as a refused sign-in — and had overwritten that user's credentials on every pass.
  if (!gate.away && gate.form !== null && (await savesRatherThanSignsIn(gate.form, restored))) return;
  const attempt = await signIn(page, baseURL, gate);
  // FLB-G — once, after the first accepted sign-in: learn the account's own home ('' when it cannot be learnt).
  if (attempt.outcome !== 'no_form' && attempt.outcome !== 'rejected' && signedInHome === null) {
    signedInHome = (await discoverSignedInHome(page, baseURL)) ?? '';
  }
  // The route is opened again whatever the app answered. An accepted sign-in must now show the screen; a
  // refused one must not leave the form the capture filled — with the credential in it — to be saved
  // as this route's evidence.
  await visit();
  if (attempt.outcome === 'no_form') {
    // The press that held it up, when one did, on a line of its own: the first line every reader matches is unchanged.
    if (gate.away) opened.problem = attempt.pressed ? NO_FORM + '\n' + attempt.pressed : NO_FORM;
    return;
  }
  if (attempt.outcome === 'rejected') {
    opened.problem = rejectedMessage(attempt);
    return;
  }
  opened.signedIn = true;
  const again = await signInScreen(page, route, target);
  const here = new URL(page.url());
  // The screen is open when the app shows it with no sign-in form on it — and also when the form on it is
  // the screen's OWN, a different form from the one the capture filled (a "create user" form holds a
  // password field too) — or one that says it saves, read as a signed-in user's screen: on Flutter the admin's "Add
  // member" form has the sign-in form's very mark (savesRatherThanSignsIn, Club Events 2).
  const open = routeArrival(route, routeKey(here), routes) !== 'elsewhere' &&
    (again === null || again.form.mark !== attempt.mark || (await savesRatherThanSignsIn(again.form, true)));
  if (!gate.away && !attempt.stayed) {
    // The form stood at the requested address and signing in led AWAY from it. The address is a gated
    // screen only if, signed in, it shows a screen of its own right there. If it shows the form again, or
    // only passes a signed-in visitor on to another address, it IS the app's sign-in page under a name
    // that says nothing (the root, most often), and it is captured as a signed-out visitor sees it — as
    // before. The sign-in itself was accepted, so its session is kept for the routes that need one.
    await keepSession(page);
    if (open && screenOf(here) === screenOf(target)) return;
    await forgetVisitor(page);
    opened.signedIn = false;
    await visit();
    return;
  }
  if (open) {
    await keepSession(page);
    return;
  }
  // Back at the sign-in: the form the capture filled, or an address that names a sign-in screen. A
  // DIFFERENT form on a screen that asks for a new password is not the sign-in coming back — the session
  // held, and the failure below says what the app asked for instead.
  const back = again !== null && (again.form === null || again.form.mark === attempt.mark);
  if (back || (again !== null && !(await asksForNewPassword(page)))) opened.problem = SESSION_NOT_KEPT;
}
// THE SCREEN IS FOR ANOTHER ACCOUNT. The capture signs in as the seeded admin, and a screen meant for a customer answers
// that admin correctly: "Access denied. You are signed in as Administrator, but this page needs Customer access."
// MEASURED (Book your Ride, production build of 2026-11-02): /account, /account/bookings, /account/bookings/:reference
// and /account/profile were captured as that refusal and graded as missing "My account", "My bookings" and the rest,
// and the fixer was handed causes whose only in-app "fix" was weakening a correct access check. Replayed signed in as
// a customer, the same screens met every expected text.
//
// A refusal is what the screen ANNOUNCES while signed in (a heading, an alert, a status or live region, its title) on a
// screen that is a refusal and nothing more (its main content is short), or a 403 for the document itself. It is
// proved, never read: the capture opens the screen again as a customer it signs up through the app's own sign-up form
// (once per worker, kept in memory only: never on disk, never in a message), and keeps that view only when the screen
// then stands at its own address with no refusal and no sign-in form. Otherwise the admin's view is kept and recorded
// as refused_for_role, which the grade reads as NOT MEASURED, never as the screen's content. A screen that sent the
// signed-in admin to another address (its own home, FLB-G; a new-password demand; a misroute) is judged exactly as before.
const ROLE_REFUSAL = /\b(?:access denied|permission denied|not authori[sz]ed|unauthori[sz]ed|(?:do(?:es)? not|don['’]t|cannot|can['’]t) (?:have )?(?:access|permission)|no (?:access|permission) to|not (?:allowed|permitted) to (?:view|see|access|open)|insufficient (?:permissions?|privileges|rights)|(?:needs?|requires?) (?:an? )?[a-z]+ (?:access|role|account))\b/i;
const REFUSAL_LENGTH = 600;
// RG-3 — is the screen on display, opened for a record's search, for ANOTHER role: a refusal of the signed-in account, or
// (FLB-G) the account's own home in its place? A sign-in problem or a misroute is not: those fail as they always have.
async function otherRoleScreen(page, source, baseURL, opened) {
  if (opened.problem !== null) return false;
  if (await refusedForRole(page, opened.response)) return true;
  if (!opened.signedIn || !signedInHome) return false;
  return routeKey(new URL(page.url())) === signedInHome && routeKey(new URL(source, baseURL)) !== signedInHome;
}
// RG-2 — does this screen link its OWN viewer to a required record page that refuses that viewer, or to raw /api data
// instead of a page? Read once the screen has passed every check above, in the session that showed it; at most three of
// each kind are followed. A link to a record page the viewer may open, a sign-in screen in its place (not a refusal) and a
// download that is not JSON (a CSV report) are fine; so is any link carrying the download attribute (G3: "Download my
// data (JSON)" saves a file, it is not a page). Returns the sentence to fail the screen with, or null.
// A screen whose DECLARED route is under /api is the API's own documentation page (RWKI Clinic's /api/docs, Swagger UI): its
// link to the OpenAPI document is what it is for, so ONLY the raw-data part is not asked of it; a link from it to a refused
// record page still fails it. The declared route decides, never the address the screen ended up at, so sending a screen on
// to /api dodges nothing. "Under /api" is the engine's one strict test (isApiPath, on the decoded path), the same one that
// says a link is a link to data: a screen at /admin/api-keys is an app screen (RG2-MR933-RULING D1, 17 Nov 2026).
// <link-check>
const API_PATH = new RegExp("^\\/api(?:\\/|$)", "i");
function underApi(pathname) {
  try { return API_PATH.test(decodeURIComponent(pathname)); } catch { return false; }
}
async function deadEndLink(page, baseURL, route) {
  const apiDocumentation = underApi(new URL(route, baseURL).pathname);
  const origin = new URL(baseURL).origin;
  let hrefs = [];
  try {
    // G3 — a link that carries the download attribute saves a file; its viewer goes nowhere (an export of their own data).
    hrefs = await page.evaluate(() => Array.from(globalThis.document.querySelectorAll('a[href]:not([download])')).map((a) => a.href));
  } catch {
    return null;
  }
  const patterns = routes.filter((candidate) => isRoutePattern(candidate)).map((candidate) => splitRoute(candidate)).filter(Boolean).map((s) => s.path);
  const records = [];
  const data = [];
  for (const href of new Set(hrefs)) {
    let url;
    try { url = new URL(href); } catch { continue; }
    if (url.origin !== origin) continue;
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (underApi(path)) { if (!apiDocumentation && data.length < 3) data.push(url); continue; }
    if (records.length < 3 && patterns.some((pattern) => matchesRoutePattern(pattern, path))) records.push(url);
  }
  // Bounded: the screen's own test has 90 s, and a check that ran it out would read as nobody's failure (a timed-out test
  // names no lane). Past the budget the remaining links are simply not followed.
  const until = Date.now() + 20000;
  const left = () => Math.max(0, until - Date.now());
  for (const url of data) {
    if (left() < 1000) return null;
    try {
      const response = await page.request.get(url.href, { timeout: Math.min(8000, left()) });
      if (/json/i.test(String(response.headers()['content-type'] || ''))) {
        return 'this screen links to raw data instead of a page: ' + route + ' links to ' + url.pathname +
          ', which answers JSON, so its viewer lands on data, not a screen (link_to_api_data)';
      }
    } catch {
      // a link that cannot be fetched says nothing here
    }
  }
  for (const url of records) {
    if (left() < 2000) return null;
    try {
      const response = await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: Math.min(10000, left()) });
      await page.waitForLoadState('networkidle', { timeout: Math.min(3000, left()) }).catch(() => undefined);
      if (await refusedForRole(page, response)) {
        return 'this screen links to a page its own viewer cannot open: ' + route + ' links to ' + url.pathname +
          ', which refuses the account viewing ' + route + ' (a page for another role); remove or retarget the link, and keep every guard (link_to_refused_page)';
      }
    } catch {
      // a record that cannot be opened is its own route's failure, not this screen's
    }
  }
  return null;
}
// </link-check>
async function refusedForRole(page, response) {
  try {
    if (response && response.status() === 403) return true;
    if ((await signInForm(page)) !== null) return false;
    const announced = await page.locator('h1:visible, [role="alert"]:visible, [role="status"]:visible, [aria-live]:visible')
      .evaluateAll((nodes) => nodes.map((node) => String(node.innerText || '').replace(/\s+/g, ' ').trim()).filter((text) => text !== ''));
    announced.push(await page.title().catch(() => ''));
    if (!announced.some((text) => ROLE_REFUSAL.test(text))) return false;
    const mains = page.locator('main:visible, [role="main"]:visible');
    const main = (await mains.count()) > 0 ? await mains.first().innerText({ timeout: 1000 }) : await page.locator('body').innerText({ timeout: 1000 });
    return String(main).replace(/\s+/g, ' ').trim().length <= REFUSAL_LENGTH;
  } catch {
    return false;
  }
}
// The customer the capture signed up itself: at most one per worker, kept in memory only.
let customer = null;
let customerSignUpTried = false;
const CONVENTIONAL_SIGN_UP = ['/signup', '/sign-up', '/register'];
function signUpPages() {
  // OR-02 bend: the declared sign-up page only (none when the contract has no self-service sign-up).
  if (declaredAccess !== null) return declaredAccess.signUp ? [declaredAccess.signUp.page] : [];
  const named = routes.concat(declaredAuthRoutes).filter((route) => typeof route === 'string' && route.startsWith('/') &&
    !isRoutePattern(route) && pathSegments(splitRoute(route).path).some((segment) => SIGN_UP_SEGMENT.test(segment)));
  return [...new Set(named.concat(CONVENTIONAL_SIGN_UP))];
}
// The app's sign-up form: a form with two password fields (a password and its confirmation), or one whose button says
// sign up, register or create an account.
async function signUpForm(page) {
  const shown = 'input[type="password"]:visible';
  if ((await page.locator(shown).count()) === 0) return null;
  const forms = page.locator('form', { has: page.locator(shown) });
  const scopes = [];
  const count = await forms.count();
  for (let index = 0; index < count; index++) scopes.push(forms.nth(index));
  if (scopes.length === 0) scopes.push(page.locator('body'));
  for (const scope of scopes) {
    const passwords = scope.locator(shown);
    const submit = await submitControl(scope, passwords.first()).catch(() => null);
    if ((await passwords.count()) >= 2 || (submit !== null && SIGN_UP_WORDS.test(submit.label))) return { scope, submit };
  }
  return null;
}
// What the capture types into a sign-up field, read from what the field says it is. Nothing a person would recognise as
// theirs: a made-up name, an address at example.com, a password made for this run.
function signUpValue(control, made) {
  const words = control.words;
  if (control.type === 'email' || /e-?mail/.test(words)) return made.email;
  if (control.type === 'tel' || /phone|mobile|\btel\b/.test(words)) return '+15555550123';
  if (control.type === 'date' || /birth|\bdob\b/.test(words)) return '1990-01-15';
  if (/user ?name|login|handle/.test(words)) return made.username;
  if (/given|first/.test(words)) return 'Casey';
  if (/family|last|surname/.test(words)) return 'Capture';
  if (/name/.test(words)) return 'Casey Capture';
  if (/zip|postal|postcode/.test(words)) return '10001';
  if (/city|town/.test(words)) return 'Springfield';
  if (/address|street/.test(words)) return '1 Main Street';
  if (control.type === 'number') return control.required ? '1' : null;
  return control.required ? 'Capture' : null;
}
async function fillSignUp(scope, made) {
  const all = scope.locator('input:visible, select:visible, textarea:visible');
  const controls = await all.evaluateAll((nodes) => nodes.map((node) => {
    const label = (node.id && globalThis.document.querySelector('label[for="' + globalThis.CSS.escape(node.id) + '"]')) || node.closest('label');
    return {
      tag: node.tagName.toLowerCase(),
      type: String(node.getAttribute('type') || '').toLowerCase(),
      words: [node.name, node.id, node.getAttribute('autocomplete'), node.getAttribute('placeholder'), node.getAttribute('aria-label'),
        label ? label.textContent : ''].join(' ').toLowerCase(),
      required: node.required === true || node.getAttribute('aria-required') === 'true',
      fixed: node.disabled === true || node.readOnly === true,
    };
  }));
  for (let index = 0; index < controls.length; index++) {
    const control = controls[index];
    if (control.fixed || ['hidden', 'submit', 'button', 'reset', 'file', 'image'].includes(control.type)) continue;
    const field = all.nth(index);
    if (control.type === 'password') { await field.fill(made.password, { timeout: STEP_LIMIT }); continue; }
    if (control.type === 'checkbox') {
      if (control.required || /terms|agree|accept|consent|policy|privacy/.test(control.words)) await field.check({ timeout: STEP_LIMIT }).catch(() => undefined);
      continue;
    }
    if (control.type === 'radio') {
      if (control.required) await field.check({ timeout: STEP_LIMIT }).catch(() => undefined);
      continue;
    }
    if (control.tag === 'select') {
      if (control.required) {
        const value = await field.evaluate((node) => {
          const option = Array.from(node.options).find((candidate) => candidate.value !== '' && !candidate.disabled);
          return option ? option.value : null;
        });
        if (value !== null) await field.selectOption(value, { timeout: STEP_LIMIT });
      }
      continue;
    }
    const value = signUpValue(control, made);
    if (value !== null) await field.fill(value, { timeout: STEP_LIMIT });
  }
}
// Signs up one customer through the app's own sign-up form and returns its credential and the session it was left with
// (which may be none: the proof below decides). Null when no sign-up form was found.
async function signUpCustomer(page, baseURL) {
  const token = randomBytes(8).toString('hex');
  const made = { email: 'capture.customer.' + token + '@example.com', username: 'casey' + token.slice(0, 8), password: 'Cq7!' + randomBytes(9).toString('hex') + 'zA' };
  for (const candidate of signUpPages()) {
    try {
      const response = await page.goto(new URL(candidate, baseURL).href, { waitUntil: 'load', timeout: 2 * STEP_LIMIT });
      if (!response || response.status() >= 400) continue;
      await settle(page).catch(() => undefined);
      const form = await signUpForm(page);
      if (form === null) continue;
      await fillSignUp(form.scope, made);
      // Chosen after the fields are filled: many forms keep the button disabled until then.
      const submit = await submitControl(form.scope, form.scope.locator('input[type="password"]:visible').first()).catch(() => null);
      if (submit !== null) await submit.control.click({ timeout: STEP_LIMIT });
      else await form.scope.locator('input[type="password"]:visible').last().press('Enter', { timeout: STEP_LIMIT });
      await page.waitForLoadState('load', { timeout: STEP_LIMIT }).catch(() => undefined);
      await settle(page).catch(() => undefined);
      return { email: made.email, password: made.password, session: await sessionOf(page), signInTried: false };
    } catch {
      // the next sign-up page
    }
  }
  return null;
}
// The screen is judged by what it shows, whatever signed the context in: a pattern's record is found signed in, so its
// screen can refuse the admin on the first visit with no gate of its own (Book your Ride's /account/bookings/:reference).
async function openForItsRole(page, baseURL, route, target, opened) {
  if (!authGated || opened.problem !== null) return;
  if (routeArrival(route, routeKey(new URL(page.url())), routes) === 'elsewhere') return;
  if (!(await refusedForRole(page, opened.response))) return;
  const visit = async () => {
    opened.response = (await page.goto(target.href, { waitUntil: 'load' })) || opened.response;
    await settle(page);
  };
  const shown = async () => {
    const here = new URL(page.url());
    return routeArrival(route, routeKey(here), routes) !== 'elsewhere' && screenOf(here) === screenOf(target) &&
      (await signInScreen(page, route, target)) === null && !(await refusedForRole(page, opened.response));
  };
  // On the app's own origin with no session, so a kept session's stores can be written.
  const blankOnTheApp = async () => {
    await forgetVisitor(page);
    await page.goto(new URL('/', target).href, { waitUntil: 'load' }).catch(() => undefined);
    await forgetVisitor(page);
  };
  try {
    if (customer === null && !customerSignUpTried) {
      customerSignUpTried = true;
      await forgetVisitor(page);
      customer = await signUpCustomer(page, baseURL);
    }
    if (customer !== null) {
      await blankOnTheApp();
      if (await giveSession(page, customer.session)) {
        await visit();
        if (await shown()) { opened.identity = 'customer'; return; }
      }
      // The sign-up left no session the app honours here: sign in as that customer, once per worker.
      if (!customer.signInTried) {
        customer.signInTried = true;
        await forgetVisitor(page);
        await page.goto('about:blank');
        // For this one call the shared sign-in code is given the customer's two values (and scrubs them from what it
        // says); the admin's are back before anything else runs.
        const admin = [adminEmail, adminPassword];
        [adminEmail, adminPassword] = [customer.email, customer.password];
        let attempt = null;
        try { attempt = await signIn(page, baseURL, { away: true, form: null }); } finally { [adminEmail, adminPassword] = admin; }
        if (attempt !== null && attempt.outcome === 'accepted') {
          // Kept once the page is on the app's own origin, and only when there is a session to keep: the declared sign-in
          // (OR-02) answers through the API and leaves this page blank, whose stores cannot be read, and the null kept
          // from it lost the customer for every later screen (s-029 replay, 1 Dec 2026: the app sends a customer with no
          // card from /my/card on to /my/card-unlinked, and /my/card-unlinked was then recorded refused).
          await visit();
          const kept = await sessionOf(page);
          if (kept !== null) customer.session = kept;
          if (await shown()) { opened.identity = 'customer'; return; }
        }
      }
    }
  } catch {
    // whatever went wrong while proving it, the admin's view below stands
  }
  // Back to the admin's view of it. Still a refusal: the screen refused every account the capture had.
  await blankOnTheApp();
  const asAdmin = await restoreSession(page);
  await visit();
  if (await refusedForRole(page, opened.response)) opened.view = 'refused_for_role';
  else if (asAdmin) opened.signedIn = true;
}
// A route pattern (/properties/:id) is nobody's address: visiting it literally shows the app's correct
// "not found". The capture opens a real record instead, found as a link on one of the other required
// screens, and reuses the value for a sibling pattern (/properties/:id/enquire). Values are kept per
// pattern prefix, so /orders/:id and /customers/:id never share one.
// <pattern-fill> — remembering a record's address and filling the pattern with it.
const patternValues = new Map();
function patternKey(segments, index) { return '/' + segments.slice(0, index + 1).join('/'); }
function fillPattern(route) {
  const split = splitRoute(route);
  if (!split) return null;
  const segments = pathSegments(split.path);
  const out = [];
  for (let index = 0; index < segments.length; index++) {
    if (!PARAM_SEGMENT.test(segments[index])) { out.push(encodeURIComponent(segments[index])); continue; }
    const value = patternValues.get(patternKey(segments, index));
    if (value === undefined) return null;
    out.push(encodeURIComponent(value));
  }
  return '/' + out.join('/') + split.state;
}
// </pattern-fill>
// Q2.1 — WHAT THE SEARCH READ, as counts, under the failure's sentence.
//
// One sentence stands for every way a record can be missing from the screens — the list shows none, or
// shows them as something that is not a link — and whoever reads it cannot tell which. The lines added
// here say only what was READ: how many links, how many of them under the list's address, how many
// table rows and list items were on the list's page and how many of those hold a link. They name no
// cause. A count is true of a table, of a list drawn as cards, of an empty state and of a pager alike;
// a diagnosis read off those counts is not (a card list has no table row, an empty table has one).
//
// Nothing read for this decides whether a record is found — the links are read and matched exactly as
// before — and each reading is best-effort: one that fails is left out.
//
// The list is the address up to the pattern's first parameter (/orders for /orders/:id/edit), which is
// the address the engine files this failure on.
// <list-path>
function listPathOf(segments) {
  const first = segments.findIndex((segment) => PARAM_SEGMENT.test(segment));
  return first <= 0 ? null : '/' + segments.slice(0, first).join('/');
}
// </list-path>
// The table rows that hold a data cell and the list items on the page, outside its header, navigation
// and footer, and how many of them hold a link (or stand inside one). Counted as they are in the
// document: no row is left out for what it says. Null when the page could not be read.
async function readListCounts(page) {
  try {
    return await page.evaluate(() => {
      const chrome = 'nav, header, footer, [role="navigation"], [role="banner"], [role="contentinfo"]';
      const all = (selector) => Array.from(globalThis.document.querySelectorAll(selector)).filter((el) => el.closest(chrome) === null);
      const tableRows = all('tr, [role="row"]').filter((row) => row.querySelector('td, [role="cell"], [role="gridcell"]') !== null);
      const listItems = all('li, [role="listitem"]');
      const holdsLink = (el) => el.closest('a[href]') !== null || el.querySelector('a[href]') !== null;
      return { tableRows: tableRows.length, listItems: listItems.length,
        withLink: tableRows.filter(holdsLink).length + listItems.filter(holdsLink).length };
    });
  } catch {
    return null;
  }
}
// The lines under the no-record sentence. The first line of that failure is what the engine reads it by,
// and is the only line it stores; these follow it in the suite's own output.
function noRecordRead(seen) {
  const lines = [];
  const list = seen.listPath;
  if (list !== null && seen.list !== null) {
    if (!seen.list.opened) lines.push('The list at ' + list + ' did not open for the check.');
    else {
      lines.push('Read on the list at ' + list +
        (seen.list.counts === null ? ': ' : ', outside its header, navigation and footer: ' + seen.list.counts.tableRows +
          ' table row(s), ' + seen.list.counts.listItems + ' list item(s), ' + seen.list.counts.withLink + ' of them holding a link; ') +
        seen.list.links + ' link(s) on the whole screen, ' + seen.list.under + ' under ' + list + '/.');
    }
  } else if (list !== null && !seen.listRequired) {
    lines.push(list + ' is not one of the required screens, so it was not read.');
  }
  lines.push('Links read on ' + seen.screens + ' screen(s): ' + seen.links + (list !== null ? ', ' + seen.underList + ' under ' + list + '/.' : '.'));
  if (seen.recordPages) lines.push(seen.recordPages + ' of those screens were record pages of other required screens.');
  return lines.map((line) => '\n' + line).join('');
}
// <record-pages>
// Record-page plan (owner, 29 Nov 2026) — each record page is DECLARED (declared-record-pages.ts): the screens and the
// controls of the approved preview that open it, and the address the app's own source calls for its list. Three checks,
// each with one owner: the records exist (the seed), the page shows a record opened by a real id (the record page), and a
// user can get there with the declared control (the screen holding it). Nothing declared: the search below is as before.
const recordPages = (() => { try { return JSON.parse(process.env.ENGINE_QA_RECORD_PAGES || '[]'); } catch { return []; } })();
function declaredRecordPage(route) {
  // A page reached only from a link the app sends has no list and no control: it is opened with a made-up token below.
  if (isTokenRoute(route)) return null;
  return (Array.isArray(recordPages) ? recordPages : []).find((declared) => declared && declared.route === route) || null;
}
// Step 1 — BLOCKED, NOT FAILED. A record check the sign-in, or an unopened screen above it, kept out is not measured,
// and says what blocked it instead of failing a second time on the same cause. A list that was read stands: what the
// check measured there is a finding of its own.
const NOT_MEASURED = 'not measured: ';
function blockedBy(seen, reach) {
  if (seen.list !== null && seen.list.opened) return null;
  if (reach !== null && reach.tried.length > 0) return null;
  const signIn = (reach !== null && reach.blocked) || seen.signInProblem;
  if (signIn) return 'the sign-in: ' + signIn;
  const unopened = (reach !== null && reach.unopened[0]) || seen.parentUnopened;
  if (unopened) return unopened + ', which did not open';
  return null;
}
// Step 2 — THE RECORDS EXIST. The list address the app's own source calls answered with no record, while the approved
// preview shows rows where the record is opened from: the app's starting data, the seed's work.
function recordsMissingMessage(route, declared, records) {
  return 'records missing after the seed: ' + records.api + ' answered no record of ' + route + ', while the approved preview shows ' +
    declared.approvedRows + ' row(s) on ' + (declared.openedFrom.length > 0 ? declared.openedFrom.join(', ') : 'its list') + '.';
}
// Step 3 — A USER CAN GET THERE. Every declared screen that opened was tried, and none of its controls opened the page.
function unreachableMessage(route, reach, declared, opensById) {
  const screen = reach.tried[0];
  const drawn = declared.controls.filter((control) => control.screen === screen)
    .map((control) => 'a <' + control.tag + '>' + (control.label ? ' "' + control.label + '"' : '')).slice(0, 3);
  return 'no declared control opens ' + route + ' on ' + screen + ': the approved preview opens it from there' +
    (drawn.length > 0 ? ' with ' + drawn.join(', ') : '') + ', and none of the links, the controls naming it or the ' +
    'controls clicked there opened a page of it' +
    (opensById !== null ? '; the record page itself opens at ' + opensById + ', so the control is what is missing' : '') + '.';
}
// A record's id, read from what the list address answered: the parameter's own name first (/requests/:number reads
// number), then the names an id goes by. Only a string or a number is an id.
const ID_NAMES = ['id', '_id', 'uuid', 'slug', 'number', 'code', 'reference', 'key'];
function recordsIn(body, depth) {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object' || depth > 2) return null;
  for (const key of ['data', 'items', 'rows', 'results', 'records', 'content', 'list']) {
    const inner = recordsIn(body[key], depth + 1);
    if (inner !== null) return inner;
  }
  for (const value of Object.values(body)) if (Array.isArray(value) && value.some((item) => item && typeof item === 'object')) return value;
  return null;
}
function idOfRecord(record, parameter) {
  if (!record || typeof record !== 'object') return null;
  for (const name of [parameter].concat(ID_NAMES)) {
    const value = record[name];
    if ((typeof value === 'string' && value.trim() !== '') || (typeof value === 'number' && Number.isFinite(value))) return String(value);
  }
  return null;
}
// The page shows a record: a real id from the declared list address, read in the page with the exam's own session (the
// declared screens were opened, and signed in on, first). null when it could not be read as a list of records: an
// address that refuses the session, answers no JSON or is not a list proves nothing either way.
async function recordById(page, baseURL, route, declared) {
  if (!declared.listApi) return null;
  let answer = null;
  try {
    answer = await page.evaluate(async (href) => {
      const response = await fetch(href, { credentials: 'include', headers: { accept: 'application/json' } });
      const type = response.headers.get('content-type') || '';
      return { status: response.status, body: response.ok && /json/i.test(type) ? await response.json() : null };
    }, new URL(declared.listApi, baseURL).href);
  } catch {
    return null;
  }
  const records = answer && answer.body !== null ? recordsIn(answer.body, 0) : null;
  if (records === null) return null;
  const segments = pathSegments(splitRoute(route).path);
  const at = segments.findIndex((segment) => PARAM_SEGMENT.test(segment));
  const parameter = segments[at].replace(/^:|^\[|\]$|^\{|\}$/g, '');
  for (const record of records) {
    const id = idOfRecord(record, parameter);
    if (id === null || NOT_A_RECORD.test(id)) continue;
    patternValues.set(patternKey(segments, at), id);
    return { api: declared.listApi, count: records.length, address: fillPattern(route) };
  }
  return { api: declared.listApi, count: records.length, address: null };
}
// Where the page now stands, when it is a page of the record route: its values are kept, and its address returned.
function recordHere(page, route) {
  const here = new URL(page.url());
  if (!matchesRoutePattern(route, routeKey(here))) return null;
  const segments = pathSegments(splitRoute(route).path);
  const given = pathSegments(here.pathname.replace(/\/+$/, '') || '/');
  for (let index = 0; index < segments.length; index++) {
    if (PARAM_SEGMENT.test(segments[index])) patternValues.set(patternKey(segments, index), given[index]);
  }
  return fillPattern(route);
}
// On a declared screen: a link to a record of the route, a control naming one (data-goto, data-nav, data-route), then a
// click on the control the preview drew there: its label, else a table row, a list item or a clickable card, each
// clicked near its start (a row's own buttons sit at its end). Never a control in the header, navigation or footer.
const REACH_CLICKS = 6;
// The whole reach search stops here, so the record's own check keeps its time (the test has 90 s).
const REACH_BUDGET_MS = 20000;
// Marks the controls to try, in order, and says how many: the same page marks the same controls in the same order, so a
// screen read again after a click is marked again and the next control is the next mark. On a screen the brief names (no
// control declared there), only what says it is clickable is tried (a pointer cursor, a click handler, a link or button
// role, a tab stop): a plain row costs a click and a wait, and the record check keeps its time.
async function markReachControls(page, labels, onlyClickable) {
  try {
    return await page.evaluate(({ labels, limit, onlyClickable }) => {
      const doc = globalThis.document;
      const chrome = 'nav, header, footer, [role="navigation"], [role="banner"], [role="contentinfo"]';
      for (const el of Array.from(doc.querySelectorAll('[data-engine-reach]'))) el.removeAttribute('data-engine-reach');
      const words = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && el.closest(chrome) === null; };
      const wanted = labels.map((label) => label.toLowerCase());
      const byLabel = Array.from(doc.querySelectorAll('button, a, [role="button"], [role="link"]')).filter((el) => {
        const said = words(el);
        const name = (el.getAttribute('aria-label') || '').toLowerCase();
        return wanted.some((label) => said === label || said.startsWith(label + ' ') || name === label);
      });
      const rows = Array.from(doc.querySelectorAll('tr, [role="row"]')).filter((row) => row.querySelector('td, [role="cell"], [role="gridcell"]') !== null);
      const items = Array.from(doc.querySelectorAll('li, [role="listitem"]'));
      const cards = Array.from(doc.querySelectorAll('article, div, section, [role="link"]'))
        .filter((el) => globalThis.getComputedStyle(el).cursor === 'pointer' && el.closest('button, a') === null);
      const says = (el) => el !== null && (globalThis.getComputedStyle(el).cursor === 'pointer' || el.hasAttribute('onclick') ||
        ['link', 'button'].includes(el.getAttribute('role') || '') || el.hasAttribute('tabindex'));
      const clickable = (el) => !onlyClickable || says(el) || says(el.querySelector('td, [role="cell"], [role="gridcell"]'));
      const pool = [];
      for (const group of [byLabel, rows, items, cards]) {
        for (const el of group.filter(shown).filter(clickable).slice(0, 3)) if (!pool.includes(el) && pool.length < limit) pool.push(el);
      }
      pool.forEach((el, index) => el.setAttribute('data-engine-reach', String(index)));
      return pool.length;
    }, { labels, limit: REACH_CLICKS, onlyClickable });
  } catch {
    return 0;
  }
}
async function followDeclaredControl(page, baseURL, route, address, controls, reach, onlyClickable) {
  const origin = new URL(baseURL).origin;
  let targets = [];
  try {
    targets = await page.evaluate(() => Array.from(globalThis.document.querySelectorAll('a[href], [data-goto], [data-nav], [data-route]'))
      .map((el) => (el.tagName.toLowerCase() === 'a' && el.getAttribute('href') !== null ? el.href : (el.getAttribute('data-goto') || el.getAttribute('data-nav') || el.getAttribute('data-route') || ''))));
  } catch { targets = []; }
  for (const target of targets) {
    let url;
    try { url = new URL(target, baseURL); } catch { continue; }
    if (url.origin !== origin || !matchesRoutePattern(route, routeKey(url))) continue;
    const segments = pathSegments(splitRoute(route).path);
    const given = pathSegments(url.pathname.replace(/\/+$/, '') || '/');
    for (let index = 0; index < segments.length; index++) {
      if (PARAM_SEGMENT.test(segments[index])) patternValues.set(patternKey(segments, index), given[index]);
    }
    return fillPattern(route);
  }
  const labels = [...new Set(controls.map((control) => control.label).filter((label) => typeof label === 'string' && label !== ''))];
  const screenAt = new URL(address, baseURL);
  const marked = await markReachControls(page, labels, onlyClickable);
  for (let index = 0; index < marked; index++) {
    // Back on the screen after the last click, its controls are marked again.
    if (Date.now() - reach.started > REACH_BUDGET_MS) break;
    if (index > 0 && (await markReachControls(page, labels, onlyClickable)) <= index) break;
    reach.clicks += 1;
    try {
      const control = page.locator('[data-engine-reach="' + index + '"]').first();
      const kind = await control.evaluate((el) => ({ tag: el.tagName.toLowerCase(), role: el.getAttribute('role') }));
      const row = kind.tag === 'tr' || kind.role === 'row';
      const target = row ? control.locator('td, [role="cell"], [role="gridcell"]').first() : control;
      const labelled = kind.tag === 'button' || kind.tag === 'a' || kind.role === 'button' || kind.role === 'link';
      await target.click(labelled ? { timeout: STEP_LIMIT } : { position: { x: 4, y: 4 }, timeout: STEP_LIMIT });
      await page.waitForURL((at) => matchesRoutePattern(route, routeKey(new URL(at.toString()))), { timeout: 2000 }).catch(() => undefined);
      const found = recordHere(page, route);
      if (found !== null) return found;
    } catch {
      // a control that could not be clicked opens nothing
    }
    // Whatever the click opened (another screen, a dialog), the screen is opened again before the next control.
    try {
      await page.goto(screenAt.href, { waitUntil: 'load' });
      await settle(page).catch(() => undefined);
    } catch {
      break;
    }
  }
  return null;
}
// Every declared screen the exam can open, in order: a record screen by the record already known for it. Signed in as
// for any required screen. What blocked a screen is kept for blockedBy; a screen that opened is a screen TRIED.
async function reachRecordPage(page, baseURL, route, declared, reach) {
  for (const screen of declared.openedFrom) {
    if (Date.now() - reach.started > REACH_BUDGET_MS) break;
    const address = isRoutePattern(screen) ? fillPattern(screen) : screen;
    if (address === null) continue;
    const opened = { response: null, problem: null, signedIn: false };
    try {
      await openRoute(page, baseURL, screen, new URL(address, baseURL), opened);
    } catch {
      reach.unopened.push(screen);
      continue;
    }
    if (opened.problem !== null) { if (!reach.blocked) reach.blocked = opened.problem.split('\n')[0]; continue; }
    if (routeArrival(screen, routeKey(new URL(page.url())), routes) === 'elsewhere') { reach.unopened.push(screen); continue; }
    reach.tried.push(screen);
    const found = await followDeclaredControl(page, baseURL, route, address, declared.controls.filter((control) => control.screen === screen), reach,
      declared.via !== 'preview');
    if (found !== null) { reach.screen = screen; return found; }
  }
  return null;
}
// </record-pages>
async function resolvePattern(page, baseURL, route, seen) {
  const known = fillPattern(route);
  if (known !== null) return known;
  // ALL-39 review: the record-page reads below stop past this point, so a clean "no page matching" is never a timeout.
  const searchStarted = Date.now();
  const split = splitRoute(route);
  if (!split) return null;
  const segments = pathSegments(split.path);
  let lastParameter = -1;
  segments.forEach((segment, index) => { if (PARAM_SEGMENT.test(segment)) lastParameter = index; });
  const sources = routes.filter((candidate) => !isRoutePattern(candidate));
  if (!sources.includes('/')) sources.push('/');
  const staticPaths = new Set(sources.map((candidate) => { const s = splitRoute(candidate); return s ? s.path : candidate; }));
  const origin = new URL(baseURL).origin;
  const listPath = listPathOf(segments);
  const isList = (source) => { const s = splitRoute(source); return listPath !== null && s !== null && '/' + pathSegments(s.path).join('/') === listPath; };
  seen.listPath = listPath;
  seen.listRequired = sources.some(isList);
  // RG-3 — the required screens above this pattern (/account for /account/orders/:number), never '/'.
  const fixed = segments.slice(0, Math.max(0, segments.findIndex((segment) => PARAM_SEGMENT.test(segment))));
  const isParent = (source) => {
    const s = splitRoute(source);
    if (!s) return false;
    const own = pathSegments(s.path);
    return own.length > 0 && own.length <= fixed.length && own.every((segment, index) => segment === fixed[index]);
  };
  seen.parents = sources.filter(isParent);
  // Record-page plan, step 1 — the nearest required screen above the record: when it did not open, the record check
  // could not be measured from it (blockedBy).
  const depthOf = (candidate) => pathSegments(splitRoute(candidate).path).length;
  const nearestParent = seen.parents.reduce((best, candidate) => (best === null || depthOf(candidate) > depthOf(best) ? candidate : best), null);
  // ALL-39 (29 Nov 2026) — the records of the OTHER required patterns this search meets (a link
  // to /work-orders/WO-1 on /work-orders, for /work-orders/:id), in the order met. Read below only when nothing else
  // resolved this route: a record linked only from another record's own page (a part-used line opened from its work
  // order) has no parent in its own address, so the parent search never opens that page.
  // Per other pattern, in the order met, encoded as fillPattern encodes an address (ALL-39 review: one page per
  // pattern first, so a long list read early cannot take every slot).
  const otherRecords = new Map();
  // Record-page plan, step 4 — one search for every platform: these record-page reads were Flutter's and React Native's
  // alone (ENGINE_QA_RECORD_PAGE_LINKS, retired); a web app's record linked only from another record's page is the same case.
  const otherPatterns = routes.filter((candidate) => isRoutePattern(candidate) && candidate !== route).map((candidate) => {
    const own = pathSegments(splitRoute(candidate).path);
    const first = own.findIndex((segment) => PARAM_SEGMENT.test(segment));
    return first <= 0 ? null : own.slice(0, first + 1);
  }).filter((prefix) => prefix !== null);
  const noteOtherRecord = (linked) => {
    for (const prefix of otherPatterns) {
      if (linked.length !== prefix.length || !matchesRoutePattern('/' + prefix.join('/'), '/' + linked.join('/'))) continue;
      const key = '/' + prefix.join('/');
      const met = otherRecords.get(key) || [];
      const address = '/' + linked.map((segment) => encodeURIComponent(segment)).join('/');
      if (met.length < 6 && !met.includes(address)) met.push(address);
      otherRecords.set(key, met);
      return;
    }
  };
  // The record pages this search has opened (the parent search below, then the other records): never read twice.
  const readPages = new Set();
  for (const source of sources) {
    let hrefs = [];
    const opened = { response: null, problem: null, signedIn: false };
    try {
      // Signed in when the source screen is gated. Best-effort, as before: a source that does not
      // settle is still read for whatever links it shows.
      await openRoute(page, baseURL, source, new URL(source, baseURL), opened).catch(() => undefined);
      // Step 1 — a screen the sign-in kept the check out of: the search did not read what that screen shows.
      if (opened.problem !== null && seen.signInProblem === null) seen.signInProblem = opened.problem.split('\n')[0];
      if (source === nearestParent && seen.parentUnopened === null &&
        (opened.problem !== null || routeArrival(source, routeKey(new URL(page.url())), routes) === 'elsewhere')) seen.parentUnopened = source;
      // RG-3 — a parent screen that refused the signed-in account, or sent it to its own home, is for another role.
      if (isParent(source) && (await otherRoleScreen(page, source, baseURL, opened))) seen.otherRoleParents.push(source);
      hrefs = await page.evaluate(() => Array.from(globalThis.document.querySelectorAll('a[href]')).map((a) => a.href));
    } catch {
      if (source === nearestParent && seen.parentUnopened === null) seen.parentUnopened = source;
      continue;
    }
    seen.screens += 1;
    seen.links += hrefs.length;
    let underHere = 0;
    for (const href of hrefs) {
      let url;
      try { url = new URL(href); } catch { continue; }
      if (url.origin !== origin) continue;
      const path = url.pathname.replace(/\/+$/, '') || '/';
      const linked = pathSegments(path);
      if (listPath !== null && ('/' + linked.join('/')).startsWith(listPath + '/')) { seen.underList += 1; underHere += 1; }
      if (staticPaths.has(path)) continue;
      // The whole pattern, or its prefix up to the last parameter: a link to the record resolves
      // /properties/:id/enquire as well.
      for (let length = segments.length; length > lastParameter; length--) {
        if (linked.length !== length) continue;
        if (!matchesRoutePattern('/' + segments.slice(0, length).join('/'), '/' + linked.join('/'))) continue;
        for (let index = 0; index < length; index++) {
          if (PARAM_SEGMENT.test(segments[index])) patternValues.set(patternKey(segments, index), linked[index]);
        }
        const filled = fillPattern(route);
        if (filled !== null) return filled;
      }
      // A link to the PARENT record (/lists/<id> for /lists/:listId/items/:itemId/edit) gives the parent's value, so its
      // own page can be read below. It resolves nothing by itself.
      noteOtherRecord(linked);
      {
        for (let length = lastParameter; length > 0; length--) {
          if (!PARAM_SEGMENT.test(segments[length - 1]) || linked.length !== length) continue;
          if (!matchesRoutePattern('/' + segments.slice(0, length).join('/'), '/' + linked.join('/'))) continue;
          for (let index = 0; index < length; index++) {
            if (PARAM_SEGMENT.test(segments[index])) patternValues.set(patternKey(segments, index), linked[index]);
          }
        }
      }
    }
    // No link on the list itself led to a record: its page is counted while it is still on display.
    if (seen.list === null && isList(source)) {
      try {
        const shown = opened.problem === null && routeArrival(source, routeKey(new URL(page.url())), routes) !== 'elsewhere';
        seen.list = shown
          ? { opened: true, links: hrefs.length, under: underHere, counts: await readListCounts(page) }
          : { opened: false, links: 0, under: 0, counts: null };
      } catch {
        // nothing is said about a list that could not be read
      }
    }
  }
  // A record reached only from its parent record's own page — an item opened from its
  // list's page — is looked for there, the deepest known parent first, matched exactly as a link on a required screen is.
  {
    for (let cut = lastParameter - 1; cut >= 0; cut--) {
      if (!PARAM_SEGMENT.test(segments[cut])) continue;
      const parent = fillPattern('/' + segments.slice(0, cut + 1).join('/'));
      if (parent === null) continue;
      readPages.add(parent);
      let hrefs = [];
      const opened = { response: null, problem: null, signedIn: false };
      try {
        await openRoute(page, baseURL, parent, new URL(parent, baseURL), opened).catch(() => undefined);
        hrefs = await page.evaluate(() => Array.from(globalThis.document.querySelectorAll('a[href]')).map((a) => a.href));
      } catch { continue; }
      seen.screens += 1;
      seen.links += hrefs.length;
      for (const href of hrefs) {
        let url;
        try { url = new URL(href); } catch { continue; }
        if (url.origin !== origin) continue;
        // ALL-39 review: a required STATIC screen in a record page's navigation is never the record (as on a required screen).
        if (staticPaths.has(url.pathname.replace(/\/+$/, '') || '/')) continue;
        const linked = pathSegments(url.pathname.replace(/\/+$/, '') || '/');
        for (let length = segments.length; length > lastParameter; length--) {
          if (linked.length !== length) continue;
          if (!matchesRoutePattern('/' + segments.slice(0, length).join('/'), '/' + linked.join('/'))) continue;
          for (let index = 0; index < length; index++) {
            if (PARAM_SEGMENT.test(segments[index])) patternValues.set(patternKey(segments, index), linked[index]);
          }
          const filled = fillPattern(route);
          if (filled !== null) return filled;
        }
      }
    }
  }
  // ALL-39 — still nothing: the records of the other required patterns are read too, as a parent record's page is (at
  // most 10 pages, none read twice: the records of a pattern whose routes nest this one first, then one per other pattern
  // before any second; none once the search has run 45 s; a required static screen in their navigation is never the
  // record). MEASURED (stage, 29 Nov,
  // Building Work Orders Flutter and React Native): /parts-used/:id is linked only from /work-orders/:id, as in the
  // approved mockup; the search read 13 required screens and 95 links and never that page, so a correct app failed QA.
  {
    // ALL-39c (stage, 29 Nov 2026, Building Work Orders Flutter re-check): the one work order the round-robin opened,
    // WO-0004, had no part lines; WO-0001 did. A pattern whose OWN routes nest this route's list (/work-orders/:id/
    // parts-used/new for /parts-used/:id) holds the records that link it: every record of it met is read first, then
    // each other pattern's records round by round. Each pattern's record earlier tests opened leads its own list.
    const pages = [];
    const add = (address) => { if (address !== null && address !== undefined && !readPages.has(address) && !pages.includes(address)) pages.push(address); };
    const keyOf = (prefix) => '/' + prefix.join('/');
    const prefixes = [];
    for (const prefix of otherPatterns) if (!prefixes.some((known) => keyOf(known) === keyOf(prefix))) prefixes.push(prefix);
    const nestsThisList = (prefix) => routes.some((candidate) => {
      if (!isRoutePattern(candidate) || candidate === route) return false;
      const own = pathSegments(splitRoute(candidate).path);
      if (own.length <= prefix.length) return false;
      for (let k = 0; k < prefix.length; k++) {
        if (PARAM_SEGMENT.test(prefix[k]) ? !PARAM_SEGMENT.test(own[k]) : own[k] !== prefix[k]) return false;
      }
      return own.slice(prefix.length).includes(segments[0]);
    });
    const related = prefixes.filter(nestsThisList);
    const rest = prefixes.filter((prefix) => !nestsThisList(prefix));
    for (const prefix of related) {
      add(fillPattern(keyOf(prefix)));
      for (const address of otherRecords.get(keyOf(prefix)) || []) add(address);
    }
    for (const prefix of rest) add(fillPattern(keyOf(prefix)));
    const buckets = rest.map((prefix) => otherRecords.get(keyOf(prefix)) || []);
    for (let round = 0; buckets.some((met) => met.length > round); round++) for (const met of buckets) add(met[round]);
    for (const address of pages.slice(0, 10)) {
      if (Date.now() - searchStarted > 45000) break;
      readPages.add(address);
      let hrefs = [];
      const opened = { response: null, problem: null, signedIn: false };
      try {
        await openRoute(page, baseURL, address, new URL(address, baseURL), opened).catch(() => undefined);
        hrefs = await page.evaluate(() => Array.from(globalThis.document.querySelectorAll('a[href]')).map((a) => a.href));
      } catch { continue; }
      seen.screens += 1;
      seen.links += hrefs.length;
      seen.recordPages = (seen.recordPages || 0) + 1;
      for (const href of hrefs) {
        let url;
        try { url = new URL(href); } catch { continue; }
        if (url.origin !== origin) continue;
        if (staticPaths.has(url.pathname.replace(/\/+$/, '') || '/')) continue;
        const linked = pathSegments(url.pathname.replace(/\/+$/, '') || '/');
        if (listPath !== null && ('/' + linked.join('/')).startsWith(listPath + '/')) seen.underList += 1;
        for (let length = segments.length; length > lastParameter; length--) {
          if (linked.length !== length) continue;
          if (!matchesRoutePattern('/' + segments.slice(0, length).join('/'), '/' + linked.join('/'))) continue;
          for (let index = 0; index < length; index++) {
            if (PARAM_SEGMENT.test(segments[index])) patternValues.set(patternKey(segments, index), linked[index]);
          }
          const filled = fillPattern(route);
          if (filled !== null) return filled;
        }
      }
    }
  }
  return null;
}
// RCA #6 (stage, 1 to 3 Dec 2026): a page under a record (/members/:id/edit, /lists/:listId/share, /policies/:id/renewal)
// is opened from its record: the record (/members/:id) is found first, the way its own page is found (its declaration,
// its list address, a link on a required screen), and its value fills the page under it. The value used to come only from
// a record page captured EARLIER in the same run, so a sub-route captured first, alone (a fix-loop re-check of one test)
// or in another worker found none and failed "no page matching" while its record opened fine (Gym: only /members/:id/edit).
async function viaParentRecord(page, baseURL, route) {
  const split = splitRoute(route);
  if (!split) return null;
  const segments = pathSegments(split.path);
  let last = -1;
  segments.forEach((segment, index) => { if (PARAM_SEGMENT.test(segment)) last = index; });
  if (last < 0 || last === segments.length - 1) return null; // not a page under a record
  const parent = '/' + segments.slice(0, last + 1).join('/');
  if (fillPattern(parent) === null) {
    const declared = declaredRecordPage(parent);
    if (declared !== null) {
      const reach = { tried: [], unopened: [], blocked: null, screen: null, clicks: 0, address: null, started: Date.now() };
      await reachRecordPage(page, baseURL, parent, declared, reach).catch(() => null);
      if (fillPattern(parent) === null) await recordById(page, baseURL, parent, declared).catch(() => null);
    }
    if (fillPattern(parent) === null) {
      const seen = { listPath: null, listRequired: false, list: null, screens: 0, links: 0, underList: 0, parents: [], otherRoleParents: [],
        signInProblem: null, parentUnopened: null };
      await resolvePattern(page, baseURL, parent, seen).catch(() => null);
    }
  }
  return fillPattern(route);
}
// <settle>
async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined);
  await expect.poll(() => page.locator('[aria-busy="true"]:visible').count(), { timeout: 10000 }).toBe(0);
}
// </settle>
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
async function mockupMatchCapture(page, route, directory) {
  const screen = mockupScreenFor(route);
  if (screen === null) return;
  const html = fs.readFileSync(mockupMatch.document);
  const out = path.join(directory, 'mockup-match');
  fs.mkdirSync(out, { recursive: true });
  const slug = createHash('sha256').update(screen).digest('hex').slice(0, 24);
  const here = new URL(page.url());
  const address = here.pathname + here.search;
  const original = page.viewportSize();
  const record = { version: 1, route: route, screen: screen, address: address, look: 'approved', widths: [] };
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
for (const route of routes) {
  test('capture required route ' + route, async ({ page, baseURL }) => {
    test.setTimeout(mockupScreenFor(route) !== null ? 240000 : 90000);
    if (mockupScreenFor(route) !== null) await mockupFixClock(page);
    let target = new URL(route, baseURL);
    let targetKey = routeKey(target);
    const directory = process.env.ENGINE_QA_CAPTURE_DIRECTORY;
    if (!directory) throw new Error('Engine capture directory was not supplied');
    const slug = 'engine-route-' + createHash('sha256').update(route).digest('hex');
    const file = (extension) => path.join(directory, slug + '.' + extension);
    fs.mkdirSync(directory, { recursive: true });
    for (const extension of ['html', 'png', 'styles.json', 'route.json']) {
      fs.rmSync(file(extension), { force: true });
    }
    // A page reached only from a link the app sends (isTokenRoute) that no required screen links to is opened with a
    // made-up token (tokenAddress). Null for every other route — and for a token route a link WAS found for, which is
    // opened exactly as any record is.
    let tokenTarget = null;
    // Record-page plan — what the declared checks found: the declared screens tried and what the click search did there
    // (reach), and the record read by id from the declared list address (records). Null where nothing is declared.
    const declared = isRoutePattern(route) ? declaredRecordPage(route) : null;
    let reach = null;
    let records = null;
    if (isRoutePattern(route)) {
      const seen = { listPath: null, listRequired: false, list: null, screens: 0, links: 0, underList: 0, parents: [], otherRoleParents: [],
        signInProblem: null, parentUnopened: null };
      let address = fillPattern(route);
      if (declared !== null) {
        reach = { tried: [], unopened: [], blocked: null, screen: null, clicks: 0, address: null, started: Date.now() };
        reach.address = await reachRecordPage(page, baseURL, route, declared, reach);
        // By id after the declared screens: they opened the app and signed in, so the list address is read as the user.
        if (declared.listApi && reach.tried.length === 0) {
          const home = { response: null, problem: null, signedIn: false };
          await openRoute(page, baseURL, '/', new URL('/', baseURL), home).catch(() => undefined);
        }
        records = await recordById(page, baseURL, route, declared);
        if (address === null) address = (records !== null ? records.address : null) || reach.address;
      }
      if (address === null) address = await resolvePattern(page, baseURL, route, seen);
      if (address === null) address = await viaParentRecord(page, baseURL, route);
      if (address === null && isTokenRoute(route)) tokenTarget = tokenAddress(route);
      if (address === null && tokenTarget === null) {
        // RG-3 — the nearest required screen above the record was for another role: the record is that role's, the exam
        // cannot measure it, and it says so (advisory downstream) instead of asking for a link to it.
        const depth = (candidate) => pathSegments(splitRoute(candidate).path).length;
        const nearest = seen.parents.reduce((best, candidate) => (best === null || depth(candidate) > depth(best) ? candidate : best), null);
        if (nearest !== null && seen.otherRoleParents.includes(nearest)) {
          throw new Error('capture found no record of ' + route + ' to open: the record screen belongs to another role (' + nearest +
            " is not for the signed-in account), so the exam does not measure it; the app's own tests may (record_other_role_not_measured)");
        }
        // Step 2 — no record to open because none exists, while the approved preview shows rows: the seed's work.
        if (declared !== null && records !== null && records.count === 0 && declared.approvedRows > 0) {
          throw new Error(recordsMissingMessage(route, declared, records));
        }
        // Step 1 — kept out by the sign-in or by a screen that did not open: not measured, and not a second failure.
        const blocker = blockedBy(seen, reach);
        if (blocker !== null) throw new Error(NOT_MEASURED + route + ' is blocked by ' + blocker);
        // Step 3 — every screen the approved preview declares a control on that opened was tried, and no control there opened
        // a page of it. A screen read from the brief (no control declared) only adds the click search: its failure stays
        // "no page matching", with what was read under it (and the seed's routing that reads it).
        if (reach !== null && reach.tried.length > 0 && declared.via === 'preview') throw new Error(unreachableMessage(route, reach, declared, null));
        throw new Error('no page matching ' + route + ' could be opened: none of the other required screens ' +
          'links to one (the app shows no record to open, or does not link to it)' + noRecordRead(seen));
      }
      target = new URL(address !== null ? address : tokenTarget, baseURL);
      targetKey = routeKey(target);
    }
    const opened = { response: null, problem: null, signedIn: false, view: null, identity: null };
    // What a made-up token's address showed (readTokenPage), and whether it is no page of the app's own
    // (tokenPageProblem); null otherwise.
    let tokenSeen = null;
    let tokenProblem = null;
    // What the app answers at an address it has no page for, as deep as this route (readNoPage).
    let noPage = null;
    try {
      if (tokenTarget !== null) {
        noPage = await readNoPage(page, baseURL, pathSegments(splitRoute(route).path).length);
        await openTokenAddress(page, target, opened);
      } else {
        await openRoute(page, baseURL, route, target, opened);
        await openForItsRole(page, baseURL, route, target, opened);
      }
    } finally {
      // Evidence is best-effort per artifact: a read that loses a race with an in-flight redirect must
      // not replace the test's real failure with its own. One retry after the page settles, then skip.
      const attempt = async (read) => {
        try { return await read(); } catch {
          await page.waitForLoadState('load', { timeout: 5000 }).catch(() => undefined);
        }
        try { return await read(); } catch { return null; }
      };
      // A made-up token's page is no capture of the route, whatever it shows: nothing of it is written. No identity
      // record — the oracle grades the suite's own capture of the route, or leaves it unresolved, exactly as when no
      // page of a pattern could be opened — and no DOM or screenshot for the screen reviews to read either.
      const keep = tokenTarget === null;
      if (!keep) {
        tokenSeen = await attempt(() => readTokenPage(page));
        // A sign-in screen counts against the page only where the visitor stayed: one sent on to it is judged below.
        if (tokenSeen !== null && routeArrival(route, routeKey(new URL(page.url())), routes) !== 'elsewhere') {
          tokenSeen.signIn = await signInScreenHere(page, tokenSeen.said);
        }
        if (tokenSeen !== null) tokenProblem = tokenPageProblem(tokenSeen, opened.response ? opened.response.status() : null);
      }
      const html = keep ? await attempt(() => page.content()) : null;
      if (html !== null) fs.writeFileSync(file('html'), html);
      const shot = keep ? await attempt(() => page.screenshot({ fullPage: true, animations: 'disabled' })) : null;
      if (shot !== null) fs.writeFileSync(file('png'), shot);
      const styles = keep ? await attempt(() => page.evaluate(() => ({
        viewport: { width: globalThis.innerWidth, height: globalThis.innerHeight },
        elements: Array.from(globalThis.document.querySelectorAll('*')).filter((element) => {
          const rect = element.getBoundingClientRect();
          const style = globalThis.getComputedStyle(element);
          return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
        }).map((element) => {
          const rect = element.getBoundingClientRect();
          const style = globalThis.getComputedStyle(element);
          return { tag: element.tagName.toLowerCase(), x: rect.x, y: rect.y, w: rect.width, h: rect.height,
            color: style.color, backgroundColor: style.backgroundColor, fontFamily: style.fontFamily,
            fontSize: style.fontSize, fontWeight: style.fontWeight, borderRadius: style.borderRadius,
            borderColor: style.borderTopColor, borderWidth: style.borderTopWidth,
            outlineColor: style.outlineColor, boxShadow: style.boxShadow,
            fill: style.fill, stroke: style.stroke };
        }),
      }))) : null;
      if (styles !== null) fs.writeFileSync(file('styles.json'), JSON.stringify(styles));
      // <mockup-match-call> Evidence only: its own try/catch, and it never changes this exam's outcome.
      if (keep && opened.problem === null && routeArrival(route, routeKey(new URL(page.url())), routes) !== 'elsewhere') {
        try { await mockupMatchCapture(page, route, directory); } catch { /* evidence only */ }
      }
      // The identity record lands only when the artifacts it describes exist, so an incomplete capture
      // stays incomplete to the collector rather than claiming evidence it does not have. And never for
      // a sign-in screen standing at an address the collector would accept as this route: that form
      // would be graded as the screen, and the screen's owner blamed for it.
      const observed = new URL(page.url());
      const arrival = routeArrival(route, routeKey(observed), routes);
      if (html !== null && shot !== null && styles !== null && (opened.problem === null || arrival === 'elsewhere')) {
        fs.writeFileSync(file('route.json'), JSON.stringify({ version: 1, requestedRoute: route,
          observedRoute: routeKey(observed), arrival,
          sameOrigin: observed.origin === target.origin, status: opened.response?.status() ?? null,
          ...(opened.view !== null ? { view: opened.view } : {}), ...(opened.identity !== null ? { identity: opened.identity } : {}) }));
      }
    }
    // Keep navigation/readiness errors intact; these assertions run only after navigation succeeded.
    expect(opened.response, 'required route did not respond').toBeTruthy();
    const observed = new URL(page.url());
    expect(observed.origin, 'capture redirected outside the application').toBe(target.origin);
    const observedKey = routeKey(observed);
    // The assertion is UNCHANGED. Only the message changes, and only when the app answered with its own
    // sign-in screen — so an operator is told which side owns the repair, and which repair it is.
    let message = opened.problem !== null ? opened.problem : 'capture redirected to a different route or state';
    // The requested screen is on display when the address is unchanged, when the app only added a
    // default query/hash of its own, when a section opened its own child page, or when the entry route
    // opened another required screen. Anything else is a misroute and fails exactly as it always has.
    // A made-up token's visitor sent on to another address is judged below instead: never a misroute of the capture's,
    // and never a session or sign-in failure.
    if (routeArrival(route, observedKey, routes) === 'elsewhere' && tokenTarget === null) {
      if (opened.problem === null && opened.signedIn && (await asksForNewPassword(page))) message = NEW_PASSWORD_ASKED;
      else if (opened.problem === null && opened.signedIn) {
        // FLB-G2 — the home is learnt HERE, at the point of need, whatever established the session: the suite's own
        // sign-in step (E2) hands the exam a saved session, so the exam's own sign-in — and the learning after it —
        // never ran on the paid validation build, and every guarded screen read as a plain misroute. Once per worker.
        if (signedInHome === null) signedInHome = (await discoverSignedInHome(page, baseURL)) ?? '';
        // FLB-G — signed in and sent to the account's own home: guarded for another role, said as such (advisory downstream).
        if (signedInHome && observedKey === signedInHome) message = roleHomeMessage(signedInHome);
      }
      expect(observedKey, message).toBe(targetKey);
    }
    // A sign-in screen standing at the route's own address is not the requested screen either.
    if (opened.problem !== null) throw new Error(opened.problem);
    // Nor, for a made-up token, what the app answers at an address it has no page for (sameAsNoPage) — its home page,
    // its sign-in form, an empty shell, its catch-all's redirect: the route is not mounted.
    const stayed = routeArrival(route, observedKey, routes) !== 'elsewhere';
    const asNoPage = tokenTarget !== null ? sameAsNoPage(stayed, observedKey, tokenSeen, noPage, targetKey) : null;
    if (asNoPage !== null) throw new Error(tokenPageMessage(route, targetKey, asNoPage, observedKey));
    // Nor a page that stayed and could not be read at all: nothing showed it is the app's own.
    const unread = tokenTarget !== null ? tokenPageUnread(stayed, tokenSeen) : null;
    if (unread !== null) throw new Error(tokenPageMessage(route, targetKey, unread, observedKey));
    // Nor the app's not-found screen, an error screen, a server error, a refusal, its sign-in screen in the page's
    // place or a blank page — at its address or wherever the app sent the visitor on to.
    if (tokenProblem !== null) throw new Error(tokenPageMessage(route, targetKey, tokenProblem, observedKey));
    // Sent on to another address, the app must say it handled the token (tokenHandled); a bare redirect to the sign-in
    // screen, the home page or another screen is what a catch-all does for a page that was never mounted.
    if (tokenTarget !== null && !stayed && !tokenHandled(observedKey, tokenSeen, targetKey)) {
      throw new Error(tokenUnhandledMessage(route, observedKey));
    }
    // RG-2 — a screen that passed every check must not send its OWN viewer to a dead end: a required record page that
    // refuses that viewer, or raw /api data. Never asked of a screen recorded as refused for its role.
    if (tokenTarget === null && opened.view !== 'refused_for_role') {
      const deadEnd = await deadEndLink(page, baseURL, route);
      if (deadEnd !== null) throw new Error(deadEnd);
    }
    // Record-page plan, step 3 — the page shows its record, opened by a real id; a user must also get there with the
    // control the approved preview declares. Every declared screen that opened was tried, and none opened it: the
    // screen's work, never the record page's.
    if (reach !== null && declared.via === 'preview' && reach.address === null && reach.tried.length > 0 && records !== null && records.address !== null) {
      throw new Error(unreachableMessage(route, reach, declared, records.address));
    }
  });
}
