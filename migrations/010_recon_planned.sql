-- 010: Recon isn't built yet, so its public schedule label says so instead of "Daily" (design discovery, Dec 20, 2026).
-- Change it back to a real schedule in the migration that ships Recon.
update lab.agents set schedule_label = 'Planned' where id = 'lead-scout';
