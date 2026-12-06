<?php

return [
    'llm_url' => env('PODCAST_LLM_URL'),
    'llm_key' => env('PODCAST_LLM_API_KEY'),
    'llm_model' => env('PODCAST_LLM_MODEL', 'qwen'),
    'pdftotext' => env('PODCAST_PDFTOTEXT', 'pdftotext'),
    'registration' => env('PODCAST_REGISTRATION_ENABLED', false),
    'tts_driver' => env('PODCAST_TTS_DRIVER', 'openai'),
    'espeak' => env('PODCAST_ESPEAK', 'espeak-ng'),
    'tts_url' => env('PODCAST_TTS_URL'),
    'tts_key' => env('PODCAST_TTS_API_KEY'),
    'tts_model' => env('PODCAST_TTS_MODEL', 'tts-1'),
    'voice_a' => env('PODCAST_VOICE_A', 'alloy'),
    'voice_b' => env('PODCAST_VOICE_B', 'nova'),
    'ffmpeg' => env('PODCAST_FFMPEG', 'ffmpeg'),
];
