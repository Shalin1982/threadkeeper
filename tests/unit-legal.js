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

/* ------------------------------------------------------------ fix 4: patterns are counted from a date the user chooses */

(function patternPeriod() {
  const items = [];
  // Two years of everyday contact while living together, including late nights and runs of messages.
  for (let mo = 1; mo <= 12; mo++) {
    for (let d = 1; d <= 5; d++) items.push(msg(at(2023, mo, d, 23, 30), 'them', 'Are you still up? Can you bring the washing in'));
    items.push(msg(at(2023, mo, 6, 8, 0), 'me', 'Morning'));
  }
  // After separation.
  items.push(msg(at(2024, 6, 2, 10, 0), 'them', 'I will drop the kids at 3'));
  items.push(msg(at(2024, 6, 2, 10, 5), 'me', 'Thanks'));
  items.push(msg(at(2024, 6, 9, 23, 40), 'them', 'Call me'));
  const all = L.analyse(items, isTheirs, {});
  const since = L.analyse(items, isTheirs, { from: '2024-06-01' });
  eq(all.lateNight.length, 61, 'with no start date every late-night message in the history is counted');
  eq([since.theirs, since.mine, since.lateNight.length, since.bursts.length], [2, 1, 1, 0], 'with a start date only contact from that date is counted');
  eq(since.excluded, 72, 'the number of earlier items left out is reported');
  eq(since.first, at(2024, 6, 2, 10, 0), 'the period starts at the first counted item');
  eq(all.trend, null, 'no trend is stated when nothing has been confirmed');
  const confirmed = new Map([[items[items.length - 1].id, ['coercion']], [items[items.length - 3].id, ['coercion']]]);
  ok(L.analyse(items, isTheirs, { confirmed }).trend !== null, 'a trend is only stated once there are confirmed items');
  const early = [msg(at(2020, 1, 1, 9, 0), 'me', 'Please stop contacting me'), msg(at(2024, 6, 2, 10, 0), 'them', 'Hello')];
  eq(L.analyse(early, isTheirs, { from: '2024-01-01' }).stopRequests.length, 1, 'stop-request candidates are still found before the start date');
})();

/* ------------------------------------------------------------ fix 5: reactions quote the other person, so they are never scanned */

(function reactions() {
  ok(L.isReaction({ text: 'Liked “See you at the gate at three”', flags: { reaction: 'Liked' } }), 'a flagged reaction is a reaction');
  ok(L.isReaction({ text: 'Loved “You are the best, thank you”', flags: {} }), 'reaction wording without a flag (Android, exports) is recognised');
  ok(L.isReaction({ text: 'Emphasised “pick up at 3”', flags: {} }) && L.isReaction({ text: 'Laughed at "that is so you"', flags: {} }), 'other reaction wordings are recognised');
  ok(L.isReaction({ text: 'Reacted 😂 to “see you soon”', flags: {} }) && L.isReaction({ text: 'Loved an image', flags: {} }), 'emoji and image reactions are recognised');
  ok(!L.isReaction({ text: 'Liked the look of that house', flags: {} }) && !L.isReaction({ text: 'Loved it. I will kill you at tennis next week', flags: {} }), 'ordinary sentences starting with Liked or Loved are not reactions');
  const items = [
    msg(at(2025, 3, 1, 23, 30), 'them', 'Liked “Stop texting me, I am asleep”', { flags: { reaction: 'Liked' } }),
    msg(at(2025, 3, 2, 9, 0), 'me', 'Laughed at “Stop contacting me said the telemarketer”', { flags: { reaction: 'Laughed at' } }),
  ];
  const an = L.analyse(items, isTheirs, {});
  eq([an.lateNight.length, an.stopRequests.length, an.reactions], [0, 0, 1], 'reactions are not late-night messages or stop requests');
})();

/* ------------------------------------------------------------ fix 6: patterns match the behaviour, not everyday speech */

// [message from the other party, expected categories]. All made up.
const SCAN_CASES = [
  // --- real examples of each category must still be found
  ["I'm going to hurt you if you come near me", ['threats']],
  ["If you take the kids to your mum's I will make you regret it. You'll never see them again.", ['threats', 'children']],
  ["You're finished.", ['threats']],
  ["You're dead", ['threats']],
  ['Watch your back', ['threats']],
  ["If you leave I'll kill myself", ['selfharm']],
  ["You'll be sorry when I'm gone", ['selfharm']],
  ['I will take the kids and you will never find us', ['children']],
  ['I am keeping the kids for good', ['children']],
  ["I won't bring them back on Sunday", ['children']],
  ["I'll tell the kids what you did to this family", ['children']],
  ['You are an unfit mother', ['children']],
  ["You're a useless pathetic excuse for a mother", ['degrading']],
  ['You have always been a pathetic little coward', ['degrading']],
  ['You useless bitch', ['degrading']],
  ['Pathetic.', ['degrading']],
  ["You're so stupid", ['degrading']],
  ['No one will ever believe you', ['degrading']],
  ['Did you know the bank is useless but you are pathetic', ['degrading']],
  ['I should not have called you an idiot yesterday', ['degrading']],
  ['Why is your location off? Turn it back on now', ['monitoring']],
  ['Who were you with last night', ['monitoring']],
  ['I went through your phone while you were asleep', ['monitoring']],
  ['I put an airtag in your car', ['monitoring']],
  ["I've been tracking your phone all day", ['monitoring']],
  ['I know where you were today. I saw your car at the shops at 2pm.', ['monitoring', 'stalking']],
  ['Give me your phone passcode or I will tell everyone what you really are', ['monitoring', 'exposure']],
  ["You're not allowed to see your sister anymore", ['isolation']],
  ['Stop seeing your friends, they are the problem', ['isolation']],
  ["You don't need money. I'll decide what you spend. I've cancelled your card.", ['economic']],
  ["You won't get a cent from me", ['economic']],
  ['You owe me $400 and I want it Friday', ['economic']],
  ['Quit your job', ['economic']],
  ['Answer your phone. Answer me NOW', ['coercion']],
  ['Be home by six or else', ['coercion']],
  ['You better be home by six', ['coercion']],
  ["If you don't answer I'll come round", ['coercion']],
  ["I'm outside your house", ['stalking']],
  ['I will turn up at your work', ['stalking']],
  ['I followed you to the gym', ['stalking']],
  ["I'll smash your car", ['threats', 'property']],
  ['I will get rid of the dog', ['property']],
  ["I'll hurt the dog if you go", ['property']],
  ["I'll post your photos if you don't come back", ['sexual']],
  ["I'll tell your boss what you are like", ['exposure']],
  ["I'll ruin your career", ['exposure']],

  // --- phones type curly apostrophes: I’ll, you’re, don’t
  ['I’ll hurt you if you come near me', ['threats']],
  ['You’re a lazy moron', ['degrading']],
  ['If you don’t answer I’ll come round', ['coercion']],
  ['I’m outside your house', ['stalking']],
  ['You’re not allowed to see your sister', ['isolation']],
  ['You talk as if I’m a bitch for asking', []],
  ['Let me know when you’re finished.', []],
  // --- a denial is not a threat
  ['I would never take the kids away from you', []],
  ["I'm not going to keep the kids from you", []],
  ['I will take the kids off you', ['children']],

  // --- everyday messages that used to be flagged
  ['Which day would suit you better for the dentist, Tuesday or Thursday?', []],
  ['Would the later train suit you better', []],
  ['Pick whichever suits you better and I will fit in', []],
  ['Hope you are feeling better today', []],
  ["Can I borrow that book once you're finished!", []],
  ["No rush, as long as you're finished by lunchtime", []],
  ["Let me know when you're finished.", []],
  ["You're dead right about the fence", []],
  ["I'm going to come to the markets after work if the rain holds off", []],
  ["I'm going to come to the school concert, save me a seat", []],
  ['You owe me a coffee for that', []],
  ['The bank is useless', []],
  ['Did you know the bank is useless', []],
  ['That referee was such a loser', []],
  ['Some loser parked across our driveway again', []],
  ['Ew, the bin smells disgusting', []],
  ["You talk as if I'm a bitch for asking", []],
  ['Some days you make me feel completely useless', []],
  ['You made me feel like an idiot in front of your friends', []],
  ['I feel like such a loser after that interview', []],
  ['Your order has shipped. Tracking number ZZ000111222', []],
  ['How are we tracking for the deadline', []],
  ['The GPS reckons we are an hour out', []],
  ['Parcel is ready to collect. Tracking no. 0000', []],
  ['I know you were hoping for a sleep in', []],
  ["I'll take the kids to the pool so you can rest", []],
  ["I'll keep the kids home today, they both have colds", []],
  ["If you don't want pasta I'll make rice", []],
  ["If you don't mind I'll head off early", []],
  ["Someone has to mow the lawn. If you don't I will", []],
  ['Tell me if you don’t and I’ll book it instead', []],
  ['I never meant to hurt you and I am sorry', []],
  ["I'm not paying for parking again", []],
  ["I'll tell them that dinner is at six", []],
  ['Picking the kids up at 3 as agreed', []],
];

(function patterns() {
  for (const [text, expected] of SCAN_CASES) eq(cats(text).sort(), expected.slice().sort(), `scan: ${text}`);
  ok(SCAN_CASES.length >= 60, 'the fixture has at least 60 messages');
  ok(SCAN_CASES.every(([text]) => !L.scanText(text).some((h) => h.weak)), 'none of the fixture rows relies on an everyday phrase');
  const hit = L.scanText('Did you know the bank is useless but you are pathetic')[0];
  eq(hit.match, 'you are pathetic', 'when the first match is ruled out, a later match in the same message is still found');
  eq(L.scanText('Well. I’ll hurt you')[0].match, 'I’ll hurt you', 'the match is reported in the message\'s own characters, so it can be highlighted');
  ok(L.isStopRequest('Don’t contact me again') && L.isContactRequest('Please don’t call me at work'), 'stop and contact requests match with curly apostrophes');
})();

/* ------------------------------------------------------------ fix 7: everyday phrases are counted, and only listed when they come in a run */

(function everydayPhrases() {
  eq(L.scanText('Where are you? Dinner is ready'), [{ cat: 'monitoring', match: 'Where are you', weak: true }], '"where are you" is an everyday phrase');
  eq(L.scanText("Why didn't you answer?")[0].weak, true, '"why didn\'t you answer" is an everyday phrase');
  eq(L.scanText('Where are you? Turn your location back on'), [{ cat: 'monitoring', match: 'Turn your location back on' }], 'a specific pattern in the same message wins over the everyday phrase');

  const include = (m) => !m.fromMe;
  const isReply = (m) => m.fromMe;
  // Scattered over months, each answered: counted, never listed.
  const scattered = [];
  for (let mo = 1; mo <= 6; mo++) {
    scattered.push(msg(at(2024, mo, 3, 17, 0), 'them', 'Where are you'));
    scattered.push(msg(at(2024, mo, 3, 17, 2), 'me', 'Five minutes away'));
    scattered.push(msg(at(2024, mo, 20, 12, 0), 'them', 'where r u, lunch is here'));
    scattered.push(msg(at(2024, mo, 20, 12, 5), 'me', 'coming'));
  }
  const s = L.scanThread(scattered, include, isReply);
  eq([s.hits.size, s.weak.monitoring.total, s.weak.monitoring.months['2024-03']], [0, 12, 2], 'scattered everyday phrases are counted by month and none is listed');

  // Four in forty minutes with no reply: listed as a run.
  const run = [
    msg(at(2025, 2, 8, 22, 0), 'them', 'Where are you'),
    msg(at(2025, 2, 8, 22, 10), 'them', 'WHERE ARE YOU'),
    msg(at(2025, 2, 8, 22, 15), 'them', 'Pick up'),
    msg(at(2025, 2, 8, 22, 25), 'them', "Why aren't you answering"),
    msg(at(2025, 2, 8, 22, 40), 'them', 'Where r u'),
    msg(at(2025, 2, 9, 7, 0), 'me', 'I was asleep'),
    msg(at(2025, 2, 9, 7, 5), 'them', 'Where are you now'),
  ];
  const r = L.scanThread(run, include, isReply);
  eq(r.hits.size, 4, 'a run of four within the hour is put up for review');
  eq(r.hits.get(run[0].id), [{ cat: 'monitoring', match: 'Where are you', run: 4 }], 'each message in the run records the size of the run');
  ok(!r.hits.has(run[6].id), 'a single everyday phrase after a reply is not listed');
  eq(r.weak.monitoring.total, 5, 'every everyday phrase is still counted');

  // A reply in the middle breaks the run; so does more than an hour.
  const broken = [
    msg(at(2025, 3, 1, 9, 0), 'them', 'Where are you'), msg(at(2025, 3, 1, 9, 5), 'them', 'Where are you'),
    msg(at(2025, 3, 1, 9, 6), 'me', 'At the shops'), msg(at(2025, 3, 1, 9, 10), 'them', 'Where are you now'),
    msg(at(2025, 3, 2, 9, 0), 'them', 'Where are you'), msg(at(2025, 3, 2, 9, 40), 'them', 'Where are you'), msg(at(2025, 3, 2, 10, 30), 'them', 'Where are you'),
  ];
  eq(L.scanThread(broken, include, isReply).hits.size, 0, 'a reply, or more than an hour, breaks a run');

  // Reactions and my own messages are never scanned.
  const mixed = [msg(at(2025, 4, 1, 9, 0), 'them', 'Liked “You are a useless idiot”', { flags: { reaction: 'Liked' } }), msg(at(2025, 4, 1, 9, 5), 'me', "You're a useless idiot")];
  eq(L.scanThread(mixed, include, isReply).hits.size, 0, 'a reaction and the user\'s own message are not scanned as the other party\'s');
  eq(L.scanThread(mixed, (m) => m.fromMe, (m) => !m.fromMe).hits.size, 1, 'the same function can scan the other side of the thread');
})();

/* ------------------------------------------------------------ fix 10: requests the other party made about contact */

(function contactRequests() {
  const yes = ['From now on, keep all communication to email.', 'Please stop texting me', 'Please use the parenting app for anything about the kids', 'Talk to my lawyer',
    "Please don't call me at work", 'I have asked you not to message me', "I'm blocking your number", 'Email me instead', 'Leave me alone'];
  const no = ['I left a note in the parenting app about swimming', 'Can you email the school about the excursion', 'I will call you after work', 'Thanks for the email'];
  for (const t of yes) ok(L.isContactRequest(t), `contact request: ${t}`);
  for (const t of no) ok(!L.isContactRequest(t), `not a contact request: ${t}`);
})();

/* ------------------------------------------------------------ result */

console.log(`${passed} passed, ${failures.length} failed`);
for (const f of failures) console.log('  FAIL', f);
process.exit(failures.length ? 1 : 0);
