#!/usr/bin/env node
// Build public/sprites from a PMDCollab SpriteCollab checkout.
// Usage: node tools/build-sprites.mjs <SpriteCollabDir> <outDir> [--tracker <tracker.json>]
// Treats the SpriteCollab dir as untrusted data: only reads XML/PNG/TXT/JSON, never executes anything from it.
import fs from 'node:fs';
import path from 'node:path';
import { Dex } from '@pkmn/dex';
import { pngSize, decodeAlpha } from './png.mjs';

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v; };
const trackerOverride = flag('--tracker');
const [SRC, OUT] = args;
if (!SRC || !OUT) {
  console.error('usage: node tools/build-sprites.mjs <SpriteCollabDir> <outDir> [--tracker <file>]');
  process.exit(1);
}
const SPRITE = path.join(SRC, 'sprite');
const PORTRAIT = path.join(SRC, 'portrait');
const tracker = JSON.parse(fs.readFileSync(trackerOverride || path.join(SRC, 'tracker.json'), 'utf8'));

const ANIM_KEYS = ['Idle', 'Walk', 'Attack', 'Shoot', 'Charge', 'Hurt', 'Faint', 'Hop'];
const EXCLUDE_TOKENS = ['altcolor', 'alternate', 'cutscene', 'beta', 'temp', 'skytemple'];
const PREFIX_LEFTOVER_OK = new Set(['cap', 'rider', 'sword', 'shield']);
const TOKEN_ALIAS = { gigantamax: 'gmax', sand: 'sandy', savannah: 'savanna' };

// ───────────── helpers ─────────────
const pad4 = (n) => String(n).padStart(4, '0');
const toks = (s) => s.toLowerCase().split(/[_\-\s]+/).map((t) => t.replace(/[^a-z0-9]/g, '')).filter(Boolean).map((t) => TOKEN_ALIAS[t] ?? t);
const startsWithTokens = (a, b) => b.length <= a.length && b.every((t, i) => a[i] === t);
const exists = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const isDir = (f) => { try { return fs.statSync(f).isDirectory(); } catch { return false; } };

function tagText(xml, tag) {
  const m = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
  return m ? m[1].trim() : undefined;
}

/** Parse AnimData.xml into { shadowSize, anims: { Name: {fw,fh,durations,hit,rush,ret} | {copyOf} } } */
function parseAnimData(file) {
  const xml = fs.readFileSync(file, 'utf8');
  const shadowSize = Number(tagText(xml, 'ShadowSize') ?? 1);
  const anims = {};
  for (const m of xml.matchAll(/<Anim>([\s\S]*?)<\/Anim>/g)) {
    const body = m[1];
    const name = tagText(body, 'Name');
    if (!name) continue;
    const copyOf = tagText(body, 'CopyOf');
    if (copyOf) { anims[name] = { copyOf }; continue; }
    const durations = [...body.matchAll(/<Duration>(\d+)<\/Duration>/g)].map((d) => Number(d[1]));
    const num = (t) => { const v = tagText(body, t); return v === undefined ? undefined : Number(v); };
    anims[name] = { fw: num('FrameWidth'), fh: num('FrameHeight'), durations, rush: num('RushFrame'), hit: num('HitFrame'), ret: num('ReturnFrame') };
  }
  return { shadowSize, anims };
}

// stats for the report
const stats = { copyOf: 0, copyOfDepth2: 0, rows: {}, badSheets: [], durMismatch: [], xmlFiles: 0, bodyHDecoded: 0, bodyHFallback: 0 };

/** Resolve a raw XML anim name to a usable sheet (following CopyOf), or null. */
function resolveRaw(dir, folder, data, name, cache) {
  if (cache.has(name)) return cache.get(name);
  let cur = name, depth = 0;
  const seen = new Set();
  while (data.anims[cur] && data.anims[cur].copyOf) {
    if (seen.has(cur)) { cur = null; break; }
    seen.add(cur);
    cur = data.anims[cur].copyOf;
    depth++;
  }
  let sheet = null;
  const a = cur && data.anims[cur];
  if (a && a.fw && a.fh) {
    const png = path.join(dir, `${cur}-Anim.png`);
    if (exists(png)) {
      const { w, h } = pngSize(png);
      const rows = h / a.fh, frames = w / a.fw;
      if (Number.isInteger(rows) && Number.isInteger(frames) && (rows === 1 || rows === 8) && frames > 0) {
        if (a.durations.length !== frames) stats.durMismatch.push(`${folder}/${cur} (durations ${a.durations.length}, frames ${frames})`);
        sheet = {
          file: `${folder}/${cur}.png`,
          fw: a.fw, fh: a.fh, frames, rows,
          durations: a.durations.length === frames ? a.durations : Array.from({ length: frames }, (_, i) => a.durations[i] ?? a.durations[a.durations.length - 1] ?? 4),
          ...(a.hit !== undefined ? { hit: a.hit } : {}),
          ...(a.rush !== undefined ? { rush: a.rush } : {}),
          ...(a.ret !== undefined ? { ret: a.ret } : {}),
          _src: png, _w: w, _h: h,
        };
        stats.rows[rows] = (stats.rows[rows] || 0) + 1;
      } else {
        stats.badSheets.push(`${folder}/${cur} ${w}x${h} fw=${a.fw} fh=${a.fh}`);
      }
    }
  }
  if (sheet && depth > 0) { stats.copyOf++; if (depth > 1) stats.copyOfDepth2++; }
  cache.set(name, sheet);
  return sheet;
}

function resolveAnims(dir, folder, data) {
  const cache = new Map();
  const raw = (...names) => { for (const n of names) { const s = resolveRaw(dir, folder, data, n, cache); if (s) return s; } return null; };
  const r = {};
  r.Idle = raw('Idle', 'Walk');
  r.Walk = raw('Walk', 'Idle');
  if (!r.Idle || !r.Walk) return null;
  r.Attack = raw('Attack', 'Strike', 'Swing', 'Double') ?? r.Walk;
  r.Shoot = raw('Shoot', 'SpAttack', 'Charge') ?? r.Attack;
  // Charge -> Shoot(resolved, only when a real Shoot/SpAttack sheet exists) -> Idle
  r.Charge = raw('Charge') ?? (raw('Shoot', 'SpAttack') ? r.Shoot : r.Idle);
  r.Hurt = raw('Hurt') ?? r.Idle;
  r.Faint = raw('Faint') ?? r.Hurt;
  r.Hop = raw('Hop') ?? r.Walk;
  return r;
}

/** Visible (opaque) height of frame 0, row 0 of a sheet. */
function bodyHeight(sheet) {
  try {
    const img = decodeAlpha(sheet._src);
    let top = -1, bot = -1;
    for (let y = 0; y < sheet.fh; y++) {
      for (let x = 0; x < sheet.fw; x++) {
        if (img.alpha(x, y) > 0) { if (top < 0) top = y; bot = y; break; }
      }
    }
    if (top < 0) throw new Error('empty frame');
    stats.bodyHDecoded++;
    return bot - top + 1;
  } catch {
    stats.bodyHFallback++;
    return Math.round(sheet.fh * 0.6);
  }
}

// ───────────── credits ─────────────
const creditNames = new Map();
try {
  for (const line of fs.readFileSync(path.join(SRC, 'credit_names.txt'), 'utf8').split(/\r?\n/).slice(1)) {
    const [name, discord] = line.split('\t');
    if (name && discord) creditNames.set(discord.trim(), name.trim());
    if (name) creditNames.set(name.trim(), name.trim());
  }
} catch { /* optional */ }
function readCredits(file) {
  if (!exists(file)) return [];
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const cols = line.split('\t');
    if (cols.length < 2) continue;
    const id = cols[1].trim();
    if (!id) continue;
    const n = creditNames.get(id) ?? id;
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

// ───────────── Showdown species ─────────────
const BAD_NONSTD = new Set(['CAP', 'Custom']);
const sdByNum = new Map();
const sdAll = [];
for (const s of Dex.species.all()) {
  if (!s.exists || s.num < 1 || s.num > 1025 || BAD_NONSTD.has(s.isNonstandard)) continue;
  sdAll.push(s);
  if (!sdByNum.has(s.num)) sdByNum.set(s.num, []);
  sdByNum.get(s.num).push(s);
}

// ───────────── walk folders & map ─────────────
const entries = {};
const mappingLog = [];
const unmapped = []; // usable sprite folders without a Showdown id
const excluded = []; // non-battle variants (altcolor etc.)
const noAnims = [];

function folderHasSprite(dir) { return exists(path.join(dir, 'AnimData.xml')); }

for (let num = 1; num <= 1025; num++) {
  const dex = pad4(num);
  const t = tracker[dex];
  const sds = sdByNum.get(num) ?? [];
  const base = sds.find((s) => !s.forme) ?? sds.find((s) => s.baseSpecies === s.name);
  const candidates = []; // { folder, dir, name }
  const speciesDir = path.join(SPRITE, dex);
  if (folderHasSprite(speciesDir) && base) candidates.push({ folder: dex, dir: speciesDir, name: '', id: base.id, sd: base });
  else if (folderHasSprite(speciesDir)) unmapped.push(`${dex} (no Showdown base species)`);

  // form folders (depth 1 subgroup, not 0000)
  const forms = [];
  for (const [sub, g] of Object.entries(t?.subgroups ?? {})) {
    if (sub === '0000') continue;
    const dir = path.join(SPRITE, dex, sub);
    if (!folderHasSprite(dir)) continue;
    const name = g.name ?? '';
    if (/^(shiny|female)$/i.test(name)) continue;
    const tk = toks(name);
    if (tk.some((x) => EXCLUDE_TOKENS.some((e) => x.startsWith(e)))) { excluded.push(`${dex}/${sub} ${t.name} ${name}`); continue; }
    forms.push({ folder: `${dex}/${sub}`, dir, name, tk });
  }
  // also catch folders on disk not listed in tracker
  if (isDir(speciesDir)) {
    for (const sub of fs.readdirSync(speciesDir)) {
      if (/^\d{4}$/.test(sub) && sub !== '0000' && !(t?.subgroups ?? {})[sub] && folderHasSprite(path.join(speciesDir, sub))) unmapped.push(`${dex}/${sub} (not in tracker)`);
    }
  }
  // Real formes first, then cosmetic formes (Unown-B, Gastrodon-East, ...) which Dex.species.all() omits.
  const cosmetic = (base?.cosmeticFormes ?? []).map((n) => Dex.species.get(n)).filter((s) => s?.exists && s.forme);
  const formSds = [...sds.filter((s) => s.forme), ...cosmetic].map((s) => ({ s, tk: toks(s.forme), j: toks(s.forme).join('') }));
  const claimed = new Set();
  const assign = (f, s, how) => { claimed.add(s.id); f.sd = s; f.id = s.id; mappingLog.push(`${f.folder} ${t?.name}/${f.name} -> ${s.id} [${how}]`); };
  // pass 1: exact
  for (const f of forms) {
    const j = f.tk.join('');
    const m = formSds.find((x) => !claimed.has(x.s.id) && x.j === j);
    if (m) assign(f, m.s, 'exact');
  }
  // pass 2: SC tokens start with SD tokens, leftover allowed
  for (const f of forms) {
    if (f.sd) continue;
    const ms = formSds.filter((x) => !claimed.has(x.s.id) && startsWithTokens(f.tk, x.tk) && f.tk.slice(x.tk.length).every((l) => PREFIX_LEFTOVER_OK.has(l)));
    ms.sort((a, b) => b.tk.length - a.tk.length);
    if (ms.length) assign(f, ms[0].s, 'prefix');
  }
  // pass 3: SD tokens start with SC tokens, unique among unclaimed
  for (const f of forms) {
    if (f.sd) continue;
    const ms = formSds.filter((x) => !claimed.has(x.s.id) && startsWithTokens(x.tk, f.tk));
    if (ms.length === 1) assign(f, ms[0].s, 'rev-prefix');
  }
  // pass 4: forme named relative to the base forme (Tatsugiri "Mega" -> "Curly-Mega")
  const baseFormeTk = base?.baseForme ? toks(base.baseForme) : null;
  for (const f of forms) {
    if (f.sd || !baseFormeTk) continue;
    const j = [...baseFormeTk, ...f.tk].join('');
    const m = formSds.find((x) => !claimed.has(x.s.id) && x.j === j);
    if (m) assign(f, m.s, 'base-forme');
  }
  for (const f of forms) {
    if (f.sd) candidates.push(f);
    else unmapped.push(`${f.folder} ${t?.name}/${f.name}`);
  }

  if (!candidates.length) continue;
  const spriteCredits = readCredits(path.join(SPRITE, dex, 'credits.txt'));
  const portraitCredits = readCredits(path.join(PORTRAIT, dex, 'credits.txt'));
  const credits = [...new Set([...spriteCredits, ...portraitCredits])];

  for (const c of candidates) {
    stats.xmlFiles++;
    const data = parseAnimData(path.join(c.dir, 'AnimData.xml'));
    const anims = resolveAnims(c.dir, c.folder, data);
    if (!anims) { noAnims.push(`${c.folder} -> ${c.id}`); continue; }
    let portrait;
    const pf = path.join(PORTRAIT, ...c.folder.split('/'), 'Normal.png');
    const pb = path.join(PORTRAIT, dex, 'Normal.png');
    if (exists(pf)) portrait = { src: pf };
    else if (exists(pb)) portrait = { src: pb };
    entries[c.id] = {
      id: c.id,
      name: c.sd.name,
      dex: num,
      folder: c.folder,
      anims,
      ...(portrait ? { portrait: `${c.folder}/portrait.png`, _portraitSrc: portrait.src } : {}),
      shadowSize: data.shadowSize,
      bodyH: bodyHeight(anims.Idle),
      ...(credits.length ? { credits } : {}),
      _spriteCredits: spriteCredits,
      _portraitCredits: portraitCredits,
    };
  }
}

// ───────────── copy files & write manifest ─────────────
let bytesCopied = 0, filesCopied = 0, filesSkipped = 0;
const copied = new Set();
function copy(src, relDest) {
  if (copied.has(relDest)) return;
  copied.add(relDest);
  const dest = path.join(OUT, ...relDest.split('/'));
  const size = fs.statSync(src).size;
  try { if (fs.statSync(dest).size === size) { filesSkipped++; return; } } catch { /* missing */ }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  bytesCopied += size;
  filesCopied++;
}

const species = {};
const creditLines = [];
for (const id of Object.keys(entries).sort((a, b) => entries[a].dex - entries[b].dex || a.localeCompare(b))) {
  const e = entries[id];
  const anims = {};
  for (const k of ANIM_KEYS) {
    const { _src, _w, _h, ...sheet } = e.anims[k];
    copy(_src, sheet.file);
    anims[k] = sheet;
  }
  if (e.portrait) copy(e._portraitSrc, e.portrait);
  const { _portraitSrc, _spriteCredits, _portraitCredits, ...rest } = e;
  species[id] = { ...rest, anims };
  creditLines.push(`${e.name} (${e.folder})\n  Sprite: ${_spriteCredits.join(', ') || 'unknown'}\n  Portrait: ${_portraitCredits.join(', ') || 'unknown'}`);
}

fs.mkdirSync(OUT, { recursive: true });
const manifest = { version: 1, generated: new Date().toISOString(), species };
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest));
fs.writeFileSync(
  path.join(OUT, 'CREDITS.txt'),
  [
    'Pokémon Mystery Dungeon sprites and portraits from PMDCollab SpriteCollab',
    'https://github.com/PMDCollab/SpriteCollab — licensed CC BY-NC 4.0 (see the repository LICENSE.md).',
    'Original PMD assets © Nintendo / Creatures / GAME FREAK / Spike Chunsoft. Pokémon © Nintendo.',
    'Credited artists per species (sprite credits for forms are inherited from the species folder):',
    '',
    ...creditLines,
    '',
  ].join('\n'),
);

// ───────────── summary ─────────────
const ids = new Set(Object.keys(species));
const baseNums = new Set(Object.values(species).map((e) => e.dex));
const missing = sdAll.filter((s) => !ids.has(s.id)).map((s) => s.id);
const missingBase = sdAll.filter((s) => !s.forme && !baseNums.has(s.num)).map((s) => s.id);
const verbose = process.env.SPRITES_VERBOSE;
console.log(`entries: ${ids.size}`);
console.log(`base species covered: ${baseNums.size} / 1025 (base species missing: ${missingBase.length}${missingBase.length ? ' — ' + missingBase.slice(0, 30).join(', ') : ''})`);
console.log(`Showdown species with no sprite: ${missing.length} — first 30: ${missing.slice(0, 30).join(', ')}`);
console.log(`files copied: ${filesCopied} (${(bytesCopied / 1048576).toFixed(2)} MiB), skipped (unchanged): ${filesSkipped}, total referenced: ${copied.size}`);
console.log(`sheet rows: ${JSON.stringify(stats.rows)}; CopyOf resolved: ${stats.copyOf} (chains >1: ${stats.copyOfDepth2}); bodyH decoded ${stats.bodyHDecoded}, fallback ${stats.bodyHFallback}`);
console.log(`form folders mapped: ${mappingLog.length}; excluded variants (altcolor/alternate/cutscene/beta/...): ${excluded.length}; unmapped usable: ${unmapped.length}; no Idle/Walk: ${noAnims.length}`);
if (stats.badSheets.length) console.log(`bad sheets (${stats.badSheets.length}): ${stats.badSheets.slice(0, 20).join('; ')}`);
if (stats.durMismatch.length) console.log(`durations/frames mismatch (${stats.durMismatch.length}): ${stats.durMismatch.slice(0, 20).join('; ')}`);
if (noAnims.length) console.log(`no Idle/Walk: ${noAnims.join('; ')}`);
console.log(`unmapped: ${unmapped.join('; ')}`);
if (verbose) { console.log('mapping:\n  ' + mappingLog.join('\n  ')); console.log('missing all:\n  ' + missing.join(', ')); }
