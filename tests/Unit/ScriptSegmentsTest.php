<?php

namespace Tests\Unit;

use App\Services\ScriptSegments;
use PHPUnit\Framework\TestCase;

class ScriptSegmentsTest extends TestCase
{
    public function test_multilingual_dialogue(): void
    {
        $p = ScriptSegments::parse("A: Hello\nB: سلام\nA: مرحبا", 'dialogue');
        $this->assertSame(['A', 'B', 'A'], array_column($p, 'speaker'));
        $this->assertSame('سلام', $p[1]['text']);
    }

    public function test_long_unicode_script(): void
    {
        $text = str_repeat('س', 3601);
        $p = ScriptSegments::parse($text, 'solo');
        $this->assertCount(3, $p);
        $this->assertSame($text, implode('', array_column($p, 'text')));
    }

    public function test_invalid_dialogue(): void
    {
        $this->expectException(\InvalidArgumentException::class);
        ScriptSegments::parse('unlabelled', 'dialogue');
    }
}
