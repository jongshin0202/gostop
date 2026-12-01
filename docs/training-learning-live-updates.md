# Training learning: automatic live model update contract

The Training learning service operates independently of the frozen GoStop rules, game engine,
and player economy. Only confirmed feedback ("My move was better" or "Recommendation was
better") updates the shadow learner after a completed Training game. "Not sure" is recorded
without training. A disagreement means a valid played move differs from the recommended move,
regardless of which feedback choice the player selects.

## Update eligibility

Evaluate after each **completed** Training game, never after a partial/abandoned session:

1. Every **10 completed games** since the last successful development model activation, OR
2. At least one disagreement occurred before the most recent **5 consecutive completed
   games with no recommendation disagreement** (the disagreement occurred before that clean streak).

The counters are per expert training stream, durable on the Cloudflare server, and idempotent
per game ID. The 5-clean-game condition requires an earlier disagreement. The 10-game
condition does not. A new disagreement resets the clean streak. The cadence
resets only after the development Worker acknowledges persisted active weights.

## Required promotion sequence

* Train the candidate **server-side** and retain all original game-rule invariants.
* Require changed, valid numeric weights, a versioned snapshot, evaluation against
  a holdout set, and explicit fail-closed regression gates. Archive prior weights
  so rollback is possible.
* Publish **only model weights/metadata**, never source code or game-state data,
  through a separately authenticated production-model channel. A candidate on
  the development Cloudflare Worker is NOT a live update.
* Confirm that the production model endpoint both persisted **and activated** the
  new version before returning `publishedToLive: true`. A timeout, rejection,
  validation failure, or staging-only result must return false.
* The Training client displays a translated **"Update was made"** modal with an
  **OK** button only after that explicit server acknowledgement.
* The recommendation selection and its displayed reason must derive from the same
  active model version and visible game-state features. Maintain higher-value card
  preferences, 5-birdies/Godori exceptions, relevant concise explanations,
  correct target-specific advice, and all seven existing localizations.

## Current implementation boundary

As of this branch, the development service counts completed games and
automatically activates a versioned **development-only** snapshot when eligible
and new learning exists. The Training recommender can use activated development
card weights for legal strategy-equivalent choices. Its completion response
still returns `publishedToLive: false`. The production-model publisher,
production activation acknowledgement, holdout gate and rollback workflow are
**not yet connected**. This branch must
not be merged as though live automatic updates were working. The development
worker never receives production account/game/coin data.

See `training-learning/update-cadence.mjs`,
`tests/training-update-cadence.test.mjs`, and
`tests/training-learning-server.test.mjs` for the current verified boundary.

## Development-only account boundary and inference-only players

On the development site, **only the authenticated GoStopper expert account**
(`jwshin1@gmail.com`) may submit opening/card/special/GO–STOP judgments,
finalize Training reviews, increment completed-game learning counters, train
draft weights, or trigger activation. The Cloudflare Training Worker verifies
the email against the separate development authority on **every** request.
Browser UI hiding is secondary; all learning and history endpoints are
server-side expert-only.

Every other **signed-in development player** enters an inference-only Training
Mode. They see the normal Training recommendation without expert disagreement
or opening-strategy review dialogs, cannot send feedback, and obtain the
latest **activated** development weights through a read-only
`GET /api/training/inference` endpoint. That response contains only version,
training-example counts and sanitized activated weight arrays, never the
expert's draft weights, past game identifiers, labels, account details or
training history. A separate development Durable Object holds this snapshot.
An expert's authenticated state read seeds the shared active snapshot after
upgrade and successful completed-game activation refreshes it. If it has not
been seeded yet, or validation fails, inference fails closed to the existing
rule-based advice without training or leaking drafts.

**Production is unaffected:** this branch does not install new Training logic
or weights on the Live server. The inference-only contract is designed to
match the future fixed-weight Live release, but actual Live parity and
production rollout require a separately approved release and device testing.

## Authenticated release snapshot (development only)

Open `https://gostop-dev.vercel.app/training-model-status.html` while signed
into the authorized development Training account. **Check model status** reads
server activation metadata; **Download weight snapshot** exports the four
activated weight arrays and counts, without account IDs, game IDs, feedback,
or tokens. It never changes gameplay, model weights, or training history.

Run `node scripts/verify-training-release-snapshot.mjs <snapshot.json>`
to check shape, ranges, version, SHA-256 integrity, and whether unactivated
draft weights remain. A valid digest is not proof of deployment authorization
or an evaluation/holdout pass. Do not commit actual model weights to Git,
copy the development training database, or deploy this snapshot to production
without a separate reviewed and authorized promotion flow and rollback.

## Immutable first-release model candidate (development preparation only)

For the first production release, prefer a fixed model snapshot bundled with
the reviewed Training UI over a continuously mutable live publisher. This
limits each release to one explicit model version and allows the prior
production deployment to be restored independently of Training feedback.
Continue expert learning in development, then promote newly validated
versions deliberately after regression and device acceptance tests.

The offline candidate step is:

```sh
node scripts/verify-training-release-snapshot.mjs /path/to/snapshot.json
node scripts/stage-training-model-release.mjs /path/to/snapshot.json /safe/staging/dir
```

If the current activated weights are acceptable but new unactivated draft
feedback is pending, only stage them after explicit acknowledgement with
`--accept-last-activated`; no draft weights are exported or discarded.
The candidate manifest deliberately marks `evaluation: NOT_RUN`,
`ownerApproval: NOT_GRANTED`, and
`productionDeploymentAuthorized: false`. This script makes **no network
requests, production changes, deployments or game-engine edits**.
The release integrator must still connect the reviewed immutable bundle to
the separate production Training advice layer, run holdout/regression tests
and live-device acceptance, and obtain explicit production authorization.
Do not treat package creation as model activation or release approval.

## Fixed version 5 shadow-model rehearsal (development only)

An independently verified, privately staged release snapshot can be checked
without publishing model weights or changing any gameplay:

```sh
node scripts/rehearse-training-model-release.mjs /private/staging/model.json /private/staging/model.manifest.json /private/staging/rehearsal-report.json
```

The `training-learning/release-candidate-runtime.mjs` module validates the
full release manifest and source model SHA-256, freezes its weight arrays and
uses the existing legal-move evaluator for card tie-breaks only. Its
**offline shadow** setting cannot activate production models. A conservative
rehearsal policy uses model-family minimum example counts (card 10, opening 20,
GO/STOP 20, special 10). These are release safety gates, **not a measured
accuracy threshold**; undertrained GO/STOP and special models do not override
the established rule-based recommendations. Opening inference is limited to
externally verified, eligible strategies, and GO/STOP must always honor public
state risk decisions.

A rehearsal report confirms deterministic guardrails; it does not establish
clinical/statistical confidence, learned recommendation accuracy, or a
complete production integration. Real labeled holdout and physical device
checks remain required before separately approved production release. Do
**not** commit real model weights into this repository or put the output
report in a public directory.
