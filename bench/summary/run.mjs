import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import {
  AutoTokenizer,
  AutoModelForCausalLM,
  pipeline,
} from '@huggingface/transformers'
import { translator } from './lib.mjs'
const models = {
  'qwen-0.8b': { id: 'onnx-community/Qwen3.5-0.8B-Text-ONNX', dtype: 'q4' },
  'qwen-2b': { id: 'onnx-community/Qwen3.5-2B-ONNX-OPT', dtype: 'q4' },
  'gemma4-e2b': { id: 'onnx-community/gemma-4-E2B-it-ONNX', dtype: 'q4' },
  'gemma3-1b': { id: 'onnx-community/gemma-3-1b-it-ONNX-GQA', dtype: 'q4' },
  'gemma3-270m': { id: 'onnx-community/gemma-3-270m-it-ONNX', dtype: 'q4' },
  'lfm2.5-350m': {
    id: 'LiquidAI/LFM2.5-350M-ONNX',
    dtype: 'q4',
    english: true,
  },
  'lfm2.5-1.2b': {
    id: 'LiquidAI/LFM2.5-1.2B-Instruct-ONNX',
    dtype: 'q4',
    english: true,
  },
  distilbart: {
    id: 'Xenova/distilbart-cnn-6-6',
    dtype: 'q8',
    english: true,
    seq2seq: true,
  },
}
const key = process.argv[2],
  m = models[key]
const sec = (t) => ((Date.now() - t) / 1000).toFixed(1) + 's'
let t = Date.now(),
  tok,
  model,
  pipe
if (m.seq2seq) {
  pipe = await pipeline('summarization', m.id, { dtype: m.dtype })
  tok = pipe.tokenizer
} else {
  tok = await AutoTokenizer.from_pretrained(m.id)
  model = await AutoModelForCausalLM.from_pretrained(m.id, { dtype: m.dtype })
}
console.log(
  'loaded',
  key,
  sec(t),
  'rss',
  Math.round(process.memoryUsage().rss / 1e6) + 'MB',
)
const count = (s) => tok.encode(s).length
async function ask(prompt, max) {
  const t = Date.now()
  const inputs = tok.apply_chat_template([{ role: 'user', content: prompt }], {
    add_generation_prompt: true,
    return_dict: true,
    enable_thinking: false,
  })
  const n = inputs.input_ids.dims[1]
  const out = await model.generate({
    ...inputs,
    max_new_tokens: max,
    do_sample: false,
    repetition_penalty: 1.05,
  })
  const made = out.dims[1] - n
  const text = tok
    .batch_decode(out.slice(null, [n, null]), { skip_special_tokens: true })[0]
    .trim()
  console.log(`   [${n} in, ${made} out, ${sec(t)}]`)
  return text
}
function chunks(cues, size) {
  const list = []
  let cur = [],
    n = 0
  for (const c of cues) {
    const k = count(c.text)
    if (n + k > size && cur.length) {
      list.push(cur.join(' '))
      cur = []
      n = 0
    }
    cur.push(c.text)
    n += k
  }
  if (cur.length) list.push(cur.join(' '))
  return list
}
const language = m.english ? 'English' : 'Persian (فارسی)'
const ask1 = (title, text) =>
  `Below is the transcript of a podcast episode titled "${title}". It was made by speech recognition and has mistakes.\n\n<transcript>\n${text}\n</transcript>\n\nSummarize the whole episode in ${language}: first one sentence that says what it is about, then 5 short bullet points with its main facts and ideas. Use only what the transcript says. Skip advertisements. Write only in ${language}.`
const ask2 = (title, text) =>
  `Below is one part of the transcript of a podcast episode titled "${title}". It was made by speech recognition and has mistakes.\n\n<transcript>\n${text}\n</transcript>\n\nWrite the 2 or 3 most important points of this part in ${language}, one short sentence each. Use only what the text says. Skip advertisements.`
const ask3 = (title, text) =>
  `These are notes from the parts of a podcast episode titled "${title}", in order.\n\n<notes>\n${text}\n</notes>\n\nFrom these notes, write a summary of the whole episode in ${language}: first one sentence that says what it is about, then 5 short bullet points without repetition. Write only in ${language}.`
const result = {}
for (const f of readdirSync('out')
  .filter((f) => /^(fa|en)-/.test(f))
  .sort((a, b) => /long/.test(a) - /long/.test(b))) {
  const ep = JSON.parse(readFileSync('out/' + f))
  let cues = ep.cues
  if (m.english && ep.lang === 'fa') {
    const tr = await translator('fa', 'en')
    const t = Date.now()
    // Join short cues so the translator sees whole sentences.
    const rows = []
    for (const c of cues) {
      const last = rows.at(-1)
      if (last && last.text.length < 220 && !/[.؟!]$/.test(last.text))
        last.text += ' ' + c.text
      else rows.push({ text: c.text })
    }
    cues = []
    for (const r of rows) cues.push({ text: await tr(r.text) })
    console.log('translated transcript', sec(t))
  }
  const title =
    m.english && ep.lang === 'fa'
      ? cues[0].text.slice(0, 0) + 'a Persian podcast'
      : ep.title
  const text = cues.map((c) => c.text).join(' ')
  console.log(`\n##### ${key} / ${ep.name} (${ep.title}) tokens=${count(text)}`)
  const show = async (label, s, t) => {
    console.log(
      `--- ${label} total ${sec(t)} rss ${Math.round(process.memoryUsage().rss / 1e6)}MB\n${s}`,
    )
    if (m.english) {
      s = await (await translator('en', 'fa'))(s)
      console.log('--- in Persian by TinyTranslate\n' + s)
    }
    result[ep.name + '/' + label] = s
  }
  try {
    if (m.seq2seq) {
      const t = Date.now()
      const parts = chunks(cues, 850)
      const notes = []
      for (const p of parts)
        notes.push(
          (
            await pipe(p, { max_new_tokens: 90, min_length: 25 })
          )[0].summary_text.trim(),
        )
      await show('map', notes.join('\n'), t)
      continue
    }
    if (count(text) < 16000) {
      const t = Date.now()
      await show('direct', await ask(ask1(title, text), 450), t)
    }
    const t = Date.now()
    const notes = []
    for (const p of chunks(cues, 2000))
      notes.push(await ask(ask2(title, p), 180))
    console.log('notes:\n' + notes.join('\n').slice(0, 1800))
    await show('mapreduce', await ask(ask3(title, notes.join('\n')), 450), t)
  } catch (e) {
    console.log('FAILED', e.message.slice(0, 400))
  }
}
mkdirSync('result', { recursive: true })
writeFileSync('result/' + key + '.json', JSON.stringify(result, null, 1))
