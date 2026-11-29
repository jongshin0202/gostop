# GoStop Live! — Professional How-to Film Production Brief

**Branch:** Development only. **Audience:** First-time GoStop players worldwide and returning users looking up controls.
**Status:** A chaptered illustrated walkthrough and standalone guide are implemented in `dev-site/learn-center.*`. This file defines the **separate final recorded-film deliverable**; the animated walkthrough is not an MP4 or a substitute for verified real-device footage.

## Deliverables
1. **Full film:** A polished, chaptered ~7–9 minute 1920×1080, 16:9 H.264/AAC MP4 with licensed narration, captions, a consistent visual identity, and real footage from the development version of GoStop Live!.
2. **Quick Start:** 75–90 seconds assembled from the full film’s already verified footage.
3. **Subtitles/transcript:** English master captions and narration script; Korean and remaining game languages added only after rule terminology review. Provide .vtt chapters/captions and accessible HTML transcript.
4. **Reusable source:** Editable timeline project and graphics, with source screenshots, documented card assets, licensing and version tag so interface changes can be patched without redoing the entire film.
5. **Responsive guide:** `learn-center.html` linked from the existing game help, with controls, game modes, continuity, rules, card art, scores, specials, and search.

## Film chapters (proposed timings)
| Chapter | Approx. | Recording / visual | Voice-over goal |
|---|---:|---|---|
| What is GoStop? | 0:00–0:55 | Genuine Hwatu cards, matching family close-up, scored capture | Explain 48 cards, 12 families, match/capture/score/GO-STOP, why it is fun |
| Find your way around | 0:55–1:30 | Real main menu and full game HUD with guided highlights | Identify Friendly, Competitive, Leaderboards, hand, table, deck and captures |
| PC and mobile controls | 1:30–2:30 | 60 fps desktop mouse capture, physical mobile hand/flick capture, target choice | Show one selection, second click/tap, upward flick, horizontal browse, cancel, scoring info |
| Friendly / Competitive modes | 2:30–3:40 | Development test accounts, create Friendly room, copy link, accept join; ranked menu | Training/solo/invite vs ranked solo/online, virtual Coins and friend requests |
| PC ↔ mobile continuity | 3:40–4:55 | Two actual devices, matching account/seat, synchronized capture, phone background/return | Prove supported continuity without claiming every mode behaves identically |
| How to play GoStop | 4:55–6:05 | Real deck/card art, turn diagram, one complete capture, target choice | Match families, play hand card, flip draw pile, capture or leave on table |
| Scoring and special moves | 6:05–7:35 | Scoring panel, bird trio, red/blue/plain Stripes, singles, Bomb blank turns, first/third Poop | Explain major bonuses accurately, show 3-Ppeok automatic 7-point terminal result |
| GO or STOP | 7:35–8:30 | Genuine GO/STOP decision and end screen; return to Training menu | Explain decision, stakes and when to practice |

## Mandatory capture tests before narration lock
- **No mocked success presented as a real recording.** Use a separate development test account, test friend account and private dev backend. Obscure any account IDs or personally identifying details.
- Capture a real PC move → same authoritative match appears on real phone → phone move → PC updates. Specify whether this is supported Competitive Solo same-account synchronization versus Friendly guest-seat reconnect. Record a separate phone background → fullscreen restore demonstration.
- Confirm the currently deployed UI controls on Windows/Mac and Android before recording. Mobile input gesture demonstrations should include a visible hand/finger indicator that matches real touch events, not just a CSS fake.
- Confirm Friendly invitations, Competitive Online request controls, Auto Match, Search Player, pause/abandon, and account-specific continuation against current development behavior. Do not imply unsupported instant switch in every mode.
- Cross-check every scoring statement and special event with current `game-engine.js`, gameplay UI and regression tests. Include first Poop +7, third Poop terminal at 7 base points without GO/STOP, Bomb blank turns, 5-BIRDIES, Stripes, GO multipliers.
- Test playback at mobile and desktop widths, captions, seeking, replay, keyboard accessibility, reduced motion and accessibility contrast.

## Visual and audio direction
- Brand: dark green felt, warm gold, deep ink and ivory, actual licensed Hwatu card art. No stock people, no unlicensed music, no AI-generated pseudo gameplay.
- Show an unobtrusive cursor circle/finger ring and only one action focus at a time. Use short zooms and split-screen when demonstrating handoff.
- Always show the result of the action (card played, capture resolved, score moved, friend joined) rather than only narrating it.
- Professional, warm and unhurried narration. Avoid browser TTS in the final MP4. Narration and captions should be recorded from the same finalized script; validate pronunciations of Korean terms.
- Each shot should have a verified reference session/build and an edit ID, such as `DEV-SHA/PC-CAPTURE-01`.

## Media integration gate
The animated player in `learn-center.js` is the functional interim chapter experience. When genuine recorded MP4 and caption assets are ready, integrate them through a **new tutorial-only component**, keeping the illustrated guide and chapter navigation. Preserve dev/production separation. Do not edit protected gameplay sources or deploy to production without explicit authorization.
