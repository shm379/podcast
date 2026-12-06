<?php

return [
    // Apple publishes marketing feeds for supported storefronts.
    'countries' => [
        'us'=>'United States', 'gb'=>'United Kingdom', 'ca'=>'Canada', 'au'=>'Australia',
        'nz'=>'New Zealand', 'ie'=>'Ireland', 'de'=>'Germany', 'fr'=>'France',
        'es'=>'Spain', 'it'=>'Italy', 'nl'=>'Netherlands', 'se'=>'Sweden',
        'no'=>'Norway', 'dk'=>'Denmark', 'fi'=>'Finland', 'pt'=>'Portugal',
        'pl'=>'Poland', 'br'=>'Brazil', 'mx'=>'Mexico', 'ar'=>'Argentina',
        'jp'=>'Japan', 'kr'=>'South Korea', 'tw'=>'Taiwan', 'in'=>'India',
        'id'=>'Indonesia', 'sg'=>'Singapore', 'za'=>'South Africa',
        'om'=>'Oman', 'ae'=>'United Arab Emirates', 'sa'=>'Saudi Arabia',
        'iq'=>'Iraq', 'eg'=>'Egypt', 'tr'=>'Türkiye',
    ],
    'languages' => [
        'en'=>'English', 'fa'=>'فارسی', 'ar'=>'العربية', 'es'=>'Español',
        'fr'=>'Français', 'de'=>'Deutsch', 'pt'=>'Português', 'it'=>'Italiano',
        'tr'=>'Türkçe', 'hi'=>'हिन्दी', 'ur'=>'اردو', 'ja'=>'日本語',
        'ko'=>'한국어', 'zh'=>'中文', 'id'=>'Bahasa Indonesia',
    ],
    'categories' => [
        'Arts', 'Business', 'Comedy', 'Education', 'Fiction', 'Government',
        'Health & Fitness', 'History', 'Kids & Family', 'Leisure', 'Music',
        'News', 'Religion & Spirituality', 'Science', 'Society & Culture',
        'Sports', 'Technology', 'True Crime', 'TV & Film',
    ],
    // Optional: obtain your own Podcast Index developer credentials and
    // enable after reviewing the API terms and applicable content rights.
    'index_enabled' => env('PODCAST_INDEX_ENABLED', false),
    'index_key' => env('PODCAST_INDEX_API_KEY'),
    'index_secret' => env('PODCAST_INDEX_API_SECRET'),
];
