<?php

namespace Tests\Feature;

use App\Models\Episode;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PublicCatalogTest extends TestCase
{
    use RefreshDatabase;

    private function episode(User $author, string $status, string $title, string $language = 'en'): Episode
    {
        $path = 'podcasts/audio/'.uniqid().'.mp3';
        Storage::disk('local')->put($path, 'ID3testdata');

        return Episode::create([
            'user_id' => $author->id, 'status' => $status, 'title' => $title, 'description' => 'A public description & details',
            'script' => 'Private studio script NEVER_LEAK', 'language' => $language, 'format' => 'solo',
            'audio_path' => $path, 'audio_bytes' => 11, 'published_at' => $status === 'published' ? now() : null,
        ]);
    }

    public function test_guests_discover_and_listen_only_to_published_episodes(): void
    {
        Storage::fake('local');
        $author = User::factory()->create(['name' => 'Public Creator', 'email' => 'private-email@example.test']);
        $public = $this->episode($author, 'published', 'Ocean stories');
        $draft = $this->episode($author, 'draft', 'PRIVATE_DRAFT');
        $ready = $this->episode($author, 'ready', 'PRIVATE_READY');
        $this->get('/')->assertOk()->assertSee('Ocean stories')->assertSee('Public Creator')
            ->assertDontSee('PRIVATE_DRAFT')->assertDontSee('PRIVATE_READY')->assertDontSee('NEVER_LEAK')->assertDontSee('private-email@example.test');
        $this->get('/podcasts/'.$public->id)->assertOk()->assertSee('Ocean stories')->assertDontSee('NEVER_LEAK');
        $this->get('/podcasts/'.$public->id.'/audio')->assertOk()->assertHeader('Content-Type', 'audio/mpeg');
        foreach ([$draft, $ready] as $hidden) {
            $this->get('/podcasts/'.$hidden->id)->assertNotFound();
            $this->get('/podcasts/'.$hidden->id.'/audio')->assertNotFound();
        }
        $this->get('/podcasts.xml')->assertOk()->assertSee('Ocean stories')->assertDontSee('PRIVATE_DRAFT')->assertDontSee('NEVER_LEAK');
        $this->actingAs($author)->postJson('/api/episodes/'.$public->id.'/unpublish')->assertOk();
        $this->postJson('/api/logout')->assertNoContent();
        $this->get('/podcasts/'.$public->id)->assertNotFound();
        $this->get('/podcasts/'.$public->id.'/audio')->assertNotFound();
        $this->get('/')->assertDontSee('Ocean stories');
    }

    public function test_search_and_language_filters(): void
    {
        Storage::fake('local');
        $author = User::factory()->create();
        $this->episode($author, 'published', 'Oman ocean', 'en');
        $this->episode($author, 'published', 'Persian mountains', 'fa');
        $this->get('/?q=Oman')->assertOk()->assertSee('Oman ocean')->assertDontSee('Persian mountains');
        $this->get('/?language=fa')->assertOk()->assertSee('Persian mountains')->assertDontSee('Oman ocean');
    }

    public function test_published_episode_without_audio_is_not_playable(): void
    {
        Storage::fake('local');
        $episode = $this->episode(User::factory()->create(), 'published', 'Missing audio');
        Storage::disk('local')->delete($episode->audio_path);
        $this->get('/podcasts/'.$episode->id)->assertNotFound();
        $this->get('/podcasts/'.$episode->id.'/audio')->assertNotFound();
        $this->get('/podcasts.xml')->assertDontSee('Missing audio');
    }
}
