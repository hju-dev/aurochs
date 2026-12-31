# ADR-0030: Recon is a script plus one Gemini call

Dec 31, 2026. **Status: accepted** (Henry approved slice 1 of the plan). **The Gemini call was replaced the same day by [ADR-0032](0032-recon-drafts-from-a-template.md):** the template won the test. It narrows ADR-0001 (the hand-written agent loop) and replaces the agent described in PRD F2. ADR-0012 (sites a buyer shared, no cold email) is unchanged.

**Why.** ADR-0029 found that a script handles the six checks. The unproven part is the proposal, which is what helps win work.

**Decision.** Code runs the checks, decides what is a problem, and holds the fix, scope and business effect for each one in a fixed catalog. Gemini gets those facts and one line on what the buyer asked for, and words a short draft in one call, with one retry if code finds a mistake. If the retry fails too, Henry gets a fill-in template. When no problem is found, no call is made. Prices will come from a table Henry fills in, never from the model.

**A useful side effect.** Gemini no longer sees any text from the site, so hidden instructions on a page can't reach it, and neither can personal details from a page (T-L1, T-L3). The one thing taken from the site is the path of a broken link, and only if it's made of plain characters.

**Not proven yet.** Whether Gemini's wording beats the template. `docs/EVALS.md` section 8 decides that, and the template ships if it doesn't.

**Rejected.** Going back to the agent loop (nothing for it to choose). Asking Gemini to find problems, set the scope or suggest a price (each is a chance to invent something). An overall score out of 100 (it would look precise without meaning anything).
