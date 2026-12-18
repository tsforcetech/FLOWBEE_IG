import { $, $$, esc, ask, openLayer } from './ui.js?v=dev';
import { ic } from './icons.js?v=dev';

// Preview pricing — placeholders until billing (Stripe) is wired up.
export const PLANS = [
  { id: 'free', name: 'Free', monthly: 0, yearly: 0, tag: '', cta: 'Current plan', features: ['1 Instagram account', '3 active automations', 'Comment, story & DM triggers', 'Button templates', 'Activity log & leads'] },
  { id: 'pro', name: 'Pro', monthly: 19, yearly: 15, tag: 'Recommended for you', cta: 'Get Pro', features: ['Everything in Free', 'Unlimited automations', 'IG Live comment triggers', 'Public comment replies', 'Follow-gate (soon)', 'Priority support'] },
  { id: 'scale', name: 'Scale', monthly: 59, yearly: 49, tag: '', cta: 'Get Scale', features: ['Everything in Pro', '5 Instagram accounts', 'Team seats (soon)', 'Webhook & Zapier integrations (soon)', 'Dedicated onboarding'] },
];
const SITE = 'https://flowbee.io';
let layer, yearly = true;

export async function talkToSales(reason = 'Online checkout is coming soon') {
  const yes = await ask({ title: reason, text: 'Talk to our team and we will switch your workspace to a paid plan manually.', ok: 'Talk to our team', cancel: 'Not now', icon: 'headset' });
  if (yes) window.open(SITE, '_blank', 'noopener');
}

function render() {
  const sheet = $('#plans-sheet');
  sheet.innerHTML = `
    <button class="icon-btn plans-x" id="plans-close" aria-label="Close">${ic('x')}</button>
    <h2 class="plans-h">Do <em>more</em> with flowbee.io</h2>
    <p class="muted center">Automate DMs, capture leads and grow on Instagram. Cancel anytime.</p>
    <div class="toggle" role="tablist">
      <button data-y="1" class="${yearly ? 'on' : ''}">Yearly <small>save up to 20%</small></button>
      <button data-y="0" class="${yearly ? '' : 'on'}">Monthly</button>
    </div>
    <div class="plan-grid">${PLANS.map((p) => `
      <div class="plan ${p.tag ? 'rec' : ''}">
        ${p.tag ? `<div class="ribbon">${p.tag}</div>` : ''}
        <h3>${p.name}</h3>
        <div class="price"><b>$${yearly ? p.yearly : p.monthly}</b><span>/month</span></div>
        <div class="muted small">${p.monthly === 0 ? 'Free forever' : yearly ? `$${p.yearly * 12} billed yearly · save $${(p.monthly - p.yearly) * 12}` : 'Billed monthly'}</div>
        <button class="btn ${p.tag ? 'primary' : ''} wide" data-plan="${p.id}" ${p.id === 'free' ? 'disabled' : ''}>${p.id === 'free' ? 'Current plan' : p.cta}</button>
        <ul>${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
      </div>`).join('')}
    </div>
    <p class="center small muted">Preview pricing — final plans coming soon. <button class="link-btn" id="plans-help">Not sure which plan fits?</button></p>`;
  $('#plans-close').onclick = () => layer.close();
  $$('.toggle button', sheet).forEach((b) => (b.onclick = () => { yearly = b.dataset.y === '1'; render(); }));
  $$('[data-plan]', sheet).forEach((b) => (b.onclick = () => talkToSales()));
  $('#plans-help').onclick = () => talkToSales('Not sure which plan fits?');
}

export function openPlans() { render(); layer = openLayer($('#plans')); }
