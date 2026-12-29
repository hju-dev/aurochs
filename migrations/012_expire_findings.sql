-- 012: a Med Bay score finding expires when the score recovers (ADR-0027).
-- Med Bay still can't read or change cards or decisions. It can only call one function, which closes a site's
-- waiting score-drop cards if the score it passes is back near what it was before the drop.

alter table lab.airlock_decisions drop constraint airlock_decisions_outcome_check;
alter table lab.airlock_decisions add constraint airlock_decisions_outcome_check
  check (outcome in ('approved', 'approved_edited', 'rejected', 'expired'));

-- security definer: runs with the owner's rights, so search_path is empty and every name is qualified.
create function lab.expire_score_findings(p_site text, p_recent numeric, p_margin numeric) returns integer
language sql security definer set search_path = '' as $$
  with recovered as (
    select c.id, (e.private_payload -> 'detail' ->> 'before')::numeric as was
    from lab.board_cards c
    join lab.events e on e.id = c.id
    where c.board = 'work' and c.stage in ('new', 'airlock') and c.source = 'med-bay' and c.site_id = p_site
      and e.private_payload ->> 'rule' = 'score_drop'
      and (e.private_payload -> 'detail' ->> 'before')::numeric - p_recent <= p_margin
  ), moved as (
    -- the stage check again, so a card Henry decides at the same moment isn't decided twice
    update lab.board_cards c set stage = 'done', moved_at = now() from recovered r
    where c.id = r.id and c.stage in ('new', 'airlock')
    returning c.id, c.title, r.was
  ), recorded as (
    insert into lab.airlock_decisions (id, card_id, kind, outcome, note, title_before, title_after)
    select 'expired:' || id, id, 'finding', 'expired', 'PageSpeed back to ' || p_recent || ' (was ' || was || ' before the drop)', title, title
    from moved
    returning 1
  )
  select count(*)::int from recorded
$$;
revoke all on function lab.expire_score_findings(text, numeric, numeric) from public;
grant execute on function lab.expire_score_findings(text, numeric, numeric) to lab_agent;
