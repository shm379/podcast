// Only loaded after explicit user selection. No transcript leaves this Worker.
// LFM2.5-350M (LFM Open License 1.0) runs on the device's graphics chip through WebGPU.
import { summaryPrompt } from '../../shared/summary.mjs'

const library =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0/dist/transformers.min.js'
const integrity =
  'sha384-OoVfkLdh4JgRLrY49hMELER1zxSBQT5YIx4zpukXE72eEw+KCLfefUyIZyEv8Gw+'
const id = 'LiquidAI/LFM2.5-350M-ONNX'
const revision = 'REVISION'
// The model was trained on 32,768 tokens. A longer transcript is summarized in parts.
const limit = 14000
// Reading in steps keeps the memory for one step small, which phones need.
const step = 512
let hf, tokenizer, model

async function load() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw Error('gpu')
  const response = await fetch(library, {
    integrity,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  if (!response.ok) throw Error('model')
  const url = URL.createObjectURL(
    new Blob([await response.text()], { type: 'text/javascript' }),
  )
  hf = await import(/* @vite-ignore */ url)
  URL.revokeObjectURL(url)
  tokenizer = await hf.AutoTokenizer.from_pretrained(id, { revision })
  let last = 0
  model = await hf.AutoModelForCausalLM.from_pretrained(id, {
    revision,
    device: 'webgpu',
    dtype: adapter.features.has('shader-f16') ? 'q4f16' : 'q4',
    progress_callback: ({ status, loaded, total }) => {
      if (status !== 'progress_total' || loaded - last < 2e6) return
      last = loaded
      self.postMessage({ loaded, total })
    },
  })
}
const count = (text) =>
  tokenizer.encode(text, { add_special_tokens: false }).length
async function ask(prompt) {
  const { input_ids } = tokenizer.apply_chat_template(
    [{ role: 'user', content: prompt }],
    {
      add_generation_prompt: true,
      return_dict: true,
    },
  )
  const size = input_ids.dims[1]
  let past = new hf.DynamicCache()
  const run = async (end, max_new_tokens) => {
    const result = await model.generate({
      input_ids: input_ids.slice(null, [0, end]),
      attention_mask: hf.ones([1, end]),
      past_key_values: past,
      max_new_tokens,
      do_sample: false,
      repetition_penalty: 1.05,
      return_dict_in_generate: true,
    })
    past = result.past_key_values
    return result.sequences
  }
  try {
    for (let end = step; end < size; end += step) {
      await run(end, 1)
      self.postMessage({ read: end / size })
    }
    const out = await run(size, 320)
    return tokenizer
      .batch_decode(out.slice(null, [size, null]), {
        skip_special_tokens: true,
      })[0]
      .trim()
  } finally {
    await past.dispose?.()
  }
}
function split(rows) {
  const sizes = rows.map((row) => count(row) + 1)
  const parts = Math.ceil(sizes.reduce((a, b) => a + b, 0) / limit)
  const each = sizes.reduce((a, b) => a + b, 0) / parts
  const list = Array.from({ length: parts }, () => [])
  let sum = 0
  rows.forEach((row, i) => {
    list[Math.min(parts - 1, Math.floor(sum / each))].push(row)
    sum += sizes[i]
  })
  return list.filter((part) => part.length).map((part) => part.join(' '))
}
self.onmessage = async ({ data }) => {
  let stage = 'model'
  try {
    if (!model) await load()
    stage = 'summary'
    self.postMessage({ stage })
    const parts = split(data.rows)
    let text = parts[0]
    if (parts.length > 1) {
      const notes = []
      for (const [i, part] of parts.entries()) {
        self.postMessage({ part: i + 1, parts: parts.length })
        notes.push(await ask(summaryPrompt(data.title, part, true)))
      }
      text = notes.join('\n')
    }
    self.postMessage({ summary: await ask(summaryPrompt(data.title, text)) })
  } catch (e) {
    self.postMessage({
      error: e.message === 'gpu' ? 'gpu' : stage,
      detail: String(e?.message || e).slice(0, 300),
    })
  }
}
