<?php

namespace App\Http\Controllers;

use App\Models\Episode;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class PodcastCatalogController extends Controller
{
    private const LANGUAGES = [
        'en' => 'English', 'fa' => 'فارسی', 'ar' => 'العربية', 'fr' => 'Français',
        'de' => 'Deutsch', 'es' => 'Español', 'tr' => 'Türkçe', 'hi' => 'हिन्दी', 'ur' => 'اردو',
    ];

    private function published(): Builder
    {
        return Episode::query()
            ->join('users', 'users.id', '=', 'episodes.user_id')
            ->where('episodes.status', 'published')
            ->whereNotNull('episodes.published_at')
            ->whereNotNull('episodes.audio_path')
            ->where('episodes.audio_bytes', '>', 0);
    }

    private function publicFields(): array
    {
        return ['episodes.id', 'episodes.title', 'episodes.description', 'episodes.language',
            'episodes.format', 'episodes.published_at', 'episodes.audio_bytes', 'users.name as author_name'];
    }

    public function index(Request $request)
    {
        $q = trim(mb_substr((string) $request->string('q'), 0, 120));
        $language = (string) $request->string('language');
        if (! array_key_exists($language, self::LANGUAGES)) {
            $language = '';
        }
        $query = $this->published();
        if ($q !== '') {
            $query->where(function (Builder $query) use ($q) {
                $query->where('episodes.title', 'like', '%'.$q.'%')
                    ->orWhere('episodes.description', 'like', '%'.$q.'%')
                    ->orWhere('users.name', 'like', '%'.$q.'%');
            });
        }
        if ($language !== '') {
            $query->where('episodes.language', $language);
        }
        $episodes = $query->select($this->publicFields())->orderByDesc('episodes.published_at')
            ->orderByDesc('episodes.id')->paginate(12)->withQueryString();

        return response()->view('podcasts.index', [
            'episodes' => $episodes, 'languages' => self::LANGUAGES, 'q' => $q, 'language' => $language,
        ])->header('Cache-Control', 'no-store');
    }

    private function findPublic(int $episode, bool $audio = false): Episode
    {
        $item = $this->published()->where('episodes.id', $episode)
            ->select([...$this->publicFields(), 'episodes.audio_path'])->firstOrFail();
        abort_unless(Storage::disk('local')->exists($item->audio_path), 404);

        return $item;
    }

    public function show(int $episode)
    {
        $item = $this->findPublic($episode);

        return response()->view('podcasts.show', [
            'episode' => $item, 'languages' => self::LANGUAGES,
        ])->header('Cache-Control', 'no-store');
    }

    public function audio(int $episode)
    {
        $item = $this->findPublic($episode, true);

        return response()->file(Storage::disk('local')->path($item->audio_path), [
            'Content-Type' => 'audio/mpeg', 'Cache-Control' => 'no-store', 'X-Content-Type-Options' => 'nosniff',
        ]);
    }

    public function feed()
    {
        $episodes = $this->published()->select([...$this->publicFields(), 'episodes.audio_path'])
            ->orderByDesc('episodes.published_at')->limit(100)->get();
        $xml = new \XMLWriter;
        $xml->openMemory();
        $xml->startDocument('1.0', 'UTF-8');
        $xml->startElement('rss');
        $xml->writeAttribute('version', '2.0');
        $xml->startElement('channel');
        $xml->writeElement('title', 'NabuPodcast — Discover');
        $xml->writeElement('link', route('catalog.index'));
        $xml->writeElement('description', 'Public episodes from NabuPodcast creators.');
        foreach ($episodes as $episode) {
            if (! Storage::disk('local')->exists($episode->audio_path)) {
                continue;
            }
            $url = route('catalog.show', $episode->id);
            $xml->startElement('item');
            $xml->writeElement('title', $episode->title);
            $xml->writeElement('description', $episode->description ?? '');
            $xml->writeElement('link', $url);
            $xml->writeElement('guid', $url);
            $xml->writeElement('pubDate', $episode->published_at->toRfc2822String());
            $xml->startElement('enclosure');
            $xml->writeAttribute('url', route('catalog.audio', $episode->id));
            $xml->writeAttribute('length', (string) $episode->audio_bytes);
            $xml->writeAttribute('type', 'audio/mpeg');
            $xml->endElement();
            $xml->endElement();
        }
        $xml->endElement();
        $xml->endElement();
        $xml->endDocument();

        return response($xml->outputMemory(), 200, ['Content-Type' => 'application/rss+xml; charset=UTF-8', 'Cache-Control' => 'no-store']);
    }
}
