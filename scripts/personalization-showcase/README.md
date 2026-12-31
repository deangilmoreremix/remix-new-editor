# Personalization showcase

Makes the screenshots, feature recordings and films of the Personalize window that the landing page shows.

- **Recorder** (`record.mjs`): Playwright drives the real window, one scene per feature (`scenes.mjs`). Every API call is
  answered by `fixture.mjs` with a made-up business, so nothing is charged, sent or read from a real account.
- **Films** (`film/`): nine Remotion films (one hero, one per feature group) that use all 157 shot recipes of
  [video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft) (Apache-2.0) in this product's colors, screens and wording.
  The recipes and sounds are downloaded by `film/setup.sh`; they are not copied into this repo.

## Record

Start the app locally (`npx vite --port 3100`), then:

```sh
export REPO_ROOT=$PWD SHOWCASE_APP=smartvid OUT=/tmp/showcase PW_CHROMIUM_PATH=/usr/bin/google-chrome
node scripts/personalization-showcase/record.mjs shots          # clean 2x screenshots
node scripts/personalization-showcase/record.mjs video          # captioned 1080p recordings
node scripts/personalization-showcase/record.mjs video timeline # one scene
```

## Films

```sh
cd scripts/personalization-showcase/film && ./setup.sh
python3 thumbs.py smartvid /tmp/showcase && python3 skin.py smartvid && node textures.mjs smartvid
REMOTION_APP=smartvid node render.mjs /tmp/films      # each film with music, and again with sound effects only
```

`src/films.ts` is the storyboard, `src/live.ts` says where each recording is entered, `wording.json` holds the on-screen words.
`node check.mjs` confirms every recipe is used exactly once. `node review.mjs <out> 0.6` draws one still per shot.
Remotion has [its own licence](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md): free for individuals and small teams, paid for larger companies.

## Web files

```sh
node scripts/personalization-showcase/web-assets.mjs /tmp/showcase /tmp/films public/personalization-showcase src/data/personalizationShowcase.json
```

What the recordings do not show: voices, dubbing, lip sync, transcription and full-body recast are shown up to the button that
would start them. The on-device models and paid services were not run.
