# Development

The game is plain ES modules served as static files. There is no bundler and
no `npm install`; Node 18 or newer is only needed for the scripts below.

## Commands

| Command              | Description                                                    |
|----------------------|----------------------------------------------------------------|
| `npm run dev`        | Serve `src/` at http://localhost:8080                          |
| `npm run build`      | Build `dist/` and `build/possupeli-amplify.zip`                |
| `npm run preview`    | Serve `dist/` at http://localhost:8080                         |
| `npm run deploy`     | Build and upload to AWS Amplify                                |
| `npm run assets`     | Re-render the share image and icons with headless Chrome       |
| `npm run measure`    | Measure the pose distribution of the physics pigs              |
| `npm run zip-source` | Pack the project without `dist/` and `build/`                  |

ES modules do not load from `file://`, so open the game through a server.
Any static server works.

The build appends a version stamp to every CSS, JS and module import URL, so
browsers and the CDN never mix files from two deploys.

## Configuration

Site and deploy settings are not stored in the repository. Copy
`.env.example` to `.env` and fill it in; `.env` is ignored by git.

| Variable         | Used by          | Description                                       |
|------------------|------------------|---------------------------------------------------|
| `SITE_URL`       | build            | Public address, e.g. `https://example.com`        |
| `AWS_PROFILE`    | deploy           | AWS CLI profile                                   |
| `AMPLIFY_APP_ID` | deploy           | Amplify app ID                                    |
| `AMPLIFY_BRANCH` | deploy           | Amplify branch, default `main`                    |

The build writes `SITE_URL` into the canonical links, share tags,
`robots.txt` and `sitemap.xml`. Without it the build still runs, but share
previews need an absolute address. Variables set in the environment override
`.env`.

## Deploying

`npm run deploy` runs `scripts/deploy.sh`, which builds the site, uploads the
zip to Amplify Hosting with the AWS CLI and waits for the job to finish. Sign
in first:

```sh
aws sso login --profile "$AWS_PROFILE"
```

To deploy by hand, upload `build/possupeli-amplify.zip` in the Amplify console
(*Create new app* → *Deploy without Git*, or a new zip on an existing branch).
For Git-based deploys, `amplify.yml` runs `npm run build` and publishes
`dist/`.

## Layout

```
src/
  index.html        game screen
  stats.html        statistics and simulations
  possusota*.html   Possusota: money arena with the shared shop, and the fight
  css/              shared styles, game screen, statistics page
  js/boot.js        start screen: loading, game choice and menu music
  js/main.js        game controller (?katso for Claude vs bot)
  js/physics.js     pig collider, throw, rest detection, pose classification
  js/pig-model.js   visual pig model
  js/scene.js       renderer, lights, table and camera
  js/audio.js       synthesized hit sounds, cues and music
  js/rules.js       scoring, Claude's strategy, probability models
  js/stats.js       statistics page
  possusota/        Possusota code; run.js holds the saved game and moves between the pages
    raha-areena.js  money arena and shop: turns, throws, pay, Claude's visits
    raha-saannot.js arena rules: rings, pushes, turn order and Claude's throws
    raha-kentta.js  the giant coin, the pile below it and the aiming marks
    kauppa-saannot.js  prices, the shared shelf and what Claude buys
    kauppa.js       shop view: pig on the plinth, slots and shelf
    areenat.js      the four arenas and their objects
    heitto.js       throw physics, poses and timing-bar patterns
    muodot.js       collision shapes of the objects, measured from their visible models
    gear.js         item table (name, slot, price, card text) and item models
    saannot.js      fight rules: who shoots what, rams, damage and the forecast
    claude.js       Claude's throws; uses the same rules as the player's preview
    taistelu.js     the fight: turns, aiming, timing bar, throws and the end of the game
    merkit.js       the preview drawn on the field
    teot.js         how shots, hits and deaths look and sound
    lava.js         fight stage: renderer, camera, pigs, projectiles and dust
    veri.js, gore.js, tuli.js   blood and meat, flames and lightning
    asetukset.js    settings from the start menu: Claude's level and blood
    kuvat.js        pictures of the pigs, their moves and items
    varustelista.js   an enemy's items as a small list, opened from its icon
  vendor/           three.js and cannon-es
scripts/            dev server, build, deploy and asset rendering
tools/              physics measurement and shape search
docs/               documentation
```

## How it works

**Start screen.** The page opens on a loading bar while the fonts, three.js,
cannon-es and both menu tracks load and the table is drawn behind it. The
tracks are synthesized on the first visit, which takes a few seconds, and then
kept in the browser. The bar then shrinks into an arrow. Browsers only allow audio after a user gesture,
so that press starts the sound and opens the menu, where the player picks
Possupeli or Possusota. The menu music is one song in two arrangements that
play in sync; picking a game fades to its arrangement.

**Sound.** Everything is synthesized with the Web Audio API; there are no
audio files. Each new contact between a pig and the table, the rim or the
other pig plays a hit whose loudness and brightness follow the impact speed.
Two music loops run continuously and crossfade on each turn: *Ilta-lounge* on
the player's turn and *Possupolkka* on Claude's.

**Physics.** See [physics.md](physics.md).

**Possusota.** One game is five rounds in the money arena, then one fight in a
random arena. An unfinished game is not resumed: the menu always starts a new one.

The page opens on a giant coin with three rings worth 5, 3 and 1. Both sides start
with 10 coins. In a round each of the four pigs acts once: it is thrown onto the
coin or it visits the shop. The starter goes first and last, and the starter changes
every round. After the four turns every pig still on the coin earns its ring, and
the coin is cleared for the next round.

A pig that lands on an enemy pig pushes it away, and pushed pigs knock into others.
Going over the edge earns nothing. Pigs behave like sliding discs in
`raha-saannot.js`, which gives the same result for the aiming preview, the real
throw and Claude's choices. A pig flies nose first only when it will hit someone.

The pig that enters the shop is the one that buys, and it takes one item per visit.
The shelf is shared and changes every round, so what one side buys is gone for the
other. After the last round both sides take turns at one final shelf, one item at a
time, until neither wants more. Claude shops by the same rules and prices, and the
view follows it so the player sees what it takes. It buys a gun for both pigs first,
then utilities for pigs that have one, and spends what is left at the final shelf.
Which goods it favours, and how cautious it is, is drawn at random for each game.

The first game explains the arena, pushing and the shop when each comes up, and the
first fight opens with three tips (`vinkit.js`). Each is shown once: delete the
`possusota.tips.*` keys from localStorage to see them again.

Claude plays at the normal level unless the player picks the hard one in the start menu
(`possusota.hard` in localStorage). On normal it misses the green more often and by more,
and its choices are less careful. The levels are `LEVELS` in `claude.js` for the fight
and in `raha-saannot.js` for the money arena; shopping is the same on both.

Blood is off by default and can be turned on in the start menu when Possusota is
picked. When it is off, hits raise dust, a dead pig goes in a puff of smoke, and the
squelching sounds are left out. The choice is kept in localStorage as
`possusota.gore`.

The field is empty when a round starts. The sides throw in turns, one pig at a
time, until all four are on the field; then the pigs jump back to their throwers
and the next round begins. The side with more health opens the next round,
because throwing last is an advantage. The fight ends when a side has no pigs
left. A pig pushed over the edge loses health and sits out the rest of the round.

The player picks a pig and a move, and points at the field. The move is the pose
the pig lands in:

- on its feet it fires one weapon the player picks
- on its side it lobs a grenade over cover
- on its back it spins and fires everything at the pigs around it
- on its snout it does not shoot, but a ram throws the target far

A landed pig shoots at once if it has a target. Otherwise it stays on guard and
shoots the first enemy that comes within its marked area. A pig knocked over by a
mine or a shot keeps its shot and fires the way its new pose fires; with a rifle
or a mortar on its back it lobs from its side too, although the player can't pick
that pose for the throw. Hitting a pig rams it:
the target turns, slides and fires its loaded weapon in the new direction, and
that ends there. The thrower does not shoot after a ram, except with spring
shoes: they fire on the first touch and bounce on, landing in a random pose. The
rocket motor climbs above everything and then dives straight at the target, so
cover never blocks it, but a pig standing right in front of the target does. Mines
and smoke deploy on every landing. The horn makes the other pig on the field
shoot once more, right after the thrown pig's own shot; without a target it goes
back on guard. The knife stays stuck in the ground but never
in a pig.

`possusota.html?v` opens the money arena directly, without tips.
`possusota-taistelu.html?v=1` to `?v=6` open practice fights,
`&a=takapiha|satama|rintama|aamiainen` picks the arena,
`&me=backgun,springs|rifle` and `&ai=` set the gear, and `&auto` lets Claude
play both sides. Rings, rounds, starting coins and push lengths are constants in
`raha-saannot.js`; health, damage and ranges are in `saannot.js`, and prices in
`gear.js`.

`saannot.js` decides every hit before it is shown. The aiming preview, Claude's
planning and the real shots all call it, and `teot.js` only plays out the hits it
is given. Change damage and range in `saannot.js`, not in the effects, or the
preview stops telling the truth.

One stop of the timing bar decides length, direction and spin. Inside the green
area the throw does exactly what the preview showed. Outside it the error grows
steeply but without a jump (`OFF` in `heitto.js`), and the pig acts from where and
how it really landed. A throw on top of an object is simulated beforehand, and
the preview shows where the pig falls. `LEVELS` in `claude.js` sets Claude's accuracy.

Claude tries out many throws and scores what each one does. If the player still
has a throw left in the round, it also makes a rough guess at the reply to its
best ideas, so it tends to stay away from edges and take safer spots. It is meant
to miss things: how careful it is varies by fight and turn, and it only notices
some of the chances to push a pig over the edge. `BASE` in `claude.js` holds
these weights, and a level in `LEVELS` can replace them; more `spot` and less `whim`
make it play harder.

**Rules and strategy.** See [rules.md](rules.md).
