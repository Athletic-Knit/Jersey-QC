-- A run put aside on one station and picked up on another (Unfinished orders) keeps one run stamp but has a record
-- on each station. The station that no longer has it is 'handed_over' (test round 4, 2 Dec 2026: it stayed 'parked'
-- after the order was finished on the other station). Its passes are still that station's work.
ALTER TABLE run DROP CONSTRAINT IF EXISTS run_state_check;
ALTER TABLE run ADD CONSTRAINT run_state_check CHECK (state IN ('open', 'parked', 'finished', 'abandoned', 'handed_over'));
