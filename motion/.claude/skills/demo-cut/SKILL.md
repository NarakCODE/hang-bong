---
name: demo-cut
description: Turn any screen recording into a studio-grade vertical product demo
argument-hint: <recording.mp4> <what the video should show>
disable-model-invocation: true
---

Make a vertical product demo from: $ARGUMENTS

The first word is a file in `public/recordings/`. The rest is the feature
brief. Work in the `motion/` folder and read `README.md` there first.

The look is already set in `src/`: fonts, colors, easing, click level, 30 fps,
360 frames, caption slots and the two second hold. Change only a new shot file,
`shots/<name>.json`, unless the person asks for a different look.

Never reuse coordinates, copy or times from another shot file. Measure every
recording from scratch.

## 1. Find the two moments

1. Run `pnpm inspect <recording>` and look at the grid it writes.
2. Find the action: the first frame where the control visibly changes state.
   Find the result: the first frame where the finished output is readable.
3. Run `pnpm inspect <recording> --around <seconds>` for each one and pick the
   exact frame. Use the printed timestamps, never an estimate.
4. Open the full size frame of the action and measure the control, label
   included. Do the same for the result's key text. Areas are the centre, width
   and height as a percentage of the recording.

Stop and tell the person if either moment is missing, or if the recording shows
a real customer's name, phone number, address, balance or token.

## 2. Write the shot file

Copy the shape of `shots/placeholder.json`. `src/schema.ts` explains every
field. Leave out a field to use the default in `src/Root.tsx`.

- `cuts` skips waiting time and shows steps between the tap and the result.
- `anchor` is the element that grows into the result, usually the tapped button
  into the confirmation card. Set it only when both areas are clearly visible.
  Otherwise use `null`, which is a clean cut.
- `resultView` frames the hold so the key text is readable on a phone.

## 3. Pick the zoom

Run `pnpm crops <name> --write` and look at the stills. It keeps the tightest
zoom with 48 px beside the label. If none fits, try smaller `--scales`.

## 4. Sound and captions

- The click plays on `tapFrame`. Clean a new sound with
  `pnpm sfx <file> <name>` first. If the recording has its own clean click, set
  `sourceAudio` to true and `clickSfx` to null.
- With a voiceover, put it in `public/voice/`, transcribe it with
  `/remotion-captions`, and show the person the transcript before using it.
  Flag product names and all Khmer text for them to check. Finish speaking
  before the hold starts, because captions would break the still.

## 5. Check, then export

1. Run `pnpm qa <name>`, and again with `--safe-zones`. Look at all six stills
   for clipped labels, duplicate elements and leftover overlays.
2. Run `pnpm qa <name> --transition` and check that the anchor lines up with
   the recording at both ends.
3. Fix what you find, then run `pnpm export <name>`. It never overwrites an
   earlier version.

Report the file, the action and result times you measured, the zoom you picked,
and anything you could not check.
