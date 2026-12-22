# HangBong motion

Turns a screen recording into a 12 second vertical product video: 1080 x 1920,
30 fps, H.264.

## Set up once

You need Node.js 22.18 or newer, pnpm and FFmpeg.

```bash
cd motion
pnpm install
pnpm placeholder        # makes a test recording
pnpm export placeholder # makes out/placeholder-v1.mp4
```

The first render downloads Remotion's browser. If a machine blocks that
download, set `REMOTION_BROWSER_EXECUTABLE` to a Chrome headless shell.

## Make a video

1. Record the feature with demo data, never a real customer's. Leave a second
   of stillness before the tap and after the result.
2. Save it in `public/recordings/`, for example `checkout.mp4`.
3. Open this folder in Claude Code and run:

```
/demo-cut checkout.mp4 Show a customer paying with KHQR
```

## The 360 frames

| Frames  | What happens                                                  |
| ------- | ------------------------------------------------------------- |
| 0-29    | Opens already moving, on the starting screen                  |
| 30-59   | Eases toward the control                                      |
| 60      | The control changes state, the click sounds, the camera stops |
| 61-299  | Waiting time is cut and the control grows into the result     |
| 300-359 | The result holds completely still for two seconds             |

`tapFrame`, `zoomScale` and `holdFrames` are editable in the Studio.

## Commands

| Command                                 | What it does                                        |
| --------------------------------------- | --------------------------------------------------- |
| `pnpm studio`                           | Live preview, with half speed playback              |
| `pnpm inspect <recording>`              | Stills every 0.5 seconds, with timestamps           |
| `pnpm inspect <recording> --around 3.2` | Every frame within half a second                    |
| `pnpm crops <shot> --write`             | Compares 1.2x, 1.6x and 2x, keeps the tightest fit  |
| `pnpm sfx <file> <name>`                | Trims silence before a sound's first peak           |
| `pnpm qa <shot> --safe-zones`           | Six stills to check, with app buttons marked in red |
| `pnpm qa <shot> --transition`           | Every second frame of the transition                |
| `pnpm export <shot>`                    | Renders a new version and checks the file it wrote  |

To preview one shot: `pnpm studio --props=shots/placeholder.json`.

Each video is one file in `shots/`. Stills go to `work/` and videos to `out/`.
Neither is committed, and neither are recordings, so keep your own copies.

## Safe zones

Captions and warnings use the strictest margins we found, for TikTok in-feed
ads: 240 px at the top, 660 px at the bottom, 120 px at the sides, and a 180 px
button column at the lower right. They come from
[a write-up of TikTok's template](https://www.manypixels.co/blog/social-media-design/tiktok-ad-specs),
not from TikTok directly. Check the ad preview before paying for reach.

## Licenses

Remotion is free for individuals and organizations of up to 3 people. Larger
ones need a [company license](https://www.remotion.dev/docs/license), passed as
`REMOTION_LICENSE_KEY`. The fonts are under the Open Font License. The click
sound was generated for this project.
