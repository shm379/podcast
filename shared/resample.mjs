// Windowed-sinc low-pass filter with a continuous input clock across MP3 frames.
// A fixed phase table keeps the cost independent of the source sampling ratio.
export function mono16k(rate) {
  if (!Number.isInteger(rate) || rate < 8000 || rate > 192000) throw Error('format')
  const half = 20,
    phases = 256,
    cutoff = 0.92 * Math.min(1, 16000 / rate)
  const taps = Array.from({ length: phases }, (_, phase) => {
    const weights = Float64Array.from({ length: 2 * half }, (_, k) => {
      const t = k - half + 1 - phase / phases
      const sinc = t ? Math.sin(Math.PI * cutoff * t) / (Math.PI * t) : cutoff
      return sinc * (0.5 + 0.5 * Math.cos((Math.PI * t) / half))
    })
    const gain = weights.reduce((a, b) => a + b)
    return weights.map((x) => x / gain)
  })
  let tail = new Float32Array(half),
    offset = -half,
    samples = 0,
    emitted = 0
  function push(channels, final = false) {
    const n = channels[0]?.length || 0
    const input = new Float32Array(tail.length + n + (final ? half : 0))
    input.set(tail)
    for (const ch of channels) for (let j = 0; j < n; j++) input[tail.length + j] += ch[j] / channels.length
    samples += n
    const bound = Math.max(0, Math.ceil(((samples - (final ? 0 : half)) * 16000) / rate))
    const output = new Float32Array(bound - emitted)
    for (let i = 0; i < output.length; i++) {
      const position = (emitted++ * rate) / 16000
      const base = Math.floor(position)
      const kernel = taps[Math.floor((position - base) * phases)]
      let sum = 0
      for (let k = 0, j = base - half + 1 - offset; k < kernel.length; k++, j++) sum += input[j] * kernel[k]
      output[i] = sum
    }
    const retain = Math.max(0, input.length - 2 * half)
    offset += retain
    tail = input.slice(retain)
    return output
  }
  return { push, finish: () => push([], true) }
}
