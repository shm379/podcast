<?php

namespace App\Services;

use InvalidArgumentException;

class ScriptSegments
{
    public static function parse(string $script, string $format): array
    {
        $parts = [];
        $script = trim($script);
        if ($script === '') {
            throw new InvalidArgumentException('Write a script first.');
        }
        foreach ($format === 'dialogue' ? preg_split('/\R/u', $script) : [$script] as $line) {
            $line = trim($line);
            if ($line === '') {
                continue;
            }
            $speaker = 'A';
            if ($format === 'dialogue') {
                if (! preg_match('/^([AB]):\s*(.+)$/u', $line, $m)) {
                    throw new InvalidArgumentException('Start each dialogue line with A: or B:.');
                }
                $speaker = $m[1];
                $line = $m[2];
            }
            while (mb_strlen($line) > 1800) {
                $prefix = mb_substr($line, 0, 1800);
                $pos = mb_strrpos($prefix, ' ');
                $length = $pos !== false && $pos > 900 ? $pos : 1800;
                $parts[] = ['speaker' => $speaker, 'text' => trim(mb_substr($line, 0, $length))];
                $line = ltrim(mb_substr($line, $length));
            }
            if ($line !== '') {
                $parts[] = ['speaker' => $speaker, 'text' => $line];
            }
        }
        if (! $parts || count($parts) > 40) {
            throw new InvalidArgumentException('Use 1 to 40 segments.');
        }

        return $parts;
    }
}
