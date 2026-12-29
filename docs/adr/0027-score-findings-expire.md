# 27. A score finding expires when the score recovers

Date: 2026-12-29

## Status

Accepted (Henry, Dec 29, 2026). Extends migration 011's "agents get no access to decisions".

## Context

A PageSpeed drop that fixed itself stayed in the Airlock until Henry decided on it.

## Decision

After each audit, a waiting score-drop card closes if the site's 3-day median is within half its drop threshold of the score before the drop. Only one score per day counts, and only a site scored in that run. The card moves to done and the history records `expired` with both scores. Med Bay gets one `security definer` function (`lab.expire_score_findings`) and still no access to cards or decisions. Down-at-two-checks findings don't expire.

## Consequences

A compromised agent could pass a false score and close score findings, which are low-stakes and stay in the history. Expired rows are not Henry's judgments, so any quality figure must leave them out. Drop detection now also counts one score per day, so extra manual runs no longer count as days.
