# ADR-0007: Route ranking and the recommendation

- Status: Accepted
- Date: 2026-12-10
- Decision makers: Affan Habib

## Context and problem statement

The brief orders the recommendation as: fewest Severe miles, then fewest High miles, then lowest
average risk, then shortest travel time. Checkpoints are points, but the order compares miles.
How are miles attributed to risk levels, how is the average computed, and where do No Travel
miles rank?

## Decision drivers

- Follow the brief's order.
- Never recommend a route through No Travel conditions over one without them.
- Results must not depend on where the sampling grid happens to fall.
- The reason for a recommendation must be explainable in one sentence.

## Considered options

1. Each stretch between consecutive checkpoints takes the worse level of its two ends
2. Each checkpoint covers half of the stretch on either side of it
3. Each stretch takes the level of the checkpoint where it starts

## Decision outcome

Chosen option: "the worse level of its two ends", because it is conservative and symmetric.

- **Average risk** is the mile-weighted mean of the stretch levels, scored Low 0, Moderate 1,
  High 2, Severe 3 and No Travel 4.
- **Sort order:** No Travel miles, then Severe miles, then High miles, then average risk, then
  travel time. Miles are rounded to 0.1 mile before comparing, so floating-point noise never
  decides.
- **No Travel comes first.** The brief does not list it, but a route with any No Travel miles
  must never beat a route without them.
- **If every route has No Travel miles,** they are still ranked, and the UI warns that no route
  is safe at this departure time.
- **The reason** names the first criterion on which the recommended route beats the runner-up,
  for example "Route B is recommended: fewest Severe miles (compared with Route A)."

### Consequences

- Good, because the map's coloured route segments use the same convention, so the map and the
  numbers agree.
- Bad, because one bad checkpoint colours both adjacent stretches. At a 50-mile interval that
  can be up to 100 miles. A smaller interval reduces this.

### Confirmation

Ranking tests where each criterion alone decides the order, a test that No Travel miles lose to
Severe miles, and tests that the reason names the deciding criterion.

## Pros and cons of the options

### The worse level of its two ends

- Good, because a stretch is never rated safer than either of its ends.
- Bad, because isolated bad readings count twice.

### Half of the stretch on either side

- Good, because each reading covers exactly one interval's worth of road.
- Bad, because a stretch between Low and No Travel would count half as Low.

### The level where the stretch starts

- Good, because it is the simplest.
- Bad, because the result depends on the direction of travel and the sampling phase.

## More information

- Classification rules: [ADR-0006](0006-risk-classification.md).
