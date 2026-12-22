# HangBong motion

Vertical ads and social shorts, cut from real screen recordings with Remotion.
Read `README.md` for the workflow. To make a video, use `/demo-cut`.

- This folder is separate from the app: its own `pnpm install` and lockfile. Run
  every command from here. Do not add it to the root workspace.
- Never invent or redraw HangBong's interface. Use pixels from the recording.
- Only show features that work today. Check the app before a video claims one.
- `DESIGN.md` covers app UI. Here, use the colors and fonts in `src/theme.ts`,
  weight 500, sentence case, and no gradients, glows or shadows.
- Do not commit recordings, voiceovers or exports.
- Drive all motion from `useCurrentFrame()`. CSS transitions do not render.
- Run `pnpm typecheck` after changing `src/`.
