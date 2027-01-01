// The second value is the key of the button's text.
// What the floating line and the floating window show: the original line, its translation, or both.
export const viewModes = [
  ['source', 'viewSource'],
  ['translation', 'viewTranslation'],
  ['both', 'viewBoth'],
]
export const viewMode = (value) => (viewModes.some(([key]) => key === value) ? value : 'translation')

// Rows to show, most important first. Until a line is translated its original stands in, marked as
// pending, so a window that shows only the translation never goes blank.
export function viewRows(mode, text = '', translation = '') {
  text = text?.trim() || ''
  translation = translation?.trim() || ''
  if (!text && !translation) return []
  if (mode === 'source') return [{ text: text || translation }]
  if (!translation) return [{ text, pending: true }]
  if (mode === 'both' && text) return [{ text: translation }, { text, minor: true }]
  return [{ text: translation }]
}

// 'document' is a window of our own HTML (desktop Chrome, Edge and Firefox). 'video' is the ordinary
// picture-in-picture of a video, which the line is painted on (Safari, Chrome on Android).
// Neither exists in most in-app browsers.
export function windowKind(view) {
  if (typeof view?.documentPictureInPicture?.requestWindow === 'function') return 'document'
  const video = view?.HTMLVideoElement?.prototype,
    canvas = view?.HTMLCanvasElement?.prototype
  if (
    view?.document?.pictureInPictureEnabled &&
    typeof video?.requestPictureInPicture === 'function' &&
    typeof canvas?.captureStream === 'function'
  )
    return 'video'
  return ''
}

// Greedy wrap for the canvas. measure returns the width of a string at the current font.
export function wrapLine(text, width, measure, limit = 3) {
  const rows = []
  let row = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = row ? row + ' ' + word : word
    if (row && measure(next) > width) {
      rows.push(row)
      row = word
    } else row = next
  }
  if (row) rows.push(row)
  if (rows.length > limit) {
    rows.length = limit
    rows[limit - 1] += '…'
  }
  return rows
}
