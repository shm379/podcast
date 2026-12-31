// Public API declared in dkaraush/tinyasr include/tinyasr.h. All PCM here is 16 kHz mono.
export function recognize({ wasm, model, vad, paragraph, language, enhanced }) {
  const x = new WebAssembly.Instance(new WebAssembly.Module(wasm), {
    env: { now: () => performance.now() / 1000 },
  }).exports
  const put = (bytes) => {
    const p = x.tinyasr_alloc(bytes.byteLength)
    if (!p) throw Error('memory')
    new Uint8Array(x.memory.buffer, p, bytes.byteLength).set(
      new Uint8Array(bytes.buffer || bytes, bytes.byteOffset || 0, bytes.byteLength),
    )
    return p
  }
  const str = (p) => {
    if (!p) return ''
    const bytes = new Uint8Array(x.memory.buffer)
    const end = bytes.indexOf(0, p)
    return new TextDecoder().decode(bytes.subarray(p, end < 0 ? bytes.length : end))
  }
  const error = x.tinyasr_alloc(512)
  const a = put(model),
    b = put(vad)
  const handle = x.tinyasr_load(a, model.byteLength, b, vad.byteLength, error, 512)
  x.tinyasr_dealloc(a, model.byteLength)
  x.tinyasr_dealloc(b, vad.byteLength)
  if (!handle) throw Error(str(error) || 'model')
  if (paragraph) {
    const p = put(paragraph)
    x.tinyasr_set_para(handle, p, paragraph.byteLength, error, 512)
    x.tinyasr_dealloc(p, paragraph.byteLength)
  }
  const tag = new TextEncoder().encode(language + '\0')
  // One loaded model serves any number of separate stretches of the episode.
  function open(emit) {
    const ptr = put(tag)
    const stream = x.tinyasr_file_new(handle, ptr, enhanced ? 4 : 1, error, 512)
    x.tinyasr_dealloc(ptr, tag.length)
    if (!stream) throw Error(str(error) || 'language')
    function drain() {
      let p
      while ((p = x.tinyasr_file_next(stream))) emit(JSON.parse(str(p)))
    }
    return {
      push(pcm) {
        if (!pcm.length) return
        const samples = put(pcm)
        try {
          x.tinyasr_file_push(stream, samples, pcm.length)
        } finally {
          x.tinyasr_dealloc(samples, pcm.byteLength)
        }
        drain()
      },
      finish() {
        x.tinyasr_file_finish(stream)
        drain()
        x.tinyasr_file_free(stream)
      },
    }
  }
  return {
    open,
    free() {
      x.tinyasr_dealloc(error, 512)
      x.tinyasr_free(handle)
    },
  }
}
