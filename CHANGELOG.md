# Changelog

## 0.2.1 — Private hosting
- Offline speech option with eSpeak NG, private user provisioning and HTTPS reverse-proxy support.
- Isolated production deployment for cast.nabuxai.com.

## 0.2.0 — Script studio
- Import article text from public HTTPS pages, extract PDF text (first 30 pages), or paste source material.
- Draft solo and two-speaker scripts with a configurable OpenAI-compatible language model.
- Explicit consent before sending source material to a model; drafts remain editable.
- Docker web and queue worker with shared database and private audio storage.
- Import/network safety and script-generation regression tests.

## 0.1.0 — Podcast studio
- Renamed NabuPodcast and upgraded Laravel, Nuxt, Vue and Vuetify.
- Private episode management, asynchronous speech rendering, MP3 upload and RSS.
