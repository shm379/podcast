<?php

namespace App\Http\Controllers;

use App\Jobs\RenderEpisode;
use App\Models\Episode;
use App\Models\User;
use App\Services\ScriptSegments;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\Process\Process;
use Throwable;

class StudioController extends Controller
{
    private function own(Request $r, Episode $e): void
    {
        abort_unless((int) $e->user_id === (int) $r->user()->id, 404);
    }

    private function editable(Episode $e): void
    {
        abort_unless(in_array($e->status, ['draft', 'ready', 'failed'], true), 409, 'Unpublish or wait for rendering.');
    }

    private function fields(Request $r): array
    {
        return $r->validate(['title' => 'required|string|max:180', 'description' => 'nullable|string|max:5000', 'script' => 'nullable|string|max:16000', 'language' => 'required|in:en,fa,ar,fr,de,es,tr,hi,ur', 'format' => 'required|in:solo,dialogue']);
    }

    private function sessionData(Request $r): array
    {
        $u = $r->user();
        if ($u && ! $u->feed_token) {
            User::whereKey($u->id)->whereNull('feed_token')->update(['feed_token' => (string) Str::uuid()]);
            $u->refresh();
        }

        return ['user' => $u ? ['name' => $u->name, 'email' => $u->email] : null, 'registration' => (bool) config('podcast.registration'), 'llm' => (bool) config('podcast.llm_url'), 'tts' => config('podcast.tts_driver') === 'espeak' || (bool) config('podcast.tts_url'), 'tts_driver' => config('podcast.tts_driver'), 'feed_url' => $u ? route('feed', ['token' => $u->feed_token]) : null];
    }

    public function session(Request $r)
    {
        return response()->json($this->sessionData($r))->header('Cache-Control', 'no-store');
    }

    public function register(Request $r)
    {
        abort_unless(config('podcast.registration'), 403, 'Registration is disabled.');
        $v = $r->validate(['name' => 'required|string|max:120', 'email' => 'required|email|max:254|unique:users', 'password' => 'required|string|min:12|max:128']);
        $u = User::create(['name' => $v['name'], 'email' => $v['email'], 'password' => Hash::make($v['password'])]);
        Auth::login($u);
        $r->session()->regenerate();

        return response()->json($this->sessionData($r), 201);
    }

    public function login(Request $r)
    {
        $v = $r->validate(['email' => 'required|email|max:254', 'password' => 'required|string|max:128']);
        if (! Auth::attempt($v)) {
            throw ValidationException::withMessages(['email' => ['Invalid credentials.']]);
        }
        $r->session()->regenerate();

        return $this->session($r);
    }

    public function logout(Request $r)
    {
        Auth::logout();
        $r->session()->invalidate();
        $r->session()->regenerateToken();

        return response()->noContent();
    }

    public function index(Request $r)
    {
        return Episode::where('user_id', $r->user()->id)->latest('updated_at')->paginate(30);
    }

    public function store(Request $r)
    {
        $e = Episode::create($this->fields($r) + ['user_id' => $r->user()->id]);

        return response()->json($e->fresh(), 201);
    }

    private function mutate(Request $r, Episode $e, callable $fn)
    {
        $this->own($r, $e);

        return DB::transaction(function () use ($e, $fn) {
            $current = Episode::whereKey($e->id)->lockForUpdate()->firstOrFail();

            return $fn($current);
        });
    }

    public function update(Request $r, Episode $episode)
    {
        $fields = $this->fields($r);
        $old = null;
        $result = $this->mutate($r, $episode, function ($e) use ($fields, &$old) {
            $this->editable($e);
            if ((string) ($fields['script'] ?? '') !== (string) $e->script || $fields['language'] !== $e->language || $fields['format'] !== $e->format) {
                $old = $e->audio_path;
                $fields += ['audio_path' => null, 'audio_bytes' => null, 'status' => 'draft'];
            }
            $e->update($fields);

            return $e->fresh();
        });
        if ($old) {
            Storage::disk('local')->delete($old);
        }

        return $result;
    }

    public function destroy(Request $r, Episode $episode)
    {
        $old = $this->mutate($r, $episode, function ($e) {
            $this->editable($e);
            $path = $e->audio_path;
            $e->delete();

            return $path;
        });
        if ($old) {
            Storage::disk('local')->delete($old);
        }

        return response()->noContent();
    }

    public function render(Request $r, Episode $episode)
    {
        $this->mutate($r, $episode, function ($e) {
            $this->editable($e);
            abort_if($e->status === 'ready', 409, 'Edit the script to render again.');
            abort_unless(config('podcast.tts_driver') === 'espeak' || config('podcast.tts_url'), 503, 'Configure a speech provider or upload MP3.');
            try {
                ScriptSegments::parse((string) $e->script, $e->format);
            } catch (\InvalidArgumentException $x) {
                throw ValidationException::withMessages(['script' => [$x->getMessage()]]);
            }
            $e->update(['status' => 'queued']);
        });
        try {
            RenderEpisode::dispatch($episode->id);
        } catch (Throwable $x) {
            Episode::whereKey($episode->id)->where('status', 'queued')->update(['status' => 'failed']);
            abort(503, 'Rendering queue unavailable.');
        }

        return response()->json($episode->fresh(), 202);
    }

    public function upload(Request $r, Episode $episode)
    {
        $this->own($r, $episode);
        $this->editable($episode);
        $r->validate(['audio' => 'required|file|max:51200|mimetypes:audio/mpeg,audio/mp3']);
        $disk = Storage::disk('local');
        $path = 'podcasts/audio/'.Str::uuid().'.mp3';
        $disk->makeDirectory('podcasts/audio');
        try {
            $process = new Process([config('podcast.ffmpeg'), '-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe', '-f', 'mp3', '-i', $r->file('audio')->getRealPath(), '-vn', '-t', '7200', '-codec:a', 'libmp3lame', '-b:a', '128k', $disk->path($path)]);
            $process->setTimeout(120)->mustRun();
            abort_unless($disk->exists($path) && $disk->size($path) > 0, 422, 'Invalid MP3.');
            $old = null;
            $result = $this->mutate($r, $episode, function ($e) use ($disk, $path, &$old) {
                $this->editable($e);
                $old = $e->audio_path;
                $e->update(['status' => 'ready', 'audio_path' => $path, 'audio_bytes' => $disk->size($path)]);

                return $e->fresh();
            });
        } catch (Throwable $x) {
            $disk->delete($path);
            if ($x instanceof HttpExceptionInterface) {
                throw $x;
            }
            abort(422, 'Could not decode the MP3. Check the file and FFmpeg.');
        }
        if ($old) {
            $disk->delete($old);
        }

        return $result;
    }

    public function publish(Request $r, Episode $episode)
    {
        $this->own($r, $episode);
        $this->sessionData($r);

        return $this->mutate($r, $episode, function ($e) {
            abort_unless($e->status === 'ready' && $e->audio_path && Storage::disk('local')->exists($e->audio_path), 409, 'Render or upload audio first.');
            $e->update(['status' => 'published', 'published_at' => now()]);

            return $e->fresh();
        });
    }

    public function unpublish(Request $r, Episode $episode)
    {
        return $this->mutate($r, $episode, function ($e) {
            abort_unless($e->status === 'published', 409);
            $e->update(['status' => 'ready', 'published_at' => null]);

            return $e->fresh();
        });
    }

    private function stream(Episode $e)
    {
        abort_unless($e->audio_path && Storage::disk('local')->exists($e->audio_path), 404);

        return response()->file(Storage::disk('local')->path($e->audio_path), ['Content-Type' => 'audio/mpeg', 'Cache-Control' => 'no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function audio(Request $r, Episode $episode)
    {
        $this->own($r, $episode);

        return $this->stream($episode);
    }

    public function publicAudio(string $token, Episode $episode)
    {
        $u = User::where('feed_token', $token)->firstOrFail();
        abort_unless((int) $episode->user_id === (int) $u->id && $episode->status === 'published', 404);

        return $this->stream($episode);
    }

    public function feed(string $token)
    {
        $u = User::where('feed_token', $token)->firstOrFail();
        $episodes = Episode::where('user_id', $u->id)->where('status', 'published')->latest('published_at')->get();
        $xml = new \XMLWriter;
        $xml->openMemory();
        $xml->startDocument('1.0', 'UTF-8');
        $xml->startElement('rss');
        $xml->writeAttribute('version', '2.0');
        $xml->startElement('channel');
        $xml->writeElement('title', $u->name.' — NabuPodcast');
        $xml->writeElement('link', route('catalog.index'));
        $xml->writeElement('description', 'Episodes created with NabuPodcast.');
        $xml->writeElement('language', $episodes->first()?->language ?? 'en');
        foreach ($episodes as $e) {
            if (! $e->audio_path || ! Storage::disk('local')->exists($e->audio_path)) {
                continue;
            }
            $url = route('public.audio', ['token' => $token, 'episode' => $e->id]);
            $xml->startElement('item');
            $xml->writeElement('title', $e->title);
            $xml->writeElement('description', $e->description ?? '');
            $xml->writeElement('link', route('catalog.show', $e->id));
            $xml->writeElement('guid', $url);
            $xml->writeElement('pubDate', $e->published_at->toRfc2822String());
            $xml->startElement('enclosure');
            $xml->writeAttribute('url', $url);
            $xml->writeAttribute('length', (string) $e->audio_bytes);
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
