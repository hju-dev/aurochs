# ADR-0029: The six-code checklist is checked by a script, not an agent

Dec 30, 2026. **Status: accepted** by Henry on Dec 31, 2026 (drafted by Claude). It narrows ADR-0001 (the hand-written agent loop), which stays the way to build an agent if one is needed.

**What happened.** The go/no-go check in `docs/EVALS.md` section 7 ran the no-AI script on 8 randomly drawn real sites and 8 planted ones. It was wrong on 1 of the 8 real sites and none of the planted ones. The rule, written before the run, says stop at 2 or fewer.

**Why that stops the comparison.** The agent has to beat the script on at least 6 of 11 held-back sites, so the script would have to be wrong on about 55% of them. If it were, 1 or fewer mistakes in 8 sites would happen about 2% of the time.

**The one mistake.** The site's server sends an almost empty page and JavaScript fills it in. The tools read the page as sent, so the script reported that there was no way to contact the business. An agent might have noticed the empty page and said nothing, but so could one script rule.

**Decision.** Use the script for these six checks. Don't spend Gemini calls comparing versions A and B on them. Recon stays "Planned", and the agent code stays in the repo, unused.

**What this doesn't show.** It doesn't show that agents are bad at auditing sites. The six codes are yes-or-no checks, which suit a script. Claude wrote the rules and drafted the labels, and Henry approved them, so the script and the labels may share blind spots. Eight sites is a small sample: the script's true error rate could be as high as about 47%. A blind review by an outside developer is still pending, and could show that the checklist misses what owners would pay for. That would be a new question with its own test.

**Rejected.** Running all three versions anyway (little chance of a clear win). Adding harder sites or codes now (that would be tuning until the agent wins).

**Note, Dec 31, 2026.** Henry closed the test without the outside developer's review, so that check was never done. The labels have been reviewed only by Henry, and there is no agreement score. The decision stands, with that limit.
