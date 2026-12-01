// Player social links: display pills (public profiles, leaderboard rows) and the editor (profile settings).
// Safety: every href is built ONLY with SOCIAL_URL[platform](handle) after SOCIAL_HANDLE validation —
// user-provided URLs are never rendered. Leaving the site asks for a quick inline confirmation.

import { MAX_SOCIALS, SOCIAL_HANDLE, SOCIAL_URL, type SocialLink, type SocialPlatform } from '../net/types';
import { updateProfile } from '../net/client';
import { h, trapTab } from './menu-common';

/** Plain text marks / generic symbols — no brand logo artwork. */
export const PLATFORMS: { id: SocialPlatform; label: string; mark: string }[] = [
  { id: 'x', label: 'X', mark: '𝕏' },
  { id: 'bluesky', label: 'Bluesky', mark: 'bsky' },
  { id: 'twitch', label: 'Twitch', mark: 'TTV' },
  { id: 'youtube', label: 'YouTube', mark: '▶' },
  { id: 'tiktok', label: 'TikTok', mark: '♪' },
  { id: 'instagram', label: 'Instagram', mark: 'IG' },
  { id: 'kofi', label: 'Ko-fi', mark: '☕' },
];

const REL = 'nofollow noopener noreferrer ugc';

export function cleanHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

/** The only way a social href is produced; null if the platform/handle is not valid. */
export function socialUrl(link: SocialLink): string | null {
  if (!Object.hasOwn(SOCIAL_HANDLE, link.platform) || !Object.hasOwn(SOCIAL_URL, link.platform)) return null;
  const re = SOCIAL_HANDLE[link.platform];
  const build = SOCIAL_URL[link.platform];
  if (!re || !build) return null;
  const h = cleanHandle(link.handle);
  return re.test(h) ? build(h) : null;
}

function platform(id: SocialPlatform) {
  return PLATFORMS.find((p) => p.id === id) ?? { id, label: id, mark: '↗' };
}

// ───────────────────────── leaving-site confirm ─────────────────────────

let pop: HTMLElement | null = null;

function closePop(): void {
  pop?.remove();
  pop = null;
  document.removeEventListener('mousedown', outside, true);
  document.removeEventListener('keydown', onKey, true);
  window.removeEventListener('scroll', closePop, true);
}
function outside(e: Event): void {
  if (pop && !pop.contains(e.target as Node)) closePop();
}
function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.stopPropagation();
    closePop();
  } else if (pop && e.key === 'Tab') {
    // aria-modal: Tab cycles between Cancel and Continue until the popup closes
    trapTab(pop, e);
  }
}

/** Small inline popover next to the link: "You're leaving … to visit x.com/handle". */
function confirmLeave(anchor: HTMLElement, url: string): void {
  closePop();
  const shown = url.replace(/^https:\/\/(www\.)?/, '');
  const go = h('button', { type: 'button', class: 'btn btn-sm btn-primary' }, 'Continue');
  const cancel = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, 'Cancel');
  pop = h(
    'div',
    { class: 'social-pop card', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Leaving the site' },
    h('p', null, 'You’re leaving Pokémon Apex Arena to visit ', h('b', null, shown)),
    h('div', { class: 'social-pop-btns' }, cancel, go),
  );
  go.addEventListener('click', () => {
    window.open(url, '_blank', 'noopener,noreferrer');
    closePop();
  });
  cancel.addEventListener('click', () => {
    closePop();
    anchor.focus({ preventScroll: true });
  });
  (anchor.closest('.pbm') ?? document.body).appendChild(pop);
  const r = anchor.getBoundingClientRect();
  const w = Math.min(300, window.innerWidth - 24);
  pop.style.width = `${w}px`;
  pop.style.left = `${Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2))}px`;
  const below = r.bottom + 8;
  pop.style.top = `${below + 120 > window.innerHeight ? Math.max(12, r.top - 128) : below}px`;
  requestAnimationFrame(() => go.focus({ preventScroll: true }));
  setTimeout(() => {
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', closePop, true);
  });
}

// ───────────────────────── display ─────────────────────────

/** One link as a pill (mark + handle), or a tiny icon link when `compact`. Invalid links render nothing. */
export function socialPill(link: SocialLink, compact = false): HTMLElement | null {
  const url = socialUrl(link);
  if (!url) return null;
  const p = platform(link.platform);
  const handle = cleanHandle(link.handle);
  const a = h(
    'a',
    {
      class: `social-pill${compact ? ' is-compact' : ''}`,
      href: url,
      target: '_blank',
      rel: REL,
      title: `${p.label}: ${handle}`,
      'aria-label': `${p.label}: ${handle} (opens a confirmation)`,
      'data-platform': link.platform,
    },
    h('span', { class: 'social-mark', 'aria-hidden': 'true' }, p.mark),
    compact ? null : h('span', { class: 'social-handle' }, link.platform === 'bluesky' ? handle : `@${handle}`),
  );
  a.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    confirmLeave(a, url);
  });
  a.addEventListener('keydown', (e) => e.stopPropagation());
  return a;
}

export function socialRow(links: SocialLink[] | undefined, compact = false): HTMLElement | null {
  const pills = (links ?? []).slice(0, MAX_SOCIALS).map((l) => socialPill(l, compact)).filter((x): x is HTMLElement => !!x);
  if (!pills.length) return null;
  return h('span', { class: `social-row${compact ? ' is-compact' : ''}` }, pills);
}

// ───────────────────────── editor ─────────────────────────

/** Settings editor: up to 3 rows (platform + handle), live validation + URL preview, Save via PATCH. */
export function socialEditor(current: SocialLink[] | undefined, onSaved: (links: SocialLink[]) => void): HTMLElement {
  let rows: SocialLink[] = (current ?? []).slice(0, MAX_SOCIALS).map((l) => ({ ...l }));
  const list = h('div', { class: 'social-edit-list' });
  const msg = h('p', { class: 'pf-msg', role: 'status' });
  const save = h('button', { type: 'button', class: 'btn btn-sm' }, 'Save links');
  const add = h('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, '+ Add link');

  const valid = (l: SocialLink) => !cleanHandle(l.handle) || !!socialUrl(l);

  const render = () => {
    list.replaceChildren(
      ...rows.map((l, i) => {
        const sel = h(
          'select',
          { class: 'input social-sel', 'aria-label': `Link ${i + 1} platform` },
          PLATFORMS.map((p) => h('option', { value: p.id, selected: p.id === l.platform }, p.label)),
        );
        const inp = h('input', {
          class: 'input social-handle-in',
          type: 'text',
          value: l.handle,
          placeholder: 'username',
          'aria-label': `Link ${i + 1} username`,
          autocomplete: 'off',
          spellcheck: 'false',
          maxlength: '64',
        });
        const preview = h('span', { class: 'social-preview' });
        const upd = () => {
          l.platform = sel.value as SocialPlatform;
          l.handle = cleanHandle(inp.value);
          const url = l.handle ? socialUrl(l) : null;
          preview.textContent = !l.handle ? 'Enter a username' : url ? url.replace(/^https:\/\//, '') : `Not a valid ${platform(l.platform).label} username`;
          preview.classList.toggle('is-bad', !!l.handle && !url);
          inp.setAttribute('aria-invalid', String(!!l.handle && !url));
          save.disabled = !rows.every(valid);
        };
        sel.addEventListener('change', upd);
        inp.addEventListener('input', upd);
        const rm = h(
          'button',
          {
            type: 'button',
            class: 'btn btn-sm btn-ghost btn-icon social-rm',
            'aria-label': `Remove link ${i + 1}`,
            title: 'Remove',
            onclick: () => {
              rows.splice(i, 1);
              render();
            },
          },
          '×',
        );
        upd();
        return h('div', { class: 'social-edit-row' }, sel, inp, rm, preview);
      }),
    );
    add.disabled = rows.length >= MAX_SOCIALS;
    add.hidden = rows.length >= MAX_SOCIALS;
    save.disabled = !rows.every(valid);
    if (!rows.length) list.appendChild(h('p', { class: 'muted small' }, 'No links yet. Add up to 3 — they show on your public profile and the leaderboards.'));
  };

  add.addEventListener('click', () => {
    if (rows.length >= MAX_SOCIALS) return;
    rows.push({ platform: 'x', handle: '' });
    render();
    list.querySelectorAll<HTMLInputElement>('.social-handle-in')[rows.length - 1]?.focus();
  });
  save.addEventListener('click', async () => {
    const out = rows.map((l) => ({ platform: l.platform, handle: cleanHandle(l.handle) })).filter((l) => l.handle);
    if (!out.every((l) => socialUrl(l))) return;
    save.disabled = true;
    const r = await updateProfile({ socials: out });
    save.disabled = false;
    if (!r.ok) {
      msg.className = 'pf-msg is-bad';
      msg.textContent = r.status === 0 ? 'Offline — try again later.' : r.error;
      return;
    }
    rows = (r.data.socials ?? out).map((l) => ({ ...l }));
    render();
    msg.className = 'pf-msg is-good';
    msg.textContent = 'Links saved.';
    onSaved(r.data.socials ?? out);
  });

  render();
  return h('div', { class: 'social-editor' }, list, h('div', { class: 'social-edit-foot' }, add, save), msg);
}
