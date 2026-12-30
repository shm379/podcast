# NabuCast | پادکست فارسی

A Persian, right-to-left podcast directory and Telegram Mini App. Browse 22 categories, explore 16 curated collections and search by show or creator. Listening history, playback position, bookmarks, theme and followed shows are local to the current browser profile. No Telegram identity is required to browse.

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

Commands include /start, /genres, /lists, /random and /search followed by text. Plain text searches work in private chats. Links use a query parameter so Telegram can supply its own launch fragment. The app neither stores Telegram profile data nor accepts the launch fragment as proof of identity.

## Directory and media

Data comes from the [Podcast Index public datasets](https://github.com/Podcastindex-org/web-ui/blob/master/server/data/public_datasets.json) and publisher RSS feeds. The bundled directory was generated from the 26 December 2026 snapshot. Language tags and categories are publisher-supplied, with additional topic rules and editorial adjustments. It is an index, not a guarantee of complete coverage or availability.

To refresh from an extracted Podcast Index database, run these steps and review the results before deployment.

```sh
npm run catalog:build -- /path/to/podcastindex_feeds.db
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
