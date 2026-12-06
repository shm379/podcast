<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>@yield('title', 'Discover podcasts — NabuPodcast')</title>
<meta name="description" content="@yield('description', 'Listen to public podcasts from NabuPodcast creators.')">
<link rel="stylesheet" href="{{ asset('podcast.css') }}">
<link rel="alternate" type="application/rss+xml" title="NabuPodcast" href="{{ route('catalog.feed') }}">
@yield('metadata')
</head>
<body>
<header class="header"><div class="wrap nav">
<a href="{{ route('catalog.index') }}" class="brand" aria-label="NabuPodcast home"><span class="logo" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>Nabu<span class="accent">Podcast</span></a>
<nav aria-label="Main navigation"><a class="navlink" href="{{ route('catalog.index') }}">Discover</a><a class="navlink" href="{{ route('world.index') }}">World charts</a><a class="studio-link" href="{{ url('/app/') }}">Creator studio <span aria-hidden="true">↗</span></a></nav>
</div></header>
<main class="wrap">@yield('content')</main>
<footer class="wrap footer"><span>© {{ date('Y') }} NabuPodcast</span><a href="{{ route('world.index') }}">World charts</a><a href="{{ route('catalog.feed') }}">Public RSS feed</a><a href="{{ url('/app/') }}">Creator studio</a></footer>
</body>
</html>
