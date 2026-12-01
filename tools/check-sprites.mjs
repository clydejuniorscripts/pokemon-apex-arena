#!/usr/bin/env node
// Verify public/sprites/manifest.json: every referenced file exists and sheet geometry matches the PNG.
// Usage: node tools/check-sprites.mjs [public/sprites]
import fs from 'node:fs';
import path from 'node:path';
import { pngSize } from './png.mjs';

const DIR = process.argv[2] || 'public/sprites';
const KEYS = ['Idle', 'Walk', 'Attack', 'Shoot', 'Charge', 'Hurt', 'Faint', 'Hop'];
const m = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
const errors = [];
const err = (s) => { if (errors.length < 200) errors.push(s); else errors.length++; };
if (m.version !== 1) err('manifest version != 1');
let sheets = 0;
const sizeCache = new Map();
const size = (rel) => {
  if (!sizeCache.has(rel)) {
    const f = path.join(DIR, ...rel.split('/'));
    sizeCache.set(rel, fs.existsSync(f) ? pngSize(f) : null);
  }
  return sizeCache.get(rel);
};
for (const [id, e] of Object.entries(m.species)) {
  if (e.id !== id) err(`${id}: id mismatch ${e.id}`);
  for (const k of ['name', 'folder']) if (typeof e[k] !== 'string') err(`${id}: missing ${k}`);
  for (const k of ['dex', 'shadowSize', 'bodyH']) if (typeof e[k] !== 'number') err(`${id}: missing ${k}`);
  if (e.portrait && !size(e.portrait)) err(`${id}: portrait missing ${e.portrait}`);
  for (const k of KEYS) {
    const a = e.anims?.[k];
    if (!a) { err(`${id}: anim ${k} missing`); continue; }
    sheets++;
    if (a.file.includes('\\')) err(`${id}.${k}: backslash in path ${a.file}`);
    const s = size(a.file);
    if (!s) { err(`${id}.${k}: file missing ${a.file}`); continue; }
    if (a.frames * a.fw !== s.w) err(`${id}.${k}: frames*fw ${a.frames}*${a.fw} != width ${s.w} (${a.file})`);
    if (a.rows * a.fh !== s.h) err(`${id}.${k}: rows*fh ${a.rows}*${a.fh} != height ${s.h} (${a.file})`);
    if (a.rows !== 1 && a.rows !== 8) err(`${id}.${k}: rows ${a.rows}`);
    if (!Array.isArray(a.durations) || a.durations.length !== a.frames) err(`${id}.${k}: durations ${a.durations?.length} != frames ${a.frames}`);
    for (const f of ['hit', 'rush', 'ret']) if (a[f] !== undefined && (a[f] < 0 || a[f] >= a.frames)) err(`${id}.${k}: ${f}=${a[f]} out of range (frames ${a.frames})`);
  }
}
const n = Object.keys(m.species).length;
if (errors.length) {
  console.log(`FAIL: ${errors.length} problem(s) in ${n} entries / ${sheets} anim refs`);
  for (const e of errors.slice(0, 200)) console.log('  ' + e);
  process.exit(1);
}
console.log(`OK: ${n} entries, ${sheets} anim refs, ${sizeCache.size} distinct files verified`);
