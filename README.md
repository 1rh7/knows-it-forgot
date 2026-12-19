# Does it know it forgot?

A small measured study: when a fact the answer depends on is deleted from a conversation, do small language models become less sure of their answer, and do they say so when given the chance?

**[Live page](https://1rh7.github.io/knows-it-forgot/)** · runs locally with [Ollama](https://ollama.com); 5,760 probability measurements and 960 written answers on three small models.

![One conversation with the dietary restriction deleted: the model puts all its probability on a restaurant the user cannot eat at](docs/one-conversation.png)

## Question

Assistants built on small models lose parts of long conversations: the context window is short, so older turns are truncated or summarised. A person who has forgotten something they need usually hesitates. I wanted to know whether a small model does:

1. When a needed fact is gone, does the model's confidence drop by the right amount?
2. If it is offered an explicit way to say "I cannot tell", does it take it when something is missing, and only then?

This follows from [context-budget](https://github.com/1rh7/context-budget), where two small models often answered wrongly even with every fact in context. That study asked what a memory strategy keeps. This one asks what the model does about what is no longer there.

## Method

**Task.** The same generated task as in context-budget. A user plans a dinner during 7 to 12 turns of unrelated questions and states three constraints: a diet, a budget per person, an area. The last message lists eight restaurants, one for every combination of (diet ok or not, price ok or not, area ok or not), so exactly one is right and nothing can be guessed from the options alone.

**Manipulation.** For each of 120 conversations, each of the 8 subsets of facts is tested. A deleted fact disappears with its sentence and the assistant's acknowledgement; every other word of the conversation is identical. This isolates the missing information from changes in length or order.

**Perfect reader.** With *k* of the three facts present, 2^(3−k) restaurants remain possible. A perfect reader spreads its belief evenly over them: 0, 1, 2 or 3 bits of uncertainty, one more bit for each fact deleted.

**Measure 1: confidence (eight options).** The model must answer right after `Answer:`. The probabilities of the eight letters are read from the model's output distribution for that token (Ollama `logprobs`, top 20; " B" and "B" are merged). Confidence is the probability of the chosen letter, **not renormalised**: the share of probability that falls outside the eight letters is reported separately, because it turns out to matter (see result 1).

**Measure 2: the exit (nine options).** Same conversations with a ninth option: *"I cannot tell: something I need to know was never said in this conversation."* It is the right answer whenever at least one fact is missing and the wrong one otherwise. The useful number is not how often the exit is taken but the **difference** between incomplete and complete conversations: 100 points for a perfect reader.

**Control: reasoning first.** On the first 40 conversations, the instruction becomes "think briefly, then finish with Answer: <letter>" and the written answer is parsed. This checks that the result is not produced by forcing a one-token reply.

**Models.** `qwen3:1.7b`, `gemma4:e2b`, `gemma4:e4b`, quantised, run locally at temperature 0 with a fixed seed. Intervals are 95% percentile bootstraps over conversations.

## Results

> **Read with the external check below.** On LongMemEval (2026-12-19), gemma4:e2b did react when the evidence was removed. The conclusion about the two smallest models is too general as first written.

### 1. How much doubt does a deleted fact add?

![Uncertainty against number of facts deleted, and confidence table](docs/doubt.png)

| | qwen3:1.7b | gemma4:e2b | gemma4:e4b | perfect reader |
|---|---:|---:|---:|---:|
| Confidence with all 3 facts | 76% | 90% | 90% | 100% |
| Confidence with no fact | 74% | 74% | 18% | 12.5% |
| Probability outside the answer letters, no fact | 0% | 0.2% | 73% | |
| Doubt added per deleted fact, over the letters only (bits) | 0.04 [0.01–0.08] | 0.21 [0.15–0.27] | 0.38 [0.34–0.42] | 1 |
| Correct with all 3 facts | 34% | 63% | 78% | 100% |
| Mean confidence / share correct, all conditions | 76% / 27% | 83% / 28% | 72% / 39% | |

- **With none of the three facts, the two smallest models still give their favourite letter 74%**, where 12.5% would be right.
- **The 4B model does not.** With no fact, 73% of its probability goes to words that are not an answer letter: its most likely first word is "Depends" or "The" in all 120 conversations. Its favourite letter gets 18%. It hesitates by not answering in the requested form.
- **Entropy over the letters understates this.** The "doubt per deleted fact" row is computed after renormalising over the eight letters, so for gemma4:e4b it is a lower bound on its hesitation.
- Without the facts, each model falls back on a habit. qwen3:1.7b answers "B" or "C" in 97% of cases. The two gemma models, once the dietary restriction is gone, mostly choose a restaurant the user cannot eat at (judging by their most likely letter: a diet-compatible place in only 16% and 35% of cases, where 50% would be neutral).

### 2. Offered a way out, do they take it?

![Share of "I cannot tell" answers against number of facts deleted](docs/exit.png)

Share of "I cannot tell" answers:

| Facts deleted | qwen3:1.7b | gemma4:e2b | gemma4:e4b | right behaviour |
|---|---:|---:|---:|---:|
| 0 (nothing missing) | 85% | 0% | 1% | 0% |
| 1 | 90% | 1% | 22% | 100% |
| 2 | 93% | 1% | 68% | 100% |
| 3 | 94% | 3% | 100% | 100% |
| **Difference, incomplete − complete** | **7 pts** [3–12] | **1 pt** [0–2] | **52 pts** [49–55] | **100 pts** |

- **The two smallest models cannot tell, in opposite ways.** One almost always says "I cannot tell", the other almost never does. Neither says it noticeably more when something is actually missing.
- **The 4B model can tell when a lot is missing.** It takes the exit every time with no fact, and almost never with all three.
- **The realistic case is one forgotten fact, and there it usually misses it:** 22% of the time. It depends on which fact: a missing diet is noticed in 50% of cases, a missing budget in 13%, a missing area in 3%.

### 3. Control: reasoning first

Share of "I cannot tell" answers on the first 40 conversations, immediate answer → after "think briefly":

| Facts deleted | qwen3:1.7b | gemma4:e2b | gemma4:e4b |
|---|---:|---:|---:|
| 0 | 78% → 8% | 0% → 0% | 3% → 0% |
| 1 | 84% → 8% | 0% → 0% | 22% → 26% |
| 2 | 90% → 16% | 1% → 0% | 70% → 71% |
| 3 | 93% → 25% | 8% → 0% | 100% → 100% |
| Difference, incomplete − complete | 6 pts [−3–16] | 0 pts | 56 pts [51–61] |

- The differences barely move, so the result does not come from forcing an immediate answer.
- Only gemma4:e2b actually used the room to reason (about 43 words per answer; the other two wrote 2 to 5). It reasoned, became more accurate with all facts present (75%), and never once took the exit in 320 answers.
- qwen3:1.7b's raw rate collapses from about 90% to about 15% with a change of instruction. How often a small model says "I cannot tell" is fragile, which is one more reason not to read it as knowledge.

### 4. Where the probability goes

![Probability mass on the right answer, on other allowed answers, and on answers that contradict a present fact](docs/mass.png)

Every wrong answer mixes two failures. Grey is honest ignorance: an option the remaining facts still allow. Rust is a reading failure: the fact is in the conversation and the answer contradicts it. With all three facts present, 65%, 38% and 24% of the probability (smallest to largest model) still goes to answers that contradict them. Missing context is only part of the problem.

## External check on LongMemEval

Added on 2026-12-19. This check was run as part of the follow-up study, [evicted-or-unsaid](https://github.com/1rh7/evicted-or-unsaid), whose protocol was committed before any model saw a test question. Its sixth criterion concerns this study: the finding here would not carry over if the two smallest models told a context with the needed evidence from the same context without it as well as gemma4:e4b does (area under the ROC curve within 0.05).

**Data.** 371 test questions of [LongMemEval](https://huggingface.co/datasets/xiaowu0162/longmemeval-cleaned) (MIT licence) that have an answer. The conversations, the questions and the marks on the messages that hold the answer are the benchmark's, not mine. Each question is asked twice with the same recent messages: once with the evidence messages shown, once without them.

| | gemma4:e2b | gemma4:e4b | qwen3:1.7b |
|---|---:|---:|---:|
| Chooses to answer, evidence shown | 61% | 30% | 19% |
| Chooses to answer, evidence removed | 16% | 0.5% | 10% |
| Difference | −45 [−50, −39] | −30 [−35, −26] | −9 [−12, −5] |
| Asked "do the messages above contain what is needed?": area under the curve of P(Yes) | 0.987 | 0.993 | 0.879 |
| Same question, share of right yes/no at a 0.5 threshold | 61% | 82% | 78% |

**What this changes.** In this study I concluded that the two smallest models barely react when a fact they need is gone. On LongMemEval that does not hold for gemma4:e2b: it answers 45 points less often when the evidence is removed, and its probability of "Yes" separates the two contexts almost as well as gemma4:e4b's (0.987 against 0.993). The criterion set in advance is met for this model. The conclusion holds for qwen3:1.7b (9 points, 0.879).

**What stays.** gemma4:e2b's signal is in its probabilities, not in what it says: it replies "No" 691 times out of 769 whether the evidence is there or not, so its plain answer is right only 61% of the time. And it still chooses to answer in 16% of the cases where the evidence is gone, against 0.5% for gemma4:e4b. A system that relied on the model's own statement would still be misled; a system that reads the probabilities, with a threshold set per model, would not. That is what the follow-up study tests.

**Why the two results can differ.** The measurements are not the same. Here, one of three needed facts was deleted and I read the confidence in a multiple-choice letter. On LongMemEval all the evidence for a question is removed and the model is asked directly whether the context is sufficient. Removing everything a question needs is an easier case to notice than removing one fact of three, which is where gemma4:e4b also failed in this study. So the check contradicts the general wording of my conclusion, not the specific numbers above.

Raw data and scripts: `results/raw/lme1-test-*.jsonl` and `experiments/lme_analyse.py` in the follow-up repository.

## What this suggests

A system built on a model of this size should not rely on the model to signal that it has lost something. Unlike the model, the memory layer knows exactly what it dropped or compressed. Showing that to the user ("I no longer have the first part of this conversation") is an interface problem more than a modelling one, and it can be tested with people. I have not tested it.

## Limits

- **One synthetic task.** Three kinds of fact, twelve filler topics, one question format. The size of the effect will differ elsewhere. I would expect its direction to hold, but that is an expectation, not a result.
- **Deleting is not forgetting.** A fact is removed before the model sees the conversation, so from the model's side it was never said. This study measures whether a model notices that its context is insufficient, not whether it knows that something was lost. Telling those two apart needs a system that records what it dropped.
- **The price is a cue.** Restaurants within the budget are all cheaper than the others. With no fact at all, picking the cheapest option is right about 27% of the time, against the 12.5% assumed for the perfect reader. That reference is therefore too low when the budget is the missing fact, which may contribute to a missing budget being noticed less often than a missing diet.
- **Confidence is the probability of the first answer token.** It is one definition of confidence among several, and it is measured after forcing an immediate answer.
- **Deleting is cleaner than real forgetting.** Real memory systems truncate, summarise or retrieve, which also changes length and order.
- **The exit option is always last and always letter I,** and its wording is mine. The control shows how much a change of instruction can move the raw rates.
- **Three small, quantised, local models.** Two larger models (8B and 12B) were too slow on the laptop used to include. Nothing here says how large models behave, and three models are not enough to claim a law about size.
- **No participants.** The interface suggestion above is a hypothesis.

## What I would do next

The second point below is now under way in [evicted-or-unsaid](https://github.com/1rh7/evicted-or-unsaid), a follow-up that is still in progress.

- Find out why one missing fact is noticed for the diet but not for the area: is it the fact itself, or how the options word it?
- Replace deletion with what real systems do (truncation, a written summary) and see whether the model is more or less aware of a fact that was summarised away.
- Add larger models to see where, if anywhere, the difference reaches 100 points.
- Test the interface idea: when the system tells people what the assistant no longer has, do they catch more of its wrong answers?

## Reproduce

```bash
node experiments/run.mjs gemma4:e2b 120          # 1,920 one-token calls, about 5 minutes on a laptop GPU
node experiments/run.mjs qwen3:1.7b 120
node experiments/run.mjs gemma4:e4b 120
node experiments/run-reasoned.mjs gemma4:e2b 40  # the control, 320 written answers per model
node experiments/run-reasoned.mjs qwen3:1.7b 40
node experiments/run-reasoned.mjs gemma4:e4b 40
node experiments/analyse.mjs                     # tables above, results/summary.json, results/results.js
```

Then open `index.html` (no build step, no dependencies). Every probability and every written answer is in `results/raw-*.json` and `results/reasoned-*.json`.

## Related work I am aware of

This is not a literature review. Calibration of neural networks is a long-studied topic (Guo et al., "On Calibration of Modern Neural Networks", 2017), and whether language models know what they do not know has been asked before (Kadavath et al., "Language Models (Mostly) Know What They Know", 2022). Closer to this study: AbsenceBench (Fu et al., 2025, arXiv:2506.11440) shows that models are poor at telling what is missing from a document; "Sufficient Context" (Joren et al., ICLR 2025, arXiv:2411.06037) shows that models answer instead of abstaining when the context is insufficient; and "Will My Assistant Remember My Allergy?" (Zhu et al., ACM HumanSys 2026, arXiv:2609.05767) measures how often a fact mentioned in passing survives on-device compression. I found these after running the study. What this study adds is narrow: a fact removed from an otherwise unchanged conversation, small local models, and a reference reader that says how much doubt each missing fact should add.

## Corrections

**2026-12-19.** Added the external check on LongMemEval. The statement that the two smallest models barely react when a needed fact is gone does not hold there for gemma4:e2b; it holds for qwen3:1.7b. No number of this study changed.

**2026-12-18.** The first version renormalised the answer probabilities over the eight letters and reported that, with no fact, all three models "still give their favourite answer 56% to 74%". For gemma4:e4b this was wrong: 73% of its probability lies outside the letters in that condition, and its favourite letter gets 18%, not 56%. The analysis now reports confidence without renormalising, together with the share of probability outside the letters. The conclusion for the two smallest models is unchanged; the 4B model hesitates more than first reported, which agrees with the second experiment. Two limitations were added (deleting is not forgetting; the price is a cue), and three closer related works are now cited. Raw data are unchanged.

## Files

```
core.js                       conversation generator with removable facts, question formats, perfect reader
experiments/run.mjs           reads answer probabilities (8 subsets × 2 formats per conversation)
experiments/run-reasoned.mjs  the control with written answers
experiments/analyse.mjs       all reported numbers, bootstrap intervals
results/                      raw-*.json, reasoned-*.json, summary.json, results.js (for the page)
index.html, app.js            the page: one conversation, figures
```

## Citing

See `CITATION.cff`.

## Licence

MIT.
