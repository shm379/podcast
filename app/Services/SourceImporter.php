<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use InvalidArgumentException;
use Symfony\Component\Process\Process;

class SourceImporter
{
    public function pdf(UploadedFile $file): string
    {
        $process = new Process([config('podcast.pdftotext', 'pdftotext'), '-f', '1', '-l', '30', '-enc', 'UTF-8', '-layout', $file->getRealPath(), '-']);
        $process->setTimeout(20)->mustRun();

        return $this->normalize($process->getOutput());
    }

    public static function isPublicIp(string $ip): bool
    {
        return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_GLOBAL_RANGE) !== false;
    }

    public function website(string $url): string
    {
        $parts = parse_url($url);
        $host = strtolower($parts['host'] ?? '');
        if (($parts['scheme'] ?? '') !== 'https' || isset($parts['user']) || isset($parts['pass']) ||
            isset($parts['fragment']) || ($parts['port'] ?? 443) !== 443 ||
            ! preg_match('/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/D', $host)) {
            throw new InvalidArgumentException('Use a public HTTPS article URL without credentials, custom ports or fragments.');
        }
        $records = dns_get_record($host, DNS_A);
        $ips = array_values(array_unique(array_column($records ?: [], 'ip')));
        if (! $ips) {
            throw new InvalidArgumentException('No public IPv4 address found.');
        }
        foreach ($ips as $ip) {
            if (! self::isPublicIp($ip)) {
                throw new InvalidArgumentException('Private or reserved network addresses are not allowed.');
            }
        }
        // Pin the DNS result, disable redirects and proxies, and cap the decoded response.
        $body = '';
        $curl = curl_init($url);
        curl_setopt_array($curl, [
            CURLOPT_RESOLVE => [$host.':443:'.$ips[0]],
            CURLOPT_PROXY => '',
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_TIMEOUT => 15,
            CURLOPT_USERAGENT => 'NabuPodcast/0.2 (user-requested article import)',
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_ENCODING => '',
            CURLOPT_WRITEFUNCTION => function ($handle, string $chunk) use (&$body) {
                if (strlen($body) + strlen($chunk) > 2 * 1024 * 1024) {
                    return 0;
                }
                $body .= $chunk;

                return strlen($chunk);
            },
        ]);
        if (defined('CURLOPT_PROTOCOLS_STR')) {
            curl_setopt($curl, CURLOPT_PROTOCOLS_STR, 'HTTPS');
        } else {
            curl_setopt($curl, CURLOPT_PROTOCOLS, CURLPROTO_HTTPS);
        }
        $ok = curl_exec($curl);
        $status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        $type = strtolower((string) curl_getinfo($curl, CURLINFO_CONTENT_TYPE));
        if (! $ok || $status < 200 || $status >= 300 || ! str_contains($type, 'text/html')) {
            throw new InvalidArgumentException('Could not read this HTML page. Paste the text or use the final HTTPS URL.');
        }
        $previous = libxml_use_internal_errors(true);
        try {
            $dom = new \DOMDocument;
            if (! $dom->loadHTML('<?xml encoding="UTF-8">'.$body, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING)) {
                throw new InvalidArgumentException('Could not parse HTML.');
            }
            $xpath = new \DOMXPath($dom);
            foreach ($xpath->query('//script|//style|//noscript|//nav|//footer|//header|//aside|//form|//svg|//iframe') as $node) {
                $node->parentNode?->removeChild($node);
            }
            $main = $xpath->query('//article')->item(0) ?? $xpath->query('//main')->item(0) ?? $xpath->query('//body')->item(0);

            return $this->normalize($main?->textContent ?? '');
        } finally {
            libxml_clear_errors();
            libxml_use_internal_errors($previous);
        }
    }

    public function normalize(string $text): string
    {
        $text = trim(preg_replace('/[^\S\r\n]+/u', ' ', $text) ?? '');
        $text = preg_replace('/\n{3,}/u', "\n\n", $text) ?? '';
        if (mb_strlen($text) < 30) {
            throw new InvalidArgumentException('Too little extractable text. Scanned PDFs may need OCR.');
        }

        return mb_substr($text, 0, 24000);
    }
}
