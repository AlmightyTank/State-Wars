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

## ElevenLabs announcer voice (optional)
1. Make an ElevenLabs account and copy your API key (Profile > API Keys)
2. Copy `.env.example` to `.env` and paste the key after `ELEVENLABS_API_KEY=`
3. Run `npm run voices` once. It pre-generates every fixed line (about 700 characters) and caches the audio in `voice-cache/`
4. Start with `npm run demo` or `npm start` (these read `.env`)
Lines are built from clips ("Texas" + "is out! Eliminated by" + "Oklahoma"), so live play reuses the cache and costs almost nothing.
`ELEVENLABS_MAX_CHARS` stops new API calls past that many characters per month; the robot voice covers the rest.
If the key is missing, wrong or out of credits, the game falls back to the robot voice automatically.
`ELEVENLABS_VOICE_ID` picks the voice (use a premade voice; library voices can need a paid plan).
