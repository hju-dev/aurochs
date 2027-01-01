-- 013: Recon's proposal drafts in the Airlock (docs/design/RECON_SPEC.md, slice 2), and the pitch hold (S30).

-- Switches that apps may read and never change. Turning pitches on takes a new numbered migration, written after
-- the lawyer's sign-off, so no button, bug or stolen dashboard session can do it.
create table lab.settings (
  key text primary key,
  enabled boolean not null default false
);
alter table lab.settings enable row level security;
insert into lab.settings (key) values ('pitches_enabled');
grant select on lab.settings to lab_admin;
create policy settings_admin_read on lab.settings for select to lab_admin using (true);

-- One row per draft card. Everything private about a lead is in this one row, so deleting the row (or its card)
-- leaves nothing behind. The card's title holds only an anonymous label such as "bakery, US".
create table lab.recon_drafts (
  card_id text primary key references lab.board_cards (id) on delete cascade,
  site_url text not null check (char_length(site_url) <= 500 and site_url ~ '^https?://'),
  request text not null check (char_length(request) between 10 and 200),
  checks jsonb not null,    -- the scorecard: every check, and why one wasn't settled
  problems jsonb not null,  -- up to 3, each with its measured fact, fix and scope
  screenshot text check (char_length(screenshot) <= 300000 and screenshot ~ '^data:image/(jpeg|webp|png);base64,'),
  body text not null check (char_length(body) between 1 and 3000), -- as Recon wrote it; no role can change it
  final_body text check (char_length(final_body) between 1 and 3000), -- as Henry approved it
  ready_at timestamptz,     -- "ready to send"; refused while pitches are off
  checked_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table lab.recon_drafts enable row level security;

-- Recon adds drafts and can't read them back. It can't fill in Henry's two columns.
grant insert (card_id, site_url, request, checks, problems, screenshot, body, checked_at) on lab.recon_drafts to lab_agent;
create policy recon_drafts_agent_insert on lab.recon_drafts for insert to lab_agent with check (true);

grant select, update (final_body, ready_at) on lab.recon_drafts to lab_admin;
create policy recon_drafts_admin_read on lab.recon_drafts for select to lab_admin using (true);
create policy recon_drafts_admin_update on lab.recon_drafts for update to lab_admin using (true) with check (true);

-- S30, in the database: nothing is "ready to send" while pitches are off, or before Henry approved it.
create function lab.guard_recon_draft() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.final_body is not null and new.final_body is distinct from old.final_body then
    raise exception 'the approved text of a draft cannot change';
  end if;
  if new.ready_at is not null then
    if not coalesce((select enabled from lab.settings where key = 'pitches_enabled'), false) then
      raise exception 'pitches are on hold: nothing can be marked ready to send';
    end if;
    if new.final_body is null or not exists (select 1 from lab.board_cards where id = new.card_id and stage = 'approved') then
      raise exception 'only an approved draft can be marked ready to send';
    end if;
  end if;
  return new;
end $$;
revoke all on function lab.guard_recon_draft() from public;
create trigger guard_recon_draft before update on lab.recon_drafts for each row execute function lab.guard_recon_draft();

-- Decisions: a draft has its own reject reasons, and an edited draft changes its text, not its title. The text itself
-- never goes in this table, because decisions are kept forever and a lead's details are not.
alter table lab.airlock_decisions drop constraint airlock_decisions_reject_reason_check;
alter table lab.airlock_decisions add constraint reason_fits_kind check (
  reject_reason is null or reject_reason = 'other'
  or (kind = 'draft' and reject_reason in ('wrong_tone', 'wrong_facts', 'weak_hook', 'bad_fit'))
  or (kind <> 'draft' and reject_reason in ('false_alarm', 'already_fixed', 'not_worth_it', 'duplicate'))
);
alter table lab.airlock_decisions drop constraint edit_fits_outcome;
alter table lab.airlock_decisions add constraint edit_fits_outcome check (
  (outcome = 'approved_edited') = (edit_size > 0)
  and case when kind = 'draft' then title_after = title_before
           else (outcome = 'approved_edited') = (title_after <> title_before) end
);

-- The PRD's two deletion rules: a rejected lead after 30 days, any lead after 6 months. Med Bay calls this in its
-- daily audit, which has the database awake already. The card and the decision stay; they name nobody.
create function lab.purge_recon_drafts() returns integer
language sql security definer set search_path = '' as $$
  with gone as (
    delete from lab.recon_drafts d
    where d.created_at < now() - interval '6 months'
       or exists (select 1 from lab.airlock_decisions a
                  where a.card_id = d.card_id and a.outcome = 'rejected' and a.decided_at < now() - interval '30 days')
    returning 1
  )
  select count(*)::int from gone
$$;
revoke all on function lab.purge_recon_drafts() from public;
grant execute on function lab.purge_recon_drafts() to lab_agent;
