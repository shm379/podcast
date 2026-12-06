<?php

namespace App\Http\Controllers;

use App\Services\ScriptWriter;
use App\Services\SourceImporter;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;
use Throwable;

class SourceController extends Controller
{
    public function pdf(Request $request, SourceImporter $importer)
    {
        $request->validate(['file' => ['required', 'file', 'mimetypes:application/pdf', 'max:10240']]);
        try {
            return response()->json(['text' => $importer->pdf($request->file('file')), 'limit' => 24000, 'pages_limit' => 30]);
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['file' => [$e->getMessage()]]);
        } catch (Throwable $e) {
            abort(422, 'Could not extract PDF text. Check the file and PDF extraction support.');
        }
    }

    public function website(Request $request, SourceImporter $importer)
    {
        $data = $request->validate(['url' => ['required', 'string', 'max:2000', 'url:https']]);
        try {
            return response()->json(['text' => $importer->website($data['url']), 'limit' => 24000]);
        } catch (InvalidArgumentException $e) {
            throw ValidationException::withMessages(['url' => [$e->getMessage()]]);
        } catch (Throwable $e) {
            abort(422, 'Could not retrieve the article.');
        }
    }

    public function generate(Request $request, ScriptWriter $writer)
    {
        abort_unless(config('podcast.llm_url'), 503, 'Configure a script model first.');
        $data = $request->validate([
            'source' => 'required|string|min:30|max:24000',
            'language' => 'required|in:en,fa,ar,fr,de,es,tr,hi,ur',
            'format' => 'required|in:solo,dialogue',
            'minutes' => 'required|integer|between:1,12',
            'consent' => 'required|accepted',
        ]);
        try {
            return response()->json(['script' => $writer->generate($data)]);
        } catch (Throwable $e) {
            logger()->warning('Podcast script generation failed', ['error_type' => get_class($e)]);
            abort(502, 'The model could not generate a valid script. Try again or edit manually.');
        }
    }
}
