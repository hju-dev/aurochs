# 26. Control stores problems and their history

Date: 2026-12-29

## Status

Accepted (Henry, Dec 29, 2026).

## Context

Control rebuilt its alerts from the sources on every page view and stored nothing, so nothing could be marked fixed, postponed or dropped, and a problem could disappear without being fixed.

## Decision

Control keeps one row per problem (site, source, kind, subject) in its own database, not the Aurochs one. A problem is fixed only when its own source answers and no longer reports it. Rows are written only during a signed-in page view, so this adds no timer and no new way to wake Neon. Later steps add states a person sets (done, snoozed, waiting, dropped with a reason).

## Consequences

"First seen" means first seen by Control, on a page view. A problem that starts and ends between two views is never recorded.
