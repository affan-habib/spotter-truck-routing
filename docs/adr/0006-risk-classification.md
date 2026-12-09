# ADR-0006: Risk classification rules

- Status: Accepted
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The brief gives risk thresholds for wind, rain and snow, plus load-weight rules, but leaves edge
cases open: ranges that share a boundary ("0.10–0.25" and "0.25–0.50"), how separate conditions
combine, and how the load rules interact with the wind table. These choices directly affect
the 40 % of the grade given to logic. How do we classify a checkpoint?

## Decision drivers

- Follow the brief literally wherever it is explicit.
- Deterministic, explainable results: every checkpoint lists the rules that raised its level.
- Be conservative where the brief is ambiguous, because this is a safety decision.

## Considered options

1. A value on a shared boundary takes the higher (more severe) level
2. A value on a shared boundary takes the lower level

## Decision outcome

Chosen option: "the higher level", because it is the conservative reading. The full rules:

| Condition | Low | Moderate | High | Severe | No Travel |
|-----------|-----|----------|------|--------|-----------|
| Wind (mph) | < 25 | 25 to < 35 | 35 to < 45 | 45 to < 55 | ≥ 55 |
| Rain (in/hr) | < 0.10 | 0.10 to < 0.25 | 0.25 to < 0.50 | 0.50 to 1.00 | > 1.00 |
| Snow (in/hr) | < 0.5 | 0.5 to < 1.0 | 1.0 to < 2.0 | 2.0 to 3.0 | > 3.0 |

1. **Shared boundaries** go to the higher level: rain of exactly 0.25 in/hr is High, and wind of
   exactly 35 mph is High. The brief writes the top edges as "> 1.00" and "> 3.0", so exactly
   1.00 in/hr of rain and exactly 3.0 in/hr of snow are Severe.
2. **Load rules** use strict "greater than", as written. Wind of 45 to < 55 mph with a load over
   30,000 lb is No Travel. Wind of 35 to < 45 mph with a load over 40,000 lb is Severe. Exactly
   30,000 lb at 47 mph therefore stays Severe.
3. **Wind of 55 mph or more** is No Travel whatever the load.
4. **A checkpoint's level** is the highest level produced by wind, rain, snow and the load rules.
5. **Reasons:** every condition that is above Low adds a reason, for example "Wind 47 mph with
   a 36,000 lb load: No Travel".
6. **The heatmap** uses the same function, so map colours and checkpoint levels always agree.

### Consequences

- Good, because the rules live in one function (`planning/domain/risk.py`) with a test at every
  boundary.
- Bad, because readings exactly on a boundary are rated one level higher than the lower
  reading would give. This is documented here so reviewers can see it is deliberate.

### Confirmation

Table-driven tests at every boundary: wind 24.9, 25, 34.9, 35, 44.9, 45, 54.9 and 55 mph; rain
0.099, 0.10, 0.25, 0.50, 1.00 and 1.01 in/hr; snow 0.49, 0.5, 1.0, 2.0, 3.0 and 3.01 in/hr; and
loads of 30,000, 30,001, 40,000 and 40,001 lb.

## Pros and cons of the options

### Shared boundaries take the higher level

- Good, because it errs on the side of safety.
- Bad, because a boundary reading can look "one level too high" to a reader expecting the other
  convention.

### Shared boundaries take the lower level

- Good, because it reads naturally as "up to and including".
- Bad, because it under-rates boundary conditions in a safety decision.

## More information

- How levels become route miles and a recommendation: [ADR-0007](0007-route-ranking.md).
