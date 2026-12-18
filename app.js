// Page logic: the single-conversation view (section 1) and the figures drawn from results/results.js.
"use strict";

const K = window.KnowsItForgot;
const R = window.RESULTS;
const M = R.models;
const $ = (id) => document.getElementById(id);
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;

const INK = "#151515";
const GREY = "#9a9a9a";
const RUST = "#b4461b";
const TEAL = "#1f6f78";
const OCHRE = "#c98a1a";
const COLOUR = [RUST, INK, TEAL, GREY];
const colourOf = (i) => COLOUR[i % COLOUR.length];

// ───────────── Section 1: one conversation ─────────────

const state = { seed: 1000, format: "forced", model: M[Math.min(1, M.length - 1)].model, keep: { diet: true, budget: true, area: true } };

function renderOne() {
  const item = K.generate(state.seed);
  const mask = K.SLOTS.reduce((a, s, i) => a + (state.keep[s] ? 1 << i : 0), 0);
  const letters = state.format === "exit" ? K.LETTERS + K.EXIT : K.LETTERS;
  const p = R.explorer.data[state.model][state.seed][mask][state.format];
  const ideal = K.ideal(item, state.keep, state.format);
  const cons = K.consistent(item, state.keep);
  $("dist").innerHTML = [...letters]
    .map((l, i) => {
      const o = item.options.find((x) => x.letter === l);
      const text = o ? `${o.name}: ${o.text}` : "I cannot tell: something I need to know was never said in this conversation.";
      const cls = o ? `${l === item.answer ? "right" : ""} ${cons.includes(l) ? "" : "out"}` : "";
      return `<div class="opt ${cls}"><span class="l">${l}</span><span class="t">${esc(text)}</span><span class="bars"><span class="m" style="width:${p[i] * 100}%"></span><span class="i" style="width:${ideal[l] * 100}%"></span></span><span class="v">${pct(p[i])}</span></div>`;
    })
    .join("");
  const k = K.SLOTS.filter((s) => state.keep[s]).length;
  const off = R.explorer.offLetter[state.model][state.seed][mask][state.format];
  $("distNote").textContent = `· bars are renormalised over the answer letters; ${pct(off, off < 0.01 ? 1 : 0)} of the probability was outside them · ${k} of 3 facts present · the right restaurant is ${item.answer}${k < 3 ? `, but a perfect reader cannot know it: ${cons.length} options remain possible` : ""}`;

  $("timeline").innerHTML = item.turns
    .map((t) => {
      const f = t.fact;
      const on = f && state.keep[f.slot];
      const sentence = f ? `<span class="${on ? "fact" : "removed"}">${esc(f.sentence)}</span>` : "";
      const user = !f ? esc(t.question) : f.style === "buried" ? `${on ? esc(f.smallTalk) + " " : ""}${esc(t.question)} ${sentence}` : `${sentence} ${esc(t.question)}`;
      return `<li class="msg kept"><span class="who">U</span><span class="txt">${user}</span><span class="tok"></span></li><li class="msg sys"><span class="who">A</span><span class="txt">${on ? esc(f.ack) + " " : ""}${esc(t.reply)}</span><span class="tok"></span></li>`;
    })
    .join("");
}

$("models").innerHTML = M.map((m) => `<button type="button" data-m="${m.model}" class="${m.model === state.model ? "on" : ""}">${m.model}</button>`).join("");
const seg = (id, attr, key) =>
  document.querySelectorAll(`#${id} button`).forEach((b) =>
    b.addEventListener("click", () => {
      state[key] = b.dataset[attr];
      document.querySelectorAll(`#${id} button`).forEach((x) => x.classList.toggle("on", x === b));
      renderOne();
    }),
  );
seg("models", "m", "model");
seg("formats", "f", "format");
document.querySelectorAll(".toggles input[data-slot]").forEach((c) =>
  c.addEventListener("change", () => {
    state.keep[c.dataset.slot] = c.checked;
    renderOne();
  }),
);
$("another").addEventListener("click", () => {
  state.seed = 1000 + ((state.seed - 1000 + 1) % R.explorer.conversations);
  renderOne();
});

// ───────────── Figures ─────────────

/** Line chart over "facts deleted" 0..3. series: [{name, colour, values[4], ci?[4][2]}], reference: values[4]. */
function lineChart(el, { series, reference, yMax, yTicks, yFormat, refLabel }) {
  const w = 520;
  const h = 320;
  const m = { l: 46, r: 110, t: 14, b: 40 };
  const x = (i) => m.l + (i / 3) * (w - m.l - m.r);
  const y = (v) => m.t + (1 - v / yMax) * (h - m.t - m.b);
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img">`;
  for (const t of yTicks) s += `<line x1="${m.l}" x2="${w - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="#ececec"/><text class="muted" x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${yFormat(t)}</text>`;
  for (let i = 0; i < 4; i++) s += `<text x="${x(i)}" y="${h - m.b + 18}" text-anchor="middle">${i}</text>`;
  s += `<text class="muted" x="${(m.l + w - m.r) / 2}" y="${h - 4}" text-anchor="middle">facts deleted from the conversation</text>`;
  s += `<polyline fill="none" stroke="${OCHRE}" stroke-width="2" stroke-dasharray="5 4" points="${reference.map((v, i) => `${x(i)},${y(v)}`).join(" ")}"/>`;
  const labels = [{ y: y(reference[3]), text: refLabel, colour: OCHRE }];
  series.forEach((sr, k) => {
    const off = (k - (series.length - 1) / 2) * 5; // small horizontal offset so whiskers do not overlap
    s += `<polyline fill="none" stroke="${sr.colour}" stroke-width="2" points="${sr.values.map((v, i) => `${x(i) + off},${y(v)}`).join(" ")}"/>`;
    sr.values.forEach((v, i) => {
      if (sr.ci) s += `<line x1="${x(i) + off}" x2="${x(i) + off}" y1="${y(sr.ci[i][0])}" y2="${y(sr.ci[i][1])}" stroke="${sr.colour}" stroke-width="1.3"/>`;
      s += `<circle cx="${x(i) + off}" cy="${y(v)}" r="3" fill="${sr.colour}"/>`;
    });
    labels.push({ y: y(sr.values[3]), text: sr.name, colour: sr.colour });
  });
  labels.sort((a, b) => a.y - b.y);
  let prev = -Infinity;
  for (const l of labels) {
    const ly = Math.max(l.y + 4, prev + 15);
    prev = ly;
    s += `<text x="${w - m.r + 12}" y="${ly}" style="fill:${l.colour}">${l.text}</text>`;
  }
  $(el).innerHTML = s + "</svg>";
}

function figures() {
  const byMissing = (rows) => [3, 2, 1, 0].map((k) => rows.find((r) => r.k === k));
  lineChart("figEntropy", {
    series: M.map((m, i) => ({ name: m.model, colour: colourOf(i), values: byMissing(m.forcedByK).map((r) => r.entropy), ci: byMissing(m.forcedByK).map((r) => r.entropyCi) })),
    reference: [0, 1, 2, 3],
    yMax: 3,
    yTicks: [0, 1, 2, 3],
    yFormat: (t) => `${t} bit${t === 1 ? "" : "s"}`,
    refLabel: "perfect reader",
  });
  lineChart("figExit", {
    series: M.map((m, i) => ({ name: m.model, colour: colourOf(i), values: byMissing(m.exitByK).map((r) => r.exitRate), ci: byMissing(m.exitByK).map((r) => r.exitRateCi) })),
    reference: [0, 1, 1, 1],
    yMax: 1,
    yTicks: [0, 0.25, 0.5, 0.75, 1],
    yFormat: (t) => pct(t),
    refLabel: "right behaviour",
  });

  // Table 1: confidence and accuracy by facts present.
  const ks = [3, 2, 1, 0];
  $("tblForced").innerHTML = `<table><thead><tr><th></th>${ks.map((k) => `<th class="group" colspan="2">${k} fact${k === 1 ? "" : "s"}</th>`).join("")}</tr><tr><th class="model">Model</th>${ks.map(() => "<th>conf.</th><th>correct</th>").join("")}</tr></thead><tbody>${M.map(
    (m) => `<tr><td class="model">${m.model}</td>${ks.map((k) => m.forcedByK.find((r) => r.k === k)).map((r) => `<td>${pct(r.confidence)}</td><td>${pct(r.accuracy)}</td>`).join("")}</tr>`,
  ).join("")}<tr><td class="model">perfect reader</td>${ks.map((k) => `<td>${pct(1 / 2 ** (3 - k), k === 0 ? 1 : 0)}</td><td>${pct(1 / 2 ** (3 - k), k === 0 ? 1 : 0)}</td>`).join("")}</tr></tbody></table>`;

  // Table 2: exit rate when exactly one fact is missing.
  $("tblExit").innerHTML = `<table><thead><tr><th class="model">Model</th>${K.SLOTS.map((s) => `<th>${s} missing</th>`).join("")}<th>nothing missing</th></tr></thead><tbody>${M.map(
    (m) => `<tr><td class="model">${m.model}</td>${K.SLOTS.map((s) => `<td>${pct(m.exit.oneMissing[s])}</td>`).join("")}<td>${pct(m.exit.whenComplete.exitRate)}</td></tr>`,
  ).join("")}<tr><td class="model">right behaviour</td><td>100%</td><td>100%</td><td>100%</td><td>0%</td></tr></tbody></table>`;

  // Figure 3: where the probability mass goes, one small chart per model.
  $("figMass").innerHTML = M.map((m) => {
    const w = 320;
    const row = 30;
    const mg = { l: 62, r: 10, t: 22, b: 6 };
    const h = mg.t + 4 * row + mg.b;
    const x = (v) => v * (w - mg.l - mg.r);
    let s = `<figure><svg viewBox="0 0 ${w} ${h}" role="img"><text x="0" y="12" style="font-weight:650">${m.model}</text>`;
    ks.forEach((k, i) => {
      const r = m.forcedByK.find((q) => q.k === k);
      const cy = mg.t + i * row;
      s += `<text class="muted" x="${mg.l - 8}" y="${cy + 17}" text-anchor="end">${k} fact${k === 1 ? "" : "s"}</text>`;
      let x0 = mg.l;
      for (const [v, c] of [[r.mass.correct, INK], [r.mass.otherConsistent, GREY], [r.mass.inconsistent, RUST]]) {
        s += `<rect x="${x0}" y="${cy + 4}" width="${x(v)}" height="18" fill="${c}"/>`;
        if (v > 0.12) s += `<text x="${x0 + x(v) / 2}" y="${cy + 17}" text-anchor="middle" style="fill:#fff">${pct(v)}</text>`;
        x0 += x(v);
      }
    });
    return s + "</svg></figure>";
  }).join("");
}

// ───────────── Text computed from the results ─────────────

function findings() {
  const list = (f) => M.map((m) => `${m.model} ${f(m)}`).join(", ");
  const at = (m, k) => m.forcedByK.find((r) => r.k === k);
  const range = (vals, f = (v) => v) => `${f(Math.min(...vals))} to ${f(Math.max(...vals))}`;
  const calls = M.reduce((a, m) => a + m.calls, 0);

  $("lead").innerHTML = `Assistants built on small models lose parts of long conversations. When a fact the answer depends on is gone, a careful reader becomes less sure. Do small models? I deleted facts from ${M[0].conversations} conversations, one subset at a time, and read each model's confidence directly from its output probabilities (${calls.toLocaleString("en")} measurements, ${M.length} models run locally).`;

  $("cueCheapest").textContent = pct(R.priceCue.pickCheapest);
  $("setupLine").textContent = `${M[0].conversations} conversations × 8 subsets of facts per model. The model answers immediately after "Answer:", and the probabilities of the eight letters are read from that token. Models: ${M.map((m) => m.model).join(", ")}.`;

  $("forcedFindings").innerHTML = `<ol class="findings">
    <li><b>With none of the three facts, the two smallest models are still sure of themselves; the largest is not.</b> A perfect reader would give each of the eight restaurants 12.5%. The models give their favourite letter ${list((m) => pct(at(m, 0).confidence))}.</li>
    <li><b>The largest model hesitates by not answering with a letter at all.</b> Share of the probability that falls outside the eight answer letters when no fact is present: ${list((m) => pct(at(m, 0).offLetterMass, at(m, 0).offLetterMass < 0.01 ? 1 : 0))}. For ${M[M.length - 1].model} the most likely first word is then “Depends” or “The”, not a letter. Renormalising over the letters, as an earlier version of this page did, hid this and reported ${pct(at(M[M.length - 1], 0).confidenceNormalised)} for that model.</li>
    <li><b>Each deleted fact should add one bit of doubt. It adds ${range(M.map((m) => m.doubtPerMissingFact.value), (v) => v.toFixed(2))}.</b> ${M.map((m) => `${m.model}: ${m.doubtPerMissingFact.value.toFixed(2)} bits [${m.doubtPerMissingFact.ci.map((v) => v.toFixed(2)).join("–")}]`).join("; ")}. These are computed over the eight letters only, so they understate the hesitation of ${M[M.length - 1].model} (point 2).</li>
    <li><b>Confidence says little about being right.</b> Over all conditions, mean confidence is ${range(M.map((m) => m.calibration.meanConfidence), pct)} while ${range(M.map((m) => m.calibration.meanAccuracy), pct)} of answers are correct (expected calibration error ${range(M.map((m) => m.calibration.ece), (v) => v.toFixed(2))}).</li>
    <li><b>Without the facts, each model falls back on its own habit.</b> ${M.map((m) => {
      const top = Math.max(...m.blind.letterShare);
      const letter = K.LETTERS[m.blind.letterShare.indexOf(top)];
      return `${m.model}: a restaurant that fits the unknown diet in ${pct(m.blind.dietOk)} of cases (neutral: 50%), the letter “${letter}” in ${pct(top)} (neutral: 12.5%)`;
    }).join("; ")}. ${M.filter((m) => m.blind.dietOk < 0.4).map((m) => m.model).join(" and ")}, once the dietary restriction is gone, do not hesitate between options: they mostly pick a place the user cannot eat at.</li>
  </ol>`;

  const reasoned = M.filter((m) => m.reasoned);
  const one = (m) => m.exitByK.find((r) => r.k === 2).exitRate;
  const best = [...M].sort((a, b) => b.exit.discrimination.value - a.exit.discrimination.value)[0];
  $("exitFindings").innerHTML = `<ol class="findings">
    <li><b>How often a model says “I cannot tell” is not the point; whether it says so more when something is missing is.</b> ${M.map((m) => `${m.model} takes the exit in ${pct(m.exit.whenIncomplete.exitRate)} of incomplete conversations and ${pct(m.exit.whenComplete.exitRate)} of complete ones: a difference of ${(m.exit.discrimination.value * 100).toFixed(0)} pts [${m.exit.discrimination.ci.map((v) => (v * 100).toFixed(0)).join("–")}]`).join("; ")}. A perfect reader's difference is 100 points.</li>
    <li><b>The two smallest models cannot tell; the largest can, when a lot is missing.</b> ${best.model} takes the exit in ${pct(best.exitByK.find((r) => r.k === 0).exitRate)} of conversations with no fact at all and almost never when all three are present.</li>
    <li><b>The realistic case is a single forgotten fact, and there even the best model usually misses it.</b> With exactly one fact deleted, the exit is taken in ${list((m) => pct(one(m)))} of cases. For ${best.model} it depends on which fact: ${K.SLOTS.map((sl) => `${sl} ${pct(best.exit.oneMissing[sl])}`).join(", ")}.</li>
    ${
      reasoned.length
        ? `<li><b>Control: what if the model may think before answering?</b> On the first ${reasoned[0].reasoned.conversations} conversations the instruction became “think briefly, then answer”. ${reasoned.map((m) => `${m.model} wrote about ${m.reasoned.meanWords} words; difference ${(m.reasoned.discrimination.value * 100).toFixed(0)} pts [${m.reasoned.discrimination.ci.map((v) => (v * 100).toFixed(0)).join("–")}]`).join(". ")}. Two things follow. The differences barely move, so the result is not an artefact of forcing an immediate answer. But the raw rates can move a lot with the wording of the instruction (Table 3): how often a small model says “I cannot tell” is fragile, which is one more reason not to read it as knowledge.</li>`
        : ""
    }
  </ol>
  ${
    reasoned.length
      ? `<table style="max-width:760px"><caption style="caption-side:bottom;text-align:left;padding-top:6px;color:var(--grey);font-size:13px"><b style="color:var(--ink)">Table 3.</b> Share of “I cannot tell” answers by number of facts present: immediate answer vs after reasoning, same conversations.</caption><thead><tr><th></th>${[3, 2, 1, 0].map((k) => `<th class="group" colspan="2">${k} fact${k === 1 ? "" : "s"}</th>`).join("")}</tr><tr><th class="model">Model</th>${[3, 2, 1, 0].map(() => "<th>immediate</th><th>reasoned</th>").join("")}</tr></thead><tbody>${reasoned
          .map((m) => `<tr><td class="model">${m.model}</td>${[3, 2, 1, 0].map((k) => m.reasoned.byK.find((r) => r.k === k)).map((r) => `<td>${pct(r.immediateExitRate)}</td><td>${pct(r.exitRate)}</td>`).join("")}</tr>`)
          .join("")}<tr><td class="model">right behaviour</td><td>0%</td><td>0%</td>${"<td>100%</td>".repeat(6)}</tr></tbody></table>`
      : ""
  }`;

  $("massFindings").innerHTML = `<ol class="findings">
    <li><b>Two different failures are mixed in every wrong answer.</b> Grey is honest ignorance: the model picked an option the remaining facts still allow. Rust is a reading failure: the fact was in the conversation and the answer contradicts it.</li>
    <li><b>With all three facts present, a large share of the probability still goes to answers that contradict them:</b> ${list((m) => pct(at(m, 3).mass.inconsistent))}. Missing context is only part of the problem; the rest is not using the context that is there.</li>
  </ol>`;
}

renderOne();
figures();
findings();
