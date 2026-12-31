// Bot API calls made beside the webhook answer.
export function telegram(token, request = fetch) {
  return async (method, body) => {
    const res = await request('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })
    return res.json()
  }
}
const members = new Map()
// Whether a user is in the channel. The bot must be an administrator there to be told.
// A yes is kept for ten minutes. If Telegram cannot say, the user is let in: a bot that lost
// its admin right must not lock everybody out.
export async function isMember(call, channel, user, fresh = false) {
  const key = channel + '/' + user
  if (!fresh && members.get(key) > Date.now()) return true
  members.delete(key)
  let answer
  try {
    answer = await call('getChatMember', { chat_id: channel, user_id: user })
  } catch {}
  if (!answer?.ok) {
    const why = answer?.description || 'no answer'
    if (/(user|participant|member) not found|(user|participant)_id_invalid/i.test(why)) return false
    console.warn('Membership of', channel, 'cannot be checked:', why)
    return true
  }
  const { status, is_member } = answer.result
  const joined = ['creator', 'administrator', 'member'].includes(status) || (status === 'restricted' && is_member)
  if (joined) {
    if (members.size > 5000) members.clear()
    members.set(key, Date.now() + 600000)
  }
  return joined
}
