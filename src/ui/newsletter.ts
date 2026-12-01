// Home-page footer signup for update / site-move emails (POST /api/newsletter). Explicit opt-in checkbox; no email is
// ever stored in the browser.
import { h } from './menu-common';
import './newsletter.css';

export function newsletterBox(): HTMLElement {
  const email = h('input', {
    type: 'email', name: 'email', required: true, maxlength: '254', autocomplete: 'email',
    placeholder: 'you@example.com', 'aria-label': 'Email address', class: 'nl-input',
  }) as HTMLInputElement;
  const consent = h('input', { type: 'checkbox', name: 'consent', required: true }) as HTMLInputElement;
  const btn = h('button', { type: 'submit', class: 'btn btn-sm nl-btn' }, 'Get updates') as HTMLButtonElement;
  const status = h('p', { class: 'nl-status', role: 'status', 'aria-live': 'polite' });

  const form = h(
    'form',
    { class: 'nl-form', novalidate: true },
    h('div', { class: 'nl-row' }, email, btn),
    h(
      'label',
      { class: 'nl-consent' },
      consent,
      ' Email me about big updates and if the site ever moves. No spam, unsubscribe any time. ',
      h('a', { href: '/privacy' }, 'Privacy'),
    ),
    status,
  ) as HTMLFormElement;

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    status.className = 'nl-status';
    if (!email.checkValidity() || !email.value.trim()) { status.textContent = 'Enter a valid email address.'; status.classList.add('bad'); return; }
    if (!consent.checked) { status.textContent = 'Tick the box to agree to update emails.'; status.classList.add('bad'); return; }
    btn.disabled = true;
    status.textContent = 'Signing you up…';
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: email.value.trim(), consent: true }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (res.ok) {
        status.textContent = "You're on the list. We'll only email when something big happens.";
        status.classList.add('good');
        form.reset();
      } else {
        status.textContent = data?.error ?? 'Could not sign you up right now. Try again later.';
        status.classList.add('bad');
      }
    } catch {
      status.textContent = 'Could not reach the server. Try again later.';
      status.classList.add('bad');
    } finally {
      btn.disabled = false;
    }
  });

  return h(
    'section',
    { class: 'ld-newsletter card', 'aria-labelledby': 'nl-title' },
    h('h3', { id: 'nl-title', class: 'display' }, 'Stay in the loop'),
    h('p', { class: 'nl-sub' }, 'New features, events and tournaments, plus a heads-up if the game ever moves to a new address.'),
    form,
  );
}
