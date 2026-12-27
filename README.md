# 3nd3r TV

Always-on retro cable TV built from [Internet Archive](https://archive.org) videos, live at **https://tv.3nd3r.net**.

Every channel is a playlist on a fixed, looping schedule. Each browser works out from the clock where "now" falls in that loop, so every viewer sees the same thing at the same moment. There is no streaming server, and video plays straight from `https://archive.org/download/<identifier>/<file>`.

## Features

- Landing screen with the channel list. Press **TUNE IN** or any key to start.
- Full-screen player with a corner channel emblem (the station "bug"), plus a short burst of static when you change channels.
- Channel up/down, typing a channel number, and a TV guide grid with channels as rows and 30-minute columns in your local time.
- An info panel with what's on now, a progress bar, UP NEXT, the channel blurb, and the next 12 hours.
- Each channel has its own URL, for example `/star-trek-voyager`.
- Works on desktop and mobile. Swipe up or down on the picture to change channels.
- Starts muted so autoplay works. Unmute with the sound button or **M**.
- If a video errors or stalls for 15 seconds, the player shows static briefly and skips to the next item on that channel.

### Keys

| Key | Action |
| --- | --- |
| ↑ / ↓, Page Up / Page Down | Channel up / down |
| 0-9, then Enter or wait | Jump to a channel number |
| Backspace | Last channel |
| G | TV guide |
| ← / → | Scroll the guide in time |
| I or L | Info and next 12 hours |
| M | Mute / unmute |
| F | Fullscreen |
| Esc | Close the guide or info panel |

## Layout

```
channels.def.json      channel definitions: numbers, names, blurbs, archive.org queries and identifiers
build_channels.py      builds site/channels.json from channels.def.json
check_links.py         daily link check: re-verifies URLs, rebuilds or prunes dead items
site/                  the static site (index.html, app.js, style.css, branding, channels.json)
site/logo.svg          main logo
site/favicon.svg/.ico  favicon
site/og-image.png      social preview image
site/bugs/<slug>.svg   per-channel emblem
tools/make_branding.py regenerates the logo, favicon, and channel emblems
deploy/                nginx site config and the systemd link-check timer
```

## Rebuilding the lineup

```sh
python3 build_channels.py              # rebuild every channel
python3 build_channels.py --only star-trek-voyager
python3 build_channels.py --refresh    # ignore the metadata cache in .cache/
python3 build_channels.py --no-verify  # skip URL checks (faster, not for production)
```

The script uses only the Python standard library. For each channel it:

1. Collects item identifiers from the explicit `identifiers` lists and from each `query` (advancedsearch API, sorted by downloads).
2. Reads each item's metadata (`https://archive.org/metadata/<id>`) and picks the best MP4 for each video: an h.264 derivative first, then other MP4s, then 512kb MP4s.
3. Merges alternate encodes of the same film, drops duplicate titles, and applies the title exclusions and duration limits.
4. Range-checks every video URL and drops any that do not return video.
5. Shuffles each channel's order with a fixed seed, so rebuilds keep the same order unless the items change.

Then copy `site/` to the web root (see Deploy).

## Adding a channel

1. Add an entry to `channels` in `channels.def.json`:

   ```json
   {
     "number": 45,
     "slug": "sci-fi-radio",
     "name": "SCI-FI RADIO",
     "blurb": "Short description shown in the info panel.",
     "target_hours": 8,
     "sources": [
       { "query": "collection:prelinger AND mediatype:movies AND subject:space", "rows": 40 },
       { "identifiers": ["some_archive_identifier"] },
       { "identifier": "multi_file_item", "file_regex": "\\.ia\\.mp4$", "title_regex": "prefix-(.*)\\.ia\\.mp4$" }
     ]
   }
   ```

   Useful per-channel or per-source options: `target_hours`, `min_seconds`, `max_seconds`, `max_mb`, `max_files` / `max_files_per_item`, `file_regex`, `file_exclude`, `single` (keep only the longest video of each item), `rewind` (show the REWIND badge), `shuffle` (false keeps archive order), `title_replace` (list of [regex, replacement] pairs), and `exclude_title`.

2. Optional: add an emblem. Put a glyph for the new slug in `GLYPHS` and a color in `ACCENTS` in `tools/make_branding.py`, then run `python3 tools/make_branding.py`. Without one, the channel uses `bugs/default.svg`.
3. Build and deploy:

   ```sh
   python3 build_channels.py --only sci-fi-radio
   ./deploy/deploy.sh
   ```

The channel is then at `https://tv.3nd3r.net/sci-fi-radio`.

## Link check

`check_links.py` re-verifies every URL in `site/channels.json`. If any are dead, it rebuilds from `channels.def.json`. If the rebuild fails or looks incomplete, it prunes the dead items instead. It never replaces the lineup when more than half the URLs fail, which guards against an archive.org outage. On boston a systemd timer runs it daily at about 4:30 AM Central and copies the result to `/var/www/tv`:

```sh
systemctl list-timers 3nd3r-tv-linkcheck.timer
sudo systemctl start 3nd3r-tv-linkcheck.service   # run it now
journalctl -u 3nd3r-tv-linkcheck.service
```

## Deploy

The site is static and served by nginx on boston from `/var/www/tv`. The working copy lives in `~/3nd3r-tv`.

```sh
cd ~/3nd3r-tv && git pull && ./deploy/deploy.sh
```

`deploy/deploy.sh` copies `site/` into `/var/www/tv` with sudo.
