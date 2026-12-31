# NabuCast | پادکست‌های ایران و جهان

A multilingual podcast directory with a Persian right-to-left interface and Telegram Mini App. Browse 22 categories, explore 24 curated collections and search by show or creator. Listening history, playback position, bookmarks, theme and followed shows are local to the current browser profile. No Telegram identity is required to browse.

- [Open NabuCast](https://cast.nabuxai.com)
- [Creator studio](https://cast.nabuxai.com/app/)
- [Telegram bot](https://t.me/MojCastFarsiBot)

## Run

Use Node 24.15 or later and npm. The frontend is Nuxt 4. The production package combines the generated frontend and a Fetch API handler in one ESM worker.

```sh
npm ci
npm run dev
npm test
npm run typecheck
npm run build
node scripts/check-build.mjs
npm start
```

The default port is 3000. Set PORT for the Node server. Deploy dist/server/index.js as an ES module Worker or run npm start behind HTTPS. The frontend calls same-origin /api endpoints. Serving .output/public alone will leave the directory and bot unavailable. The older Laravel tree is separate. A Laravel installation can link to this app using PUBLIC_APP_URL. Its optional Mix toolchain uses npm run mix:install and npm run mix:build.

## Telegram

Set TELEGRAM_BOT_TOKEN in the server secret store and PUBLIC_APP_URL to the public HTTPS origin without a trailing slash. Never prefix the secret with NUXT_PUBLIC or commit credentials. Configure the bot once using npm run bot:setup from an environment with the same secret. This sets commands, the chat menu and the secret-checked webhook at /api/telegram. Use npm run bot:poll only on a development bot with no active webhook. Rotate the token in BotFather if exposed, update the secret and repeat setup.

Commands include /start, /world, /genres, /lists, /random and /search followed by text. Plain text searches work in private chats. Links use a query parameter so Telegram can supply its own launch fragment. The app neither stores Telegram profile data nor accepts the launch fragment as proof of identity.

## Listening with captions

Select an episode and open the captions button. Set the spoken language and choose to generate text. The app streams publisher MP3s directly to a dedicated worker using mpg123-decoder. CORS, redirects, dynamic ads and network access vary by publisher. The listener can supply an MP3 or import timed SRT/VTT when direct reading is unavailable. Other browser-decodable local formats are limited to 24 MB and 30 minutes. Use the time offset to align a different edition.

[TinyASR](https://github.com/dkaraush/tinyasr) is loaded from a pinned revision for 75 language options. The app verifies the WASM digest, caches models where supported and processes 16 kHz mono PCM locally. Enhanced mode uses a wider search beam, optional paragraph model and script-specific cleanup. Output is an editable machine transcription. Click a line to seek, edit either text, export SRT/VTT/TXT, or save in this browser. Close the panel to keep listening with the current line over the player. Changing episodes releases the worker and discards unsaved text.

Translation is opt-in per episode. The [Chrome Translator API](https://developer.chrome.com/docs/ai/translator-api) checks device and language-pair availability and may install a language pack. Alternatively a separate worker loads [TinyTranslate](https://github.com/dkaraush/tinytranslate) from a pinned revision, verifies the WASM digest and translates directly between 82 languages. The first language pair downloads about 45 MB and each further language about 10 MB, cached where supported. Both options translate on the device and can follow new lines during transcription. Opening an external Google Translate link sends only the selected line and language codes to Google. Local audio and transcripts have no server upload endpoint. Some webviews lack the required APIs. Use an up-to-date standalone browser if necessary.

## Floating captions

The listener chooses whether the line over the player shows the original, the translation or both. The same choice drives a floating window that stays above other tabs and programs. Desktop Chrome, Edge and Firefox 151 or later use [Document Picture-in-Picture](https://developer.mozilla.org/docs/Web/API/Document_Picture-in-Picture_API) with playback buttons. Safari and Chrome on Android paint the line on a canvas and show it as an ordinary picture-in-picture video. In-app browsers and Firefox on Android have neither, so the button is hidden and the line stays over the player.

Desktop Chrome and Edge also open the window when the listener moves to another tab and close it on return. The browser decides: the page must be HTTPS, the episode must be audible, and the listener must allow the site when asked. The caption panel has a switch for this.

## Directory and media

Data comes from the [Podcast Index public datasets](https://github.com/Podcastindex-org/web-ui/blob/master/server/data/public_datasets.json) and publisher RSS feeds. The bundled directory was generated from the 26 December 2026 snapshot. Language tags and categories are publisher-supplied, with additional topic rules and editorial adjustments. It is an index, not a guarantee of complete coverage or availability.

The world tab adds 8,125 shows alongside the Persian directory. The selection matches 6,776 distinct shows from [Apple Podcasts charts](https://podcasts.apple.com/us/charts/shows) across 168 storefronts on 30 December 2026, with supplementary Podcast Index selections for less represented languages. It preserves original per-market chart positions, including gaps for unmatched entries. Global ordering uses a sum of reciprocal ranks with a five-place offset. Market and language are independent filters. The 206 language tags span the combined directory. Each language has different recognition, translation and playback availability.

To refresh, install pycountry in a Python 3.10+ environment and use the extracted Podcast Index database. Review the results, revise the chart date in the UI and check curated IDs before deployment.

```sh
npm run catalog:build -- /path/to/podcastindex_feeds.db
python3 scripts/charts.py /tmp/nabucast-charts.json
python3 scripts/world.py /path/to/podcastindex_feeds.db /tmp/nabucast-charts.json
node scripts/seed.mjs
npm test
npm run build
node scripts/check-build.mjs
```

The importer removes dead, duplicate, empty and unsafe entries. Lists and featured selections are maintained in shared/lists.mjs. Their IDs refer to Podcast Index feed IDs. The episode seed contains metadata and public enclosure URLs, with up to 12 recent entries per selected show. Opening a show checks eligible publisher feeds for up to 100 recent items, then tries Apple metadata where available. Cached feed results last up to 15 minutes. Missing feeds and music listings link out to the podcast page. Show covers and episode titles belong to their respective publishers. The app serves selected small cover thumbnails and loads additional covers from their published URLs. It does not host audio. Playing an episode connects the listener directly to its publisher.

## Domain deployment

The public player and the existing publisher studio share cast.nabuxai.com. The Compose definition requires the existing Coolify network, HTTPS entry point, domain certificate and the studio's Traefik service named nabupodcast. The player handles the home page, Nuxt assets and its own directory endpoints. The original catalog remains available at /creators. Studio sessions, uploads, feeds, cover assets and audio stay on their existing service.

Build from a clean checkout. Use a release-specific image tag for rollback.

```sh
export NABUCAST_RELEASE=$(git rev-parse --short=12 HEAD)
docker compose -f compose.nabucast.yaml build player
docker run --rm --network none nabucast:$NABUCAST_RELEASE node -e "import('./dist/server/index.js').then(async ({default:w})=>console.log((await (await w.fetch(new Request('https://cast.nabuxai.com/api/home'))).json()).total))"
docker compose -f compose.nabucast.yaml up -d --no-build --wait
```

The hosted Worker also serves the original URL and authenticates Telegram callbacks. Its PUBLIC_APP_URL directs all Web App buttons to the custom domain. Keep the bot token on the webhook host. To revert to the original catalog, stop the player service. The studio runs in a separate project.
