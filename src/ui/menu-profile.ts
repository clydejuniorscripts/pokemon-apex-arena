// Online profile: automatic guest profiles, "Continue with Discord" (link / sign-in), recovery codes,
// profile settings. The leaderboard name only ever appears on the RANKS screens and profile pages —
// in battles and everywhere else the player is "Trainer".

import { openBlockedSheet } from './menu-social';
import type { AuthProvider } from '../net/types';
import {
  deleteProfile, exchangeAuthCode, flushQueue, getAuthProviders, getMe, logout, logoutEverywhere, recoverProfile, startProviderSignIn, unlinkProvider,
  updateProfile,
} from '../net/client';
import { AVATARS, avatarUrl, currentEra, h, openModal, toast, trainerArt, type ModalHandle } from './menu-common';
import { socialEditor } from './menu-socials';
import { levelBadge, levelBar, levelCard } from './menu-progress';
import { clearProfile, getAvatar, getProfile, onProfileChange, setAvatar, setProfile, type StoredProfile } from './store';

const NAME_RE = /^[A-Za-z0-9 _\-.]{3,16}$/;
/** The only social sign-in shown in the UI ('dev' = the backend's local test provider). */
const SHOWN: AuthProvider[] = ['discord', 'dev'];
const PROVIDER_LABEL: Partial<Record<AuthProvider, string>> = { discord: 'Discord', dev: 'Dev login (local)' };

function nameProblem(name: string): string | null {
  const n = name.trim();
  if (n.length < 3) return 'At least 3 characters.';
  if (n.length > 16) return 'At most 16 characters.';
  if (!NAME_RE.test(n)) return 'Letters, numbers, spaces and _ - . only.';
  return null;
}

// ───────────────────────── providers (cached) ─────────────────────────

let providersCache: Promise<AuthProvider[] | null> | null = null;

/** Enabled sign-in providers we show (Discord, plus `dev` locally); null when sign-in is offline. */
export function shownProviders(force = false): Promise<AuthProvider[] | null> {
  if (!providersCache || force) {
    providersCache = getAuthProviders().then((r) =>
      r.ok ? r.data.providers.filter((p) => SHOWN.includes(p)) : r.status === 404 || r.status === 501 ? [] : null,
    );
    void providersCache.then((v) => {
      if (v === null) providersCache = null; // retry next time
    });
  }
  return providersCache;
}

export function isLinked(p: StoredProfile | null, provider: AuthProvider = 'discord'): boolean {
  return !!p?.providers?.some((x) => x === provider || (provider === 'discord' && x === 'dev'));
}

function providerButton(provider: AuthProvider, label: string): HTMLButtonElement {
  // Text-only brand button (Discord "Blurple"); no logo artwork is reproduced.
  const b = h('button', { type: 'button', class: `btn pf-provider pf-${provider}` }, label);
  b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      sessionStorage.setItem('pbg-auth-linking', getProfile() ? '1' : '0');
    } catch {
      /* ignore */
    }
    const r = await startProviderSignIn(provider);
    if (!r.ok && r.status !== -2) {
      b.disabled = false;
      toast(r.status === 0 ? 'Sign-in is offline right now.' : r.error, 'bad');
    }
  });
  return b;
}

function providerBlock(linkMode: boolean): HTMLElement {
  const box = h('div', { class: 'pf-providers' }, h('p', { class: 'muted small' }, 'Checking sign-in…'));
  void shownProviders().then((list) => {
    if (list === null) {
      box.replaceChildren(h('p', { class: 'pf-msg is-bad' }, 'Sign-in is offline. Guest play keeps working — your results are saved and sent later.'));
      return;
    }
    if (!list.length) {
      box.replaceChildren(h('p', { class: 'muted small' }, 'Discord sign-in isn’t available on this server yet.'));
      return;
    }
    box.replaceChildren(...list.map((p) => providerButton(p, `${linkMode ? 'Link' : 'Continue with'} ${PROVIDER_LABEL[p] ?? p}`)));
  });
  return box;
}

// ───────────────────────── recovery code ─────────────────────────

/** Shows a recovery code with a copy button. */
export function showRecoveryCode(code: string, title = 'Your recovery code'): ModalHandle {
  const codeEl = h('code', { class: 'pf-code', tabindex: '0' }, code);
  const copyBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Copy code');
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code);
      copyBtn.textContent = 'Copied!';
    } catch {
      const r = document.createRange();
      r.selectNodeContents(codeEl);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(r);
      copyBtn.textContent = 'Press Ctrl+C';
    }
  });
  let m: ModalHandle;
  const body = h(
    'div',
    { class: 'pf-recovery' },
    h('p', { class: 'pf-lead' }, 'Save this code to restore your guest profile on another device.'),
    codeEl,
    h('p', { class: 'muted small' }, 'Anyone with this code can use your profile. Keep it somewhere safe — or link Discord instead.'),
    h('div', { class: 'set-foot' }, copyBtn, h('button', { type: 'button', class: 'btn', onclick: () => m.close() }, 'Done')),
  );
  m = openModal(title, body, { cls: 'pf-modal' });
  return m;
}

function restoreForm(onDone: () => void): HTMLElement {
  const input = h('input', {
    class: 'input pf-code-input',
    type: 'text',
    placeholder: 'e.g. TORCHIC-7KQ2-M9XD-4TFH',
    'aria-label': 'Recovery code',
    autocomplete: 'off',
    spellcheck: 'false',
  });
  const msg = h('p', { class: 'pf-msg', role: 'status' });
  const submit = h('button', { type: 'submit', class: 'btn btn-sm' }, 'Restore');
  const form = h(
    'form',
    { class: 'pf-restore', novalidate: true },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Restore with a recovery code'), h('span', { class: 'pf-inline' }, input, submit), msg),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = input.value.trim().toUpperCase();
    if (code.length < 4) {
      msg.className = 'pf-msg is-bad';
      msg.textContent = 'That code looks too short.';
      return;
    }
    submit.disabled = true;
    const r = await recoverProfile({ recoveryCode: code });
    submit.disabled = false;
    if (!r.ok) {
      msg.className = 'pf-msg is-bad';
      msg.textContent = r.status === 0 ? 'Sign-in is offline right now.' : r.status === 404 || r.status === 401 ? 'No profile matches that code.' : r.error;
      return;
    }
    // recovery is a full reset: every device is signed out and every linked account unlinked
    const { unlinkedProviders, ...own } = r.data;
    const unlinked = unlinkedProviders ?? [];
    setProfile({ ...own, providers: [] });
    setAvatar(r.data.avatar);
    toast(
      unlinked.length
        ? `Profile restored on this device. Every other device was signed out and ${unlinked.map(providerLabel).join(', ')} was unlinked — link it again from your profile.`
        : 'Profile restored on this device. Every other device was signed out.',
      'good',
    );
    onDone();
    if (r.data.recoveryCode && r.data.recoveryCode !== code) showRecoveryCode(r.data.recoveryCode, 'New recovery code');
    void flushQueue().then(() => refreshProfile());
  });
  return form;
}

// ───────────────────────── sheets ─────────────────────────

export interface AccountOpts {
  /** open the public profile page (menu-player.ts) */
  onShowProfile?: (id: string) => void;
}

/** Nav chip / prompts: the sign-in sheet without a profile, profile settings with one. */
export function openAccountSheet(opts: AccountOpts = {}): ModalHandle {
  return getProfile() ? openSettings(opts) : openSignIn();
}

function openSignIn(): ModalHandle {
  const body = h('div', { class: 'pf-flow' });
  const m = openModal('Save your wins', body, { cls: 'pf-modal' });
  body.append(
    h('p', { class: 'pf-lead' }, 'No sign-up needed: your first Play or Journey battle creates a guest profile automatically.'),
    h('p', { class: 'muted small' }, 'Sign in with Discord to use the same profile on every device.'),
    providerBlock(false),
    h('hr', { class: 'pf-rule' }),
    restoreForm(() => m.close()),
  );
  return m;
}

/** Inline version of the sign-in sheet for the guest profile page: Discord sign-in + recovery-code restore. */
export function signInPanel(onDone: () => void): HTMLElement {
  return h(
    'div',
    { class: 'pf-flow pf-inline' },
    providerBlock(false),
    h('hr', { class: 'pf-rule' }),
    h('p', { class: 'muted small' }, 'Already have a guest profile on another device? Enter its recovery code:'),
    restoreForm(onDone),
  );
}

function openSettings(opts: AccountOpts): ModalHandle {
  let m: ModalHandle | null = null;
  const body = profileSettingsPanel({ ...opts, onGone: () => m?.close() });
  m = openModal('Profile', body, { cls: 'pf-modal' });
  return m;
}

export interface SettingsPanelOpts extends AccountOpts {
  /** the profile was signed out / deleted on this device (close the modal, leave the page) */
  onGone: () => void;
}

/**
 * The owner controls for this device's profile: name, avatar, linked accounts, social links, recovery code, sign out
 * (here / everywhere else), delete. Shown on your own profile page (menu-player.ts) and in the Profile modal.
 */
export function profileSettingsPanel(opts: SettingsPanelOpts): HTMLElement {
  const body = h('div', { class: 'pf-flow pf-settings' });
  const m: { close(): void } = { close: () => opts.onGone() };

  const render = () => {
    const p = getProfile();
    if (!p) {
      m.close();
      return;
    }
    const linked = isLinked(p);
    const nameIn = h('input', { class: 'input', type: 'text', maxlength: '16', value: p.name, 'aria-label': 'Leaderboard name', spellcheck: 'false' });
    const nameMsg = h('p', { class: 'pf-msg' }, 'Shown on the leaderboards only — in battle you are always “Trainer”.');
    const saveName = h('button', { type: 'submit', class: 'btn btn-sm' }, 'Rename');
    const nameForm = h('form', { class: 'field', novalidate: true }, h('span', { class: 'field-label' }, 'Leaderboard name'), h('span', { class: 'pf-inline' }, nameIn, saveName), nameMsg);
    nameForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const prob = nameProblem(nameIn.value);
      if (prob) {
        nameMsg.className = 'pf-msg is-bad';
        nameMsg.textContent = prob;
        return;
      }
      saveName.disabled = true;
      const r = await updateProfile({ name: nameIn.value.trim() });
      saveName.disabled = false;
      if (!r.ok) {
        nameMsg.className = 'pf-msg is-bad';
        nameMsg.textContent = r.status === 409 ? 'That name is taken — try another.' : r.status === 0 ? 'Offline — try again later.' : r.error;
        return;
      }
      setProfile({ ...p, name: r.data.name });
      nameMsg.className = 'pf-msg is-good';
      nameMsg.textContent = 'Saved.';
    });

    const avatars = h('div', { class: 'avatar-row', role: 'radiogroup', 'aria-label': 'Avatar' });
    for (const a of [...AVATARS].sort((x, y) => (x.era === currentEra() ? 0 : 1) - (y.era === currentEra() ? 0 : 1))) {
      const b = h(
        'button',
        {
          type: 'button',
          class: 'avatar-btn',
          role: 'radio',
          title: a.name,
          'aria-label': a.name,
          'aria-checked': String(a.id === p.avatar),
          onclick: async () => {
            const r = await updateProfile({ avatar: a.id });
            if (!r.ok) {
              toast(r.status === 0 ? 'Offline — try again later.' : r.error, 'bad');
              return;
            }
            setProfile({ ...p, avatar: r.data.avatar });
            setAvatar(r.data.avatar);
            render();
          },
        },
        trainerArt(avatarUrl(a.id), ''),
        h('span', { class: 'avatar-name' }, a.name),
      );
      avatars.appendChild(b);
    }

    const discordRow = h('div', { class: 'pf-linked' });
    if (linked) {
      discordRow.append(
        h('span', { class: 'pf-linked-name' }, h('span', { class: 'pf-dot is-on' }), 'Discord linked'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-sm btn-ghost btn-danger',
            onclick: async () => {
              const prov = (p.providers ?? []).find((x) => x === 'discord' || x === 'dev') ?? 'discord';
              const r = await unlinkProvider(prov);
              if (!r.ok) {
                toast(
                r.status === 409
                  ? 'Can’t unlink: it’s your only way to sign in.'
                  : r.status === 403
                    ? 'Sign in with that account to unlink it.'
                    : r.status === 0
                      ? 'Offline — try again later.'
                      : r.error,
                'bad',
              );
                return;
              }
              setProfile({ ...p, providers: (p.providers ?? []).filter((x) => x !== prov) });
              toast('Discord unlinked.');
              render();
            },
          },
          'Unlink',
        ),
      );
    } else {
      discordRow.append(
        h('span', { class: 'pf-linked-name' }, h('span', { class: 'pf-dot' }), 'Guest profile — this device only'),
        providerBlock(true),
      );
    }

    const tools = h(
      'div',
      { class: 'pf-tools' },
      opts.onShowProfile
        ? h(
            'button',
            {
              type: 'button',
              class: 'btn btn-sm',
              onclick: () => {
                m.close();
                opts.onShowProfile!(p.id);
              },
            },
            'My profile',
          )
        : null,
      h('button', { type: 'button', class: 'btn btn-sm', title: 'Trainers you blocked (unblock them here)', onclick: () => openBlockedSheet() }, 'Blocked trainers'),
      p.recoveryCode
        ? h('button', { type: 'button', class: 'btn btn-sm', onclick: () => showRecoveryCode(p.recoveryCode) }, 'Show recovery code')
        : null,
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-danger', onclick: () => confirmSignOut(m, linked, !!p.recoveryCode) }, 'Sign out'),
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-sm btn-ghost',
          title: 'Signs out every other device (use it if a device was lost or someone else had your code)',
          onclick: async (e: Event) => {
            const btn = e.currentTarget as HTMLButtonElement;
            btn.disabled = true;
            const r = await logoutEverywhere();
            btn.disabled = false;
            if (!r.ok) {
              toast(r.status === 0 ? 'Offline — try again later.' : r.error, 'bad');
              return;
            }
            const linkedNow = r.data.providers ?? [];
            toast(
              linkedNow.length
                ? `Signed out on every other device. Linked accounts: ${linkedNow.map(providerLabel).join(', ')} — unlink any you don’t recognise.`
                : 'Signed out on every other device.',
              'good',
            );
          },
        },
        'Sign out everywhere else',
      ),
      h('button', { type: 'button', class: 'btn btn-sm btn-ghost btn-danger', onclick: () => confirmDelete(m) }, 'Delete profile'),
    );

    body.replaceChildren(
      h(
        'div',
        { class: 'pf-head' },
        h('span', { class: 'rk-avatar' }, trainerArt(avatarUrl(p.avatar), '')),
        h('span', null, h('span', { class: 'label' }, linked ? 'Discord profile' : 'Guest profile'), h('strong', { class: 'pf-head-name' }, p.name)),
      ),
      levelCard(p.xp),
      nameForm,
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Avatar'), avatars),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Linked accounts'), discordRow),
      h(
        'div',
        { class: 'field' },
        h('span', { class: 'field-label' }, 'Social links'),
        socialEditor(p.socials, (links) => {
          const cur = getProfile();
          if (cur) setProfile({ ...cur, socials: links });
        }),
      ),
      tools,
    );
  };

  render();
  // refresh linked providers + XP from the server
  void refreshProfile().then((ok) => {
    if (ok && body.isConnected) render();
  });
  return body;
}

/** Pulls name / avatar / providers / socials / XP for the stored profile from the server. Resolves true when updated. */
export async function refreshProfile(): Promise<boolean> {
  if (!getProfile()) return false;
  const r = await getMe();
  const p = getProfile();
  if (!r.ok || !p || p.id !== r.data.id) return false;
  setProfile({ ...p, name: r.data.name, avatar: r.data.avatar, providers: r.data.providers, socials: r.data.socials ?? p.socials, xp: r.data.xp ?? p.xp });
  return true;
}

function confirmSignOut(parent: { close(): void }, linked: boolean, hasCode: boolean): void {
  const warn = linked
    ? 'You can sign back in with Discord any time.'
    : hasCode
      ? 'This is a guest profile. Without your recovery code you will lose access to it and its wins.'
      : 'This is a guest profile. Signing out without linking Discord loses access to it and its wins.';
  const m = openModal(
    'Sign out on this device?',
    h(
      'div',
      { class: 'jn-confirm' },
      h('p', null, warn),
      h(
        'div',
        { class: 'set-foot' },
        h('button', { type: 'button', class: 'btn btn-sm', onclick: () => m.close() }, 'Cancel'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-sm btn-danger',
            onclick: () => {
              void logout(); // best effort: ends this device's token on the server too
              clearProfile();
              m.close();
              parent.close();
              toast('Signed out on this device.');
            },
          },
          'Sign out',
        ),
      ),
    ),
  );
}

function confirmDelete(parent: { close(): void }): void {
  const p = getProfile();
  if (!p) return;
  const input = h('input', { class: 'input', type: 'text', maxlength: '24', 'aria-label': 'Type your trainer name to confirm', spellcheck: 'false', autocomplete: 'off' });
  const msg = h('p', { class: 'pf-msg' });
  const go = h('button', { type: 'submit', class: 'btn btn-sm btn-danger' }, 'Delete forever');
  const form = h(
    'form',
    { class: 'jn-confirm' },
    h('p', null, 'This permanently deletes your trainer profile, its wins, rating, XP and online match history, and unlinks Discord. It cannot be undone.'),
    h('p', null, 'Type ', h('b', null, p.name), ' to confirm:'),
    input,
    msg,
    h('div', { class: 'set-foot' }, h('button', { type: 'button', class: 'btn btn-sm', onclick: () => m.close() }, 'Cancel'), go),
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    go.disabled = true;
    const r = await deleteProfile(input.value);
    go.disabled = false;
    if (!r.ok) {
      msg.textContent = r.status === 0 ? 'Offline — try again later.' : r.error;
      return;
    }
    clearProfile();
    m.close();
    parent.close();
    toast('Your profile was deleted.', 'good');
  });
  const m = openModal('Delete your profile?', form);
  input.focus();
}

/** First Discord sign-in / link: pick the leaderboard name (prefilled) or keep the current one. */
function chooseNameStep(prefill: string): void {
  const p = getProfile();
  if (!p) return;
  const input = h('input', { class: 'input', type: 'text', maxlength: '16', value: prefill, 'aria-label': 'Leaderboard name', spellcheck: 'false' });
  const msg = h('p', { class: 'pf-msg' }, 'Shown on the leaderboards. In battle you are always “Trainer”.');
  const save = h('button', { type: 'submit', class: 'btn btn-primary' }, 'Save name');
  const form = h(
    'form',
    { class: 'pf-form', novalidate: true },
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Leaderboard name'), input, msg),
    h('div', { class: 'set-foot' }, h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => m.close() }, `Keep “${p.name}”`), save),
  );
  const m = openModal('Choose your leaderboard name', form, { cls: 'pf-modal' });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    const prob = nameProblem(name);
    if (prob) {
      msg.className = 'pf-msg is-bad';
      msg.textContent = prob;
      return;
    }
    if (name === p.name) {
      m.close();
      return;
    }
    save.disabled = true;
    const r = await updateProfile({ name });
    save.disabled = false;
    if (!r.ok) {
      msg.className = 'pf-msg is-bad';
      msg.textContent = r.status === 409 ? 'That name is taken — try another.' : r.error;
      return;
    }
    const cur = getProfile();
    if (cur) setProfile({ ...cur, name: r.data.name });
    m.close();
    toast('Leaderboard name saved.', 'good');
  });
}

/**
 * Call once on load: completes a Discord sign-in / link from the URL fragment
 * (`#auth=<code>&new=0|1` or `#authError=<msg>`) and cleans the URL.
 */
const AUTH_ERRORS: Record<string, string> = {
  access_denied: 'Sign-in was cancelled.',
  state_invalid: 'Sign-in expired. Please try again.',
  state_mismatch: 'Sign-in expired. Please try again.',
  identity_in_use: 'That account is already linked to a different trainer profile.',
  provider_already_linked: 'This profile already has an account of that type linked.',
  provider_unavailable: 'That sign-in option is not available right now.',
  profile_not_found: 'Your profile could not be found.',
  link_expired: 'That link request expired because this device was signed out. Please try again.',
};

/** Display name of a sign-in provider (toasts). */
function providerLabel(p: AuthProvider): string {
  return ({ discord: 'Discord', x: 'X', google: 'Google', github: 'GitHub', dev: 'Dev' } as Record<AuthProvider, string>)[p] ?? p;
}

export async function handleAuthRedirect(): Promise<void> {
  const hash = location.hash.replace(/^#/, '');
  if (!/(^|&)(auth|authError)=/.test(hash)) return;
  const q = new URLSearchParams(hash);
  try {
    history.replaceState(null, '', location.pathname + location.search);
  } catch {
    /* ignore */
  }
  let wasLinking = false;
  let startedHere = false;
  try {
    wasLinking = sessionStorage.getItem('pbg-auth-linking') === '1';
    const pending = Number(sessionStorage.getItem('pbg-auth-pending'));
    startedHere = pending > 0 && Date.now() - pending < 15 * 60_000;
    sessionStorage.removeItem('pbg-auth-linking');
    sessionStorage.removeItem('pbg-auth-pending');
  } catch {
    /* ignore */
  }
  // A sign-in result only counts when this tab started that sign-in. A shared link carrying someone
  // else's code (or a crafted error message) is ignored, so nobody can swap your profile or fake an error.
  if (!startedHere) return;
  const err = q.get('authError');
  if (err) {
    toast(AUTH_ERRORS[err] ?? 'Sign-in failed. Please try again.', 'bad');
    return;
  }
  const code = q.get('auth');
  if (!code) return;
  const prev = getProfile();
  const r = await exchangeAuthCode(code);
  if (!r.ok) {
    toast(r.status === 0 ? 'Sign-in is offline right now.' : 'Sign-in failed. Please try again.', 'bad');
    return;
  }
  const d = r.data;
  setProfile({
    id: d.id,
    name: d.name,
    avatar: d.avatar,
    createdAt: d.createdAt,
    token: d.token,
    recoveryCode: d.recoveryCode || (prev?.id === d.id ? prev.recoveryCode : ''),
    providers: d.providers,
    xp: d.xp,
  });
  setAvatar(d.avatar);
  const isNew = d.isNew || q.get('new') === '1';
  toast(wasLinking && prev?.id === d.id ? 'Discord linked — your wins now follow you to any device.' : 'Signed in.', 'good');
  void flushQueue().then(() => refreshProfile());
  if (isNew || (wasLinking && prev && /^Trainer-\d+$/.test(prev.name))) chooseNameStep(d.name);
}

// ───────────────────────── nav chip + nudge ─────────────────────────

/** Top-nav chip: avatar + "Guest"/"Profile" + Trainer Level and XP bar, or "Sign in". Never shows the leaderboard name. */
export function profileChip(onClick: () => void): HTMLElement {
  const btn = h('button', { type: 'button', class: 'pf-chip', onclick: onClick });
  const render = () => {
    const p = getProfile();
    const label = !p ? 'Sign in' : isLinked(p) ? 'Profile' : 'Guest';
    btn.replaceChildren(
      h('span', { class: 'pf-chip-avatar' }, trainerArt(avatarUrl(p?.avatar ?? getAvatar()), '')),
      ...(p
        ? [h('span', { class: 'pf-chip-text' }, h('span', { class: 'pf-chip-name' }, label), levelBar(p.xp)), levelBadge(p.xp, 'sm')]
        : [h('span', { class: 'pf-chip-name' }, label)]),
    );
    btn.classList.toggle('is-guest', !p || !isLinked(p));
    btn.title = !p ? 'Save your wins — sign in or restore a profile' : isLinked(p) ? 'Your profile' : 'Guest profile — link Discord to keep it on any device';
    btn.setAttribute('aria-label', btn.title);
  };
  render();
  onProfileChange(render);
  return btn;
}

let nudgedThisSession = false;

/** After a win: a gentle "link Discord" card for unlinked guests (at most once per session). */
export function maybeLinkNudge(host: HTMLElement): void {
  const p = getProfile();
  if (nudgedThisSession || !p || isLinked(p)) return;
  void shownProviders().then((list) => {
    if (!list || !list.length || nudgedThisSession) return;
    nudgedThisSession = true;
    const prov = list.includes('discord') ? 'discord' : list[0];
    const card = h(
      'aside',
      { class: 'pf-nudge card', role: 'status' },
      h('strong', null, 'Keep your wins on any device'),
      h('p', null, 'Your wins are saved to a guest profile on this device. Link Discord to keep them everywhere.'),
      h('div', { class: 'pf-nudge-btns' }, h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onclick: () => card.remove() }, 'Not now'), providerButton(prov, `Link ${PROVIDER_LABEL[prov] ?? prov}`)),
    );
    host.appendChild(card);
    setTimeout(() => card.remove(), 20000);
  });
}
