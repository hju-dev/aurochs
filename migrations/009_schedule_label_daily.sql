-- 009: Med Bay's public schedule label matches what GitHub's scheduler delivers (ADR-0025).
-- Nov 30 to Dec 14, 2026: a median gap of 12.3 hours and a longest of 21.7, so "Several times a day" overstated it.
-- The heartbeat alerts after a day without a run, so "At least daily" is the promise the alert backs.
update lab.agents set schedule_label = 'At least daily' where id = 'site-doctor';
