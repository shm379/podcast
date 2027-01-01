# NabuCast | Podcasts of the world

A multilingual podcast directory and Telegram Mini App. The interface is in English by default and also in Persian, Arabic, Turkish, Spanish, French, German and Russian. Browse 22 categories, explore 24 curated collections and search by show or creator. Listening history, playback position, bookmarks, theme and followed shows are local to the current browser profile. No Telegram identity is required to browse.

- [Open NabuCast](https://cast.nabuxai.com)
- [Creator studio](https://cast.nabuxai.com/app/)
- [Telegram bot](https://t.me/NabuCastBot)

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

## Interface languages

The list is in `shared/interface.mjs` and the texts are in `shared/i18n`, one file per language. A new text goes into all eight files. Texts of the detailed captions panel exist in English, Persian and Arabic, and the other languages show the English ones. The tests check that no text or blank is missing. English is the default and the language of the browser is not consulted. The listener chooses in the header, and a link can choose with `?lang=fa`, which is how the bot opens the app in the language of the chat.

Persian opens with its editorial picks and all collections. Any other language opens with the top of the charts in that language and the eight international collections, and its topics start with shows in that language. Captions are translated into the interface language unless the listener chooses another one.

## Telegram

Set TELEGRAM_BOT_TOKEN in the server secret store and PUBLIC_APP_URL to the public HTTPS origin without a trailing slash. Never prefix the secret with NUXT_PUBLIC or commit credentials. Configure the bot once using npm run bot:setup from an environment with the same secret. This sets commands, the chat menu and the secret-checked webhook at /api/telegram. Use npm run bot:poll only on a development bot with no active webhook. Rotate the token in BotFather if exposed, update the secret and repeat setup.

The bot starts in English and offers Persian, Arabic, Turkish, Spanish, French, German and Russian under its first message. /language changes it later. `npm run bot:photo` sets the profile photo from `assets/bot-photo.jpg`, which is drawn in the SVG next to it. Commands include /start, /world, /genres, /lists, /random, /language and /search followed by text. Plain text searches work in private chats. Links use a query parameter so Telegram can supply its own launch fragment. The app does not accept the launch fragment as proof of identity.

Phone verification is on when the webhook host has a user store. Bind a key-value store as NABUCAST_USERS on a Worker, or set NABUCAST_USERS_FILE to a writable private path for the Node server. The bot then answers every private message with a share-contact button until the sender shares the number of their own Telegram account, and keeps the Telegram ID with that number. Without a store the bot answers as before. The Mini App itself stays open to anyone with the link.

Set NABUCAST_USERS_KEY to 32 random bytes in base64 (`openssl rand -base64 32`) to encrypt that file, and keep the key somewhere else than the file. /privacy tells a user what is kept and /delete erases it. If the number is ever to be used for anything else, such as news or offers, change the `why` and `privacy` texts in `lib/bot.mjs` first: Telegram allows a number to be used only for what its owner agreed to.

Set NABUCAST_CHANNEL (for example @mrchatgpt_ir) to ask for membership of that channel before the number. The bot must be an administrator of the channel, with no rights needed, because Telegram tells only administrators who is a member. If it cannot check, it lets users in and logs why. Run the setup again after changing either variable: it adds the “I joined” button to the webhook and takes the app button out of the default menu, so that each user gets it after both steps.

## Listening with captions

Captions and their translation start by themselves when an episode plays and stay on for every episode. The captions panel turns them off, changes the spoken language or the translation language (the interface language by default; a show already in that language is only transcribed) and remembers these choices. If the browser asks sites to save data and no model is stored yet, one tap starts them.

The app streams the publisher's MP3 a second time to a dedicated worker using mpg123-decoder. Transcription starts at the listener's position, follows jumps and skips stretches that are already done; the file is always decoded from its first byte so that times stay exact. CORS, redirects, dynamic ads and network access vary by publisher, and an episode whose audio may not be read has no automatic captions. The listener can supply an MP3 or import timed SRT/VTT instead. Other browser-decodable local formats are limited to 24 MB and 30 minutes. Use the time offset to align a different edition.

[TinyASR](https://github.com/dkaraush/tinyasr) is loaded from a pinned revision for 75 language options. The app verifies the WASM digest, caches models where supported and processes 16 kHz mono PCM locally. Enhanced mode uses a wider search beam, optional paragraph model and script-specific cleanup. Output is an editable machine transcription. Click a line to seek, edit either text or export SRT/VTT/TXT. Close the panel to keep listening with the current line over the player.

[TinyTranslate](https://github.com/dkaraush/tinytranslate) is the default translator. A separate worker loads it from a pinned revision, verifies the WASM digest and translates directly between 82 languages. It has no call for revising a line. Lines are therefore translated in groups that end with a sentence, with standalone link marks between them that the model keeps in place, so each line is worded with the lines after it in view. A line at the live edge is shown in a quick translation of its own first and replaced when its group is complete. See `shared/captions.mjs`.

The first English episode with Persian translation downloads about 84 MB of models (37 MB TinyASR, 47 MB TinyTranslate); each further translation language about 10 MB. Models, transcripts and translations are kept in Cache Storage, the texts of the last 300 episodes included, so nothing is downloaded or translated twice. The app asks for persistent storage, but a browser may still clear it, for example Safari after seven days without a visit.

The [Chrome Translator API](https://developer.chrome.com/docs/ai/translator-api) can be chosen instead. It also stands in where TinyTranslate lacks a language or cannot run and Chrome already has the pair. Everything runs on the device. Opening an external Google Translate link sends only the selected line and language codes to Google. Local audio and transcripts have no server upload endpoint. Some webviews lack the required APIs. Use an up-to-date standalone browser if necessary.

## Floating captions

The listener chooses whether the line over the player shows the original, the translation or both. The same choice drives a floating window that stays above other tabs and programs. Desktop Chrome, Edge and Firefox 151 or later use [Document Picture-in-Picture](https://developer.mozilla.org/docs/Web/API/Document_Picture-in-Picture_API) with playback buttons. Safari and Chrome on Android paint the line on a canvas and show it as an ordinary picture-in-picture video. In-app browsers and Firefox on Android have neither, so the button is hidden and the line stays over the player.

Desktop Chrome and Edge also open the window when the listener moves to another tab and close it on return. The browser decides: the page must be HTTPS, the episode must be audible, and the listener must allow the site when asked. The caption panel has a switch for this.

## Episode library: summaries and search

`library/pipeline.py` runs on a home computer with an NVIDIA card (8 GB is enough). For the top podcasts of the eight interface languages it takes the newest episodes first and, for each one:

1. writes the speech down with Whisper large-v3-turbo (MIT),
2. lets Gemma 4 E4B (Apache 2.0) write a summary in all eight languages,
3. turns passages of about half a minute into vectors with multilingual-e5-base (MIT),
4. sends the result to the server over SSH.

On an RTX 3070 an episode of 21 minutes takes about 80 seconds, so a night covers some 200 episodes. The whole directory has 2.9 million, which one computer would need years for: `SHOWS`, `DEPTH` and `SKIPPED` at the top of the file decide what is taken. News, music and recitations are left out.

Set it up on Windows with `library\install.ps1` (needs git, uv, ffmpeg and an SSH entry named `nabux`). It adds two scheduled tasks: one for every night and one that fills the library once after the next start of the computer. A run begins only when 7 GB of memory can still be handed out, so it does not push other programs out, and it stops itself when less than 1.5 GB is left. Finished texts wait for the next run. The log is `logs\pipeline.log`.

`library/server.py` serves `/api/library/`: summaries, the newest episodes and the search. It needs no database: all vectors stay in memory (about 50 KB for an episode). Full transcripts are the publishers' words. They stay on the server, and an answer shows only a short piece with the minute it was said. Questions are not logged. The site opens the search once 20 episodes are there.

## Episode summary

On a computer, a listener can ask for a short summary of the episode once it has a transcript. A separate worker runs [LFM2.5-1.2B](https://huggingface.co/LiquidAI) through [Transformers.js](https://github.com/huggingface/transformers.js) on the device, from a pinned revision (about 800 MB at first use). It needs WebGPU. Phones, tablets and devices that report 4 GB of memory or less do not show it: the smaller LFM2.5-350M got facts wrong in tests. The transcript stays on the device. The model does not read Persian, so TinyTranslate turns such a transcript into English first and the summary into the caption language after. LFM2.5 has its own [LFM Open License 1.0](https://huggingface.co/LiquidAI/LFM2.5-1.2B-Instruct-ONNX/blob/main/LICENSE), which allows commercial use free of charge below 10 million USD of yearly revenue. A summary can contain mistakes.

## Persian voice

A listener who has captions translated into Persian can have them read aloud. `app/workers/speak.js` runs [Cilla Mini](https://huggingface.co/alitaherimotlagh/cilla-mini-fa-en) in the browser with the [phonon-tts](https://www.npmjs.com/package/phonon-tts) WebAssembly engine, so no text leaves the device. It is off until the listener turns it on. The first use downloads about 40 MB, pinned to one commit, checked by SHA-256 and kept in the browser.

`shared/voice-queue.mjs` works like a live interpreter: each line starts with its original, is read up to 1.4 times faster when time is short, and is left out when it comes more than seven seconds late. The original plays quietly under the voice. iPhones ignore the volume of a page, so the original is muted there while a line is read.

**Licence:** Cilla Mini is © Cilla AI under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). It may only be used non-commercially and must be credited, as the caption panel does. Remove the voice or buy a licence from Cilla AI before adding advertising, sponsorship or paid features.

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
