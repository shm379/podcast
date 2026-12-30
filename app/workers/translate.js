// Only loaded after explicit user selection. No transcript leaves this Worker.
const revision = '9c374f0b7aca709787cea97b047bfbbd1559d177'
const library = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js'
let translator
self.onmessage = async ({ data }) => {
  try {
    if (data.init) {
      const { pipeline, env } = await import(/* @vite-ignore */ library)
      env.allowLocalModels = false
      env.backends.onnx.wasm.numThreads = 1
      const bytes = {}
      translator = await pipeline('translation', 'Xenova/m2m100_418M', {
        dtype: 'q8',
        device: 'wasm',
        revision,
        progress_callback: (p) => {
          if (p.status !== 'progress') return
          bytes[p.file] = p.loaded || 0
          self.postMessage({ loaded: Object.values(bytes).reduce((a, b) => a + b, 0) })
        },
      })
      self.postMessage({ ready: true })
      return
    }
    const [out] = await translator(data.text, {
      src_lang: data.source,
      tgt_lang: data.target,
      max_new_tokens: 160,
    })
    if (!out?.translation_text) throw Error('empty translation')
    self.postMessage({ index: data.index, result: out.translation_text.trim() })
  } catch {
    self.postMessage({ error: true })
  }
}
