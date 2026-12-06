<?php

namespace Tests\Feature;

use App\Jobs\RenderEpisode;
use App\Models\Episode;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class StudioTest extends TestCase
{
    use RefreshDatabase;

    private function draft(): array
    {
        return ['title' => 'A & B', 'description' => 'Story <one>', 'script' => 'Hello', 'language' => 'en', 'format' => 'solo'];
    }

    public function test_guests_are_denied(): void
    {
        $this->getJson('/api/episodes')->assertUnauthorized();
        $this->postJson('/api/episodes', $this->draft())->assertUnauthorized();
    }

    public function test_registration_and_login(): void
    {
        $payload = ['name' => 'Creator', 'email' => 'creator@example.test', 'password' => 'a-strong-password'];
        config(['podcast.registration' => false]);
        $this->postJson('/api/register', $payload)->assertForbidden();
        config(['podcast.registration' => true]);
        $this->postJson('/api/register', $payload)->assertCreated()->assertJsonPath('user.name', 'Creator');
        $this->postJson('/api/logout')->assertNoContent();
        $this->postJson('/api/login', ['email' => $payload['email'], 'password' => $payload['password']])->assertOk();
    }

    public function test_ownership_and_validation(): void
    {
        $a = User::factory()->create();
        $b = User::factory()->create();
        $id = $this->actingAs($a)->postJson('/api/episodes', $this->draft())->assertCreated()->json('id');
        $this->putJson('/api/episodes/'.$id, ['title' => ''])->assertUnprocessable();
        $this->actingAs($b)->getJson('/api/episodes')->assertJsonPath('total', 0);
        $this->putJson('/api/episodes/'.$id, $this->draft())->assertNotFound();
        $this->deleteJson('/api/episodes/'.$id)->assertNotFound();
        $this->getJson('/api/episodes/'.$id.'/audio')->assertNotFound();
    }

    public function test_render_is_queued_and_cannot_be_duplicated(): void
    {
        Queue::fake();
        $id = $this->actingAs(User::factory()->create())->postJson('/api/episodes', $this->draft())->assertCreated()->json('id');
        config(['podcast.tts_url' => null]);
        $this->postJson('/api/episodes/'.$id.'/render')->assertServiceUnavailable();
        config(['podcast.tts_url' => 'http://localhost:9999/v1/audio/speech']);
        $this->postJson('/api/episodes/'.$id.'/render')->assertAccepted()->assertJsonPath('status', 'queued');
        Queue::assertPushed(RenderEpisode::class, fn ($job) => $job->episodeId === $id);
        $this->postJson('/api/episodes/'.$id.'/render')->assertConflict();
    }

    public function test_feed_only_exposes_published_episodes(): void
    {
        Storage::fake('local');
        $u = User::factory()->create(['feed_token' => (string) Str::uuid()]);
        $id = $this->actingAs($u)->postJson('/api/episodes', $this->draft())->assertCreated()->json('id');
        $this->postJson('/api/episodes/'.$id.'/publish')->assertConflict();
        Storage::disk('local')->put('podcasts/audio/test.mp3', 'test');
        Episode::findOrFail($id)->update(['status' => 'ready', 'audio_path' => 'podcasts/audio/test.mp3', 'audio_bytes' => 4]);
        $url = '/feed/'.$u->feed_token.'/'.$id.'/audio';
        $this->get($url)->assertNotFound();
        $this->postJson('/api/episodes/'.$id.'/publish')->assertOk()->assertJsonPath('status', 'published');
        $this->get('/feed/'.$u->feed_token.'.xml')->assertOk()->assertSee('A &amp; B', false)->assertSee('length="4"', false);
        $this->get($url)->assertOk();
        $this->postJson('/api/episodes/'.$id.'/unpublish')->assertOk();
        $this->get($url)->assertNotFound();
    }

    public function test_mock_provider_creates_real_mp3(): void
    {
        Storage::fake('local');
        $path = Storage::disk('local')->path('fixture.mp3');
        (new Process(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.2', '-codec:a', 'libmp3lame', $path]))->mustRun();
        config(['podcast.tts_url' => 'http://localhost:9999/v1/audio/speech']);
        Http::fake(['*' => Http::response(file_get_contents($path), 200, ['Content-Type' => 'audio/mpeg'])]);
        $u = User::factory()->create();
        $e = Episode::create($this->draft() + ['user_id' => $u->id, 'status' => 'queued']);
        (new RenderEpisode($e->id))->handle();
        $e->refresh();
        $this->assertSame('ready', $e->status);
        $this->assertGreaterThan(0, $e->audio_bytes);
        Storage::disk('local')->assertExists($e->audio_path);
    }
}
