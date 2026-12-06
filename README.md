# NabuPodcast

A podcast studio built on the same framework families as the original Laranuxt starter: Laravel 13, Nuxt 4, Vue 3 and Vuetify 3. The original template remains in Git history.

## Studio 0.1
- Private user workspaces, session auth, CSRF and opt-in registration.
- Draft editor, nine script languages, RTL text, solo or A:/B: dialogue.
- Queued OpenAI-compatible speech rendering, FFmpeg MP3 assembly; upload, preview and download MP3.
- Explicit publish/unpublish and per-user RSS with public enclosures.

## Local setup

PHP 8.3+ (check composer requirements), Composer, Node 24 recommended, SQLite, FFmpeg with libmp3lame.

```sh
composer install
cp .env.example .env
php artisan key:generate
touch database/database.sqlite
php artisan migrate
npm ci
npm run build
php artisan serve
```

Open http://127.0.0.1:8000/app/. Set PODCAST_REGISTRATION_ENABLED=true for initial signup, then disable it for a private deployment. For Nuxt dev mode use npm run dev with php artisan serve.

Configure PODCAST_TTS_URL (full trusted OpenAI-compatible speech endpoint), PODCAST_TTS_MODEL, PODCAST_TTS_API_KEY (when required), PODCAST_VOICE_A and PODCAST_VOICE_B. A configured provider receives the script only on explicit render. The provider determines language and voice support. Keep credentials server-side. Run `php artisan queue:work --tries=1 --timeout=1800`; DB/Redis retry_after must exceed worker timeout (1860 seconds).

For production use HTTPS, secure cookies, persistent DB/private storage, supervised workers, appropriately sized upload limits and backups. Upload cap: 50 MiB. Public RSS audio can be copied, so unpublishing cannot recall previously downloaded files. Do not use the Laravel development server in production.

## Tests
```sh
php artisan test
npm run build
composer audit
npm audit
```
Tests exercise workspace isolation, authentication, publication and audio rendering through a mocked speech provider with real FFmpeg. A live speech service requires separate configuration and verification.

## Roadmap
 per-episode voice choices, segment editing, cancellation/retry, series art and metadata, analytics, local Qwen/Ollama integrations, Docker deployment and monitoring. This is a foundation, not a production-certified release.


## Script generation and source imports (0.2)
Set PODCAST_LLM_URL to a trusted OpenAI-compatible chat/completions endpoint (for example http://127.0.0.1:11434/v1/chat/completions for local Ollama), PODCAST_LLM_MODEL to an installed model ID, and optionally PODCAST_LLM_API_KEY. Imported text is editable before sending; the user must explicitly consent to transmission to the configured model. PDF import requires pdftotext (Poppler), accepts up to 10 MiB and reads the first 30 pages. Scanned PDFs are not OCRed. URL import accepts direct public HTTPS HTML only, not login-protected content, redirects, private addresses or custom ports. Outputs are capped at 24,000 characters. Generated dialogue must use A:/B: labels and should be reviewed before rendering.

## Docker
Copy .env.docker.example to .env.docker, generate APP_KEY with php artisan key:generate --show, and set it in .env.docker. Use docker compose up -d --build. The default port is 8085 on loopback; use a reverse proxy with HTTPS, correct APP_URL and SESSION_SECURE_COOKIE=true for internet deployment. Configure model URLs reachable from both containers. SQLite and private audio are persisted in named volumes; use a managed DB and tested backups for higher concurrency. Docker builds must be verified on a running Docker engine before production.

## Private production deployment
For offline speech, set PODCAST_TTS_DRIVER=espeak and install espeak-ng. It supports nine script languages with basic synthesized voices, not neural-quality voice cloning. Switch to the OpenAI-compatible driver for higher-quality configured providers. Create a private account with php artisan podcast:create-user user@example.com; public registration stays disabled. The production Compose configuration attaches the web container to the existing Coolify Traefik network for HTTPS on cast.nabuxai.com; the worker stays private. Trusted proxy addresses must match the deployment network.

## Public listening room (0.3)
The public homepage at / lists published episodes and supports search, language filters, and playback. Every published episode has a shareable /podcasts/{id} page and /podcasts/{id}/audio MP3 endpoint. /podcasts.xml provides a directory-wide RSS feed. Explicitly publishing in the studio makes an episode public; unpublishing removes it from the directory and revokes origin audio access. Drafts, scripts, private email addresses and unpublished audio are excluded. Registration remains off by default, while public listening requires no account.

## Global podcast discovery (0.4 preview)
Visit `/world` to browse Apple market chart feeds for 33 configured storefronts (availability varies), filter the overall chart by topic, or search titles and creators. Optional Podcast Index trending integration supports topic/language queries when `PODCAST_INDEX_ENABLED=true`, `PODCAST_INDEX_API_KEY`, and `PODCAST_INDEX_API_SECRET` are configured after reviewing the provider terms. Spotify and YouTube charts are external links, not imported data. Rankings are source-specific, not worldwide listener counts. Snapshots refresh on demand after 30 minutes, with a 24-hour maximum stale cache and failure backoff. No third-party audio is copied or rehosted. Review provider terms and territorial availability before enabling public deployment.
