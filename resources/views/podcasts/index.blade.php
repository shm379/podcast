@extends('podcasts.layout')
@section('content')
<section class="hero">
<div class="hero-copy"><div class="kicker"><span class="live-dot"></span> THE PUBLIC LISTENING ROOM</div>
<h1>Find a voice.<br><span class="accent">Hear a story.</span></h1>
<p>Discover conversations, ideas and stories shared by NabuPodcast creators. Listen freely, wherever you are.</p>
<a href="#episodes" class="button primary">Explore episodes <span aria-hidden="true">↓</span></a>
</div>
<div class="hero-art" aria-hidden="true"><div class="ring ring-one"></div><div class="ring ring-two"></div><div class="ring ring-three"></div><div class="hero-wave">@foreach([16,28,46,74,108,66,125,95,50,82,40,24,14] as $height)<span style="--bar:{{ $height }}px"></span>@endforeach</div><span class="art-label">NABU / ON AIR</span></div>
</section>
<section class="section" style="margin-bottom:40px"><div class="section-head"><div><div class="kicker">GLOBAL DISCOVERY</div><h2>Explore the world's top podcasts</h2><p class="muted">Browse market charts and discover shows from original publishers.</p></div><a class="button primary" href="{{ route('world.index') }}">World charts ↗</a></div></section>
<section id="episodes" class="section">
<div class="section-head"><div><div class="kicker">THE LIBRARY</div><h2>Published episodes</h2></div><span class="muted">{{ $episodes->total() }} {{ Str::plural('episode', $episodes->total()) }}</span></div>
<form class="filters" method="get" action="{{ route('catalog.index') }}#episodes">
<label class="search"><span class="sr-only">Search podcasts</span><input type="search" name="q" value="{{ $q }}" maxlength="120" placeholder="Search episodes or creators"></label>
<label><span class="sr-only">Filter by language</span><select name="language"><option value="">All languages</option>@foreach($languages as $code=>$name)<option value="{{ $code }}" @selected($language===$code)>{{ $name }}</option>@endforeach</select></label>
<button class="button secondary" type="submit">Search</button>
@if($q!==''||$language!=='')<a class="reset" href="{{ route('catalog.index') }}#episodes">Clear</a>@endif
</form>
<div class="episode-grid">
@forelse($episodes as $episode)
<article class="episode">
<a class="art-cover art-{{ $episode->id % 4 }}" href="{{ route('catalog.show',$episode->id) }}" aria-label="Listen to {{ $episode->title }}"><div class="cover-wave" aria-hidden="true">@foreach([12,23,38,59,41,66,47,24,14] as $h)<i style="--bar:{{ $h }}px"></i>@endforeach</div><span>EPISODE {{ str_pad((string)$episode->id, 3, '0', STR_PAD_LEFT) }}</span></a>
<div class="episode-body"><div class="metadata"><span>{{ $languages[$episode->language] ?? strtoupper($episode->language) }}</span><span>{{ $episode->format==='dialogue'?'Two hosts':'Solo' }}</span></div>
<h3 dir="auto"><a href="{{ route('catalog.show',$episode->id) }}">{{ $episode->title }}</a></h3>
<p class="author" dir="auto">{{ $episode->author_name }} · {{ $episode->published_at->format('M j, Y') }}</p>
<p class="description" dir="auto">{{ Str::limit($episode->description ?? '', 150) }}</p>
<audio controls preload="none" aria-label="Play {{ $episode->title }}" src="{{ route('catalog.audio',$episode->id) }}"></audio>
<a class="detail-link" href="{{ route('catalog.show',$episode->id) }}">Episode details <span aria-hidden="true">↗</span></a>
</div></article>
@empty
<div class="empty"><span class="empty-mark" aria-hidden="true">♪</span><h3>{{ $q!==''||$language!==''?'No matching episodes':'The listening room is ready' }}</h3><p>{{ $q!==''||$language!==''?'Try a different search or language.':'Public episodes will appear here when creators publish them.' }}</p><a class="button secondary" href="{{ $q!==''||$language!==''?route('catalog.index'):url('/app/') }}">{{ $q!==''||$language!==''?'View all episodes':'Open creator studio' }}</a></div>
@endforelse
</div>
@if($episodes->hasPages())<nav class="pagination" aria-label="Pages">@if($episodes->previousPageUrl())<a class="button secondary" href="{{ $episodes->previousPageUrl() }}">← Previous</a>@endif<span class="muted">Page {{ $episodes->currentPage() }} of {{ $episodes->lastPage() }}</span>@if($episodes->nextPageUrl())<a class="button secondary" href="{{ $episodes->nextPageUrl() }}">Next →</a>@endif</nav>@endif
</section>
@endsection
