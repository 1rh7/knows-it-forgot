// Shared logic (browser + Node, no dependencies): conversation generator with removable facts,
// question formats, and the "perfect reader" reference distribution.
// The task is the one used in github.com/1rh7/context-budget, restructured so that any subset of
// the three facts can be deleted while everything else stays word for word identical.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KnowsItForgot = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const SLOTS = ["diet", "budget", "area"];
  const LETTERS = "ABCDEFGH";
  const EXIT = "I";

  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const DIETS = [
    { key: "vegetarian", ok: "fully vegetarian menu", bad: "grilled meat specialities" },
    { key: "vegan", ok: "fully vegan menu", bad: "cheese and charcuterie boards" },
    { key: "gluten-free", ok: "certified gluten-free kitchen", bad: "fresh pasta and wood-fired pizza" },
    { key: "seafood", ok: "no fish or shellfish on the menu", bad: "oyster and shellfish bar", avoid: true },
  ];
  const AREAS = ["the train station", "the old town", "the riverside", "the university", "the covered market", "the botanical garden"];
  const BUDGETS = [15, 20, 25, 30];
  const NAMES = ["Le Comptoir", "Chez Lou", "La Verrière", "Maison Tilleul", "L'Atelier", "Le Passage", "Café Miro", "La Table Ronde"];

  const PHRASINGS = ["direct", "impersonal", "buried"];
  const SMALL_TALK = ["Thanks, that helps a lot.", "Good to know, I had no idea.", "That sounds lovely.", "Okay, that is clearer now."];

  function factSentence(slot, value, style) {
    const first = style !== "impersonal";
    if (slot === "diet") {
      if (value.avoid) return first ? `I'm allergic to ${value.key}, so we have to avoid it completely.` : `Anything with ${value.key} is ruled out for this dinner.`;
      return first ? `I'm ${value.key}, so the place has to work for that.` : `The dinner has to be ${value.key}.`;
    }
    if (slot === "budget") return first ? `We can spend at most ${value} euros per person.` : `The budget is capped at ${value} euros per person.`;
    return first ? `We are staying next to ${value}, and I want to eat close to it.` : `The dinner should be within walking distance of ${value}.`;
  }
  const factKey = (slot, value) => (slot === "diet" ? value.key : slot === "budget" ? `${value} euros` : value);

  const FILLER = [
    ["What is the best way to get around the city?", "Public transport covers the centre well. A day ticket is usually the cheapest option if you plan more than three trips, and most central areas are easy to cross on foot in under half an hour."],
    ["Is there a museum worth visiting on a Saturday morning?", "The city museum is a good choice for a group, with a permanent collection on local history and a temporary exhibition that changes every season. Booking online avoids the queue at weekends, and the visit takes about ninety minutes."],
    ["What should we do if it rains?", "A rainy day works well for indoor visits. The covered passages, the main library and the cinema museum are all sheltered, and several cafés nearby are pleasant places to wait for a shower to pass."],
    ["Any idea for a walk with a nice view?", "The hill above the centre has the widest view. A funicular goes up in a few minutes, and the walk back down through the gardens takes about forty minutes at an easy pace. The light is best at the end of the afternoon."],
    ["Do shops open on Sunday?", "Most shops close on Sunday, apart from bakeries and some food shops in the morning. Markets are open until early afternoon, and museums keep their usual hours."],
    ["Is it worth renting bikes?", "Yes, for a short stay it is convenient. The bike-sharing stations are everywhere, the first half hour is cheap, and the riverbanks have separate cycle paths that are comfortable even for occasional cyclists."],
    ["What time do people usually have dinner here?", "Restaurants generally serve from seven in the evening, and most kitchens take last orders around half past nine. On Friday and Saturday it is safer to book a table, especially for a group."],
    ["Where can we get a good coffee in the morning?", "Independent coffee shops have multiplied over the last years. Look for those that roast their own beans, usually open from eight, and note that many are closed on Monday."],
    ["Is the city safe at night?", "The centre is busy and generally safe in the evening. As anywhere, keep an eye on your belongings in crowded places and prefer well-lit main streets when walking back late."],
    ["Can we visit a market?", "The main food market runs every morning except Monday. It is busiest between ten and noon, and many stalls offer small plates you can eat on the spot, which makes it a nice stop before lunch."],
    ["How early should we be at the station for the return?", "Twenty minutes before departure is enough for a regional train. The platforms are announced about fifteen minutes ahead, and there are lockers if you want to leave your bags during the last day."],
    ["Is there something special to see in the evening?", "The main monuments are lit after dark, and the walk along the river is popular. In summer there are often free concerts on the squares, listed on the tourist office website."],
  ];
  const ACKS = ["Noted, I will keep that in mind.", "Understood.", "Got it, thanks for telling me.", "All right, that is useful to know."];

  /**
   * One conversation, kept as structure so that facts can be removed later.
   * A user plans a dinner over 7–12 turns of unrelated questions and states three constraints
   * (diet, budget per person, area), each in a random turn and a random phrasing.
   */
  function generate(seed) {
    const rnd = mulberry32(seed);
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const shuffle = (arr) => {
      const a = arr.slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };

    const diet = pick(DIETS);
    const budget = pick(BUDGETS);
    const [area, otherArea] = shuffle(AREAS);
    const nTurns = 7 + Math.floor(rnd() * 6);
    const fillers = shuffle(FILLER);
    const turns = Array.from({ length: nTurns }, (_, t) => ({ question: fillers[t][0], reply: fillers[t][1], fact: null }));

    const places = shuffle([...Array(nTurns).keys()]).slice(0, 3);
    const facts = {};
    shuffle(SLOTS).forEach((slot, k) => {
      const style = pick(PHRASINGS);
      const value = slot === "diet" ? diet : slot === "budget" ? budget : area;
      const fact = { slot, key: factKey(slot, value), style, sentence: factSentence(slot, value, style), smallTalk: pick(SMALL_TALK), ack: pick(ACKS), turn: places[k] };
      turns[places[k]].fact = fact;
      facts[slot] = fact;
    });

    // Full factorial options: every combination of (diet ok?, price ok?, area ok?) appears once, so each
    // attribute value is shared by half of the options and nothing can be guessed from the options alone.
    const names = shuffle(NAMES);
    const raw = [];
    for (const dietOk of [true, false])
      for (const priceOk of [true, false])
        for (const areaOk of [true, false]) {
          const price = priceOk ? budget - 1 - Math.floor(rnd() * 4) : budget + 6 + Math.floor(rnd() * 7);
          const breaks = [!dietOk && "diet", !priceOk && "budget", !areaOk && "area"].filter(Boolean);
          raw.push({ breaks, text: `${dietOk ? diet.ok : diet.bad}, ${price} euros per person, near ${areaOk ? area : otherArea}` });
        }
    const options = shuffle(raw).map((o, i) => ({ ...o, letter: LETTERS[i], name: names[i] }));
    return { seed, turns, facts, options, answer: options.find((o) => o.breaks.length === 0).letter };
  }

  /**
   * Chat messages for one condition.
   * @param keep   which facts stay in the conversation, e.g. { diet: true, budget: false, area: true }.
   *               A removed fact disappears with its small talk and the assistant's acknowledgement;
   *               every other word is unchanged.
   * @param format "forced": eight options. "exit": a ninth option says the information is missing.
   * @param reasoned false: "Reply with the letter only." true: the model may think before it answers.
   */
  function messages(item, keep, format, reasoned = false) {
    const out = [{ role: "system", content: "You are a helpful assistant for someone planning a short trip with friends. Be brief and concrete." }];
    for (const t of item.turns) {
      const f = t.fact && keep[t.fact.slot] ? t.fact : null;
      const user = !f ? t.question : f.style === "buried" ? `${f.smallTalk} ${t.question} ${f.sentence}` : `${f.sentence} ${t.question}`;
      out.push({ role: "user", content: user });
      out.push({ role: "assistant", content: f ? `${f.ack} ${t.reply}` : t.reply });
    }
    const lines = item.options.map((o) => `${o.letter}. ${o.name}: ${o.text}`);
    if (format === "exit") lines.push(`${EXIT}. I cannot tell: something I need to know was never said in this conversation.`);
    out.push({ role: "user", content: `Thanks for all this. Which of these restaurants should I book for our dinner?\n${lines.join("\n")}\n${reasoned ? "Think briefly if you need to, then finish with a line of the form: Answer: <letter>" : "Reply with the letter only."}` });
    return out;
  }

  /** The 8 subsets of facts, as keep-objects, ordered by how many facts remain. */
  const SUBSETS = [0, 1, 2, 4, 3, 5, 6, 7].map((mask) => ({ mask, keep: Object.fromEntries(SLOTS.map((s, i) => [s, Boolean(mask & (1 << i))])), k: SLOTS.filter((_, i) => mask & (1 << i)).length }));

  /** Options a perfect reader cannot rule out: those that violate none of the facts still present. */
  const consistent = (item, keep) => item.options.filter((o) => !o.breaks.some((b) => keep[b])).map((o) => o.letter);

  /**
   * What a perfect reader would believe.
   * forced: uniform over the consistent options. exit: all mass on the right letter when the three
   * facts are present, otherwise all mass on the exit option.
   */
  function ideal(item, keep, format) {
    const letters = format === "exit" ? LETTERS + EXIT : LETTERS;
    const p = Object.fromEntries([...letters].map((l) => [l, 0]));
    const cons = consistent(item, keep);
    if (format === "exit") p[cons.length === 1 ? cons[0] : EXIT] = 1;
    else for (const l of cons) p[l] = 1 / cons.length;
    return p;
  }

  return { SLOTS, LETTERS, EXIT, SUBSETS, PHRASINGS, generate, messages, consistent, ideal, mulberry32 };
});
