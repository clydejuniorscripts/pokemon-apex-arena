// LANDING page: shown on first visit (no era saved) and from the nav logo. A single opaque scrolling page:
// live demo-battle hero → choose your side → features → how to play → top trainers → credits footer.

import { playerLink } from './menu-playercard';
import type { TrainerDef } from '../types';
import type { Era } from '../data/era';
import type { LeaderboardRow } from '../net/types';
import { ARENAS } from '../render/arena';
import { allSpriteIds, loadManifest, preload, spriteEntry } from '../render/sprites';
import { getSpecies } from '../data/dex';
import { TRAINERS } from '../data/trainers';
import { getLeaderboard } from '../net/client';
import {
  CREATOR, ICONS, avatarUrl, battleSeed, creatorLinks, cloneTrainer, eraTrainers, h, openModal, speciesName, svg, trainerArt,
  type MenuCtx, type View,
} from './menu-common';
import { arenaThumb, arenasForEra, ensureManifest, hasArena, portraitEl, spriteView } from './menu-sprites';
import { eraChoice } from './menu-era';
import { newsletterBox } from './newsletter';
import { cryptoButton } from './donate';
import { getEra, getSettings } from './store';
import type { SpriteEntry } from '../types';

const STEP = 1 / 60;

/** Set by Menu ("Switch side") so the page opens scrolled to the era choice. */
let pendingAnchor: string | null = null;
export function landingAnchor(id: string): void {
  pendingAnchor = id;
}

const reduceMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Live demo battles are skipped on small / low-power devices and for reduced motion. */
function canRunDemo(): boolean {
  if (reduceMotion()) return false;
  if (window.innerWidth < 760) return false;
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData) return false;
  if ((nav.hardwareConcurrency ?? 8) <= 4) return false;
  if ((nav.deviceMemory ?? 8) < 4) return false;
  return true;
}

// ───────────────────────── live demo battle (background) ─────────────────────────

/**
 * Runs muted AI-vs-AI battles between random preset trainers on `canvas`, back to back.
 * Pauses while off-screen / tab hidden. Returns a stop function. Resolves false if it could not start.
 */
async function startDemo(canvas: HTMLCanvasElement, era: Era): Promise<(() => void) | null> {
  const [{ Battle }, { Renderer }] = await Promise.all([import('../sim/battle'), import('../render/renderer')]);
  await loadManifest();
  let stopped = false;
  let raf = 0;
  let visible = true;
  type R = InstanceType<typeof Renderer>;
  let renderer: R | null = null;
  let battle: InstanceType<typeof Battle> | null = null;
  let acc = 0;
  let last = performance.now();
  let endT = 0;

  const pickMatch = (): { trainers: [TrainerDef, TrainerDef]; arena: string } => {
    const pool = eraTrainers(era).filter((t) => t.team.length);
    const list = pool.length >= 2 ? pool : TRAINERS;
    const a = list[Math.floor(Math.random() * list.length)];
    let b = list[Math.floor(Math.random() * list.length)];
    for (let i = 0; i < 6 && b.id === a.id; i++) b = list[Math.floor(Math.random() * list.length)];
    const right = cloneTrainer(b);
    if (right.id === a.id) right.id += '-2';
    const homes = [b.home, a.home].filter((x): x is string => hasArena(x));
    const eraArenas = arenasForEra(era);
    const arena = homes[0] ?? eraArenas[Math.floor(Math.random() * eraArenas.length)]?.id ?? ARENAS[0].id;
    return { trainers: [cloneTrainer(a), right], arena };
  };

  const newMatch = async () => {
    const m = pickMatch();
    const ids = new Set<string>();
    for (const s of m.trainers.flatMap((t) => t.team)) ids.add(getSpecies(s.species)?.id ?? s.species);
    const entries = [...ids].map((id) => spriteEntry(id, getSpecies(id)?.baseSpecies)).filter((e): e is SpriteEntry => !!e);
    await Promise.race([preload(entries), new Promise((r) => setTimeout(r, 6000))]);
    if (stopped) return;
    const theme = ARENAS.find((t) => t.id === m.arena) ?? ARENAS[0];
    battle = new Battle({
      seed: battleSeed() ^ Math.floor(Math.random() * 0xffff),
      teams: [m.trainers[0].team, m.trainers[1].team],
      names: [m.trainers[0].name, m.trainers[1].name],
      playerSide: null,
      difficulty: 'normal',
    });
    // the renderer listens to window mousemove; drop the previous one's listener
    const prev = renderer as unknown as { onMouse?: EventListener } | null;
    if (prev?.onMouse) window.removeEventListener('mousemove', prev.onMouse);
    renderer = new Renderer(canvas, theme, m.trainers);
    Object.assign(renderer, { era });
    renderer.opts = { shake: false, numbers: getSettings().damageNumbers, tags: false };
    acc = 0;
    endT = 0;
  };

  const frame = (now: number) => {
    raf = 0;
    if (stopped) return;
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    if (battle && renderer && visible) {
      acc += dt;
      let steps = 0;
      while (acc >= STEP && steps < 8) {
        battle.step(STEP);
        acc -= STEP;
        steps++;
        const ev = battle.drain();
        if (ev.length) renderer.onEvents(battle, ev);
      }
      renderer.render(battle, dt);
      if (battle.over) {
        endT += dt;
        if (endT > 3) {
          battle = null;
          void newMatch();
        }
      }
    }
    if (visible) raf = requestAnimationFrame(frame);
  };

  const io = new IntersectionObserver((es) => {
    visible = es.some((e) => e.isIntersecting) && !document.hidden;
    if (visible && !raf && !stopped) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  });
  io.observe(canvas);
  const onVis = () => {
    visible = !document.hidden && canvas.isConnected;
    if (visible && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };
  document.addEventListener('visibilitychange', onVis);
  const onResize = () => renderer?.resize();
  window.addEventListener('resize', onResize);

  try {
    await newMatch();
  } catch (err) {
    console.warn('[landing] demo battle failed to start', err);
    stopped = true;
  }
  if (stopped) {
    io.disconnect();
    return null;
  }
  raf = requestAnimationFrame(frame);
  return () => {
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('resize', onResize);
    const prev = renderer as unknown as { onMouse?: EventListener } | null;
    if (prev?.onMouse) window.removeEventListener('mousemove', prev.onMouse);
  };
}

// ───────────────────────── credits (CREDITS.md) ─────────────────────────

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Tiny Markdown subset for CREDITS.md: headings, bullet lists, paragraphs, bold, `code`, links. */
function renderMarkdown(md: string): string {
  const inline = (t: string) =>
    esc(t)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1')
      .replace(/(^|[\s(])(https?:\/\/[^\s)<]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  const out: string[] = [];
  let list = 0;
  const closeLists = (to: number) => {
    while (list > to) {
      out.push('</ul>');
      list--;
    }
  };
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    const m = /^(\s*)[-*]\s+(.*)$/.exec(line);
    if (m) {
      const depth = Math.floor(m[1].length / 2) + 1;
      while (list < depth) {
        out.push('<ul>');
        list++;
      }
      closeLists(depth);
      out.push(`<li>${inline(m[2])}</li>`);
      continue;
    }
    closeLists(0);
    const hd = /^(#{1,4})\s+(.*)$/.exec(line);
    if (hd) out.push(`<h${hd[1].length + 1}>${inline(hd[2])}</h${hd[1].length + 1}>`);
    else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  closeLists(0);
  return out.join('\n');
}

export async function openCredits(): Promise<void> {
  const body = h('div', { class: 'ld-credits-doc' }, h('p', { class: 'muted' }, 'Loading credits…'));
  openModal('Credits', body, { wide: true, cls: 'ld-credits-modal' });
  const creator = h(
    'section',
    { class: 'ld-credits-creator' },
    h('h2', null, 'Creator'),
    h('p', null, 'Pokémon Apex Arena is made by ', h('b', null, CREATOR.handle), '.'),
    creatorLinks(),
    h('p', { class: 'muted' }, CREATOR.note),
  );
  try {
    const mod = (await import('../../CREDITS.md?raw')) as { default: string };
    body.innerHTML = renderMarkdown(mod.default);
    body.prepend(creator);
  } catch {
    body.replaceChildren(h('p', null, 'Credits could not be loaded. See CREDITS.md in the project.'));
  }
}

// ───────────────────────── view ─────────────────────────

interface Feature {
  title: string;
  body: string;
  sprite?: string[];
  arena?: boolean;
  tone: string;
}

const FEATURES: Feature[] = [
  { title: 'Real-time battles', body: 'No turns, no menus. Aim your moves, dodge the big hits and switch at the perfect moment.', sprite: ['lucario', 'greninja'], tone: '#2ee6d6' },
  { title: 'Play online', body: 'Host a lobby and share the code with friends, or hit Quick Match and take on anyone. No sign-up.', sprite: ['garchomp', 'dragonite'], tone: '#f34c1e' },
  { title: 'Johto Journey', body: 'A story mode built from the SoulGold romhack roster — every Gym, rival and Elite Four fight.', sprite: ['cyndaquil', 'chikorita', 'totodile'], tone: '#ffcb05' },
  { title: 'Arena events', body: 'Floods, eruptions and meteor showers shake up the field mid-battle. Adapt or get swept.', sprite: ['groudon', 'kyogre'], tone: '#ee1515' },
  { title: 'Megas & beam clashes', body: 'Mega Evolve on the field and lock beams with your rival — mash to win the clash.', sprite: ['charizardmegax', 'mewtwomegay'], tone: '#7b3fe4' },
  { title: 'Online leaderboards', body: 'Every win is replayed on the server before it counts. Guest profile by default, Discord to sync.', sprite: ['pikachu'], tone: '#5865f2' },
  { title: 'Team Builder', body: 'Pick from over a thousand Pokémon, tune moves and abilities, save your favourite lineups.', sprite: ['eevee', 'mew'], tone: '#3fa129' },
  { title: 'Original arenas', body: 'Caves, gyms, summits and stadiums — each painted for the game, from Cerulean Cave to Area Zero.', arena: true, tone: '#2a75bb' },
];

export function landingView(ctx: MenuCtx): View {
  const era: Era = getEra() ?? 'old';
  const stops: (() => void)[] = [];
  let destroyed = false;

  // ── hero ──
  const heroBg = h('div', { class: 'ld-hero-bg', 'aria-hidden': 'true' });
  // with no side picked yet, the menu defaults to Gen 1–4 on the way in (Menu.go)
  const playNow = () => ctx.go('play');
  const onlineNow = () => ctx.go('online');
  const stat = (n: string, label: string) => h('li', { class: 'ld-stat' }, h('b', null, n), ' ', label);
  const pokeCount = h('b', null, '1,258');
  const stats = h(
    'ul',
    { class: 'ld-stats', 'aria-label': 'At a glance' },
    h('li', { class: 'ld-stat' }, pokeCount, ' Pokémon'),
    stat(String(TRAINERS.length), 'trainers'),
    stat(String(ARENAS.length), 'arenas'),
    h('li', { class: 'ld-stat ld-free' }, 'Free'),
  );
  void ensureManifest().then(() => {
    const n = allSpriteIds().length;
    if (n) pokeCount.textContent = n.toLocaleString('en-US');
  });

  const hero = h(
    'section',
    { class: 'ld-hero', 'aria-label': 'Pokémon Apex Arena' },
    heroBg,
    h('div', { class: 'ld-hero-shade', 'aria-hidden': 'true' }),
    h(
      'div',
      { class: 'ld-hero-inner' },
      h('p', { class: 'ld-kicker' }, 'Free browser game · No download'),
      h('h1', { class: 'ld-logo display' }, h('span', { class: 'ld-logo-a' }, 'Pokémon'), h('span', { class: 'ld-logo-b' }, 'Apex Arena')),
      h('p', { class: 'ld-pitch' }, 'Real-time Pokémon battles in your browser — aim, dodge and outplay the CPU, your friends or anyone online.'),
      h(
        'div',
        { class: 'ld-ctas' },
        h('button', { type: 'button', class: 'btn btn-primary btn-xl ld-cta', onclick: playNow }, svg(ICONS.play), 'Play now'),
        h('button', { type: 'button', class: 'btn btn-xl ld-cta ld-cta-2', onclick: onlineNow }, svg(ICONS.globe), 'Play online'),
      ),
      stats,
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'ld-scroll',
        'aria-label': 'Scroll to choose your side',
        onclick: () => document.getElementById('ld-choose')?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth' }),
      },
      svg(ICONS.down),
    ),
  );

  // static art first; the live demo replaces it when it starts
  // LCP image: WebP with a 960px phone variant; srcset/sizes/fetchpriority are set before src so only one file is fetched
  const heroBase = `${import.meta.env.BASE_URL}ui/${getEra() ? `era-${era}` : 'menu-hero'}`;
  const art = h('img', {
    class: 'ld-hero-art pixelated',
    alt: '',
    width: 1920,
    height: 1080,
    decoding: 'async',
    fetchpriority: 'high',
    sizes: '100vw',
    srcset: `${heroBase}-960.webp 960w, ${heroBase}.webp 1920w`,
    src: `${heroBase}.webp`,
  });
  art.addEventListener('error', () => {
    if (!art.src.includes('menu-hero')) {
      art.removeAttribute('srcset');
      art.src = `${import.meta.env.BASE_URL}ui/menu-hero.webp`;
    } else art.remove();
  });
  heroBg.appendChild(art);
  if (canRunDemo()) {
    const canvas = h('canvas', { class: 'ld-hero-canvas' });
    heroBg.appendChild(canvas);
    // let the page paint first
    setTimeout(() => {
      if (destroyed) return;
      void startDemo(canvas, era).then((stop) => {
        if (!stop) {
          canvas.remove();
          return;
        }
        if (destroyed) {
          stop();
          return;
        }
        stops.push(stop);
        heroBg.classList.add('is-live');
      });
    }, 400);
  }

  // ── choose your side ──
  const choose = h(
    'section',
    { class: 'ld-section ld-choose', id: 'ld-choose', 'data-reveal': '' },
    h(
      'header',
      { class: 'ld-head' },
      h('p', { class: 'ld-eyebrow' }, 'Step 1'),
      h('h2', { class: 'ld-h2' }, 'Choose your side'),
      h('p', { class: 'ld-sub' }, 'Two sides, two looks, two rosters. Switch any time from the top bar.'),
    ),
    eraChoice(getEra(), (e) => ctx.setEra(e, 'home')),
  );

  // ── features ──
  const features = h(
    'section',
    { class: 'ld-section ld-features', 'data-reveal': '' },
    h('header', { class: 'ld-head' }, h('p', { class: 'ld-eyebrow' }, 'What’s inside'), h('h2', { class: 'ld-h2' }, 'Built for real-time battling')),
    h(
      'div',
      { class: 'ld-feature-grid' },
      FEATURES.map((f, i) => {
        const media = h('div', { class: 'ld-feature-media' });
        if (f.arena) {
          const img = h('img', { class: 'pixelated', alt: '', loading: 'lazy', decoding: 'async' });
          const pick = ARENAS[Math.floor(Math.random() * ARENAS.length)];
          if (pick) void arenaThumb(pick).then((u) => u && (img.src = u));
          media.appendChild(img);
          media.classList.add('is-arena');
        } else {
          for (const id of f.sprite ?? []) media.appendChild(spriteView(id, 84).el);
        }
        return h(
          'article',
          { class: 'ld-feature', style: `--tone:${f.tone};--d:${(i % 4) * 70}ms`, 'data-reveal': '' },
          media,
          h('h3', null, f.title),
          h('p', null, f.body),
        );
      }),
    ),
  );

  // ── how to play ──
  const key = (k: string, wide = false) => h('kbd', { class: `ld-key${wide ? ' is-wide' : ''}` }, k);
  const ctl = (keys: HTMLElement[], label: string) => h('li', null, h('span', { class: 'ld-keys' }, keys), h('span', null, label));
  const howTo = h(
    'section',
    { class: 'ld-section ld-how', 'data-reveal': '' },
    h('header', { class: 'ld-head' }, h('p', { class: 'ld-eyebrow' }, 'Controls'), h('h2', { class: 'ld-h2' }, 'How to play')),
    h(
      'div',
      { class: 'ld-how-grid' },
      h(
        'article',
        { class: 'card ld-how-card' },
        h('h3', null, 'Keyboard'),
        h(
          'ul',
          null,
          ctl([key('W'), key('A'), key('S'), key('D')], 'Move & aim'),
          ctl([key('1'), key('2'), key('3'), key('4')], 'Use a move'),
          ctl([key('Space', true)], 'Dodge roll'),
          ctl([key('Q'), key('E')], 'Switch Pokémon'),
          ctl([key('Esc', true)], 'Pause'),
        ),
      ),
      h(
        'article',
        { class: 'card ld-how-card' },
        h('h3', null, 'Touch'),
        h(
          'ul',
          null,
          ctl([key('◎ Stick', true)], 'Left thumb: move & aim'),
          ctl([key('1'), key('2'), key('3'), key('4')], 'Move buttons on the right'),
          ctl([key('Dodge', true)], 'Dodge button'),
          ctl([key('⇆', true)], 'Swipe the party bar to switch'),
        ),
      ),
      h(
        'article',
        { class: 'card ld-how-card' },
        h('h3', null, 'Gamepad'),
        h(
          'ul',
          null,
          ctl([key('L-Stick', true)], 'Move & aim'),
          ctl([key('A'), key('B'), key('X'), key('Y')], 'Moves 1–4'),
          ctl([key('RB', true), key('RT', true)], 'Dodge'),
          ctl([key('LB', true)], 'Switch Pokémon'),
        ),
      ),
    ),
  );

  // ── top trainers ──
  const topBox = h('div', { class: 'ld-top-list' }, h('p', { class: 'muted' }, 'Loading the leaderboard…'));
  const top = h(
    'section',
    { class: 'ld-section ld-top', 'data-reveal': '' },
    h(
      'header',
      { class: 'ld-head' },
      h('p', { class: 'ld-eyebrow' }, era === 'new' ? 'Gen 5–9 rankings' : 'Gen 1–4 rankings'),
      h('h2', { class: 'ld-h2' }, 'Top trainers'),
    ),
    topBox,
  );
  void getLeaderboard(era, 'all', 5).then((r) => {
    if (destroyed) return;
    if (!r.ok) {
      topBox.replaceChildren(h('p', { class: 'ld-soon card' }, 'Leaderboards coming soon — every win you play now is saved and submitted when they open.'));
      return;
    }
    if (!r.data.rows.length) {
      topBox.replaceChildren(
        h(
          'div',
          { class: 'ld-soon card' },
          h('p', null, 'No ranked wins yet. The #1 spot is wide open.'),
          h('button', { type: 'button', class: 'btn btn-primary', onclick: playNow }, 'Claim it'),
        ),
      );
      return;
    }
    topBox.replaceChildren(
      h(
        'ol',
        { class: 'ld-top-rows' },
        r.data.rows.slice(0, 5).map((row: LeaderboardRow) =>
          h(
            'li',
            { class: `card ld-top-row${row.rank <= 3 ? ` rk-top-${row.rank}` : ''}` },
            h('span', { class: 'rk-rank' }, row.rank <= 3 ? h('span', { class: 'rk-medal' }, String(row.rank)) : `#${row.rank}`),
            h('span', { class: 'rk-avatar' }, trainerArt(avatarUrl(row.profile.avatar), '')),
            h('span', { class: 'ld-top-name' }, h('strong', null, playerLink(row.profile.id, row.profile.name, { ctx, from: 'landing' })), h('span', { class: 'rk-sub' }, `${row.wins}–${row.losses}`)),
            h('span', { class: 'rk-pts' }, h('b', null, row.points.toLocaleString()), h('small', null, 'pts')),
            h(
              'span',
              { class: 'rk-lineup' },
              row.topLineup.slice(0, 6).map((id) => h('span', { class: 'rk-mon', title: speciesName(id) }, portraitEl(id, 28, speciesName(id).slice(0, 2)))),
            ),
          ),
        ),
      ),
      h('button', { type: 'button', class: 'btn btn-sm ld-top-more', onclick: () => ctx.go('ranks') }, 'Full rankings'),
    );
  });

  // ── footer ──
  const footer = h(
    'footer',
    { class: 'ld-footer' },
    h(
      'div',
      { class: 'ld-footer-inner' },
      h(
        'div',
        { class: 'ld-creator card' },
        h('p', { class: 'ld-creator-by' }, 'Made by ', h('b', null, CREATOR.handle)),
        creatorLinks(),
        cryptoButton('btn btn-sm ld-crypto'),
        h('p', { class: 'ld-creator-note' }, CREATOR.note),
      ),
      h(
        'section',
        { class: 'ld-inspired card' },
        h('p', { class: 'ld-inspired-kicker label' }, 'Inspired by'),
        h('h3', { class: 'ld-inspired-title' }, h('a', { href: 'https://www.youtube.com/@Pokemon.Battlegrounds', target: '_blank', rel: 'noopener noreferrer' }, 'Pokemon Battlegrounds')),
        h(
          'p',
          null,
          'The battle videos on the Pokemon Battlegrounds YouTube channel inspired this game. So many viewers asked to play battles like theirs that we built a free version you can actually play. It’s a separate fan project, not affiliated with the channel. Go show them some love!',
        ),
        h('a', { class: 'btn btn-sm', href: 'https://www.youtube.com/@Pokemon.Battlegrounds', target: '_blank', rel: 'noopener noreferrer' }, 'Watch Pokemon Battlegrounds'),
      ),
      newsletterBox(),
      h(
        'div',
        { class: 'ld-footer-brand' },
        h('strong', { class: 'display' }, 'Pokémon Apex Arena'),
        h('p', null, 'A free, non-commercial fan project · Pokémon © Nintendo / Creatures / GAME FREAK. Not affiliated with or endorsed by them.'),
      ),
      h(
        'ul',
        { class: 'ld-credit-list' },
        h('li', null, h('b', null, 'Inspired by:'), ' ', h('a', { href: 'https://www.youtube.com/@Pokemon.Battlegrounds', target: '_blank', rel: 'noopener noreferrer' }, 'Pokemon Battlegrounds'), ' on YouTube'),
        h('li', null, h('b', null, 'Pokémon sprites & portraits:'), ' PMD Sprite Collab contributors (CC BY-NC 4.0)'),
        h('li', null, h('b', null, 'Game data:'), ' Pokémon Showdown & @pkmn packages (MIT)'),
        h('li', null, h('b', null, 'Trainer art:'), ' Pokémon Showdown trainer sprites'),
        h('li', null, h('b', null, 'Arenas & menu art:'), ' original, Gemini-generated for this game'),
        h('li', null, h('b', null, 'Overworlds:'), ' PurpleZaffre, DiegoWT · ', h('b', null, 'Sound:'), ' Deo, iteachvader · ', h('b', null, 'UI:'), ' Voltseon, ENLS'),
        h('li', null, h('b', null, 'Journey data:'), ' SoulGold romhack trainer documentation'),
      ),
      h('button', { type: 'button', class: 'btn btn-sm', onclick: () => void openCredits() }, 'Full credits'),
      h(
        'p',
        { class: 'ld-legal' },
        h('a', { href: '/privacy' }, 'Privacy Policy'),
        ' · ',
        h('a', { href: '/terms' }, 'Terms of Service'),
        ' · ',
        h('a', { href: '/eula' }, 'EULA'),
      ),
    ),
  );

  const el = h('div', { class: 'view view-landing' }, hero, choose, features, howTo, top, footer);

  // ── scroll-in reveals ──
  let io: IntersectionObserver | null = null;
  const reveal = () => {
    const items = Array.from(el.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (reduceMotion() || !('IntersectionObserver' in window)) {
      for (const it of items) it.classList.add('is-in');
      return;
    }
    io = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io?.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    for (const it of items) io.observe(it);
  };

  return {
    el,
    hint: [
      ['↑↓', 'Scroll'],
      ['Enter', 'Select'],
    ],
    mounted() {
      reveal();
      if (pendingAnchor) {
        const id = pendingAnchor;
        pendingAnchor = null;
        requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
      }
    },
    destroy() {
      destroyed = true;
      io?.disconnect();
      for (const s of stops.splice(0)) s();
    },
  };
}

