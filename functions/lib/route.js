/** Which automation trigger does an incoming messaging event belong to? */
function classifyMessage(m) {
  if (m?.message?.reply_to?.story) return 'story'; // reply to one of our stories
  return 'dm';
}
const TRIGGERS = ['comment', 'story', 'live', 'dm'];
module.exports = { classifyMessage, TRIGGERS };
