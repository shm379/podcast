<?php

use App\Models\User;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Hash;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('podcast:create-user {email} {--name=Administrator} {--password-stdin}', function () {
    $email = strtolower(trim((string) $this->argument('email')));
    $name = trim((string) $this->option('name'));
    $password = $this->option('password-stdin') ? rtrim((string) fgets(STDIN), "\r\n") : $this->secret('Password (at least 12 characters)');
    if (! filter_var($email, FILTER_VALIDATE_EMAIL) || ! $name || strlen($password ?? '') < 12 || strlen($password) > 128) {
        $this->error('Invalid user details or password length.');

        return 1;
    }
    if (User::where('email', $email)->exists()) {
        $this->error('Account already exists; no credentials changed.');

        return 1;
    }
    User::create(['name' => $name, 'email' => $email, 'password' => Hash::make($password)]);
    $this->info('User created.');

    return 0;
})->purpose('Create a private studio account without public registration');
