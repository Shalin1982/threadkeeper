/*
 * ThreadKeeper – legal reference library, behaviour indicators and pattern analysis.
 *
 * IMPORTANT: everything here produces *possible indicators* for a person and their lawyer to review.
 * It never decides that conduct is domestic or family violence or that any law was broken.
 * The law summaries are plain-English summaries, not the statutory text. Check the current
 * authorised versions (links below) before relying on them. Jurisdiction: Queensland + Commonwealth.
 */
(function () {
  'use strict';

  const QLD_DFVPA = 'https://www.legislation.qld.gov.au/view/html/inforce/current/act-2012-005';
  const QLD_CC = 'https://www.legislation.qld.gov.au/view/html/inforce/current/act-1899-009';
  const CTH_FLA = 'https://www.legislation.gov.au/C2004A00275/latest/text';

  /** Plain-English summaries of the provisions the categories refer to. */
  const LAWS = {
    dfvpa8: {
      cite: 'Domestic and Family Violence Protection Act 2012 (Qld) s 8',
      title: 'Meaning of domestic violence',
      summary: 'Behaviour towards a person in a relevant relationship (including a current or former intimate partner or family member) that is physically or sexually abusive; emotionally or psychologically abusive; economically abusive; threatening; coercive; or in any other way controls or dominates the person and causes them to fear for their safety or wellbeing or that of someone else. Examples in the Act include threatening injury or death, damaging or threatening to damage property, threatening suicide or self-harm to torment, intimidate or frighten, harming or threatening to harm an animal to control or coerce, unauthorised surveillance, and unlawful stalking.',
      url: QLD_DFVPA,
    },
    dfvpa8surv: {
      cite: 'Domestic and Family Violence Protection Act 2012 (Qld) s 8 (unauthorised surveillance)',
      title: 'Unauthorised surveillance',
      summary: 'Unreasonable monitoring or tracking of a person’s movements, activities or interpersonal associations without their consent, including by using technology. Examples given include reading a person’s text messages, monitoring their email, browser history or social media accounts, and tracking them with GPS.',
      url: QLD_DFVPA,
    },
    dfvpa10: {
      cite: 'Domestic and Family Violence Protection Act 2012 (Qld) s 10',
      title: 'Exposing a child to domestic violence',
      summary: 'A child is exposed to domestic violence if the child sees or hears it, or experiences its effects (for example, overhearing threats, or experiencing financial stress caused by economic abuse).',
      url: QLD_DFVPA,
    },
    dfvpa11: {
      cite: 'Domestic and Family Violence Protection Act 2012 (Qld) s 11',
      title: 'Emotional or psychological abuse',
      summary: 'Behaviour that torments, intimidates, harasses or is offensive to the other person. The Act’s examples include repeatedly contacting a person by phone, SMS, email or social media without their consent; repeated derogatory taunts (including racial taunts); and preventing a person from making or keeping connections with family, friends or culture.',
      url: QLD_DFVPA,
    },
    dfvpa12: {
      cite: 'Domestic and Family Violence Protection Act 2012 (Qld) s 12',
      title: 'Economic abuse',
      summary: 'Behaviour that is coercive, deceptive or unreasonably controls another person, without their consent, in a way that denies them economic or financial autonomy, or that withholds or threatens to withhold financial support needed for reasonable living expenses when they depend on it.',
      url: QLD_DFVPA,
    },
    dfvpa177: {
      cite: 'Domestic and Family Violence Protection Act 2012 (Qld) s 177',
      title: 'Contravening a domestic violence order',
      summary: 'A respondent who has been served with, or told about, a domestic violence order (including a temporary protection order) and contravenes it commits an offence. Maximum penalty 120 penalty units or 3 years’ imprisonment, higher where there is a previous conviction within 5 years. Whether particular contact breaches an order depends on that order’s exact conditions.',
      url: QLD_DFVPA,
    },
    cc334c: {
      cite: 'Criminal Code (Qld) s 334C',
      title: 'Coercive control (offence from 26 May 2025)',
      summary: 'An adult in a domestic relationship commits an offence by engaging in a course of conduct against another person, made up of domestic violence on more than one occasion, intending to coerce or control them, where the conduct could reasonably be expected to cause them harm. Maximum penalty 14 years’ imprisonment. Applies to conduct from 26 May 2025.',
      url: QLD_CC,
    },
    cc33a: {
      cite: 'Criminal Code (Qld) ch 33A',
      title: 'Unlawful stalking, intimidation, harassment or abuse',
      summary: 'Offence of conduct (for example following, loitering near, watching, contacting by any means including technology, or leaving offensive material) directed at a person, on more than one occasion or protracted, that would cause a reasonable person apprehension, fear, or detriment.',
      url: QLD_CC,
    },
    fla4ab: {
      cite: 'Family Law Act 1975 (Cth) s 4AB(1)–(2)',
      title: 'Family violence (Family Law Act)',
      summary: 'Violent, threatening or other behaviour by a person that coerces or controls a member of their family, or causes the family member to be fearful. Examples include assault, sexual assault or other sexually abusive behaviour, stalking, repeated derogatory taunts, intentionally damaging or destroying property, intentionally harming an animal, economic or financial abuse, preventing the family member from making or keeping connections with family, friends or culture, and unlawfully depriving a person of liberty.',
      url: CTH_FLA,
    },
    fla4ab2a: {
      cite: 'Family Law Act 1975 (Cth) s 4AB(2)(g), (2A)',
      title: 'Economic or financial abuse (from 10 June 2025)',
      summary: 'Economic or financial abuse is an example of family violence. Since 10 June 2025 the Act sets out examples separately, such as unreasonably denying a family member financial autonomy, unreasonably withholding financial support needed for reasonable living expenses, and controlling finances or spending. The economic effect of family violence is also now a factor in property and spousal maintenance decisions.',
      url: CTH_FLA,
    },
    fla4ab3: {
      cite: 'Family Law Act 1975 (Cth) s 4AB(3)–(4)',
      title: 'Children exposed to family violence',
      summary: 'A child is exposed to family violence if the child sees or hears family violence or otherwise experiences its effects, for example overhearing threats or seeing the aftermath of an assault.',
      url: CTH_FLA,
    },
    fla60cc: {
      cite: 'Family Law Act 1975 (Cth) s 60CC',
      title: 'Best interests of the child',
      summary: 'In parenting matters the court must consider the child’s best interests. The first listed consideration is promoting the safety of the child and of each person who cares for the child, including safety from family violence, abuse, neglect or other harm. History of family violence and any family violence orders are relevant.',
      url: CTH_FLA,
    },
    fla121: {
      cite: 'Family Law Act 1975 (Cth) s 121',
      title: 'Restriction on publishing family law proceedings',
      summary: 'It is generally an offence to publish (for example online or on social media) an account of family law proceedings that identifies a party, a witness or a related person. Giving the material to your own lawyer is not publishing it. Do not post this material publicly.',
      url: CTH_FLA,
    },
  };

  /*
   * Behaviour categories. Patterns are deliberately conservative phrases, matched case-insensitively
   * against messages written BY THE OTHER PARTY. Every match is only a suggestion for review.
   *
   * A pattern is a RegExp, or { re, unless, scope } where a match is dropped when `unless` also matches
   * the sentence the match sits in (scope 'sentence', the default) or the matched text itself (scope 'match').
   * `unless` exists because ordinary speech reuses these words: "which day suits you better", "let me know when
   * you're finished", "I'll take the kids to the park". No lookbehind is used, so older Safari still loads the file.
   */
  const W = (s) => new RegExp(s, 'i');
  const U = (s, unless, scope) => ({ re: W(s), unless: W(unless), scope: scope || 'sentence' });
  // Everyday phrases. On their own they are ordinary contact, so they are only counted (by month) and are put up
  // for review when several arrive close together with no reply: see scanThread.
  const WEAK = (s) => ({ re: W(s), weak: true });
  const WEAK_RUN = 3;              // this many everyday phrases…
  const WEAK_WINDOW = 60 * 60000;  // …within an hour, with no reply in between, are listed for review

  const INSULT = '(slut|whore|bitch|cunt|skank|retard|psycho|piece of shit|loser|worthless|useless|pathetic|disgusting|scum|arsehole|asshole|dickhead|deadbeat|waste of space|idiot|moron)';
  // An insult only counts when it is aimed at the reader. These drop the writer describing themselves ("you make me
  // feel useless", "you talk as if I'm an idiot") and a third person or thing ("you know the bank is useless").
  const NOT_AIMED = "\\b(i'?m|i am|i was|i feel|i felt|feel like|me feel|made me|makes? me|call(ed|ing|s)? me|like i'?m|think i'?m|say(ing)? i'?m|treat(ed|ing|s)? me like)\\b"
    + `|\\b(?!you\\b|u\\b|ur\\b)[\\w’']+ (is|was|are|were|'s|being|looks?|sounds?|seems?)( (a|an|so|such|such a|really|pretty|totally|just|a bit|kind of|being))* ${INSULT}$`;

  // "I would never take the kids away from you" and "I'm not going to keep the kids from you" deny the thing; they do not threaten it.
  const NEGATED = "\\b(never|not|n't|wouldn'?t|won'?t|didn'?t|don'?t|haven'?t|wasn'?t|isn'?t|no intention)\\b[^.!?\\n]{0,45}\\b(take|keep|taking|keeping) (the |our |my )?(kids|children|baby)";

  const CATEGORIES = [
    {
      id: 'threats', label: 'Threats of violence or harm', laws: ['dfvpa8', 'fla4ab', 'cc334c'],
      help: 'Threats to hurt, kill or harm you, your children, family or others.',
      patterns: [
        W("\\b(i'?ll|i will|gonna|going to|i'?m going to)\\s+(kill|hurt|bash|smash|stab|strangle|choke|shoot|bury|destroy|end)\\s+(you|u|ya|him|her|them|the kids|your)"),
        U("\\byou'?re (dead|gonna die|going to die)\\b", "\\byou'?re dead (right|on|set|serious|tired|wrong|keen|last|centre|center|to me)\\b"),
        // "You're finished." as a whole statement, not "let me know when you're finished" or "once you're finished at work".
        U("\\byou'?re finished(?=\\s*([.!]|\\n|$))", "\\b(when|once|if|until|till|after|as|while|before|whenever|hope|sure|glad|see|know|think|reckon|bet|like|unless)\\b[^.!?\\n]*\\byou'?re finished"),
        W('\\bwatch your back\\b'), W("\\byou('?ll| will) (regret|pay for) (this|it|that)\\b"),
        W("\\b(i'?ll|i will|gonna|going to) make (you|u) (pay|suffer|sorry|regret)\\b"), W('\\bnext time (i|you) won.?t be so lucky\\b'), W('\\bbreak your (neck|legs?|face|jaw)\\b'),
        W("\\bno one (will|would) (find|miss) you\\b"),
      ],
    },
    {
      id: 'selfharm', label: 'Threats of suicide or self-harm used to pressure', laws: ['dfvpa8'],
      help: 'Threatening suicide or self-harm to frighten, torment or control. If someone is in danger, call 000.',
      patterns: [W("\\b(i'?ll|i will|gonna|going to) (kill|hurt) myself\\b"), W("\\b(end it all|end my life|take my (own )?life)\\b"), W("\\byou('?ll| will) be sorry when i'?m (gone|dead)\\b"), W("\\bif you (leave|go)[^.]{0,40}\\b(kill|hurt) myself\\b")],
    },
    {
      id: 'children', label: 'Threats or control involving the children', laws: ['dfvpa11', 'fla4ab', 'fla4ab3', 'fla60cc'],
      help: 'Using the children to threaten, punish or control, refusing agreed time or handovers, or turning the children against a parent.',
      patterns: [
        W("\\byou('?ll| will) never see (the |your |my |our )?(kids|children|son|daughter|baby|them) again\\b"),
        // "I'll take the kids" as a threat, not an offer to take them to school, the park or home.
        U("\\b(i'?ll|i will|gonna|going to) (take|keep) (the |our |my )?(kids|children|baby)\\b", "\\b(take|keep) (the |our |my )?(kids|children|baby) (to|for|out|with me to|swimming|shopping|home|back|over|tonight|tomorrow|today|this (morning|arvo|afternoon|weekend)|so (you|u)|if (you|u)|while (you|u)|busy|entertained|occupied|quiet)\\b|" + NEGATED),
        U("\\b(take|keep|taking|keeping) (the |our |my )?(kids|children|baby) (away|for good|forever|from (you|u)|off (you|u))\\b", NEGATED),
        W("\\b(won'?t|will not|not) (bring|be bringing|return|drop) (them|the kids|the children|him|her) (back|off)\\b"), W("\\bno (more )?(handover|changeover|contact) (today|this week|this weekend|until)\\b"),
        W('\\b(the kids|they) (hate|don.?t want|don.?t love) you\\b'),
        W("\\b(i'?ll|i will|gonna|going to) tell (the kids|the children|the boys|the girls|them) (what (you|u|a|kind)|the truth about|about (you|u|your)|that (you|u|your|their (mum|mom|mother|dad|father)))\\b"),
        W('\\bunfit (mother|father|parent)\\b'),
        W("\\b(call|ring|report you to) (child safety|docs|child services)\\b"),
      ],
    },
    {
      id: 'degrading', label: 'Insults, degrading or derogatory language', laws: ['dfvpa11', 'fla4ab'],
      help: 'Name-calling, humiliation and repeated derogatory taunts aimed at you.',
      patterns: [
        // The insult has to follow a "you" in the same sentence, and not be about the writer or someone else.
        U(`\\b(you|u|ur|you'?re|you are|your|yourself)\\b[^.!?\\n]{0,40}?\\b${INSULT}\\b`, NOT_AIMED, 'match'),
        // A message that is nothing but name-calling: "Pathetic.", "Useless bitch".
        W(`^\\W*(you |u )?((fucking|f'?ing|stupid|dumb|useless|pathetic|lazy|fat|ugly|little|absolute|total|selfish) )*${INSULT}\\W*$`),
        W("\\b(you'?re|ur|you are) (so |such |a |an |being )*(stupid|crazy|insane|fat|ugly|a joke|nothing|nobody|mental|unhinged)\\b"),
        W("\\bno ?one (will|would) (ever )?(believe|want|love) you\\b"), W("\\b(nobody|no one) cares about you\\b"),
      ],
    },
    {
      id: 'monitoring', label: 'Monitoring, tracking or surveillance', laws: ['dfvpa8surv', 'cc334c'],
      help: 'Checking where you are and who you are with, demanding photos or location, reading your phone or accounts, tracking.',
      patterns: [
        WEAK('\\bwhere (are|r) (you|u)\\b'), W('\\bwho (are|were|r) (you|u) (with|talking to|texting|messaging)\\b'), W("\\b(send|share) (me )?(a )?(photo|pic|picture|video) of (where|who)\\b"),
        W('\\b(share|turn on|send me) (your )?(location|live location|find my)\\b'),
        W("\\bi (saw|know) (you|u) (were|was|went) (at|to|with|there|out|in)\\b"), W("\\bi know where (you|u|ya) (are|were|live|work|go|went|have been)\\b"),
        W('\\bi (checked|went through|read|looked at|logged into) your (phone|messages|texts|email|facebook|instagram|account|bank)\\b'),
        // Tracking a person or their things. A bare "tracking" or "GPS" is parcels, maps and "how is the job tracking".
        W("\\b(i'?m|i am|i'?ve been|i have been|i was|i can|i'?ll be|been) (tracking|following) (you|u|your|ur)\\b"),
        W("\\b(track|tracking|tracked) (your|ur) (phone|car|location|iphone|movements)\\b"),
        W("\\b(air ?tag|tile tracker|gps tracker|tracker) (on|in|under|inside) (your|ur|the) (car|bag|phone|keys|handbag)\\b"), W("\\bi (put|hid|have|got) (an? )?(air ?tag|tracker|gps) (on|in|under|inside)\\b"),
        WEAK("\\bwhy (didn'?t|haven'?t|aren'?t|won'?t) (you|u) (answer|answering|answered|reply|replying|replied|respond|responding|responded|pick up|picking up)\\b"),
        W("\\b(your|ur) (location|find my|gps) (is |was )?(off|turned off|disabled)\\b"), W("\\bturn (your |ur )?(location|find my)( back)? on\\b"),
        W("\\b(give|send|tell) me (your |ur )?(phone |email |facebook |instagram )?(passcode|password|pin|login)\\b"),
      ],
    },
    {
      id: 'isolation', label: 'Isolating from family, friends or support', laws: ['dfvpa11', 'fla4ab', 'cc334c'],
      help: 'Stopping you seeing or talking to family, friends, workmates or support services.',
      patterns: [
        W("\\b(you'?re|you are) not (allowed|going) to (see|talk to|go to|visit)\\b"), W("\\b(stay away from|don'?t (talk|speak) to|cut off|stop seeing) (your )?(mum|mom|dad|mother|father|family|friends?|sister|brother|parents)\\b"),
        W('\\bi forbid you\\b'), W("\\b(your )?(family|friends|mum|mom|sister) (are|is) (poison|toxic|against us|the problem)\\b"),
        W("\\byou (can'?t|cannot|won'?t) go (out|to work|anywhere)\\b"),
      ],
    },
    {
      id: 'economic', label: 'Economic or financial control', laws: ['dfvpa12', 'fla4ab2a', 'cc334c'],
      help: 'Controlling money, withholding support, taking pay or cards, stopping work or study, running up debt in your name.',
      patterns: [
        W("\\b(i'?ll|i will|gonna|going to|i'?ve) (cut you off|stop (the |all )?(payments?|money|support|child support)|cancel your (card|account))\\b"),
        W("\\byou (won'?t|will not|wont) get (a cent|anything|a dollar|any money|nothing)\\b"), W("\\b(give|hand) me your (pay|wages|card|pin|password|money)\\b"),
        W("\\b(quit|leave) your (job|work|study|course)\\b"),
        W("\\b(not|never) (paying|giving) (you|u) (a cent|anything|another cent|a dollar)\\b"), W("\\b(not|never) paying (for )?(you|your|ur|child support|the kids|them|a cent|another cent|anything)\\b"),
        W("\\bit'?s my money\\b"),
        // A debt demand with an amount or a threat, not the throwaway "you owe me".
        W("\\byou owe me (\\$?\\d|money\\b|rent\\b)|\\bpay me back or\\b"), W("\\b(froze|closed|emptied|took) (the|our|your) (account|card|savings)\\b"),
        W("\\b(i'?ve|i have|i) (cancelled|canceled|stopped|blocked|frozen|froze) (your|ur|the) (card|account|access|phone)\\b"), W("\\bi('?ll| will)? decide (what|how much) (you|u) (spend|get|buy)\\b"),
        W("\\byou don'?t need (money|a job|your own (money|account))\\b"),
      ],
    },
    {
      id: 'coercion', label: 'Demands, ultimatums and coercion', laws: ['cc334c', 'dfvpa8', 'fla4ab'],
      help: 'Ultimatums, “or else”, deadlines with threatened consequences, demands for obedience.',
      patterns: [
        W('\\bor else\\b'), W("\\b(you (have|got) until|last chance|final warning)\\b"), W("\\bdo (what|as) i (say|tell you)\\b"),
        // "You better…" as a demand, not "which day suits you better" or "hope you're feeling better".
        U("\\byou (better|had better|'d better)\\b", "\\b(suits?|suited|likes?|liked|knows?|knew|serves?|fits?|treats?|feels?|feeling|hear|see|understand|for|than|to|makes?|loves?|helps?)\\s+(you|u) better\\b|\\b(you|u) better\\s*\\?"),
        // "If you don't … I'll …" as a consequence, not "if you don't mind I'll…" or "if you don't, I will" (do it myself).
        U("\\bif you don'?t[^.?!\\n]{0,60}\\b(i'?ll|i will|you'?ll|you will)\\b", "\\bif you don'?t (mind|want|need|feel|like|have|get a chance|hear|know|think|remember|believe me)\\b|\\bif you don'?t,? (then )?i('?ll| will)\\s*$|\\b(let me know|tell me|say so|just say) if you don'?t\\b"),
        W("\\byou('?re| are) (mine|not going anywhere)\\b"),
        W("\\b(answer|pick up|reply to) (me|your phone|my calls?)[ .,!]*(now|right now|immediately)\\b"),
      ],
    },
    {
      id: 'stalking', label: 'Turning up, following or watching', laws: ['dfvpa11', 'cc33a', 'cc334c'],
      help: 'Saying they are outside, coming over uninvited, following or watching you.',
      patterns: [
        W("\\bi'?m (outside|out the front|downstairs|at your (house|place|work|door|mum'?s))\\b"),
        // Coming to the reader's own place. "I'm going to come to the markets" and "I'll come to the shops" are not this.
        W("\\b(i'?ll|i will|gonna|going to) (come|turn up|show up|rock up) (to|at|round to|around to|over to) (your|ur) (house|place|work|home|mum'?s|door|street|unit|apartment)\\b"),
        W("\\b(turn|show|rock) up (at|to) (your|ur) (house|place|work|home|door)\\b"),
        W("\\b(i'?m|i am) coming (over|to yours|to your (house|place|work|home))\\b[^.!?\\n]{0,40}\\b(like it or not|can'?t stop me|try and stop me)\\b"),
        W('\\bi (followed|have been following|was following|watched|have been watching|am watching|been watching) (you|u)\\b'), W("\\b(saw|seen) your car\\b"),
        W("\\bi'?m watching (you|u)\\b"),
      ],
    },
    {
      id: 'property', label: 'Damage to property or harm to pets', laws: ['dfvpa8', 'fla4ab'],
      help: 'Damaging or threatening to damage property, or harming or threatening pets.',
      patterns: [
        W("\\b(i'?ll|i will|gonna|going to|i) (smash|break|burn|wreck|trash|key|destroy|smashed|broke|burnt|burned|wrecked|trashed|keyed) (your|the|ur) (car|phone|stuff|things|house|place|tv|clothes|windows?)\\b"),
        W("\\b(kill|hurt|get rid of|drown|poison) (the|your|ur) (dog|cat|pet|puppy|horse|bird)\\b"),
      ],
    },
    {
      id: 'sexual', label: 'Sexual coercion or image-based abuse', laws: ['dfvpa8', 'fla4ab'],
      help: 'Pressuring for sex or intimate images, or threatening to share intimate images.',
      patterns: [
        W("\\b(send|show) me (nudes|naked|your body|pics of you)\\b"), W("\\b(i'?ll|i will|gonna) (post|share|send|show) (your|the) (nudes|pics|photos|videos|tape)\\b"),
        W('\\byou owe me (sex|it)\\b'),
      ],
    },
    {
      id: 'exposure', label: 'Threats to expose, report or ruin reputation', laws: ['dfvpa11', 'cc334c'],
      help: 'Threatening to tell your employer, family or the public, make false reports, or ruin your reputation.',
      patterns: [
        W("\\b(i'?ll|i will|gonna|going to) (tell|ring|call|email) (everyone|your (boss|work|employer|family|mum|mom|friends))\\b"),
        W("\\b(i'?ll|i will|gonna) (post|put) (it|this|everything) (online|on facebook|on social media|everywhere)\\b"), W("\\b(ruin|destroy) your (life|career|reputation|name)\\b"),
        W("\\b(i'?ll|i will) (make sure|see to it) (you|u) (lose|never)\\b"),
      ],
    },
  ];

  /**
   * Wording in your own messages that MIGHT be a request for contact to stop. These are only candidates
   * shown to the user: phrases like "leave me alone" are often said in passing, so the date used for the
   * "contact after a request to stop" count is always one the user has confirmed (opts.stopTs).
   */
  const STOP_REQUESTS = [
    W("\\b(stop|quit) (contacting|messaging|texting|calling|harassing) me\\b"), W("\\bleave me alone\\b"), W("\\b(do not|don'?t) (contact|message|text|call) me\\b"),
    W("\\b(only )?contact (me )?(only )?(through|via) (my )?(lawyer|solicitor)\\b"), W("\\bno (further )?contact\\b"), W("\\bi (do not|don'?t) want (any )?(more )?contact\\b"),
  ];

  /**
   * Wording the OTHER party may have used to ask for contact to stop or to move to another channel
   * (email, a parenting app, lawyers). Used only for the on-screen "how the other side may read this thread"
   * check, so the user can see requests they may have kept messaging after.
   */
  const CONTACT_REQUESTS = STOP_REQUESTS.concat([
    W("\\b(keep|stick|put|limit) (things|it|this|everything|communication|contact|all communication|all contact|our communication) (to|on|in|by|via|through) (email|writing|the app|the parenting app|text|lawyers|solicitors)\\b"),
    W("\\b(email|message) me (only|instead)\\b"), W("\\b(only|just) (email me|use email|use the app)\\b"),
    W("\\b(use|through|via) (the )?(parenting app|co-?parenting app|ofw|our ?family ?wizard|talking parents|appclose)\\b"),
    W("\\b(talk|speak|go|goes|communicate) (to|through|via) (my )?(lawyer|solicitor)\\b"), W("\\b(stop|quit) (texting|messaging|calling|contacting|emailing)( me)?\\b"),
    W("\\bplease (do not|don'?t|stop)\\b[^.!?\\n]{0,30}\\b(text|texting|message|messaging|call|calling|contact|contacting|come|coming)\\b"),
    W("\\bi('?ve| have)? (already )?asked you (not )?to\\b[^.!?\\n]{0,30}\\b(stop|text|message|call|contact|email)\\b"),
    W("\\b(i'?m|i am|i'?ve|i have) block(ing|ed) (you|your number)\\b"),
  ]);
  function isContactRequest(text) { if (!text) return false; const t = straighten(text); return CONTACT_REQUESTS.some((re) => re.test(t)); }

  const byId = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
  function monthKey(ms) { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }

  // Normalise every pattern to { re (global, so later matches are tried when the first is excluded), unless, scope, weak }.
  for (const c of CATEGORIES) {
    c.patterns = c.patterns.map((p) => {
      const o = p instanceof RegExp ? { re: p } : p;
      return { re: new RegExp(o.re.source, 'gi'), unless: o.unless || null, scope: o.scope || 'sentence', weak: !!o.weak };
    });
  }

  /**
   * Phones type curly apostrophes and quotes by default (I’ll, you’re, “…”). The patterns are written with straight
   * ones, so text is straightened before matching. Each character maps to one character, so positions in the
   * straightened text are positions in the original and the match can be reported in the original's own characters.
   */
  function straighten(text) { return String(text).replace(/[\u2018\u2019\u02BC\u2032`]/g, "'").replace(/[\u201C\u201D]/g, '"'); }

  function sentenceAround(text, index, length) {
    let s = index, e = index + length;
    while (s > 0 && !/[.!?\n]/.test(text[s - 1])) s--;
    while (e < text.length && !/[.!?\n]/.test(text[e])) e++;
    return text.slice(s, e);
  }

  /** First match of one pattern that is not ruled out by its `unless`. `text` is straightened; the match is returned as written in `original`. */
  function firstMatch(p, text, original) {
    p.re.lastIndex = 0;
    let m;
    while ((m = p.re.exec(text))) {
      if (!m[0]) { p.re.lastIndex++; continue; }
      if (!p.unless || !p.unless.test(p.scope === 'match' ? m[0] : sentenceAround(text, m.index, m[0].length))) return (original || text).slice(m.index, m.index + m[0].length);
    }
    return null;
  }

  /**
   * Suggest categories for one message: returns [{cat, match, weak?}] (empty when nothing matched).
   * One hit per category. A specific pattern wins over an everyday phrase; `weak: true` marks a hit that
   * is only an everyday phrase such as "where are you".
   */
  function scanText(original) {
    if (!original) return [];
    const text = straighten(original);
    const hits = [];
    for (const c of CATEGORIES) {
      let weak = null;
      let strong = null;
      for (const p of c.patterns) {
        if (p.weak && weak) continue;
        const match = firstMatch(p, text, original);
        if (!match) continue;
        if (p.weak) weak = { cat: c.id, match, weak: true };
        else { strong = { cat: c.id, match }; break; }
      }
      if (strong || weak) hits.push(strong || weak);
    }
    return hits;
  }

  /**
   * Scan one conversation (messages in time order) for one side's messages.
   *   include(m) → true for a message written by the person being scanned
   *   isReply(m) → true for a message from the other side (it ends a run of everyday phrases)
   * Fills res.hits (id → [{cat, match, run?}]) with the messages put up for review, and res.weak
   * (cat → { total, months: {yyyy-mm: n} }) with the count of everyday phrases. An everyday phrase is
   * only put up for review as part of a run: WEAK_RUN or more within WEAK_WINDOW with no reply between them.
   */
  function scanThread(list, include, isReply, res) {
    res = res || { hits: new Map(), weak: {} };
    const add = (id, hit) => { if (!res.hits.has(id)) res.hits.set(id, []); res.hits.get(id).push(hit); };
    const runs = {};
    const close = (cat) => {
      const r = runs[cat];
      if (r && r.length >= WEAK_RUN) for (const x of r) add(x.id, { cat, match: x.match, run: r.length });
      runs[cat] = [];
    };
    for (const m of list) {
      if (m._call) continue;
      if (isReply(m)) { Object.keys(runs).forEach(close); continue; }
      if (!m.text || (m.flags && m.flags.system) || isReaction(m) || !include(m)) continue;
      for (const h of scanText(m.text)) {
        if (!h.weak) { add(m.id, { cat: h.cat, match: h.match }); continue; }
        const w = res.weak[h.cat] || (res.weak[h.cat] = { total: 0, months: {} });
        w.total++;
        const mk = monthKey(m.ts);
        w.months[mk] = (w.months[mk] || 0) + 1;
        if (runs[h.cat] && runs[h.cat].length && m.ts - runs[h.cat][0].ts > WEAK_WINDOW) close(h.cat);
        (runs[h.cat] || (runs[h.cat] = [])).push({ id: m.id, ts: m.ts, match: h.match });
      }
    }
    Object.keys(runs).forEach(close);
    return res;
  }

  function isStopRequest(text) { if (!text) return false; const t = straighten(text); return STOP_REQUESTS.some((re) => re.test(t)); }

  /**
   * A reaction ("Liked “…”", "Loved “…”") quotes the OTHER person's message. Its text is not the sender's own
   * words, so it is never scanned for behaviour, never treated as a stop request and never counted in a run.
   * iPhones flag reactions; on Android and in exports they arrive as plain text, so the wording is checked too.
   */
  const REACTION_TEXT = /^(Loved|Liked|Disliked|Laughed at|Emphasi[sz]ed|Questioned|Reacted \S{1,12} to|Removed (a |an )?[\w ]{1,20} from) (“|"|an? (image|photo|video|attachment|audio message|link))/;
  function isReaction(it) { return !!(it && ((it.flags && it.flags.reaction) || (typeof it.text === 'string' && REACTION_TEXT.test(it.text)))); }

  /* ---------------------------------------------------------------- pattern analysis */

  const DAY = 86400000;

  /**
   * items: messages and calls involving the other party, sorted by time.
   * isTheirs(item) → true when the other party sent / made it.
   * opts: { order: {served, respondent}, confirmed: Map id→cats[], stopTs: ms the user confirmed they asked for contact to stop }
   *   order.respondent says who the order binds: 'them' (it protects the user), 'me' (the user is the respondent) or 'both'.
   *   Contact is only ever counted against the person the order binds. With no respondent recorded, nothing is counted.
   *   from: 'YYYY-MM-DD' (or ms). Only contact on or after that date is counted, so years of everyday contact
   *   between people who lived together are not presented as a pattern. Stop-request candidates are still
   *   collected from the whole history, because the request may have been made earlier.
   */
  function analyse(allItems, isTheirs, opts) {
    const o = opts || {};
    const from = typeof o.from === 'number' ? o.from : o.from ? new Date(o.from + 'T00:00:00').getTime() : null;
    const items = from ? allItems.filter((it) => it.ts >= from) : allItems;
    const res = {
      from: from || null, excluded: allItems.length - items.length,
      total: items.length, theirs: 0, mine: 0, theirCalls: 0, missedFromThem: 0,
      reactions: 0, months: new Map(), lateNight: [], bursts: [], callBursts: [], stopRequests: [], afterStop: [], orderContacts: [], myOrderContacts: [],
      first: items.length ? items[0].ts : null, last: items.length ? items[items.length - 1].ts : null,
    };
    let run = [];
    let callRun = [];
    const flush = () => { if (run.length >= 5) res.bursts.push({ start: run[0].ts, end: run[run.length - 1].ts, count: run.length, ids: run.map((x) => x.id) }); run = []; };
    const flushCalls = () => { if (callRun.length >= 3) res.callBursts.push({ start: callRun[0].ts, end: callRun[callRun.length - 1].ts, count: callRun.length, ids: callRun.map((x) => x.id) }); callRun = []; };
    const stopTs = typeof o.stopTs === 'number' && o.stopTs > 0 ? o.stopTs : null;
    const served = o.order && o.order.served ? new Date(o.order.served + 'T00:00:00').getTime() : null;
    const respondent = (o.order && o.order.respondent) || '';
    const bindsThem = respondent === 'them' || respondent === 'both';
    const bindsMe = respondent === 'me' || respondent === 'both';

    for (const it of items) {
      const theirs = isTheirs(it);
      const mk = monthKey(it.ts);
      if (!res.months.has(mk)) res.months.set(mk, { theirs: 0, mine: 0, flagged: 0, calls: 0 });
      const m = res.months.get(mk);
      if (it._call) {
        if (theirs) {
          res.theirCalls++; m.calls++;
          if (!it.answered && !it.duration) res.missedFromThem++;
          if (callRun.length && it.ts - callRun[callRun.length - 1].ts > 30 * 60000) flushCalls();
          callRun.push(it);
        }
      } else if (theirs) {
        res.theirs++; m.theirs++;
        if (isReaction(it)) res.reactions++; // a tap on a message is not a message in a run or a late-night message
        else {
          if (run.length && it.ts - run[run.length - 1].ts > 60 * 60000) flush();
          run.push(it);
          const h = new Date(it.ts).getHours();
          if (h >= 23 || h < 5) res.lateNight.push(it.id);
        }
      } else {
        res.mine++; m.mine++;
        flush();
      }
      if (theirs && stopTs && it.ts > stopTs) res.afterStop.push(it.id);
      if (served && it.ts >= served) {
        if (theirs && bindsThem) res.orderContacts.push(it.id);
        if (!theirs && bindsMe && !(it.flags && it.flags.system)) res.myOrderContacts.push(it.id);
      }
      const cats = o.confirmed && o.confirmed.get(it.id);
      if (cats && cats.length) m.flagged++;
    }
    flush(); flushCalls();
    for (const it of allItems) if (!it._call && it.fromMe && !isReaction(it) && isStopRequest(it.text)) res.stopRequests.push(it.id); // candidates for the user to confirm
    res.stop = stopTs ? { ts: stopTs } : null;
    res.monthList = [...res.months.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => Object.assign({ month: k }, v));

    // Escalation: compare behaviour the user CONFIRMED in the most recent three months with the three before.
    // Message volume plays no part, and nothing is said unless there are confirmed items to compare.
    const ml = res.monthList;
    res.trend = null;
    if (ml.length >= 4) {
      const recent = ml.slice(-3).reduce((n, x) => n + x.flagged, 0);
      const before = ml.slice(-6, -3).reduce((n, x) => n + x.flagged, 0);
      if (recent + before >= 2) res.trend = recent > before * 1.5 ? 'increasing' : recent < before / 1.5 ? 'decreasing' : 'steady';
    }
    return res;
  }

  const SUPPORT = [
    { name: 'Police, ambulance, fire (emergency)', phone: '000' },
    { name: 'DVConnect Womensline (24/7, Qld)', phone: '1800 811 811' },
    { name: 'DVConnect Mensline (9am–midnight, Qld)', phone: '1800 600 636' },
    { name: '1800RESPECT (24/7, national)', phone: '1800 737 732' },
    { name: 'Policelink (non-urgent police)', phone: '131 444' },
  ];

  const DISCLAIMER = 'ThreadKeeper highlights possible indicators by matching words and patterns. It does not decide whether any conduct is domestic or family violence or breaks any law, and it can miss things or flag innocent messages. The law summaries are plain-English summaries of Queensland and Commonwealth law, not the statutory text, and are not legal advice: check the current authorised legislation and get advice from a lawyer.';

  window.TK = window.TK || {};
  window.TK.legal = { LAWS, CATEGORIES, byId, scanText, scanThread, WEAK_RUN, isStopRequest, isContactRequest, isReaction, analyse, SUPPORT, DISCLAIMER, monthKey, DAY };
})();
