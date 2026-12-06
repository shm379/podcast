<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

class GlobalPodcastCharts
{
    public function indexAvailable(): bool
    {
        return (bool) config('global_podcasts.index_enabled')
            && filled(config('global_podcasts.index_key'))
            && filled(config('global_podcasts.index_secret'));
    }

    public function snapshot(string $source, string $country, string $language = '', string $category = ''): array
    {
        // All remote parameters are selected from small, fixed allowlists.
        $countries = config('global_podcasts.countries', []);
        $languages = config('global_podcasts.languages', []);
        $categories = config('global_podcasts.categories', []);
        $country = array_key_exists($country, $countries) ? $country : 'us';
        $language = array_key_exists($language, $languages) ? $language : '';
        $category = in_array($category, $categories, true) ? $category : '';
        $source = $source === 'index' ? 'index' : 'apple';

        $empty = ['items'=>[], 'retrieved_at'=>null, 'source_updated'=>null, 'state'=>'unavailable'];
        if ($source === 'index' && !$this->indexAvailable()) {
            return [...$empty, 'state'=>'disabled'];
        }
        $key = 'nabu:worldcharts:v1:'.($source === 'apple'
            ? 'apple:'.$country
            : 'index:'.hash('sha256', $language.'|'.$category));
        $stale = Cache::get($key.'.snapshot', $empty);
        if (Cache::get($key.'.fresh')) {
            return [...$stale, 'state'=>'fresh'];
        }
        if (Cache::get($key.'.backoff')) {
            return [...$stale, 'state'=>$stale['retrieved_at'] ? 'stale' : 'unavailable'];
        }
        $result = Cache::lock($key.'.lock', 15)->get(function () use ($source, $country, $language, $category, $key, $empty) {
            if (Cache::get($key.'.fresh')) {
                return [...Cache::get($key.'.snapshot', $empty), 'state'=>'fresh'];
            }
            try {
                $snapshot = $source === 'apple' ? $this->apple($country) : $this->index($language, $category);
                $snapshot['retrieved_at'] = now()->utc()->toIso8601String();
                $snapshot['state'] = 'fresh';
                // Keep only the minimal discovery metadata, never media or raw feed bodies.
                Cache::put($key.'.snapshot', $snapshot, now()->addHours(24));
                Cache::put($key.'.fresh', true, now()->addMinutes(30));
                return $snapshot;
            } catch (Throwable $e) {
                Cache::put($key.'.backoff', true, now()->addMinutes(5));
                // Do not log the upstream body or request headers (credentials).
                logger()->warning('World podcast chart unavailable', ['source'=>$source, 'type'=>get_class($e)]);
                $previous = Cache::get($key.'.snapshot', $empty);
                return [...$previous, 'state'=>$previous['retrieved_at'] ? 'stale' : 'unavailable'];
            }
        });
        return is_array($result) ? $result : [...$stale, 'state'=>$stale['retrieved_at'] ? 'stale' : 'unavailable'];
    }

    private function client()
    {
        return Http::acceptJson()->withUserAgent('NabuPodcast/0.4 (podcast discovery)')
            ->connectTimeout(3)->timeout(7)->withOptions(['allow_redirects'=>false]);
    }

    private function apple(string $country): array
    {
        $payload = $this->client()->get('https://rss.marketingtools.apple.com/api/v2/'.$country.'/podcasts/top/100/podcasts.json')->throw()->json();
        $feed = $payload['feed'] ?? [];
        if (!is_array($feed['results'] ?? null) || $feed['results'] === []) {
            throw new RuntimeException('No chart results');
        }
        $items = [];
        foreach (array_slice(array_values($feed['results']), 0, 100) as $offset => $row) {
            if (!is_array($row)) continue;
            $id = (string) ($row['id'] ?? '');
            if (!ctype_digit($id) || isset($items[$id])) continue;
            $title = $this->clean($row['name'] ?? '');
            if ($title === '') continue;
            $genres = [];
            foreach (is_array($row['genres'] ?? null) ? $row['genres'] : [] as $genre) {
                if (is_array($genre)) $genres[] = $this->clean($genre['name'] ?? '', 70);
            }
            $items[$id] = [
                'id'=>$id, 'position'=>$offset+1, 'title'=>$title,
                'author'=>$this->clean($row['artistName'] ?? ''),
                'categories'=>array_values(array_unique(array_filter($genres))),
                'language'=>null,
                'url'=>'https://podcasts.apple.com/'.$country.'/podcast/id'.$id,
            ];
        }
        if (!$items) throw new RuntimeException('No valid chart entries');
        return ['items'=>array_values($items), 'source_updated'=>$this->clean($feed['updated'] ?? '', 100)];
    }

    private function index(string $language, string $category): array
    {
        $key = (string) config('global_podcasts.index_key');
        $secret = (string) config('global_podcasts.index_secret');
        $time = (string) time();
        $query = ['max'=>40];
        if ($language !== '') $query['lang'] = $language;
        if ($category !== '') $query['cat'] = $category;
        $payload = $this->client()->withHeaders([
            'X-Auth-Key'=>$key,
            'X-Auth-Date'=>$time,
            'Authorization'=>sha1($key.$secret.$time),
        ])->get('https://api.podcastindex.org/api/1.0/podcasts/trending', $query)->throw()->json();
        if (!is_array($payload['feeds'] ?? null)) throw new RuntimeException('Invalid index results');
        $items = [];
        foreach (array_slice(array_values($payload['feeds']), 0, 40) as $offset => $row) {
            if (!is_array($row)) continue;
            $id = (string) ($row['id'] ?? '');
            $title = $this->clean($row['title'] ?? '');
            if (!ctype_digit($id) || $title === '' || isset($items[$id])) continue;
            $categories = array_map(fn ($v) => $this->clean($v, 70), is_array($row['categories'] ?? null) ? $row['categories'] : []);
            $items[$id] = [
                'id'=>$id, 'position'=>$offset+1, 'title'=>$title,
                'author'=>$this->clean($row['author'] ?? ''),
                'categories'=>array_values(array_unique(array_filter($categories))),
                'language'=>$this->clean($row['language'] ?? '', 20),
                'url'=>'https://podcastindex.org/podcast/'.$id,
            ];
        }
        return ['items'=>array_values($items), 'source_updated'=>null];
    }

    private function clean(mixed $value, int $max = 180): string
    {
        if (!is_string($value)) return '';
        return Str::limit(trim(strip_tags($value)), $max, '');
    }
}
