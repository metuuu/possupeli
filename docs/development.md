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
  css/              shared styles, game screen, statistics page
  js/boot.js        start screen; preloads the game, starts it and the sound on click
  js/main.js        game controller (?katso for Claude vs bot)
  js/physics.js     pig collider, throw, rest detection, pose classification
  js/pig-model.js   visual pig model
  js/scene.js       renderer, lights, table and camera
  js/audio.js       synthesized hit sounds, cues and music
  js/rules.js       scoring, Claude's strategy, probability models
  js/stats.js       statistics page
  vendor/           three.js and cannon-es
scripts/            dev server, build, deploy and asset rendering
tools/              physics measurement and shape search
docs/               documentation
```

## How it works

**Start screen.** The page opens on a start screen while the fonts, three.js
and cannon-es load and the table is drawn behind it. The button fills as the
files arrive and becomes *Aloita peli*. Browsers only allow audio after a user
gesture, so that click also starts the sound and the music.

**Sound.** Everything is synthesized with the Web Audio API; there are no
audio files. Each new contact between a pig and the table, the rim or the
other pig plays a hit whose loudness and brightness follow the impact speed.
Two music loops run continuously and crossfade on each turn: *Ilta-lounge* on
the player's turn and *Possupolkka* on Claude's.

**Physics.** See [physics.md](physics.md).

**Rules and strategy.** See [rules.md](rules.md).
