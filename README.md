# Offcut studio

A phone-first music studio in the browser. Bring in links, videos or audio, trim the pieces you want, arrange them on tracks, play instruments, record your voice, pull songs apart into stems, and export an MP3 or WAV.

## Start it

You need Python 3.10+, [ffmpeg](https://ffmpeg.org), and [Deno](https://deno.com) (YouTube links need it). Then:

    ./start.sh

On Windows, use WSL or Docker. The first run downloads about 3 GB; the first AI split also downloads its model.

**On your phone:** browsers only allow the microphone on secure (https) addresses. Install [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) and `start.sh` prints a private https address to open on your phone. Anyone who has that address can use your studio while it's running, so don't post it. Then use "Add to Home Screen" to install it like an app. On Android, Offcut then also appears in the Share menu of TikTok and YouTube.

**Hosting the app itself:** the `web` folder can sit on any https static host, so the app is always on your phone even when your computer is off. This one is at https://offcut-studio-seven.vercel.app and updates on every push to `main`. To give it links and AI splitting, run `./start.sh`, then paste the https address it prints into the app (palette button, Studio server). Hosting your own copy? Start with `OFFCUT_APP=https://your-app-address ./start.sh`.

**Docker:** `docker build -t offcut . && docker run -p 8000:8000 offcut`

## What runs where

| On the phone | On the studio server |
|---|---|
| Timeline, trimming, instruments, recording, mixer, effects, saving, export, quick 4-part split | Links (yt-dlp), very long or unusual files (ffmpeg), 6-part AI split (Demucs `htdemucs_6s`) |

Without the server the left column still works, so the `web` folder can sit on any static host.

## Good to know

- **Run the server at home if you can.** YouTube often refuses requests from cloud hosts.
- **Sites that ask you to sign in:** export a `cookies.txt` from your browser and start with `OFFCUT_COOKIES=/path/to/cookies.txt ./start.sh`. Keep that file private.
- **Links suddenly failing** usually means a site changed. Restart `start.sh`; it updates yt-dlp.
- **Piano and guitar** are the weakest parts of this AI model, especially piano. Vocals, drums and bass are strong.
- Only use sounds you have the right to use. Downloading may be against a site's terms.
- Themes, your own colors and installing are under the palette button.
- Instrument recordings are credited in `web/sounds/CREDITS.txt`. Keep that credit if you share the app.
- Songs live in the browser on that one device. Export anything you want to keep.
- Settings: `OFFCUT_MAX_MINUTES` (60), `OFFCUT_MAX_UPLOAD_MB` (800), `OFFCUT_SITES` (comma-separated allowed sites), `PORT` (8000).
