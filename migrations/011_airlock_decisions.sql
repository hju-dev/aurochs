-- 011: the Airlock's decision record (docs/design/AIRLOCK_SPEC.md, approved by Henry Dec 21, 2026).
-- One row per decided work card. Append-only: the admin role can add and read decisions, never change
-- or delete them, so the history can be trusted. Agents and visitors get no access (S1).

create table lab.airlock_decisions (
  id text primary key,
  card_id text not null unique references lab.board_cards (id),
  kind text not null check (kind in ('finding', 'draft', 'manual')), -- Med Bay, an AI draft (Phase 5), or a card Henry added
  outcome text not null check (outcome in ('approved', 'approved_edited', 'rejected')),
  reject_reason text check (reject_reason in ('false_alarm', 'already_fixed', 'not_worth_it', 'duplicate', 'other')),
  note text check (char_length(note) <= 500),
  title_before text not null check (char_length(title_before) between 1 and 120),
  title_after text not null check (char_length(title_after) between 1 and 120),
  edit_size int not null default 0 check (edit_size between 0 and 100),
  decided_at timestamptz not null default now(),
  -- A rejection needs a reason, and "other" needs a note. Approvals carry no reason.
  constraint reason_fits_outcome check (
    (outcome = 'rejected' and reject_reason is not null and (reject_reason <> 'other' or char_length(coalesce(note, '')) > 0))
    or (outcome <> 'rejected' and reject_reason is null)
  ),
  -- Only an edited approval changes the title, and only it has an edit size.
  constraint edit_fits_outcome check (
    (outcome = 'approved_edited') = (title_after <> title_before)
    and (outcome = 'approved_edited') = (edit_size > 0)
  )
);
alter table lab.airlock_decisions enable row level security;

grant select, insert on lab.airlock_decisions to lab_admin;
create policy airlock_decisions_admin_read on lab.airlock_decisions for select to lab_admin using (true);
create policy airlock_decisions_admin_insert on lab.airlock_decisions for insert to lab_admin with check (true);

-- A decided card is never deleted from the board, or its decision would point at nothing:
-- the foreign key above blocks that delete, and Control hides the delete button for decided cards.
