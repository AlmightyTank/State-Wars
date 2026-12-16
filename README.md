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
