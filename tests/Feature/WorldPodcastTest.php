<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WorldPodcastTest extends TestCase
{
    public function test_apple_chart_preserves_rank_when_filtering_and_deduplicates(): void
    {
        Http::preventStrayRequests();
        Http::fake(['https://rss.marketingtools.apple.com/api/v2/om/podcasts/top/100/podcasts.json'=>Http::response([
            'feed'=>['updated'=>'2026-12-06 01:00 UTC','results'=>[
                ['id'=>'11','name'=>'Business Show','artistName'=>'First','genres'=>[['name'=>'Business']]],
                ['id'=>'22','name'=>'Tech Show','artistName'=>'Second','genres'=>[['name'=>'Technology']]],
                ['id'=>'22','name'=>'Duplicate','artistName'=>'Second','genres'=>[['name'=>'Technology']]],
                ['id'=>'33','name'=>'<script>alert(1)</script> Science','artistName'=>'Third','genres'=>[['name'=>'Science']]],
            ]],
        ])]);
        $this->get('/world?country=om&category=Technology')->assertOk()
            ->assertSee('Tech Show')->assertSee('MARKET RANK #2')->assertSee('https://podcasts.apple.com/om/podcast/id22')
            ->assertDontSee('Business Show')->assertDontSee('Duplicate');
        $this->get('/world?country=om')->assertOk()->assertSee('Science')->assertDontSee('<script>alert(1)</script>', false);
        Http::assertSentCount(1);
    }

    public function test_provider_failure_preserves_last_snapshot_without_fake_ranks(): void
    {
        Http::fake(['https://rss.marketingtools.apple.com/*'=>Http::response([
            'feed'=>['results'=>[['id'=>'11','name'=>'Cached Show','artistName'=>'Host']]],
        ])]);
        $this->get('/world')->assertOk()->assertSee('Cached Show');
        Cache::forget('nabu:worldcharts:v1:apple:us.fresh');
        Http::fake(['https://rss.marketingtools.apple.com/*'=>Http::response([],503)]);
        $this->get('/world')->assertOk()->assertSee('Cached Show')->assertSee('previous snapshot');
    }

    public function test_invalid_market_is_never_used_as_a_remote_host(): void
    {
        Http::preventStrayRequests();
        Http::fake(['https://rss.marketingtools.apple.com/api/v2/us/podcasts/top/100/podcasts.json'=>Http::response([],503)]);
        $this->get('/world?country=http%3A%2F%2Flocalhost')->assertOk()->assertSee('United States')->assertSee('unavailable');
        Http::assertSentCount(1);
    }

    public function test_index_requires_operator_configuration_and_supports_language_topic(): void
    {
        config(['global_podcasts.index_enabled'=>false]);
        Http::preventStrayRequests();
        Http::fake();
        $this->get('/world?source=index')->assertOk()->assertSee('not configured');
        Http::assertNothingSent();
        config(['global_podcasts.index_enabled'=>true,'global_podcasts.index_key'=>'test-key','global_podcasts.index_secret'=>'test-secret']);
        Http::fake(['https://api.podcastindex.org/api/1.0/podcasts/trending*'=>Http::response([
            'feeds'=>[['id'=>77,'title'=>'Persian Tech','author'=>'Creator','language'=>'fa','categories'=>['102'=>'Technology']]],
        ])]);
        $this->get('/world?source=index&language=fa&category=Technology')->assertOk()
            ->assertSee('Persian Tech')->assertSee('https://podcastindex.org/podcast/77')->assertSee('TRENDING ORDER #1');
        Http::assertSent(function ($request) {
            parse_str(parse_url($request->url(), PHP_URL_QUERY) ?? '', $query);
            $time = $request->header('X-Auth-Date')[0];
            return $query['lang']==='fa' && $query['cat']==='Technology'
                && $request->hasHeader('Authorization', sha1('test-key'.'test-secret'.$time));
        });
    }
}
