const { render } = require('./match');

const isUrl = (u) => /^https?:\/\/\S+$/i.test(String(u || ''));

/** Clean user-supplied buttons: max 3, https/http links, titles <= 20 chars (Meta limit). */
function cleanButtons(buttons) {
  return (buttons || [])
    .filter((b) => b && String(b.title || '').trim() && isUrl(b.url))
    .slice(0, 3)
    .map((b) => ({ type: 'web_url', url: String(b.url), title: String(b.title).trim().slice(0, 20) }));
}

/** Build the Instagram `message` object: plain text, or button template (text <= 640 chars). */
function buildMessage(automation, vars = {}) {
  const buttons = cleanButtons(automation.buttons);
  const body = render(automation.dmMessage, vars);
  if (!buttons.length) return { text: body.slice(0, 1000) };
  return {
    attachment: {
      type: 'template',
      payload: { template_type: 'button', text: body.slice(0, 640), buttons },
    },
  };
}
module.exports = { buildMessage, cleanButtons };
