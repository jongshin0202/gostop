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
