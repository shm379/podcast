<?php

namespace App\Jobs;

use App\Models\Episode;
use App\Services\ScriptSegments;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
use Symfony\Component\Process\Process;
use Throwable;

class RenderEpisode implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 1800;

    public bool $failOnTimeout = true;

    public function __construct(public int $episodeId) {}

    public function handle(): void
    {
        if (! Episode::whereKey($this->episodeId)->where('status', 'queued')->update(['status' => 'rendering'])) {
            return;
        }
        $episode = Episode::findOrFail($this->episodeId);
        $disk = Storage::disk('local');
        $dir = 'podcasts/tmp/'.Str::uuid();
        $output = null;
        try {
            if (config('podcast.tts_driver') !== 'espeak' && ! config('podcast.tts_url')) {
                throw new RuntimeException('Provider unavailable');
            }
            $disk->makeDirectory($dir);
            $names = [];
            foreach (ScriptSegments::parse((string) $episode->script, $episode->format) as $i => $part) {
                if (config('podcast.tts_driver') === 'espeak') {
                    $name = sprintf('part-%03d.wav', $i);
                    $voice = ['en' => 'en-us', 'fa' => 'fa', 'ar' => 'ar', 'fr' => 'fr-fr', 'de' => 'de', 'es' => 'es', 'tr' => 'tr', 'hi' => 'hi', 'ur' => 'ur'][$episode->language] ?? 'en-us';
                    $voice .= $part['speaker'] === 'A' ? '+m3' : '+f3';
                    $speech = new Process([config('podcast.espeak'), '-v', $voice, '-s', '155', '-w', $disk->path($dir.'/'.$name), '--stdin']);
                    $speech->setInput($part['text']);
                    $speech->setTimeout(45)->mustRun();
                    if (! $disk->exists($dir.'/'.$name) || $disk->size($dir.'/'.$name) < 44) {
                        throw new RuntimeException('Offline speech engine returned empty audio');
                    }
                    $names[] = "file '".$name."'";

                    continue;
                }
                $http = Http::connectTimeout(10)->timeout(35)->accept('audio/mpeg')->withOptions(['allow_redirects' => false]);
                if (config('podcast.tts_key')) {
                    $http = $http->withToken(config('podcast.tts_key'));
                }
                $response = $http->post(config('podcast.tts_url'), [
                    'model' => config('podcast.tts_model'),
                    'voice' => config($part['speaker'] === 'A' ? 'podcast.voice_a' : 'podcast.voice_b'),
                    'input' => $part['text'], 'response_format' => 'mp3',
                ])->throw();
                $body = $response->body();
                $type = strtolower((string) $response->header('Content-Type'));
                if (! $body || strlen($body) > 25 * 1024 * 1024 || (! str_contains($type, 'audio/') && ! str_contains($type, 'application/octet-stream'))) {
                    throw new RuntimeException('Invalid speech response');
                }
                $name = sprintf('part-%03d.mp3', $i);
                if (! $disk->put($dir.'/'.$name, $body)) {
                    throw new RuntimeException('Storage failure');
                }
                $names[] = "file '".$name."'";
            }
            $disk->put($dir.'/parts.txt', implode("\n", $names));
            $output = 'podcasts/audio/'.Str::uuid().'.mp3';
            $disk->makeDirectory('podcasts/audio');
            $process = new Process([config('podcast.ffmpeg'), '-nostdin', '-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file,pipe', '-f', 'concat', '-safe', '1', '-i', $disk->path($dir.'/parts.txt'), '-vn', '-ac', '1', '-ar', '44100', '-codec:a', 'libmp3lame', '-b:a', '128k', $disk->path($output)]);
            $process->setTimeout(90)->mustRun();
            if (! $disk->exists($output) || ! $disk->size($output)) {
                throw new RuntimeException('Empty audio');
            }
            if (! Episode::whereKey($episode->id)->where('status', 'rendering')->update(['status' => 'ready', 'audio_path' => $output, 'audio_bytes' => $disk->size($output)])) {
                $disk->delete($output);
            }
        } catch (Throwable $e) {
            if ($output) {
                $disk->delete($output);
            }
            Episode::whereKey($episode->id)->where('status', 'rendering')->update(['status' => 'failed']);
            logger()->warning('Podcast render failed', ['episode_id' => $episode->id, 'error_type' => get_class($e)]);
        } finally {
            $disk->deleteDirectory($dir);
        }
    }

    public function failed(?Throwable $e): void
    {
        Episode::whereKey($this->episodeId)->whereIn('status', ['queued', 'rendering'])->update(['status' => 'failed']);
    }
}
