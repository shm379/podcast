<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\SourceImporter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class SourceTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_address_checks(): void
    {
        foreach (['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '198.18.0.1'] as $ip) {
            $this->assertFalse(SourceImporter::isPublicIp($ip), $ip);
        }
        $this->assertTrue(SourceImporter::isPublicIp('8.8.8.8'));
    }

    public function test_website_rejects_local_and_credential_urls(): void
    {
        $this->actingAs(User::factory()->create());
        foreach (['https://127.0.0.1/', 'https://localhost/', 'https://user@example.com/', 'https://example.com:8443/', 'http://example.com/'] as $url) {
            $this->postJson('/api/sources/website', ['url' => $url])->assertUnprocessable();
        }
    }

    public function test_generate_requires_auth_consent_and_returns_multilingual_dialogue(): void
    {
        config(['podcast.llm_url' => 'http://localhost:11434/v1/chat/completions', 'podcast.llm_model' => 'qwen']);
        $payload = ['source' => 'This is a source article about biodiversity in Oman.', 'language' => 'fa', 'format' => 'dialogue', 'minutes' => 3];
        $this->postJson('/api/scripts/generate', $payload)->assertUnauthorized();
        $this->actingAs(User::factory()->create());
        $this->postJson('/api/scripts/generate', $payload)->assertUnprocessable();
        Http::fake(['*' => Http::response(['choices' => [['message' => ['content' => "A: سلام و خوش آمدید.\nB: امروز درباره تنوع زیستی صحبت می‌کنیم."]]]])]);
        $this->postJson('/api/scripts/generate', $payload + ['consent' => true])->assertOk()->assertJsonStructure(['script']);
        Http::assertSent(fn ($request) => $request['model'] === 'qwen' && $request['messages'][0]['role'] === 'system');
    }

    public function test_generated_dialogue_validation_rejects_malformed_output(): void
    {
        config(['podcast.llm_url' => 'http://localhost:11434/v1/chat/completions']);
        Http::fake(['*' => Http::response(['choices' => [['message' => ['content' => 'This is not a labelled dialogue.']]]])]);
        $this->actingAs(User::factory()->create())->postJson('/api/scripts/generate', [
            'source' => 'A sufficiently detailed source about the topic.', 'language' => 'en', 'format' => 'dialogue', 'minutes' => 2, 'consent' => true,
        ])->assertStatus(502);
    }
}
