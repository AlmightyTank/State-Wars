# State Wars - TikTok LIVE territory game

## Setup (once)
1. Install Node.js 18+ (nodejs.org)
2. In this folder run:  npm install

## Test without going live
    node server.js --demo
Open http://localhost:3000 in a browser (fake viewers join and fight).

## Go live
    node server.js --user=YOUR_TIKTOK_NAME
Start your TikTok LIVE first, then run this. In TikTok LIVE Studio or OBS add a
Browser/Web source: URL http://localhost:3000  size 1080 x 1920.

## How it plays
- Viewer comments a state (Texas, or TX) -> joins that state
- Each like/heart = 1 troop. Troops capture neighboring counties automatically
- Gift worth 100 coins = jet strike, 5,000 coins = nuke (hits the biggest rival)
- A state with no land is OUT; any viewer commenting it again brings it BACK (+4 areas, 15s wall)
- Round is 6 minutes: most land wins. Wins and Hall of Fame persist in stats.json
- Tune everything in config.json

## Quick manual test (server running)
http://localhost:3000/api/sim?type=comment&uid=bob&text=texas
http://localhost:3000/api/sim?type=like&uid=bob&count=50
http://localhost:3000/api/sim?type=gift&uid=bob&coins=5000

Note: the TikTok connection uses an unofficial library (tiktok-live-connector), so it can break if TikTok changes things.

## Sound and announcer
Everything is synthesized, no sound files needed. Options go on the page URL, e.g. `http://localhost:3000/?vol=0.7`
- `vol=0.8` master volume, `sound=0` mute everything, `announcer=0` effects only
- `tts=server` robot radio voice (works anywhere), `tts=browser` your computer's voices, default `auto`
- `voice=commander|general|hype|soldier|captain|robot` picks the server voice (default commander)
- Press M on the page to mute/unmute
In OBS/LIVE Studio browser sources sound plays by itself. In a normal Chrome tab click the page once to enable it.
Announcer calls: joins, jet/nuke launches, eliminations, comebacks, lead changes, time warnings, round start and winner.

## Announcer voice
`TTS_PROVIDER` in `.env` picks the voice: `auto` (default: local Kokoro, then ElevenLabs if a key is set, then robot), `kokoro`, `elevenlabs` or `robot`.
Every line is built from short clips ("Texas" + "is out! Eliminated by" + "Oklahoma") and cached in `voice-cache/`, so each one is only made once.
Run `npm run voices` once to pre-make all fixed lines.

### Local voice: Kokoro (free, runs on your PC, Apache-2.0 so fine for monetized streams)
1. `npm install`
2. `npm run voices` (first run downloads a ~90 MB model, then makes the clips on your CPU)
3. Pick a voice with `KOKORO_VOICE=` in `.env`. Male: am_michael (default), am_fenrir, am_adam, am_eric, am_onyx, am_liam, am_puck, bm_george, bm_fable, bm_daniel, bm_lewis. Female: af_heart, af_bella, af_nicole, af_sarah, af_kore, af_nova, af_river, af_sky, af_alloy, af_aoede, af_jessica, bf_emma, bf_isabella, bf_alice, bf_lily
4. Changed the voice? Run `npm run voices` again (each voice has its own cache)

### ElevenLabs (optional)
Set `TTS_PROVIDER=elevenlabs` and `ELEVENLABS_API_KEY=` in `.env`, then `npm run voices`. The free plan is non-commercial. `ELEVENLABS_MAX_CHARS` caps monthly usage.


## Maps
Maps live in `public/maps/`. After each round viewers vote (comment a map name) for the next one; set the first map with `--map=uk` or `START_MAP`.
Included: United States (counties), United Kingdom, France, Italy, Spain, Canada, Mexico, Germany, Australia, Brazil, Japan, India.
Rebuild or add maps with `node build-maps.js path/to/ne_10m_admin_1_states_provinces.geojson` (Natural Earth admin-1 data) after adding an entry to `MAPS` in `build-maps.js`. `node build-map.js` rebuilds the US map.
Run `npm run voices` again after adding maps so the new region names have voice clips.

## Zombie Outbreak mode
`npm run outbreak` (or `npm run outbreak-demo`) starts the co-op mode: after a short delay a zombie horde appears and spreads across the map.
Viewers still comment their region to join. Hearts = defense and cures, 100 coins = air strike on the horde, 5K = nuke. Teams never fight each other, only the zombies.
The round ends with HUMANITY SURVIVES (zombies hold under half the map) or ZOMBIES WIN. Tune with `zombieRate` (spread speed) and `zombieDelaySeconds` in `config.json`.
Run `npm run voices` again for the new announcer lines.
