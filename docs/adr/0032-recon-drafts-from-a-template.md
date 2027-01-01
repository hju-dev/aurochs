# ADR-0032: Recon drafts proposals from a template, without Gemini

Dec 31, 2026. **Status: accepted.** It settles the question ADR-0030 left open and replaces its Gemini call. The rest of ADR-0030 stands: code runs the checks, picks the problems, and holds the fix and scope.

**Why.** The rule in `docs/EVALS.md` section 8, written before any draft was made, needed Henry to prefer Gemini's draft on at least 7 of 9 sites. Scoring blind, he preferred it on 3, preferred the template on 4 and tied on 2. The average scores were close (Gemini 4.69, template 4.58), and the template met both score thresholds, so the rule picks the template.

**Decision.** Slice 2 builds its drafts with the fill-in template and makes no Gemini call. The Gemini code stays in the repo so the test can be repeated, but nothing outside the test uses it.

**What Gemini got wrong.** All 9 of its drafts passed the code checks, yet one asked about a login that is nowhere in the evidence, and one garbled the buyer's request. Code can't catch that kind of mistake, so every Gemini draft would need a closer read than a template does.

**Rejected.** A second round with a new prompt: the rules allow one, but the best case is a small gain in wording, and the prompt would be tuned on the same 9 sites it's judged on. Choosing Gemini for its higher average: that would change the rule after seeing the result.

**Reopen this if** Henry finds himself rewriting most template drafts in the Airlock. That needs new sites and a rule written first.
