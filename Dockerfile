FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY nuxt.config.ts ./
COPY resources/nuxt ./resources/nuxt
COPY scripts ./scripts
RUN npm run build

FROM php:8.5-apache
RUN apt-get update && apt-get install -y --no-install-recommends \
    libsqlite3-dev libonig-dev libxml2-dev libzip-dev unzip ffmpeg poppler-utils espeak-ng curl gosu \
    && docker-php-ext-install pdo_sqlite pdo_mysql mbstring xml zip pcntl \
    && a2enmod rewrite headers \
    && sed -ri 's!/var/www/html!/var/www/html/public!g' /etc/apache2/sites-available/*.conf \
    && printf '<Directory /var/www/html/public>\nAllowOverride All\nRequire all granted\n</Directory>\n' > /etc/apache2/conf-available/podcast.conf \
    && a2enconf podcast \
    && printf 'upload_max_filesize=50M\npost_max_size=55M\nmax_execution_time=150\nmemory_limit=256M\n' > /usr/local/etc/php/conf.d/podcast.ini \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
WORKDIR /var/www/html
COPY . .
RUN composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader \
    && mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/app/private bootstrap/cache \
    && chown -R www-data:www-data storage bootstrap/cache
COPY --from=frontend /build/public/app ./public/app
COPY docker/entrypoint.sh /usr/local/bin/podcast-entrypoint
RUN chmod +x /usr/local/bin/podcast-entrypoint
RUN printf '%s\n' '<Directory /var/www/html/public/app>' '    DirectoryIndex disabled' '    DirectoryIndex index.html' '    AllowOverride None' '    Options -Indexes' '    <FilesMatch "\.php[0-9]*$">' '        Require all denied' '    </FilesMatch>' '</Directory>' > /etc/apache2/conf-available/podcast-studio.conf \
    && a2enconf podcast-studio \
    && printf 'display_errors=Off\nlog_errors=On\n' > /usr/local/etc/php/conf.d/zz-podcast-security.ini
ENTRYPOINT ["podcast-entrypoint"]
CMD ["apache2-foreground"]
