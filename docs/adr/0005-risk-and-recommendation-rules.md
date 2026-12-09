# ADR-0005: Interpreting the risk and recommendation rules

- Status: Proposed
- Date: 2026-12-10

## Context
The brief gives the thresholds and the order of preference but leaves several edges open. These choices affect 40 % of the score, so they are written down here and enforced by unit tests.

## Decisions

1. **Shared boundaries go to the higher bucket.** For example, rain at exactly 0.25 in/hr is High, and wind at 35 mph is High. The exceptions are the top edges, which the brief writes as "> 1.00" (rain) and "> 3.0" (snow): exactly 1.00 is Severe, and exactly 3.0 is Severe.
2. **A checkpoint's level is the maximum** over wind, rain, snow and the load rules.
3. **Load rules use strict "greater than"**, as written: `> 30,000 lb` and `> 40,000 lb`. So exactly 30,000 lb with 47 mph wind is Severe from the table, not No Travel.
4. **Miles are attributed per segment.** Each stretch between consecutive checkpoints takes the worse level of its two ends. This is conservative and independent of the sampling interval's phase.
5. **Average risk** is mile-weighted, with Low=0, Moderate=1, High=2, Severe=3, No Travel=4.
6. **Recommendation order:** fewest **No Travel** miles, then fewest Severe miles, then fewest High miles, then lowest average risk, then shortest travel time. The brief doesn't list No Travel, but a route with No Travel miles must never beat one with only Severe miles.
7. **If every route has No Travel miles**, the API still ranks them by the rule above and the response explains it. The UI then shows a "No safe route at this departure time" warning (frontend follow-up).
8. **Sampling interval:** the driver chooses 10, 25 or 50 miles (default 25). A smaller interval gives finer resolution in exchange for more weather lookups.

## Consequences
- These rules exist once, in `backend/routing/domain/risk.py` and `ranking.py`. The frontend demo generator mirrors them only to produce plausible demo data.
- Each decision above has a named boundary test.
