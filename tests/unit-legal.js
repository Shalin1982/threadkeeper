// Unit tests for js/legal.js (pattern matching and contact pattern analysis).
// Plain Node, no dependencies:   node tests/unit-legal.js
// Every message in this file is made up. Never add real messages, names or numbers here: the repository is public.
process.env.TZ = 'Australia/Brisbane';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const sandbox = { window: {}, console };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'legal.js'), 'utf8'), sandbox, { filename: 'legal.js' });
const L = sandbox.window.TK.legal;

let passed = 0;
const failures = [];
function ok(cond, name) { if (cond) passed++; else failures.push(name); }
function eq(actual, expected, name) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  ok(a === e, `${name}\n      expected ${e}\n      actual   ${a}`);
}

/* ------------------------------------------------------------ helpers */

let seq = 0;
const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h || 0, mi || 0).getTime();
/** A message between "me" and the other party. who: 'me' | 'them'. */
function msg(ts, who, text, extra) { return Object.assign({ id: `m${++seq}`, ts, fromMe: who === 'me', text, flags: {} }, extra || {}); }
function call(ts, who, duration) { return { id: `c${++seq}`, ts, _call: true, direction: who === 'me' ? 'outgoing' : 'incoming', duration: duration || 0, answered: !!duration }; }
const isTheirs = (it) => (it._call ? it.direction === 'incoming' : !it.fromMe && !(it.flags && it.flags.system));
const cats = (text) => L.scanText(text).map((h) => h.cat);

/* ------------------------------------------------------------ fix 1: the stop date is never picked automatically */

(function stopDate() {
  const items = [
    msg(at(2019, 7, 4, 18, 5), 'me', 'Ha, stop texting me and come and eat'),      // said in passing, years earlier
    msg(at(2019, 7, 4, 18, 9), 'them', 'Never! What are we having?'),
    msg(at(2023, 6, 1, 9, 0), 'them', 'Can you grab milk on the way home'),
    msg(at(2025, 2, 2, 18, 30), 'them', 'We need to talk tonight'),
    msg(at(2025, 2, 2, 18, 45), 'me', 'Please stop contacting me. Only contact me through my lawyer.'),
    msg(at(2025, 2, 8, 23, 10), 'them', 'Open the door'),
    call(at(2025, 2, 8, 23, 12), 'them', 0),
    msg(at(2025, 2, 9, 8, 0), 'them', 'Why are you ignoring me'),
  ];
  const none = L.analyse(items, isTheirs, {});
  eq(none.stop, null, 'no stop date unless the user confirmed one');
  eq(none.afterStop.length, 0, 'nothing is counted as "after you asked them to stop" before the user confirms a date');
  eq(none.stopRequests.length, 2, 'both of my messages with stop wording are offered as candidates');
  ok(!('firstStop' in none), 'the old automatic firstStop result is gone');

  const confirmed = L.analyse(items, isTheirs, { stopTs: at(2025, 2, 2, 18, 45) });
  eq(confirmed.afterStop.length, 3, 'with the confirmed date, only contact after that date is counted (2 messages and 1 call)');
  eq(confirmed.stop.ts, at(2025, 2, 2, 18, 45), 'the confirmed date is reported back');

  ok(L.isStopRequest('Please stop contacting me'), 'stop wording: stop contacting me');
  ok(L.isStopRequest("Don't contact me unless it is through the parenting app"), 'stop wording: do not contact me');
  ok(L.isStopRequest('Contact me only through my solicitor from now on'), 'stop wording: only through my solicitor');
  ok(!L.isStopRequest('See you at 5'), 'ordinary message is not a stop candidate');
})();

/* ------------------------------------------------------------ fix 2: an order only counts against the person it binds */

(function orderDirection() {
  const items = [
    msg(at(2025, 2, 1, 10, 0), 'them', 'Before the order'),
    msg(at(2025, 2, 6, 10, 0), 'them', 'After the order, from them'),
    call(at(2025, 2, 6, 11, 0), 'them', 0),
    msg(at(2025, 2, 7, 9, 0), 'me', 'After the order, from me'),
    call(at(2025, 2, 7, 9, 30), 'me', 40),
  ];
  const run = (respondent) => L.analyse(items, isTheirs, { order: { served: '2025-02-05', respondent } });
  eq([run('them').orderContacts.length, run('them').myOrderContacts.length], [2, 0], 'they are the respondent: only their contact since service is counted');
  eq([run('me').orderContacts.length, run('me').myOrderContacts.length], [0, 2], 'I am the respondent: their messages are never counted as contact against the order');
  eq([run('both').orderContacts.length, run('both').myOrderContacts.length], [2, 2], 'cross orders: each side is counted separately');
  eq([run('').orderContacts.length, run('').myOrderContacts.length], [0, 0], 'no respondent recorded: nothing is counted');
  eq(L.analyse(items, isTheirs, { order: { served: null, respondent: 'them' } }).orderContacts.length, 0, 'no service date: nothing is counted');
})();

/* ------------------------------------------------------------ result */

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log('  FAIL', f);
process.exit(failures.length ? 1 : 0);
