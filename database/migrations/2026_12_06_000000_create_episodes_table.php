<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->uuid('feed_token')->nullable()->unique();
        });
        Schema::create('episodes', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->cascadeOnDelete();
            $t->string('title', 180);
            $t->text('description')->nullable();
            $t->longText('script')->nullable();
            $t->string('language', 16)->default('en');
            $t->string('format', 16)->default('solo');
            $t->string('status', 16)->default('draft');
            $t->string('audio_path')->nullable();
            $t->unsignedBigInteger('audio_bytes')->nullable();
            $t->timestamp('published_at')->nullable();
            $t->timestamps();
            $t->index(['user_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('episodes');
        Schema::table('users', function (Blueprint $t) {
            $t->dropColumn('feed_token');
        });
    }
};
