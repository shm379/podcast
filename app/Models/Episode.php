<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Episode extends Model
{
    protected $fillable = ['user_id', 'title', 'description', 'script', 'language', 'format', 'status', 'audio_path', 'audio_bytes', 'published_at'];

    protected $hidden = ['user_id', 'audio_path'];

    protected function casts(): array
    {
        return ['published_at' => 'datetime'];
    }
}
