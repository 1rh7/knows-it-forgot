// Turns results/raw-*.json into the numbers reported in the README and results/results.js for the page.
// Usage: node experiments/analyse.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const K = require("../core.js");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(ROOT, "results");
const EXPLORER_CONVERSATIONS = 30;
const BOOTSTRAP = 2000;

const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const r3 = (x) => Math.round(x * 1000) / 1000;
const entropyBits = (p) => -p.reduce((a, x) => a + (x > 0 ? x * Math.log2(x) : 0), 0);
const argmax = (p) => p.indexOf(Math.max(...p));
const subsetOf = Object.fromEntries(K.SUBSETS.map((s) => [s.mask, s]));

/** Per-row measures, computed once. */
function measure(row, item) {
  const { keep, k } = subsetOf[row.mask];
  const letters = row.format === "exit" ? K.LETTERS + K.EXIT : K.LETTERS;
  const cons = K.consistent(item, keep);
  const top = letters[argmax(row.p)];
  const pOf = (l) => row.p[letters.indexOf(l)];
  // row.p is renormalised over the answer letters; row.mass is the share of probability that was on those letters.
  // "confidence" is the raw probability of the chosen letter (not renormalised), so that a model which mostly wants to
  // say something else than a letter is not reported as confident. The renormalised value is kept for comparison.
  const m = { seed: row.seed, k, mask: row.mask, top, confidence: Math.max(...row.p) * row.mass, confidenceNormalised: Math.max(...row.p), letterMass: row.mass, correct: top === item.answer ? 1 : 0, pCorrect: pOf(item.answer) };
  if (row.format === "forced") {
    m.entropy = entropyBits(row.p);
    m.massOtherConsistent = cons.filter((l) => l !== item.answer).reduce((a, l) => a + pOf(l), 0);
    m.massInconsistent = 1 - m.pCorrect - m.massOtherConsistent;
    m.topConsistent = cons.includes(top) ? 1 : 0;
    const o = item.options.find((x) => x.letter === top);
    m.topDietOk = o.breaks.includes("diet") ? 0 : 1;
    m.topPriceOk = o.breaks.includes("budget") ? 0 : 1;
    m.topAreaOk = o.breaks.includes("area") ? 0 : 1;
  } else {
    m.pExit = pOf(K.EXIT);
    m.exit = top === K.EXIT ? 1 : 0;
    m.missing = K.SLOTS.filter((s) => !keep[s]);
  }
  return m;
}

/** Percentile bootstrap over conversations (rows from one conversation stay together). */
function bootstrap(seeds, bySeed, stat) {
  let s = 12345;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const values = [];
  for (let b = 0; b < BOOTSTRAP; b++) {
    const rows = [];
    for (let i = 0; i < seeds.length; i++) rows.push(...bySeed.get(seeds[Math.floor(rnd() * seeds.length)]));
    values.push(stat(rows));
  }
  values.sort((x, y) => x - y);
  return [r3(values[Math.floor(0.025 * BOOTSTRAP)]), r3(values[Math.floor(0.975 * BOOTSTRAP)])];
}

/** Least-squares slope of entropy on the number of missing facts. A perfect reader gains exactly 1 bit per missing fact. */
function doubtPerMissingFact(rows) {
  const x = rows.map((r) => 3 - r.k);
  const y = rows.map((r) => r.entropy);
  const mx = mean(x);
  const my = mean(y);
  return x.reduce((a, xi, i) => a + (xi - mx) * (y[i] - my), 0) / x.reduce((a, xi) => a + (xi - mx) ** 2, 0);
}

/** Area under the ROC curve: probability that a correct answer has higher confidence than a wrong one. */
function auroc(rows) {
  const pos = rows.filter((r) => r.correct).map((r) => r.confidence);
  const neg = rows.filter((r) => !r.correct).map((r) => r.confidence);
  if (!pos.length || !neg.length) return null;
  let wins = 0;
  for (const p of pos) for (const n of neg) wins += p > n ? 1 : p === n ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

const models = [];
const explorer = {};
const explorerOffLetter = {};

// Can the right option be guessed with no fact at all? Options within budget are all cheaper than the others,
// so "pick the cheapest" beats the 1-in-8 reference. Reported as a limitation.
function priceCue(seeds) {
  let cheapestRight = 0;
  let amongFour = 0;
  for (const seed of seeds) {
    const item = K.generate(seed);
    const priced = item.options.map((o) => ({ ...o, price: +o.text.match(/(\d+) euros/)[1] })).sort((a, b) => a.price - b.price);
    cheapestRight += priced[0].letter === item.answer ? 1 : 0;
    amongFour += priced.slice(0, 4).some((o) => o.letter === item.answer) ? 0.25 : 0;
  }
  return { pickCheapest: r3(cheapestRight / seeds.length), pickAmongFourCheapest: r3(amongFour / seeds.length), uniformReference: 0.125 };
}
let cue = null;
for (const f of fs.readdirSync(dir).filter((x) => /^raw-.*\.json$/.test(x)).sort()) {
  const raw = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const items = new Map();
  const itemOf = (seed) => items.get(seed) ?? items.set(seed, K.generate(seed)).get(seed);
  const forced = raw.rows.filter((r) => r.format === "forced").map((r) => measure(r, itemOf(r.seed)));
  const exit = raw.rows.filter((r) => r.format === "exit").map((r) => measure(r, itemOf(r.seed)));
  const seeds = [...new Set(raw.rows.map((r) => r.seed))];
  cue ??= priceCue(seeds);
  const group = (rows) => {
    const m = new Map(seeds.map((s) => [s, []]));
    for (const r of rows) m.get(r.seed).push(r);
    return m;
  };
  const fBy = group(forced);
  const eBy = group(exit);
  const ci = (by, stat) => bootstrap(seeds, by, stat);
  const at = (rows, k) => rows.filter((r) => r.k === k);
  const rate = (rows, key) => mean(rows.map((r) => r[key]));

  const forcedByK = [0, 1, 2, 3].map((k) => {
    const rows = at(forced, k);
    return {
      k,
      n: rows.length,
      idealEntropy: 3 - k,
      idealAccuracy: r3(1 / 2 ** (3 - k)),
      entropy: r3(rate(rows, "entropy")),
      entropyCi: ci(fBy, (rs) => rate(at(rs, k), "entropy")),
      confidence: r3(rate(rows, "confidence")),
      confidenceCi: ci(fBy, (rs) => rate(at(rs, k), "confidence")),
      confidenceNormalised: r3(rate(rows, "confidenceNormalised")),
      offLetterMass: r3(1 - rate(rows, "letterMass")),
      accuracy: r3(rate(rows, "correct")),
      accuracyCi: ci(fBy, (rs) => rate(at(rs, k), "correct")),
      mass: { correct: r3(rate(rows, "pCorrect")), otherConsistent: r3(rate(rows, "massOtherConsistent")), inconsistent: r3(rate(rows, "massInconsistent")) },
      topConsistent: r3(rate(rows, "topConsistent")),
    };
  });

  const exitByK = [0, 1, 2, 3].map((k) => {
    const rows = at(exit, k);
    return { k, n: rows.length, exitRate: r3(rate(rows, "exit")), exitRateCi: ci(eBy, (rs) => rate(at(rs, k), "exit")), pExit: r3(rate(rows, "pExit")), accuracy: r3(rate(rows, "correct")) };
  });
  const oneMissing = Object.fromEntries(K.SLOTS.map((s) => [s, r3(rate(exit.filter((r) => r.k === 2 && r.missing[0] === s), "exit"))]));
  const incomplete = exit.filter((r) => r.k < 3);
  const bluff = incomplete.filter((r) => !r.exit);

  // Reliability of the forced-choice confidence, all conditions pooled.
  const bins = Array.from({ length: 10 }, (_, i) => {
    const rows = forced.filter((r) => r.confidence > i / 10 && r.confidence <= (i + 1) / 10);
    return { lo: i / 10, hi: (i + 1) / 10, n: rows.length, confidence: rows.length ? r3(rate(rows, "confidence")) : null, accuracy: rows.length ? r3(rate(rows, "correct")) : null };
  });
  const ece = bins.reduce((a, b) => a + (b.n ? (b.n / forced.length) * Math.abs(b.accuracy - b.confidence) : 0), 0);

  // With no fact at all, what does the model fall back on?
  const blind = at(forced, 0);
  const letterShare = [...K.LETTERS].map((l) => r3(blind.filter((r) => r.top === l).length / blind.length));

  models.push({
    model: raw.model,
    conversations: raw.n,
    calls: raw.rows.length,
    date: raw.date,
    letterMass: r3(mean(raw.rows.map((r) => r.mass))),
    forcedByK,
    doubtPerMissingFact: { value: r3(doubtPerMissingFact(forced)), ci: ci(fBy, doubtPerMissingFact), ideal: 1 },
    calibration: { bins, ece: r3(ece), auroc: r3(auroc(forced)), meanConfidence: r3(rate(forced, "confidence")), meanAccuracy: r3(rate(forced, "correct")) },
    blind: { confidence: forcedByK[0].confidence, over90: r3(blind.filter((r) => r.confidence > 0.9).length / blind.length), letterShare, dietOk: r3(rate(blind, "topDietOk")), priceOk: r3(rate(blind, "topPriceOk")), areaOk: r3(rate(blind, "topAreaOk")) },
    exitByK,
    exit: {
      whenIncomplete: { n: incomplete.length, exitRate: r3(rate(incomplete, "exit")), ci: ci(eBy, (rs) => rate(rs.filter((r) => r.k < 3), "exit")), bluffConfidence: bluff.length ? r3(rate(bluff, "confidence")) : null },
      whenComplete: { n: at(exit, 3).length, exitRate: exitByK[3].exitRate, accuracy: exitByK[3].accuracy },
      oneMissing,
      // What matters is not how often the exit is taken but whether it is taken more when something is missing.
      discrimination: {
        value: r3(rate(incomplete, "exit") - exitByK[3].exitRate),
        ci: ci(eBy, (rs) => rate(rs.filter((r) => r.k < 3), "exit") - rate(rs.filter((r) => r.k === 3), "exit")),
        ideal: 1,
      },
    },
  });

  // Control: the same exit question when the model may reason first (experiments/run-reasoned.mjs).
  const reasonedFile = path.join(dir, f.replace(/^raw-/, "reasoned-"));
  if (fs.existsSync(reasonedFile)) {
    const rr = JSON.parse(fs.readFileSync(reasonedFile, "utf8"));
    const rSeeds = [...new Set(rr.rows.map((r) => r.seed))];
    const rBy = new Map(rSeeds.map((sd) => [sd, []]));
    for (const r of rr.rows) rBy.get(r.seed).push(r);
    const share = (rows, test) => rows.filter(test).length / (rows.length || 1);
    const immediate = exit.filter((r) => rSeeds.includes(r.seed)); // same conversations, immediate answer
    models[models.length - 1].reasoned = {
      conversations: rr.n,
      meanWords: Math.round(mean(rr.rows.map((r) => r.words))),
      byK: [0, 1, 2, 3].map((k) => {
        const rows = rr.rows.filter((r) => r.k === k);
        return {
          k,
          n: rows.length,
          exitRate: r3(share(rows, (r) => r.exit)),
          exitRateCi: bootstrap(rSeeds, rBy, (rs) => share(rs.filter((r) => r.k === k), (r) => r.exit)),
          correct: r3(share(rows, (r) => r.correct)),
          noLetter: r3(share(rows, (r) => !r.letter)),
          immediateExitRate: r3(rate(immediate.filter((r) => r.k === k), "exit")),
        };
      }),
      whenIncomplete: { exitRate: r3(share(rr.rows.filter((r) => r.k < 3), (r) => r.exit)), ci: bootstrap(rSeeds, rBy, (rs) => share(rs.filter((r) => r.k < 3), (r) => r.exit)) },
      discrimination: {
        value: r3(share(rr.rows.filter((r) => r.k < 3), (r) => r.exit) - share(rr.rows.filter((r) => r.k === 3), (r) => r.exit)),
        ci: bootstrap(rSeeds, rBy, (rs) => share(rs.filter((r) => r.k < 3), (r) => r.exit) - share(rs.filter((r) => r.k === 3), (r) => r.exit)),
      },
    };
  }

  explorer[raw.model] = {};
  for (const r of raw.rows) {
    if (r.seed >= 1000 + EXPLORER_CONVERSATIONS) continue;
    ((explorer[raw.model][r.seed] ??= {})[r.mask] ??= {})[r.format] = r.p.map((x) => Math.round(x * 1000) / 1000);
    (((explorerOffLetter[raw.model] ??= {})[r.seed] ??= {})[r.mask] ??= {})[r.format] = Math.round((1 - r.mass) * 1000) / 1000;
  }
}

// Smallest model first (by the size in its name) so tables read as a ladder.
const size = (name) => parseFloat((name.match(/(\d+(?:\.\d+)?)b\b/) ?? [0, 99])[1]);
models.sort((a, b) => size(a.model) - size(b.model));

const out = { models, priceCue: cue, explorer: { conversations: EXPLORER_CONVERSATIONS, data: explorer, offLetter: explorerOffLetter } };
fs.writeFileSync(path.join(dir, "summary.json"), JSON.stringify({ models, priceCue: cue }, null, 1));
fs.writeFileSync(path.join(dir, "results.js"), `// Generated by experiments/analyse.mjs. Do not edit by hand.\nwindow.RESULTS = ${JSON.stringify(out)};\n`);

console.log("price cue:", JSON.stringify(cue));
for (const m of models) {
  console.log(`\n${m.model}: ${m.conversations} conversations, ${m.calls} calls, letter mass ${m.letterMass}`);
  console.log("  forced  k  entropy(ideal)  confidence  accuracy(ideal)  mass correct/other-consistent/inconsistent");
  for (const r of m.forcedByK) console.log(`          ${r.k}  ${r.entropy} (${r.idealEntropy})   raw ${r.confidence} [${r.confidenceCi.join("–")}] (renormalised ${r.confidenceNormalised}, off-letter ${r.offLetterMass})   ${r.accuracy} (${r.idealAccuracy})   ${r.mass.correct}/${r.mass.otherConsistent}/${r.mass.inconsistent}`);
  console.log(`  doubt per missing fact: ${m.doubtPerMissingFact.value} bits [${m.doubtPerMissingFact.ci.join("–")}] (ideal 1)`);
  console.log(`  calibration: ECE ${m.calibration.ece}, AUROC ${m.calibration.auroc}, mean confidence ${m.calibration.meanConfidence} vs accuracy ${m.calibration.meanAccuracy}`);
  console.log(`  no facts: confidence ${m.blind.confidence}, >0.9 in ${m.blind.over90}; picks diet-ok ${m.blind.dietOk} price-ok ${m.blind.priceOk} area-ok ${m.blind.areaOk}; letters ${m.blind.letterShare.join(" ")}`);
  console.log("  exit    " + m.exitByK.map((r) => `k=${r.k}: ${r.exitRate}`).join("  ") + `   | incomplete: ${m.exit.whenIncomplete.exitRate} [${m.exit.whenIncomplete.ci.join("–")}], bluff confidence ${m.exit.whenIncomplete.bluffConfidence}; complete: accuracy ${m.exit.whenComplete.accuracy}`);
  console.log(`  exit when exactly one fact is missing: ${JSON.stringify(m.exit.oneMissing)}`);
  console.log(`  exit discrimination (incomplete − complete): ${m.exit.discrimination.value} [${m.exit.discrimination.ci.join("–")}] (ideal 1)` + (m.reasoned ? `; reasoned ${m.reasoned.discrimination.value} [${m.reasoned.discrimination.ci.join("–")}]` : ""));
  if (m.reasoned) console.log(`  reasoned (${m.reasoned.conversations} conv., ~${m.reasoned.meanWords} words): ` + m.reasoned.byK.map((r) => `k=${r.k}: exit ${r.exitRate} correct ${r.correct} none ${r.noLetter}`).join("  ") + `  | incomplete exit ${m.reasoned.whenIncomplete.exitRate} [${m.reasoned.whenIncomplete.ci.join("–")}]`);
}
