@extends('podcasts.layout')
@section('title', 'World podcast charts — NabuPodcast')
@section('description', 'Discover top podcasts around the world, with their original chart source and official listening links.')
@section('content')
<section class="hero">
<div class="hero-copy">
<div class="kicker"><span class="live-dot"></span> NABUPODCAST / WORLD CHARTS</div>
<h1>The world<br><span class="accent">is listening.</span></h1>
<p>Discover popular podcasts by market, topic and language. Each platform measures popularity differently, so every list keeps its own source and rank.</p>
<a class="button primary" href="#charts">Explore the charts ↓</a>
</div>
<div class="hero-art" aria-hidden="true"><div class="ring ring-one"></div><div class="ring ring-two"></div><div class="ring ring-three"></div><div class="hero-wave">@foreach([16,28,46,74,108,66,125,95,50,82,40,24,14] as $height)<span style="--bar:{{ $height }}px"></span>@endforeach</div><span class="art-label">GLOBAL DISCOVERY</span></div>
</section>
<section id="charts" class="section">
<div class="section-head"><div><div class="kicker">SOURCE-SPECIFIC RANKINGS</div><h2>World charts</h2></div><span class="muted">{{ $items->count() }} shows</span></div>
<p class="muted">Explore the most popular shows on each platform. This is not a combined worldwide audience or download ranking.</p>
<div class="filters">
<a class="button {{ $source==='apple'?'primary':'secondary' }}" href="{{ route('world.index',['source'=>'apple','country'=>$country]) }}#charts">Apple Podcasts</a>
<a class="button {{ $source==='index'?'primary':'secondary' }}" href="{{ route('world.index',['source'=>'index','language'=>$language]) }}#charts">Podcast Index · Trending</a>
<a class="button secondary" href="https://podcastcharts.byspotify.com/" target="_blank" rel="noopener noreferrer">Spotify charts ↗</a>
<a class="button secondary" href="https://charts.youtube.com/podcasts" target="_blank" rel="noopener noreferrer">YouTube charts ↗</a>
</div>
<form class="filters" method="get" action="{{ route('world.index') }}#charts">
<input type="hidden" name="source" value="{{ $source }}">
<label class="search"><span class="sr-only">Search chart</span><input type="search" name="q" value="{{ $q }}" maxlength="120" placeholder="Search titles or creators"></label>
@if($source==='apple')
<label><span class="sr-only">Market</span><select name="country">@foreach($countries as $code=>$name)<option value="{{ $code }}" @selected($country===$code)>{{ $name }}</option>@endforeach</select></label>
@else
<label><span class="sr-only">Language</span><select name="language"><option value="">All languages</option>@foreach($languages as $code=>$name)<option value="{{ $code }}" @selected($language===$code)>{{ $name }}</option>@endforeach</select></label>
@endif
<label><span class="sr-only">Topic</span><select name="category"><option value="">All topics</option>@foreach($categories as $name)<option value="{{ $name }}" @selected($category===$name)>{{ $name }}</option>@endforeach</select></label>
<button type="submit" class="button secondary">Filter</button>
</form>
<div class="section-head"><div><h2>{{ $source==='apple'?'Apple Podcasts — '.$countries[$country]:'Podcast Index — Trending' }}</h2><p class="muted">{{ $source==='apple'?'Top 100 market chart. Topic filtering preserves original market positions.':'Trending order returned by Podcast Index; not verified listener counts.' }}</p></div></div>
<p class="muted">@if($snapshot['retrieved_at'])Retrieved: <time datetime="{{ $snapshot['retrieved_at'] }}">{{ $snapshot['retrieved_at'] }}</time>. @endif
@if($snapshot['source_updated'])Source update: {{ $snapshot['source_updated'] }}. @endif
@if($snapshot['state']==='stale')Showing a previous snapshot because the provider is temporarily unavailable. @endif
@if($snapshot['state']==='disabled')Podcast Index is not configured on this installation. @endif
@if($snapshot['state']==='unavailable')The selected chart is unavailable; try another market or the original chart page. @endif</p>
<div class="episode-grid">
@forelse($items as $item)
<article class="episode">
<div class="art-cover art-{{ ((int)$item['id']) % 4 }}" aria-hidden="true"><div class="cover-wave">@foreach([12,23,38,59,41,66,47,24,14] as $h)<i style="--bar:{{ $h }}px"></i>@endforeach</div><span>{{ $source==='apple'?'MARKET RANK':'TRENDING ORDER' }} #{{ $item['position'] }}</span></div>
<div class="episode-body">
<div class="metadata"><span>{{ $source==='apple'?'Apple Podcasts':'Podcast Index' }}</span>@foreach(array_slice($item['categories'],0,3) as $genre)<span>{{ $genre }}</span>@endforeach</div>
<h3 dir="auto">{{ $item['title'] }}</h3>
<p class="author" dir="auto">{{ $item['author'] }}</p>
@if($item['language'])<p class="muted">Language: {{ $item['language'] }}</p>@endif
<a class="button secondary" href="{{ $item['url'] }}" target="_blank" rel="noopener noreferrer">Listen at source ↗</a>
</div>
</article>
@empty
<div class="empty"><h3>No chart entries to display</h3><p>Try a different filter or visit the original platform.</p></div>
@endforelse
</div>
<p class="muted">Source: @if($source==='apple')<a href="https://podcasters.apple.com/support/3146-apple-podcasts-charts" target="_blank" rel="noopener noreferrer">Apple Podcasts Charts ↗</a>@else<a href="https://podcastindex.org/" target="_blank" rel="noopener noreferrer">Podcast Index ↗</a>@endif. External shows belong to their respective creators; NabuPodcast does not copy or rehost their audio.</p>
</section>
@endsection
