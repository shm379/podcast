// Cilla Mini, a Persian voice by Cilla AI (CC BY-NC 4.0, non-commercial use only), in the smaller
// packaging published as alitaherimotlagh/cilla-mini-fa-en. Pinned to one commit, checked by SHA-256.
export const revision = '4012a4f3a959ce8cf00c5b17debe9330f500169f'
export const base = 'https://huggingface.co/alitaherimotlagh/cilla-mini-fa-en/resolve/' + revision + '/'
export const files = {
  'model.safetensors': 'd9876552c8a641e1f587822963cf03368fc88e0d4153f65b946aae673c91f124',
  'tokenizer.model': '0ed02fe7351051e3eeec6b2282914260060890a211b76c06c18f4fb6010b7d0c',
  'voices/parisa.safetensors': '41d29e697b01a78cb8f8d77881aec1f9b1ab8e2563f04f1bf10957bc71652628',
  'voices/voice1.safetensors': '80b4b7f7dea49205386606e98eb70348adcc13a44883871cc7ed477a02111440',
  'voices/voice2.safetensors': '6848ebcbac3bb0de25e559cab22e537e6aeaef752fd367228bb4ba1bcea10428',
}
// The second value is the key of the name that is shown.
export const voices = [
  ['parisa', 'parisa'],
  ['voice1', 'voice1'],
  ['voice2', 'voice2'],
]
// config.yaml of the same revision, in the names the Phonon engine reads.
export const config = {
  flow_lm: {
    d_model: 512,
    num_heads: 8,
    num_layers: 8,
    dim_feedforward: 512,
    max_period: 10000,
    n_bins: 4005,
    lut_dim: 512,
    flow_dim: 192,
    flow_depth: 4,
    flow_type: 'drifting',
    ldim: 32,
    z_dim: 64,
  },
  mimi: {
    channels: 1,
    sample_rate: 24000,
    frame_rate: 12.5,
    dimension: 128,
    quantizer_dimension: 32,
    quantizer_output_dimension: 128,
    n_filters: 32,
    n_residual_layers: 1,
    ratios: [6, 5, 4],
    kernel_size: 3,
    last_kernel_size: 3,
    residual_kernel_size: 3,
    dilation_base: 2,
    compress: 2,
    transformer_d_model: 128,
    transformer_num_heads: 4,
    transformer_num_layers: 12,
    transformer_layer_scale: 0.01,
    transformer_context: 50,
    transformer_max_period: 10000,
    transformer_dim_feedforward: 384,
  },
  lsd_decode_steps: 1,
  eos_threshold: -2,
  model_id: null,
  languages: ['fa'],
}

// The engine reads a tokenizer.json, the voice ships a SentencePiece model. This reads the pieces out
// of that file (protocol buffers: field 1 is a piece with its text, score and type) and writes them in
// the other format. Control pieces get a prefix that no text can match, so ids stay in place.
export function tokenizerJson(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 0
  const varint = () => {
    let value = 0,
      shift = 1
    for (;;) {
      const b = bytes[at++]
      value += (b & 127) * shift
      if (b < 128) return value
      shift *= 128
    }
  }
  const skip = (wire) => {
    if (wire === 0) varint()
    else if (wire === 1) at += 8
    else if (wire === 2) {
      const size = varint()
      at += size
    } else if (wire === 5) at += 4
    else throw Error('tokenizer')
  }
  const vocab = [],
    special = []
  let unknown = 0
  while (at < bytes.length) {
    const tag = varint()
    if (tag !== 10) {
      skip(tag & 7)
      continue
    }
    const end = varint() + at
    let text = '',
      score = 0,
      type = 1
    while (at < end) {
      const field = varint()
      if (field === 10) {
        const size = varint()
        text = new TextDecoder().decode(bytes.subarray(at, at + size))
        at += size
      } else if (field === 21) {
        score = view.getFloat32(at, true)
        at += 4
      } else if (field === 24) type = varint()
      else skip(field & 7)
    }
    // 2 is the unknown piece, 3 a control piece.
    if (type === 2 || type === 3) {
      if (type === 2) unknown = vocab.length
      text = '\0' + text
      special.push(vocab.length)
    }
    vocab.push([text, score])
  }
  const meta = { type: 'Metaspace', replacement: '▁', prepend_scheme: 'always', split: true }
  return {
    version: '1.0',
    truncation: null,
    padding: null,
    added_tokens: special.map((id) => ({
      id,
      content: vocab[id][0],
      single_word: false,
      lstrip: false,
      rstrip: false,
      normalized: false,
      special: true,
    })),
    normalizer: { type: 'Prepend', prepend: '▁' },
    pre_tokenizer: meta,
    post_processor: null,
    decoder: { type: 'Sequence', decoders: [meta, { type: 'ByteFallback' }, { type: 'Fuse' }] },
    model: { type: 'Unigram', unk_id: unknown, vocab, byte_fallback: true },
  }
}
