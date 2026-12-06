@extends('podcasts.layout')
@section('title'){{ $episode->title }} — NabuPodcast
@endsection
@section('description'){{ Str::limit($episode->description ?? '',160) }}
@endsection
@section('metadata')
<link rel="canonical" href="{{ route('catalog.show',$episode->id) }}">
<meta property="og:type" content="website">
<meta property="og:title" content="{{ $episode->title }}">
<meta property="og:description" content="{{ Str::limit($episode->description ?? '',160) }}">
<meta property="og:url" content="{{ route('catalog.show',$episode->id) }}">
@endsection
@section('content')
<div class="detail"><a href="{{ route('catalog.index') }}#episodes" class="back">← All episodes</a>
<div class="detail-grid"><div class="art-cover detail-cover art-{{ $episode->id % 4 }}"><div class="cover-wave" aria-hidden="true">@foreach([18,35,70,110,83,132,97,48,22] as $h)<i style="--bar:{{ $h }}px"></i>@endforeach</div><span>NABUPODCAST / {{ str_pad((string)$episode->id,3,'0',STR_PAD_LEFT) }}</span></div>
<div class="detail-content"><div class="kicker"><span class="live-dot"></span> PUBLIC EPISODE</div><div class="metadata"><span>{{ $languages[$episode->language] ?? strtoupper($episode->language) }}</span><span>{{ $episode->format==='dialogue'?'Two hosts':'Solo' }}</span></div><h1 dir="auto">{{ $episode->title }}</h1><p class="author" dir="auto">{{ $episode->author_name }} · {{ $episode->published_at->format('M j, Y') }}</p>
<div class="player"><div class="kicker">LISTEN NOW</div><audio controls preload="metadata" aria-label="Play {{ $episode->title }}" src="{{ route('catalog.audio',$episode->id) }}"></audio><a class="button secondary" href="{{ route('catalog.audio',$episode->id) }}" download="nabupodcast-{{ $episode->id }}.mp3">Download MP3</a><a class="button secondary" href="{{ route('catalog.feed') }}">Subscribe via RSS</a></div>
</div></div>
@if($episode->description)<section class="about"><h2>About this episode</h2><p dir="auto">{{ $episode->description }}</p></section>@endif
</div>
@endsection
