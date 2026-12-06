#!/bin/sh
set -eu
test -n "$APP_KEY" || { echo 'Set APP_KEY before starting'; exit 1; }
mkdir -p /var/lib/nabupodcast storage/app/private storage/framework/cache storage/framework/sessions storage/framework/views bootstrap/cache
if [ "$DB_CONNECTION" = "sqlite" ]; then
    touch "$DB_DATABASE"
    chown -R www-data:www-data /var/lib/nabupodcast
fi
chown -R www-data:www-data storage bootstrap/cache
if [ "$1" = "apache2-foreground" ]; then
    gosu www-data php artisan migrate --force
    exec "$@"
fi
exec gosu www-data "$@"
