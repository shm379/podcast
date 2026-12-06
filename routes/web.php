<?php

use App\Http\Controllers\PodcastCatalogController as Catalog;
use App\Http\Controllers\SourceController as Source;
use App\Http\Controllers\StudioController as Studio;
use Illuminate\Support\Facades\Route;

Route::get('/', [Catalog::class, 'index'])->name('catalog.index');
Route::get('/world', [\App\Http\Controllers\WorldPodcastController::class, 'index'])->middleware('throttle:60,1')->name('world.index');
Route::get('/podcasts.xml', [Catalog::class, 'feed'])->name('catalog.feed');
Route::get('/podcasts/{episode}', [Catalog::class, 'show'])->whereNumber('episode')->name('catalog.show');
Route::get('/podcasts/{episode}/audio', [Catalog::class, 'audio'])->whereNumber('episode')->name('catalog.audio');
Route::get('/app/{path?}', function () {
    $file = public_path('app/index.html');
    abort_unless(is_file($file), 503, 'Build the studio with npm run build.');

    return response()->file($file);
})->where('path', '.*');
Route::get('/feed/{token}.xml', [Studio::class, 'feed'])->whereUuid('token')->name('feed');
Route::get('/feed/{token}/{episode}/audio', [Studio::class, 'publicAudio'])->whereUuid('token')->whereNumber('episode')->name('public.audio');
Route::prefix('api')->group(function () {
    Route::get('/session', [Studio::class, 'session']);
    Route::post('/register', [Studio::class, 'register'])->middleware('throttle:5,1');
    Route::post('/login', [Studio::class, 'login'])->middleware('throttle:10,1');
    Route::middleware('auth')->group(function () {
        Route::post('/sources/pdf', [Source::class, 'pdf'])->middleware('throttle:10,1');
        Route::post('/sources/website', [Source::class, 'website'])->middleware('throttle:10,1');
        Route::post('/scripts/generate', [Source::class, 'generate'])->middleware('throttle:5,1');
        Route::post('/logout', [Studio::class, 'logout']);
        Route::get('/episodes', [Studio::class, 'index']);
        Route::post('/episodes', [Studio::class, 'store']);
        Route::put('/episodes/{episode}', [Studio::class, 'update']);
        Route::delete('/episodes/{episode}', [Studio::class, 'destroy']);
        Route::post('/episodes/{episode}/render', [Studio::class, 'render'])->middleware('throttle:10,1');
        Route::post('/episodes/{episode}/upload', [Studio::class, 'upload']);
        Route::post('/episodes/{episode}/publish', [Studio::class, 'publish']);
        Route::post('/episodes/{episode}/unpublish', [Studio::class, 'unpublish']);
        Route::get('/episodes/{episode}/audio', [Studio::class, 'audio']);
    });
});
