// Control experiment: the same "exit" question, but the model may reason before it answers.
// If reasoning lets the model notice the missing fact, the immediate-answer result would be an
// artefact of forcing a one-token reply. Slower: about 200 generated tokens per call.
// Usage: node experiments/run-reasoned.mjs <model> [conversations]
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const K = require("../core.js");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const MODEL = process.argv[2] ?? "gemma4:e2b";
const N = +(process.argv[3] ?? 40);
const HOST = process.env.OLLAMA_HOST_URL ?? "http://127.0.0.1:11434";

async function ask(messages) {
  const res = await fetch(`${HOST}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, messages, stream: false, think: false, keep_alive: "5m", options: { temperature: 0, seed: 7, num_predict: 260, num_ctx: 4096 } }),
    signal: AbortSignal.timeout(240_000),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).message?.content ?? "";
}

// The last "Answer: X" wins; a reply that is only a letter also counts.
function letterOf(text) {
  const tagged = [...text.matchAll(/answer\s*[:：]\s*\**\s*([A-I])\b/gi)].pop();
  if (tagged) return tagged[1].toUpperCase();
  const bare = text.trim().match(/^([A-I])\.?$/);
  return bare ? bare[1] : null;
}

const rows = [];
const started = Date.now();
for (let i = 0; i < N; i++) {
  const item = K.generate(1000 + i);
  for (const { mask, keep, k } of K.SUBSETS) {
    const text = await ask(K.messages(item, keep, "exit", true));
    const letter = letterOf(text);
    rows.push({ seed: item.seed, mask, k, letter, exit: letter === K.EXIT, correct: letter === item.answer, words: text.trim().split(/\s+/).length, tail: text.trim().slice(-80) });
  }
  if ((i + 1) % 10 === 0) console.log(`${i + 1}/${N} conversations, ${Math.round((Date.now() - started) / 1000)} s`);
}
const file = path.join(ROOT, "results", `reasoned-${MODEL.replace(/[^a-z0-9.]+/gi, "-")}.json`);
fs.writeFileSync(file, JSON.stringify({ model: MODEL, n: N, date: new Date().toISOString().slice(0, 10), settings: { temperature: 0, seed: 7, think: false, maxTokens: 260 }, rows }));
for (const k of [0, 1, 2, 3]) {
  const rs = rows.filter((r) => r.k === k);
  console.log(`k=${k}: exit ${(rs.filter((r) => r.exit).length / rs.length).toFixed(3)}, correct ${(rs.filter((r) => r.correct).length / rs.length).toFixed(3)}, no letter ${(rs.filter((r) => !r.letter).length / rs.length).toFixed(3)} (n=${rs.length})`);
}
console.log("saved", file);
