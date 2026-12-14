# 25. Stale badge and heartbeat alert after 24 hours

Date: 2026-12-14

## Status

Accepted (Henry, Dec 14, 2026). Supersedes ADR-0017's two 12-hour thresholds (the stale badge and the Healthchecks grace). The rest of ADR-0017 stands: the cron stays hourly at `37 * * * *`, and checks are best effort.

## Context

ADR-0017 set both thresholds to 12 hours because Med Bay was running every 4 to 9 hours. From Nov 30 to Dec 14, 2026, GitHub started it 30 times: median gap 12.3 hours, longest 21.7, and 15 of 29 gaps over 12 hours. Both the heartbeat and the /aurochs stale badge went off about every other gap, while Med Bay itself was working (November: 29 heartbeat downtimes, 85.93% "uptime"). An alarm that fires every other day for a non-problem gets ignored, so it would also hide a real failure.

## Decision

- **/aurochs stale badge:** after **24 hours** without a run (`STALE_AFTER_MS` in the portfolio's `src/components/lab/snapshot.ts`).
- **Healthchecks `aurochs-heartbeat`:** period 1 hour, grace **23 hours**, so it alerts at the same 24 hours (Henry sets this on healthchecks.io).

## Consequences

- The longest gap measured is 21.7 hours, so neither should go off while Med Bay works, and a real failure still shows within a day.
- A site outage can now take up to a day to reach a finding. Acceptable: Uptime Robot remains Henry's real alert for client sites (ADR-0016, ADR-0017).
- If gaps start passing 24 hours, the schedule needs an external trigger instead (the option ADR-0017 deferred), not a longer threshold.
