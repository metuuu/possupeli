# poppodi-pro-possupeli: Pass the Pigs with real physics

A browser game of *Heitä sikaa* (Pass the Pigs). The pigs are thrown with a physics engine, and the score is read from the pose they come to rest in. Play against Claude's risk strategy on a phone or desktop. The UI is in Finnish.

- **Game** (`index.html`): a full-screen table with a minimal HUD. Points rise from the pigs and fly into the turn total. Controls: *Heitä* (Space, or tap the table) and *Pankkiin* (Enter). Speed is in the menu: Hidas, Normaali (default) and Nopea.
- **Start screen** (`js/boot.js`): the page opens on a start screen while fonts, three.js and cannon-es load and the table is drawn behind it. The button fills with gold as files arrive and turns into *Aloita peli*. That click is the user gesture browsers require before playing audio, so the music starts right away. Sound on/off and the rules are available before starting.
- **Sound** (`js/audio.js`): everything is synthesized with the Web Audio API, so there are no audio files. Every new contact between a pig part and the table, rim or other pig plays a hit whose loudness and brightness follow the impact speed from the physics. Game events have short cues. Two music loops play all the time and crossfade on each turn: *Ilta-lounge* on your turn, *Possupolkka* on Claude's. The menu has Äänet and Musiikki switches, and desktop has a mute button; all three are remembered.
- **Watch mode** (`index.html?katso`, optional `&raja=30`): Claude plays a fixed-limit bot on the physics table.
- **Statistics** (`stats.html`): Claude vs bot simulations, solo-game turn counts, bank-limit comparison and the pose table (physics pigs vs real pigs).

Live: https://example.com

- 3D: [three.js](https://threejs.org) r128
- Physics: [cannon-es](https://github.com/pmndrs/cannon-es) 0.20.0
- Both libraries are vendored in `src/vendor/` (MIT licences in `src/vendor/licenses/`).
- No npm install and no bundler are needed. You only need Node 18 or newer for the dev server, the build and the tools.

## Run locally

```bash
npm run dev        # serves src/ at http://localhost:8080
```

ES modules don't load from `file://`, so use the dev server instead of opening `index.html` directly. Any static server works.

## Deploy

```bash
npm run deploy     # build + upload to the Amplify app behind example.com
```

`scripts/deploy.sh` uses the AWS CLI with the `your-aws-profile` profile (override with `AWS_PROFILE`) and the Amplify app `your-amplify-app-id` (override with `AMPLIFY_APP_ID`). Sign in first with `aws sso login --profile your-aws-profile`.

## Build for AWS Amplify Hosting

```bash
npm run build      # → dist/ and build/possupeli-amplify.zip
npm run preview    # serves dist/ at http://localhost:8080
npm run zip-source # → build/possupeli-source.zip (this project without dist/ and build/)
```

**Manual deploy (no Git):**

1. Open the Amplify console and choose *Create new app*.
2. Choose *Deploy without Git*.
3. Upload `build/possupeli-amplify.zip`. `index.html` is already at the zip root, which Amplify requires.

To update an existing app, open it in the Amplify console and upload a new zip to the same branch.

**Git deploy:** push this folder to a repository and connect it in Amplify. `amplify.yml` runs `npm run build` and publishes `dist/`.

The build adds a version stamp to every CSS, JS and module import URL. Browsers and the CDN therefore never mix old and new files after a redeploy.

## Project structure

```
src/
  index.html          game screen (HUD, menu, rules and game-over dialogs)
  stats.html          statistics and simulations page
  css/base.css        shared colours, type and buttons
  css/game.css        game screen (desktop and mobile)
  css/stats.css       statistics page
  js/boot.js          start screen: preloads fonts, 3D engine and physics with a progress fill, starts game and sound on click
  js/main.js          game controller: play against Claude, or ?katso for Claude vs bot
  js/physics.js       pig collider, table, throw, rest detection, pose classification (shared with tools/)
  js/pig-model.js     visual pig: rounded body, lathe snout, floppy ears, hooves, curly tail
  js/audio.js         synthesized hit sounds, game cues and the two crossfading music loops
  js/scene.js         renderer, lights, table, camera that frames the table for any screen shape
  js/rules.js         scoring, Claude's strategy, probability models for statistics
  js/stats.js         statistics page: simulations (Claude vs bot, solo game, limit comparison) and pose table
  vendor/             three.module.js, cannon-es.js
  og-image.png, favicon.ico, icon*.png, icon.svg, apple-touch-icon.png
                      share image and icons, rendered by `npm run assets` from scripts/assets/
  site.webmanifest, robots.txt, sitemap.xml
scripts/build.mjs     build + zip (zip writer in scripts/zip.mjs, Node built-ins only)
scripts/serve.mjs     static dev server
scripts/make-assets.mjs  renders the share image and icons with headless Chrome (npm run assets)
tools/measure.mjs     measure the pose distribution of the physics pigs in Node
tools/search.mjs      random search over pig shape parameters
amplify.yml           Amplify build settings for Git-based deploys
```

## How the physics pig works

The visible pig is decorative. The collider in `physics.js` is what decides the result:

- **Body:** a box with flat sides and a flat back, plus a sphere for a round rear end, so the pig can't stand on its tail.
- **Head, snout, ears and legs:** separate shapes. The front legs are splayed slightly.
- **Centre of mass:** shifted towards the head (`CX`).
- **Invisible ear plates:** thin boxes under the ears (`pl`, `pw`, `pang`, `ptilt`, `pdx`, `pdy`, `pdz`). They let the pig rest leaning forward on an ear ("poskellaan", Leaning Jowler). This pose is a knife-edge: a slightly bigger plate makes Leaning Jowler common but steals every Snouter.
- **Rubber toy damping:** once a pig slows down near the table, strong damping (`ad2`, `ld2`) stops it quickly, so a throw takes about 3 seconds.
- **Pose classification** (`classify`) uses the pig's orientation and which parts touch the table:
  - ear down and leaning forward → poskellaan
  - snout down and leaning forward → kärsällään
  - otherwise side, back or feet, from the orientation
  - pigs touching each other → all points lost
  - fell off the table, leaning on the rim, or unclear pose → rethrow

Measured over 12,000 throws (four runs of `node tools/measure.mjs 3000`):

| Pose | Physics pigs | Real pigs (Kern 2006) |
|---|---|---|
| Side (both) | 57.5 % | 65.1 % |
| Razorback (selällään) | 27.1 % | 22.4 % |
| Trotter (jaloillaan) | 11.1 % | 8.8 % |
| Snouter (kärsällään) | 3.6 % | 3.0 % |
| Leaning Jowler (poskellaan) | 0.65 % | 0.61 % |
| Pigs touching (per throw) | 0.8 % | ~0.3 % (estimate) |

After changing `PIG` in `physics.js`, re-measure, then update `PHYS` in `rules.js`. The statistics sections use those numbers, because thousands of simulated games can't each be thrown with the physics engine.

## Rules used

- **One pig:**
  - Razorback (on its back): 5
  - Trotter (on its feet): 5
  - Snouter: 10
  - Leaning Jowler: 15
- **Doubles:** 4× the single value (20, 20, 40, 60).
- **Both pigs on the same side:** 1.
- **Opposite sides (pig out):** the turn's points are lost.
- **Pigs touching each other:** all of that player's points are lost.
- **Winning:** the first player to reach 100 wins immediately.

Claude chooses its bank limit at the start of each turn:

- **20** by default
- **25** when behind by 20 or more
- **35** when the opponent has 80 or more
