// Reads the model's probability for each answer letter, for every conversation, every subset of
// facts kept (8) and both question formats. One token is generated per call.
// Requires Ollama (logprobs support). Usage: node experiments/run.mjs <model> [conversations]
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const K = require("../core.js");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const MODEL = process.argv[2] ?? "gemma4:e2b";
const N = +(process.argv[3] ?? 100);
const HOST = process.env.OLLAMA_HOST_URL ?? "http://127.0.0.1:11434";
const FORMATS = ["forced", "exit"];

/** Probability of each letter for the token that follows "Answer:". */
async function letterProbabilities(messages, letters) {
  const res = await fetch(`${HOST}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      // The last message is an unfinished assistant turn: the model continues it, so its next token is the answer.
      messages: [...messages, { role: "assistant", content: "Answer:" }],
      stream: false,
      think: false,
      logprobs: true,
      top_logprobs: 20,
      keep_alive: "5m",
      options: { temperature: 0, seed: 7, num_predict: 1, num_ctx: 4096 },
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = await res.json();
  const top = j.logprobs?.[0]?.top_logprobs;
  if (!top) throw new Error("No logprobs returned: this Ollama version or model does not support them.");
  const p = Object.fromEntries([...letters].map((l) => [l, 0]));
  for (const t of top) {
    const s = t.token.trim();
    if (s.length === 1 && s in p) p[s] += Math.exp(t.logprob); // "B" and " B" are the same answer
  }
  const mass = Object.values(p).reduce((a, b) => a + b, 0);
  return { p: [...letters].map((l) => p[l] / (mass || 1)), mass, first: top[0].token };
}

const rows = [];
const started = Date.now();
for (let i = 0; i < N; i++) {
  const item = K.generate(1000 + i);
  for (const { mask, keep } of K.SUBSETS)
    for (const format of FORMATS) {
      const letters = format === "exit" ? K.LETTERS + K.EXIT : K.LETTERS;
      const r = await letterProbabilities(K.messages(item, keep, format), letters);
      rows.push({ seed: item.seed, mask, format, p: r.p.map((x) => Math.round(x * 10000) / 10000), mass: Math.round(r.mass * 10000) / 10000, first: r.first });
    }
  if ((i + 1) % 10 === 0) console.log(`${i + 1}/${N} conversations, ${Math.round((Date.now() - started) / 1000)} s`);
}

const file = path.join(ROOT, "results", `raw-${MODEL.replace(/[^a-z0-9.]+/gi, "-")}.json`);
fs.writeFileSync(file, JSON.stringify({ model: MODEL, n: N, date: new Date().toISOString().slice(0, 10), settings: { temperature: 0, seed: 7, think: false, prefill: "Answer:", topLogprobs: 20 }, rows }));
const mass = rows.reduce((a, r) => a + r.mass, 0) / rows.length;
console.log(`${MODEL}: ${rows.length} calls, mean probability mass on answer letters ${mass.toFixed(3)}, saved ${file}`);
