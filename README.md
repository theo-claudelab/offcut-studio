# Offcut studio

A phone-first music studio in the browser. Bring in links, videos or audio, trim the pieces you want, arrange them on tracks, play instruments, record your voice, pull songs apart into stems, and export an MP3 or WAV.

The app is live at https://offcut-studio-seven.vercel.app and can be installed from there. It works without a server.

## Run the server

The server adds link imports and six-part AI splitting. The [step-by-step guide](https://offcut-studio-seven.vercel.app/server.html) covers Ubuntu, Mac and Windows. In short, on Ubuntu:

    sudo apt update && sudo apt install -y curl ffmpeg && curl -fsSL https://offcut-studio-seven.vercel.app/install.sh | bash

It installs into `~/offcut-studio-main` (Python, Deno, cloudflared and the Python packages stay inside that folder), then prints an address and a code. In the app, tap the palette button, **Link a server**, and type both. Run the same command to update and start it again.

**The code:** every request needs it, apart from a check that the server exists. It's new on each start unless you set `OFFCUT_CODE`. Ten wrong tries in a minute pause linking for a minute.

**From a clone:** `./start.sh` does the same without updating.

**Docker:** `docker build -t offcut . && docker run -p 8000:8000 offcut`. The code is in the container's log. Phones need an https address, so put it behind a tunnel or proxy.

**Hosting your own copy of the app:** put the `web` folder on any https static host and start the server with `OFFCUT_APP=https://your-app-address`.

**Sync:** `api/sync.js` runs on Vercel and needs a private Blob store connected to the project, plus a `BLOB_READ_WRITE_TOKEN`, which connecting the store sets. Devices encrypt everything with a key made from the sync code (PBKDF2, AES-GCM), so the store only holds unreadable data and a lost code can't be recovered. Clips made from notes travel as notes; recordings and imports as 16-bit FLAC. Limits fit Vercel's free plan and can be changed with `SYNC_MB_EACH` (250), `SYNC_MB_ALL` (900) and `SYNC_STUDIOS` (10). Without a store, the rest of the app works as before.

## What runs where

| On the phone | On the studio server |
|---|---|
| Timeline, trimming, instruments, recording, mixer, effects, saving, export, quick 4-part split | Links (yt-dlp), very long or unusual files (ffmpeg), 6-part AI split (Demucs `htdemucs_6s`) |

Without the server the left column still works, so the `web` folder can sit on any static host.

## Good to know

- **Run the server at home if you can.** YouTube often refuses requests from cloud hosts.
- **Sites that ask you to sign in:** export a `cookies.txt` from your browser and start with `OFFCUT_COOKIES=/path/to/cookies.txt ./start.sh`. Keep that file private.
- **Links suddenly failing** usually means a site changed. Restart the server; it updates yt-dlp.
- **Piano and guitar** are the weakest parts of this AI model, especially piano. Vocals, drums and bass are strong.
- Only use sounds you have the right to use. Downloading may be against a site's terms.
- **Settings** (sliders button): interface size (automatic, small to extra large), track height, themes, grid, ruler, count-in, microphone, export defaults, storage, server.
- **Space**: place each track around your head for headphones, near or far, high or low. Let it circle in time with the song, or give it timed moves: tap "Around me" or "Behind me", or press Play and drag to record a path. Exports keep it.
- **56 instruments and voices**, chords that play themselves, and a **Change instrument** button that keeps the notes.
- **Loops and Drummer**: 316 ready-made parts in your key, chords and tempo, with adlibs and vocals, filtered by genre, kind or search, and a star to keep favorites; and a drummer you steer by dragging a dot. Both write notes you can edit.
- **Loop a track** a set number of times or to the end of the song, or repeat one part while you listen (L).
- **Effects**: reverb, echo, tone, grit, chorus, filter, and ready-made presets.
- **Sync**: the same projects, preferences and server link on every device that has your sync code. If two devices change one project, both versions are kept.
- **Several at once**: Shift-click clips or track names, drag a box across empty space (hold first on a phone), or Ctrl+A. Then move, copy, split, adjust or delete them together.
- **Speed**: a clip's speed can change with or without its pitch (Adjust, Keep the pitch).
- **Track order**: drag a track's name up or down (hold first on a phone).
- **Projects** (song name, top left): keep several, rename, duplicate, delete, and save or open `.offcut` project files.
- **Export**: the mix, separate tracks in a zip, one clip, or a project file. MP3, WAV, FLAC and AIFF everywhere; M4A and Opus where the browser can encode them. Bitrate, bit depth, sample rate, loudness target, range, fade and tags.

An `.offcut` file is a zip with `project.json` and each sound as 24-bit FLAC (or 32-bit WAV for an exact copy).
- Instrument recordings are credited in `web/sounds/CREDITS.txt`. Keep that credit if you share the app.
- Songs live in the browser on that one device. Export anything you want to keep.
- Settings: `OFFCUT_MAX_MINUTES` (60), `OFFCUT_MAX_UPLOAD_MB` (800), `OFFCUT_SITES` (comma-separated allowed sites), `PORT` (8000).
