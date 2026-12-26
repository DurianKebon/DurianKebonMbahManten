// Explicit-state formal property checker (Engine v2 from 100x Engineer Skill)
// Verifies the real POS & QRIS Order State Machine in `assets/js/pos-qris-core.js`.

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Core = require('../assets/js/pos-qris-core.js');

const num = (value, fallback) => (value === undefined ? fallback : Number(value));
const MAX_STATES = num(process.env.MAX_STATES, 200000);
const MAX_DEPTH = num(process.env.MAX_DEPTH, Infinity);

const settled = (s) => (s.status === 'paid' && s.synced === true) || (s.status === 'voided' && s.synced === true);

const model = {
  name: 'Durian Mbah Manten QRIS & Cash POS Order State Machine (totalIdr = 350000)',
  assumptions: [
    'order totalIdr is fixed at 350000 Rupiah integer',
    'QRIS confirmation requires exact integer match to lockedQrisIdr; cash settlement requires integer >= totalIdr',
    'zero, negative, fractional, underpaid and overpaid QRIS amounts must be refused with thrown Error',
    'every settled paid or voided transaction eventually syncs to cloud ledger under strong fairness',
  ],
  refuses: 'throw',
  init: () => Core.createOrderState(350000),
  terminal: settled,
  actions: [
    {
      name: 'lockQrisOrder',
      pre: (s) => s.status === 'open' && Number.isInteger(s.totalIdr) && s.totalIdr >= 1,
      apply: Core.lockQrisOrder,
      post: [
        (before, after) => after.status === 'qris_pending' || 'locking QRIS must move status to qris_pending',
        (before, after) => after.lockedQrisIdr === before.totalIdr || 'lockedQrisIdr must equal totalIdr',
        (before, after) => after.method === 'QRIS' || 'method must become QRIS',
      ],
    },
    {
      name: 'reopenQrisOrder',
      pre: (s) => s.status === 'qris_pending',
      apply: Core.reopenQrisOrder,
      post: [
        (before, after) => after.status === 'open' || 'reopening must return status to open',
        (before, after) => after.lockedQrisIdr === 0 || 'reopening must clear lockedQrisIdr to 0',
        (before, after) => after.method === 'NONE' || 'reopening must reset method to NONE',
      ],
    },
    {
      name: 'confirmQrisPaid',
      params: () => [-1000, 0, 350000.5, 200000, 350000, 500000],
      pre: (s, received) => s.status === 'qris_pending' && Number.isInteger(received) && received === s.lockedQrisIdr,
      apply: Core.confirmQrisPaid,
      post: [
        (before, after) => after.status === 'paid' || 'confirmQrisPaid must move status to paid',
        (before, after, received) => after.paidIdr === received || 'paidIdr must equal exact received amount',
        (before, after) => after.method === 'QRIS' || 'method must stay QRIS',
      ],
    },
    {
      name: 'settleCashOrder',
      params: () => [-5000, 0, 350000.25, 300000, 350000, 400000, 500000],
      leavesOut: 'cash tendered has no upper bound in model, so values above max are all accepted; zero, negative, fraction and underpayment are refused',
      pre: (s, cash) => s.status === 'open' && Number.isInteger(cash) && cash >= s.totalIdr,
      apply: Core.settleCashOrder,
      post: [
        (before, after) => after.status === 'paid' || 'settleCashOrder must move status to paid',
        (before, after) => after.paidIdr === before.totalIdr || 'paidIdr recorded in ledger is exact totalIdr (net of change)',
        (before, after) => after.method === 'TUNAI' || 'method must become TUNAI',
        (before, after) => after.lockedQrisIdr === 0 || 'cash order must have lockedQrisIdr = 0',
      ],
    },
    {
      name: 'voidOrder',
      pre: (s) => s.status !== 'voided',
      apply: Core.voidOrder,
      post: [
        (before, after) => after.status === 'voided' || 'voidOrder must move status to voided',
        (before, after) => after.paidIdr === 0 || 'voided order must zero out paidIdr in revenue',
        (before, after) => after.synced === false || 'voided order must mark synced false so cloud receives void update',
      ],
    },
    {
      name: 'markOrderSynced',
      pre: (s) => (s.status === 'paid' || s.status === 'voided') && s.synced === false,
      apply: Core.markOrderSynced,
      post: [
        (before, after) => after.synced === true || 'markOrderSynced must set synced to true',
        (before, after) => after.status === before.status || 'syncing must not alter order status',
        (before, after) => after.paidIdr === before.paidIdr || 'syncing must not alter paidIdr',
      ],
    },
  ],
  invariants: [
    {
      name: 'paid-exact-or-zero',
      holds: (s) =>
        (s.status === 'paid' ? s.paidIdr === s.totalIdr : s.paidIdr === 0) ||
        'paidIdr must equal totalIdr when paid, and 0 in every non-paid state',
    },
    {
      name: 'whole-rupiah-only',
      holds: (s) =>
        (Number.isInteger(s.totalIdr) && Number.isInteger(s.paidIdr) && Number.isInteger(s.lockedQrisIdr)) ||
        'all money fields must remain whole Rupiah integers',
    },
    {
      name: 'only-settled-orders-sync',
      holds: (s) =>
        (!s.synced || s.status === 'paid' || s.status === 'voided') ||
        'an open or pending order was marked synced to cloud ledger prematurely',
    },
  ],
  liveness: [
    {
      name: 'every-paid-order-can-reach-synced-settlement',
      from: (s) => s.status === 'paid' && !s.synced,
      to: settled,
    },
  ],
};

// ---- ENGINE. Copied verbatim from 100x-engineer-skill/skills/100x/assets/property-checker.mjs ----
const ENGINE_VERSION = 2;
const settingProblems = [];
const setting = (name, fallback, least, whole = true) => {
  const text = process.env[name];
  if (text === undefined) return fallback;
  const value = Number(text);
  if (text.trim() !== '' && (whole ? Number.isInteger(value) : Number.isFinite(value)) && value >= least) return value;
  settingProblems.push(`${name} is ${whole ? 'a whole number' : 'a number'} from ${least}, and it is ${JSON.stringify(text)}`);
  return fallback;
};
for (const [name, value, least] of [['MAX_STATES', MAX_STATES, 1], ['MAX_DEPTH', MAX_DEPTH, 0]]) {
  if (process.env[name] !== undefined && value !== Infinity && !(Number.isInteger(value) && value >= least)) settingProblems.push(`${name} is a whole number from ${least}, and it is ${JSON.stringify(process.env[name])}`);
}
const MAX_PINS = setting('MAX_PINS', 2000, 1);
const MAX_OFF_MODEL = setting('MAX_OFF_MODEL', 2000, 1);
const PROGRESS_SECONDS = setting('PROGRESS_SECONDS', 15, 0, false);
if (settingProblems.length) {
  console.error(`The settings cannot be read.\n${settingProblems.map((problem) => `  ${problem}`).join('\n')}`);
  process.exit(2);
}
const startedAt = Date.now();
let lastSaid = startedAt;
function progress(what) {
  if (!PROGRESS_SECONDS) return;
  const now = Date.now();
  if (now - lastSaid < PROGRESS_SECONDS * 1000) return;
  lastSaid = now;
  process.stderr.write(`still going after ${Math.round((now - startedAt) / 1000)} s: ${what()}\n`);
}
const cannotRead = (what) => { console.error(`The model cannot be read.\n  ${what}`); process.exit(2); };
const why = (error) => (error instanceof Error ? error.message : String(error));
const canon = (value) => {
  try {
    return JSON.stringify(value, (key, item) => (item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map((name) => [name, item[name]]))
      : item));
  } catch (error) {
    return cannotRead(`a state or a value is not plain JSON data, and states are compared as text: ${why(error)}`);
  }
};
const say = (value) => { const text = JSON.stringify(value) ?? String(value); return text.length > 150 ? `${text.slice(0, 147)}...` : text; };
const labelOf = (action, param) => (param === undefined ? action.name : `${action.name}(${JSON.stringify(param)})`);
const english = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const verdict = (value) => (value === true || value === undefined ? null : typeof value === 'string' ? value : 'it is false');
const thrown = (error) => `it threw: ${why(error)}`;
const firstBad = (post, ...args) => {
  for (const clause of [post ?? []].flat()) {
    let bad;
    try { bad = verdict(clause(...args)); } catch (error) { bad = thrown(error); }
    if (bad) return bad;
  }
  return null;
};
const invariantBad = (invariant, state) => { try { return verdict(invariant.holds(state)); } catch (error) { return thrown(error); } };
const reasoned = (value) => typeof value === 'string' && value.trim().length >= 12;

const REFUSALS = ['either', 'throw', 'unchanged'];
const refusalOf = (action) => { const style = action.refuses ?? model.refuses ?? 'either'; return style === true ? 'either' : style; };
const problems = [];
if (model.refuses !== undefined && !REFUSALS.includes(model.refuses)) problems.push(`refuses on the model is 'throw', 'unchanged' or 'either', and it is ${say(model.refuses)}`);
if (model.pinned !== undefined && !reasoned(model.pinned)) problems.push('pinned on the model takes a sentence that says why the changed fields are not asked about. Leave it out to keep the check on');
for (const action of model.actions) {
  const at = `the step ${action.name}: `;
  if (![undefined, true, false, ...REFUSALS].includes(action.refuses)) problems.push(`${at}refuses is 'throw', 'unchanged', 'either' or false, and it is ${say(action.refuses)}`);
  if (action.leavesOut !== undefined && !reasoned(action.leavesOut)) problems.push(`${at}leavesOut takes a sentence that says why the values are left out. Leave it out to keep the check on`);
  if (action.pinned !== undefined && !reasoned(action.pinned)) problems.push(`${at}pinned takes a sentence that says why the changed fields are not asked about. Leave it out to keep the check on`);
  if (action.free !== undefined && (!action.free || typeof action.free !== 'object' || Array.isArray(action.free) || !Object.values(action.free).every(reasoned))) problems.push(`${at}free is { field: 'why' }, a sentence for each field`);
}
if (problems.length) {
  console.error(`The model cannot be read.\n${problems.map((problem) => `  ${problem}`).join('\n')}`);
  process.exit(2);
}

const keys = [];
const states = [];
const depths = [];
const out = [];
const parent = [];
const off = [];
const seen = new Map();
let truncated = false;
const stoppedBy = new Set();
let offCount = 0;
let transitions = 0;

const results = new Map();
const register = (name) => { if (!results.has(name)) results.set(name, { ok: true, more: 0, count: 0 }); return results.get(name); };
function fail(name, message, at, extra) {
  const entry = register(name);
  if (!entry.ok) { entry.more += 1; return; }
  entry.ok = false;
  entry.message = message;
  entry.labels = at === null ? [] : [...pathTo(at), ...(extra ? [extra] : [])];
  entry.at = at;
}
const pathTo = (index) => { const labels = []; for (let at = index; parent[at]; at = parent[at][0]) labels.unshift(parent[at][1]); return labels; };

function discover(state, from, label) {
  const key = canon(state);
  const known = seen.get(key);
  if (known !== undefined) return known;
  const outside = (typeof label === 'string' && label.startsWith('!')) || (from !== null && off[from]);
  if (outside && offCount >= MAX_OFF_MODEL) { truncated = true; stoppedBy.add('off-model'); return -1; }
  if (states.length >= MAX_STATES) { truncated = true; stoppedBy.add('states'); return -1; }
  const index = states.length;
  seen.set(key, index);
  keys.push(key);
  states.push(state);
  depths.push(from === null ? 0 : depths[from] + 1);
  out.push([]);
  off.push(outside);
  if (outside) offCount += 1;
  parent.push(from === null ? null : [from, label]);
  return index;
}

let initial;
try { initial = model.init(); } catch (error) { cannotRead(`init threw: ${why(error)}`); }
const startStates = Array.isArray(initial) ? initial : [initial];
for (const state of startStates) discover(state, null, null);
const fielded = startStates.every((state) => Boolean(state) && typeof state === 'object' && !Array.isArray(state));
const isState = (value) => value !== undefined && (!fielded || (value !== null && typeof value === 'object' && !Array.isArray(value)));
for (const invariant of model.invariants ?? []) register('inv:' + invariant.name);
for (const action of model.actions) {
  register('guard:' + action.name);
  register('post:' + action.name);
  if (fielded) register('pinned:' + action.name);
  if (action.params) register('values:' + action.name);
}
register('pure');
register('deadlock');
register('coverage');
const fired = new Set();
const terminal = model.terminal ?? (() => false);
const stops = (state) => { try { return Boolean(terminal(state)); } catch (error) { return cannotRead(`terminal threw on ${say(state)}: ${why(error)}`); } };

const tried = new Map();
const kept = new Map();
const noteTried = (action, param, allowed, live) => {
  const book = tried.get(action.name) ?? new Map();
  tried.set(action.name, book);
  const key = canon(param);
  const row = book.get(key) ?? { value: param, allowed: false, refused: false, live: false };
  if (allowed) row.allowed = true; else if (live) row.refused = true;
  if (live) row.live = true;
  book.set(key, row);
};
const keep = (action, at, param, next) => {
  if (!fielded) return;
  const book = kept.get(action.name) ?? { total: 0, list: [] };
  kept.set(action.name, book);
  book.total += 1;
  if (book.list.length < MAX_PINS) book.list.push({ at, param, next });
};

for (let i = 0; i < states.length; i += 1) {
  let state = states[i];
  if ((i & 15) === 0) progress(() => 'visited ' + i + ' of the ' + states.length + ' states found so far, ' + transitions + ' transitions');
  for (const invariant of model.invariants ?? []) {
    const entry = register('inv:' + invariant.name);
    entry.count += 1;
    const bad = invariantBad(invariant, state);
    if (bad) fail('inv:' + invariant.name, bad, i);
  }
  if (depths[i] >= MAX_DEPTH) { truncated = true; stoppedBy.add('depth'); continue; }
  let enabledCount = 0;
  for (const action of model.actions) {
    const guard = register('guard:' + action.name);
    let list = [undefined];
    if (action.params) {
      try { list = action.params(state); } catch (error) { cannotRead(`the step ${action.name}: params threw on ${say(state)}: ${why(error)}`); }
      if (!Array.isArray(list)) cannotRead(`the step ${action.name}: params returns a list of values, and it returned ${say(list)} on ${say(state)}`);
    }
    const answers = list.map((param) => {
      try { return Boolean(action.pre(state, param)); } catch (error) { return cannotRead(`the step ${action.name}: pre threw on ${say(state)}${param === undefined ? '' : ` with ${say(param)}`}: ${why(error)}`); }
    });
    const live = answers.some(Boolean);
    for (const [at, param] of list.entries()) {
      const label = labelOf(action, param);
      const allowed = answers[at];
      if (action.params && !off[i]) noteTried(action, param, allowed, live);
      if (allowed) {
        enabledCount += 1;
        let next;
        try {
          next = action.apply(state, param);
        } catch (error) {
          fail('guard:' + action.name, 'the model allows ' + label + ' but the implementation refused it: ' + why(error), i, label);
          continue;
        }
        fired.add(action.name);
        if (!isState(next)) {
          fail('post:' + action.name, label + ' returned ' + say(next) + ', and that is not a state' + (fielded ? ' (an object with fields)' : ''), i, label);
          continue;
        }
        guard.count += 1;
        if (canon(state) !== keys[i]) {
          fail('pure', label + ' changed the state it was given. Return a new state and leave the old one alone', i, label);
          states[i] = JSON.parse(keys[i]);
          state = states[i];
        }
        const post = register('post:' + action.name);
        post.count += 1;
        const bad = firstBad(action.post, state, next, param);
        if (bad) fail('post:' + action.name, bad, i, label);
        const target = discover(next, i, label);
        transitions += 1;
        if (target !== -1) out[i].push([label, target]);
        if (!off[i]) keep(action, i, param, next);
      } else if (action.refuses !== false) {
        const style = refusalOf(action);
        let applied = null;
        let raised = false;
        try {
          applied = action.apply(state, param);
        } catch {
          raised = true;
        }
        if (canon(state) !== keys[i]) {
          fail('pure', label + ' changed the state it was given although the model refuses it. Return a new state and leave the old one alone', i, label);
          states[i] = JSON.parse(keys[i]);
          state = states[i];
        }
        if (raised) {
          if (style === 'unchanged') fail('guard:' + action.name, 'the model forbids ' + label + ' and expects the state back as it was, but the implementation raised an error', i, label);
          else guard.count += 1;
          continue;
        }
        if (!isState(applied)) {
          fail('guard:' + action.name, 'the model forbids ' + label + ' but the implementation returned ' + say(applied) + ' instead of refusing it, and that is not a state', i, label);
          continue;
        }
        if (canon(applied) === keys[i]) {
          if (style === 'throw') fail('guard:' + action.name, 'the model forbids ' + label + ' and expects an error, but the implementation returned the state unchanged', i, label);
          else guard.count += 1;
        } else {
          fail('guard:' + action.name, 'the model forbids ' + label + ' but the implementation accepted it and changed the state to ' + say(applied), i, label);
          const target = discover(applied, i, '!' + label);
          transitions += 1;
          if (target !== -1) out[i].push(['!' + label, target]);
        }
      }
    }
  }
  if (enabledCount === 0 && !stops(state)) fail('deadlock', 'no step is possible and the model does not call this a stopping point', i);
}

const exhaustive = !truncated;
const never = model.actions.filter((action) => !fired.has(action.name) && action.optional !== true).map((action) => action.name);
if (never.length && exhaustive) fail('coverage', 'these steps were never possible in any reachable state: ' + never.join(', ') + '. Check the model, or mark one optional', null);

function checkValues(action) {
  const entry = register('values:' + action.name);
  const rows = [...(tried.get(action.name)?.values() ?? [])];
  if (rows.length === 0) { entry.note = 'no value was tried'; return; }
  const shown = say(rows.map((row) => row.value));
  if (action.leavesOut !== undefined) { entry.note = 'tried ' + shown + '. Some kinds of value are left out on purpose: ' + action.leavesOut; return; }
  const live = rows.filter((row) => row.live);
  if (live.length === 0) { entry.note = 'tried ' + shown + ', but in no state could the step run, so no guard was asked about any of it'; return; }
  if (live.some((row) => row.allowed && typeof row.value !== 'number')) { entry.note = 'tried ' + shown + '. They are not all numbers, so zero, a negative and a fraction are not asked for'; return; }
  const numeric = live.filter((row) => typeof row.value === 'number');
  const values = numeric.map((row) => row.value);
  const accepted = numeric.filter((row) => row.allowed).map((row) => row.value);
  const refused = numeric.filter((row) => row.refused).map((row) => row.value);
  const missing = [];
  const deadOnly = [];
  for (const [kind, is] of [['zero', (value) => value === 0], ['a negative', (value) => value < 0], ['a fraction', (value) => Number.isFinite(value) && !Number.isInteger(value)]]) {
    if (values.some((value) => is(value))) continue;
    missing.push(kind);
    if (rows.some((row) => !row.live && typeof row.value === 'number' && is(row.value))) deadOnly.push(kind);
  }
  if (accepted.length) {
    const least = Math.min(...accepted);
    const most = Math.max(...accepted);
    if (!refused.some((value) => value > most)) missing.push('a value above ' + most + ', the most the model allows');
    if (!refused.some((value) => value < least)) missing.push('a value below ' + least + ', the least the model allows');
  }
  if (missing.length) {
    const only = deadOnly.length ? ' where the step can run (' + english(deadOnly) + (deadOnly.length === 1 ? ' was' : ' were') + ' tried only in states where pre refuses every value, which asks no guard anything)' : '';
    fail('values:' + action.name, action.name + ' was tried with ' + shown + ' and the list is missing ' + english(missing) + only + '. A guard against a value nobody tried is never checked, so deleting it would pass. Add the values to params and let pre refuse them, or say why they cannot arrive with leavesOut', null);
    return;
  }
  entry.note = 'tried ' + shown;
}

const POOL = 8;
const pool = new Map();
const poolCut = new Set();
if (fielded) {
  for (const [at, state] of states.entries()) {
    if (off[at]) continue;
    for (const [field, value] of Object.entries(state)) {
      const book = pool.get(field) ?? new Map();
      pool.set(field, book);
      const key = canon(value);
      if (book.size < POOL) book.set(key, value);
      else if (!book.has(key)) poolCut.add(field);
    }
  }
}
const literalsOf = (fn) => {
  const found = { numbers: [], words: [] };
  let source;
  try { source = String(fn); } catch { return found; }
  for (const match of source.matchAll(/(?<![\w.$])\d+(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w$])/g)) found.numbers.push(Number(match[0]));
  for (const match of source.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) found.words.push(match[1] ?? match[2]);
  return found;
};
const namedBy = (functions) => {
  const named = { numbers: new Set(), words: new Set() };
  for (const fn of functions) {
    const found = literalsOf(fn);
    for (const number of found.numbers) named.numbers.add(number);
    for (const word of found.words) named.words.add(word);
  }
  return named;
};
const invariantNames = namedBy((model.invariants ?? []).map((invariant) => invariant.holds));
function others(field, actual, named) {
  const list = new Map(pool.get(field) ?? []);
  const add = (value) => list.set(canon(value), value);
  if (typeof actual === 'number' && Number.isFinite(actual)) { add(actual + 1); add(actual - 1); for (const number of named.numbers) add(number); for (const number of invariantNames.numbers) add(number); }
  if (typeof actual === 'string') { for (const word of named.words) add(word); for (const word of invariantNames.words) add(word); }
  list.delete(canon(actual));
  return [...list.values()];
}
function noticed(action, before, after, param) {
  if (firstBad(action.post, before, after, param)) return true;
  return (model.invariants ?? []).some((invariant) => invariantBad(invariant, after));
}
function checkPinned(action) {
  const entry = register('pinned:' + action.name);
  const reason = action.pinned ?? model.pinned;
  if (reason !== undefined) { entry.note = 'left out on purpose: ' + reason; return; }
  const book = kept.get(action.name);
  if (!book) { entry.note = 'the step never ran, so no field was asked about'; return; }
  const free = action.free ?? {};
  const named = namedBy([action.post ?? []].flat());
  const asked = new Set();
  const loose = new Map();
  let rejected = 0;
  let most = 0;
  let done = 0;
  for (const { at, param, next } of book.list) {
    const before = states[at];
    done += 1;
    if ((done & 7) === 0) progress(() => 'asking which fields ' + action.name + ' pins, ' + done + ' of ' + book.list.length + ' transitions');
    if (noticed(action, before, next, param)) { rejected += 1; continue; }
    for (const field of new Set([...Object.keys(before), ...Object.keys(next)])) {
      if (canon(before[field]) === canon(next[field]) || Object.hasOwn(free, field)) continue;
      asked.add(field);
      if (loose.has(field)) continue;
      const alternatives = others(field, next[field], named);
      most = Math.max(most, alternatives.length);
      for (const other of alternatives) {
        if (!noticed(action, before, { ...next, [field]: structuredClone(other) }, param)) {
          loose.set(field, { at, label: labelOf(action, param), was: next[field], other });
          break;
        }
      }
    }
  }
  if (loose.size) {
    const found = [...loose];
    const shown = found.slice(0, 3);
    const names = english(shown.map(([field]) => field)) + (found.length > 3 ? ' and ' + (found.length - 3) + (found.length === 4 ? ' more field' : ' more fields') : '');
    const detail = shown.map(([field, at]) => 'after ' + at.label + ' ' + field + ' is ' + say(at.was) + ' and ' + say(at.other) + ' would pass too').join('; ');
    fail('pinned:' + action.name, 'nothing says what ' + names + (found.length === 1 ? ' is' : ' are') + ' after ' + action.name + ': ' + detail + '. Add a postcondition clause for ' + (found.length === 1 ? 'it' : 'them') + ', name the field under free with the reason, or write pinned on the step when all it does is build the input that the invariants judge', shown[0][1].at, shown[0][1].label);
    return;
  }
  const where = book.total > book.list.length ? ' on ' + book.list.length + ' of ' + book.total + ' transitions' : '';
  const cut = [...asked].filter((field) => poolCut.has(field));
  const sample = '. Each was asked against up to ' + most + ' other values, a sample and not a proof' + (cut.length ? ', and the model holds more values of ' + english(cut) + ' than the ' + POOL + ' it was asked with' : '');
  entry.note = asked.size ? [...asked].join(', ') + ' pinned' + where + sample : rejected ? 'every transition was already rejected by a postcondition or an invariant, so no field was asked about' : 'the step changes no field';
}
if (fielded) for (const action of model.actions) checkPinned(action);
for (const action of model.actions) if (action.params) checkValues(action);

function components(allowed) {
  const index = new Array(states.length).fill(-1);
  const low = new Array(states.length).fill(0);
  const onStack = new Array(states.length).fill(false);
  const comp = new Array(states.length).fill(-1);
  const stack = [];
  const comps = [];
  let counter = 0;
  for (let root = 0; root < states.length; root += 1) {
    if (!allowed(root) || index[root] !== -1) continue;
    index[root] = low[root] = counter; counter += 1;
    stack.push(root);
    onStack[root] = true;
    const work = [[root, 0]];
    while (work.length) {
      const frame = work[work.length - 1];
      const v = frame[0];
      if (frame[1] < out[v].length) {
        const w = out[v][frame[1]][1];
        frame[1] += 1;
        if (!allowed(w)) continue;
        if (index[w] === -1) {
          index[w] = low[w] = counter; counter += 1;
          stack.push(w);
          onStack[w] = true;
          work.push([w, 0]);
        } else if (onStack[w]) low[v] = Math.min(low[v], index[w]);
      } else {
        work.pop();
        if (work.length) { const u = work[work.length - 1][0]; low[u] = Math.min(low[u], low[v]); }
        if (low[v] === index[v]) {
          const members = [];
          let w;
          do { w = stack.pop(); onStack[w] = false; comp[w] = comps.length; members.push(w); } while (w !== v);
          comps.push(members);
        }
      }
    }
  }
  return { comp, comps };
}

const reverse = states.map(() => []);
states.forEach((_, i) => { for (const [, j] of out[i]) if (j >= 0) reverse[j].push(i); });
let fullGraph = null;

function checkLiveness(property) {
  const name = 'live:' + property.name;
  const entry = register(name);
  if (!exhaustive) { entry.ok = false; entry.message = 'not decided. The exploration stopped at a bound, so a state that looks stuck may only be unexplored. Raise MAX_STATES and MAX_DEPTH, or shrink the model'; entry.labels = []; entry.at = null; return; }
  const asked = (which, state) => {
    try { return Boolean(property[which](state)); } catch (error) { return cannotRead(`the liveness property ${property.name}: ${which} threw on ${say(state)}: ${why(error)}`); }
  };
  const goal = states.map((state) => asked('to', state));
  const from = states.map((state) => asked('from', state));
  const starts = from.map((isFrom, i) => isFrom && !goal[i]);
  const count = from.filter(Boolean).length;
  entry.count = count;
  if (count === 0) { entry.ok = false; entry.message = 'vacuous. No reachable state satisfies from, so nothing was checked'; entry.labels = []; entry.at = null; return; }
  const seeds = new Set();
  if ((property.fairness ?? 'strong') === 'strong') {
    fullGraph ??= components(() => true);
    fullGraph.comps.forEach((members, id) => {
      const closed = members.every((v) => out[v].every(([, w]) => fullGraph.comp[w] === id));
      if (closed && members.every((v) => !goal[v])) for (const v of members) seeds.add(v);
    });
  } else {
    const { comps } = components((v) => !goal[v]);
    comps.forEach((members) => {
      const loops = members.length > 1 || out[members[0]].some(([, w]) => w === members[0]);
      if (loops) for (const v of members) seeds.add(v);
    });
    states.forEach((_, v) => { if (!goal[v] && out[v].length === 0) seeds.add(v); });
  }
  const doomed = new Set(seeds);
  const queue = [...seeds];
  while (queue.length) {
    const v = queue.shift();
    for (const u of reverse[v]) if (!goal[u] && !doomed.has(u)) { doomed.add(u); queue.push(u); }
  }
  const bad = starts.findIndex((isStart, i) => isStart && doomed.has(i));
  if (bad === -1) return;
  const via = new Map([[bad, null]]);
  const walk = [bad];
  let trapped = seeds.has(bad) ? bad : -1;
  for (let at = 0; at < walk.length && trapped === -1; at += 1) {
    for (const [label, w] of out[walk[at]]) {
      if (goal[w] || via.has(w)) continue;
      via.set(w, [walk[at], label]);
      walk.push(w);
      if (seeds.has(w)) { trapped = w; break; }
    }
  }
  const tail = [];
  for (let at = trapped; via.get(at); at = via.get(at)[0]) tail.unshift(via.get(at)[1]);
  entry.ok = false;
  entry.message = 'from ' + say(states[bad]) + ' the run can stay away from to forever. It gets stuck at ' + say(states[trapped]);
  entry.labels = [...pathTo(bad), ...tail];
  entry.at = trapped;
}
for (const property of model.liveness ?? []) checkLiveness(property);

const level = exhaustive ? 'exhaustive' : 'bounded';
const deepest = depths.reduce((most, depth) => Math.max(most, depth), 0);
const describe = (name, entry) => {
  if (!entry.ok) {
    const trace = entry.labels?.length ? ' Steps: ' + entry.labels.join(', ') + '.' : '';
    const more = entry.more ? ' (and ' + entry.more + ' more)' : '';
    return entry.message + more + '.' + trace;
  }
  if (name.startsWith('inv:')) return entry.count + ' states checked, ' + level;
  if (name.startsWith('guard:')) {
    const style = refusalOf(model.actions.find((action) => 'guard:' + action.name === name));
    const how = style === 'throw' ? ', every refusal an error' : style === 'unchanged' ? ', every refusal the state back as it was' : '';
    return entry.count + ' enabled and refused cases agree with the implementation' + how + ', ' + level;
  }
  if (name.startsWith('post:')) return entry.count + ' transitions checked, ' + level;
  if (name.startsWith('values:') || name.startsWith('pinned:')) return entry.note ?? 'ok';
  if (name === 'pure') return 'no apply changed its input';
  if (name === 'deadlock') return 'every state has a step or is a stopping point, ' + level;
  if (name === 'coverage') return exhaustive ? 'every step was possible somewhere, ' + fired.size + ' of ' + model.actions.length : fired.size + ' of ' + model.actions.length + ' steps reached so far. Not decided on a bounded search';
  if (name.startsWith('live:')) return 'holds from ' + entry.count + ' states under ' + ((model.liveness.find((p) => 'live:' + p.name === name).fairness ?? 'strong')) + ' fairness, exhaustive';
  return 'ok';
};
const levelOf = (name) => (name.startsWith('live:') ? level : !exhaustive ? 'bounded' : name.startsWith('pinned:') ? 'sampled' : level);
const checks = [...results].map(([name, entry]) => ({ name, ok: entry.ok, level: levelOf(name), detail: describe(name, entry) }));

const optOuts = [];
if (model.pinned !== undefined) optOuts.push('the model is not asked which fields its steps pin: ' + model.pinned);
for (const action of model.actions) {
  if (action.pinned !== undefined) optOuts.push(action.name + ' is not asked which fields it pins: ' + action.pinned);
  if (action.leavesOut !== undefined) optOuts.push(action.name + ' is not tried with every kind of value: ' + action.leavesOut);
  for (const [field, why] of Object.entries(action.free ?? {})) optOuts.push(action.name + ' may set ' + field + ' to anything the invariants allow: ' + why);
  if (action.refuses === false) optOuts.push(action.name + ' is not checked for refusing what pre forbids');
}
const assumptions = [...(model.assumptions ?? []), ...optOuts];

const stoppedText = [];
if (stoppedBy.has('states') || stoppedBy.has('depth')) stoppedText.push('The exploration stopped at ' + (Number.isFinite(MAX_DEPTH) ? MAX_STATES + ' states or depth ' + MAX_DEPTH : MAX_STATES + ' states') + '.');
if (stoppedBy.has('off-model')) stoppedText.push((stoppedText.length ? 'It also stopped' : 'The exploration stopped') + ' after following ' + MAX_OFF_MODEL + ' states that exist only because the code accepted a step the model forbids (MAX_OFF_MODEL).');

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ model: model.name, engine: ENGINE_VERSION, exhaustive, stoppedBy: [...stoppedBy], states: states.length, transitions, depth: deepest, assumptions, checks }, null, 2));
} else {
  console.log('Model ' + model.name + '. ' + states.length + ' states, ' + transitions + ' transitions, deepest path ' + deepest + '.');
  console.log(exhaustive
    ? 'Exhaustive. Every reachable state was visited, so a pass is a proof for this model and these bounds.'
    : 'BOUNDED. ' + stoppedText.join(' ') + ' A pass means nothing was found in what was visited, not a proof.');
  for (const line of assumptions) console.log('  assumes ' + line);
  for (const check of checks) console.log((check.ok ? 'pass' : 'FAIL') + '  ' + check.name + '. ' + check.detail);
}
process.exitCode = checks.every((check) => check.ok) ? 0 : 1;
