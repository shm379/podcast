<?php

namespace App\Http\Controllers;

use App\Services\GlobalPodcastCharts;
use Illuminate\Http\Request;

class WorldPodcastController extends Controller
{
    public function index(Request $request, GlobalPodcastCharts $charts)
    {
        $countries = config('global_podcasts.countries');
        $languages = config('global_podcasts.languages');
        $categories = config('global_podcasts.categories');
        $read = fn (string $name) => is_string($request->query($name)) ? $request->query($name) : '';
        $source = $read('source') === 'index' ? 'index' : 'apple';
        $country = array_key_exists($read('country'), $countries) ? $read('country') : 'us';
        $language = array_key_exists($read('language'), $languages) ? $read('language') : '';
        $category = in_array($read('category'), $categories, true) ? $read('category') : '';
        $q = trim(mb_substr($read('q'), 0, 120));
        $snapshot = $charts->snapshot($source, $country, $language, $category);
        $items = collect($snapshot['items'])->filter(function (array $item) use ($source, $category, $q) {
            if ($source === 'apple' && $category !== '' && !in_array($category, $item['categories'], true)) return false;
            return $q === '' || mb_stripos($item['title'].' '.$item['author'], $q) !== false;
        })->values();

        return response()->view('podcasts.world', compact(
            'source', 'country', 'language', 'category', 'q', 'countries', 'languages', 'categories', 'snapshot', 'items'
        ))->header('Cache-Control', 'no-store');
    }
}
