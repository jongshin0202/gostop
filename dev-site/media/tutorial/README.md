# GoStop Live! — Silent Original-Game Tutorial Videos

These assets replace the first synthetic-narration/generic-illustration drafts **in the development-only Learning Center**.

## Files
- `GoStop_Live_Full_Game_Visuals_Silent.mp4`: 7:32, H.264, 1280×720, no audio stream.
- `GoStop_Live_Quick_Start_Game_Visuals_Silent.mp4`: 1:37, H.264, 1280×720, no audio stream.
- Matching English WebVTT captions and Markdown transcripts.

## Source provenance
- Game UI frames are captured from the actual locally served `dev-site/dist` build at source commit `b10c15c751073929a827baef742d4d4666db578b` (PC game menu, Friendly and Competitive menus, Training board, mobile-width Training board).
- Card artwork is taken exclusively from the same 48-card `Hwatu <month> <suffix>.svg` deck named in `game-engine.js`, via its matching `Hwatu overview.svg` SVG, rather than substitute drawings.
- Artwork: Spenĉjo, derived from Marcus Richert and Louie Mantia Jr., **CC BY-SA 4.0**; source `https://commons.wikimedia.org/wiki/Category:SVG_Hwatu`.
- Captured game UI images and game art are rearranged in informational chapter cards. Interface screenshots are real build captures. The videos do **not** claim the PC/phone side-by-side illustrations are recordings of two live synchronized sessions.
- No voice synthesis, music, background audio, gameplay source changes, private accounts, backend writes, or production asset changes.

## Verification
- Complete-tour SHA-256: `900b3a4ffa1316751079fbef0af086476a9402191238074bb910da894b9c248e`
- Quick-start SHA-256: `32a6b4a71a6aa0e306342024389592cdd7c2f178d8964dc4c28c4e6a28d31b34`
- Both were inspected via `ffprobe`, and only H.264 video streams exist. New unit regression guards both digests and native caption/MP4 references.

Final professional studio narration and verified recorded two-device gameplay remain **separate future production work**, and are not represented as complete.
