// Arena themes + painter. Each arena is a hand-designed pixel-art map (src/render/maps/designs/*) painted
// once at half resolution (ARENA_PX = 2) and upscaled with nearest-neighbour. Paints are deterministic
// per (id, seed) and cached. Animated details (water shimmer, glows, flames, beams, fog…) and a
// foreground overlay (tree canopies, pillar tops) are drawn per frame via drawArenaAnimated /
// drawArenaForeground in WORLD coordinates.

import { build, buildFromBackdrop, drawAnim, drawFg, F, PX, type Built, type Design } from './maps/core';
import { DESIGNS } from './maps/designs';
import { arenaEra, type Era } from '../data/era';
import { paintCenterMark, type CenterMark } from './maps/mark';

export type ArenaKind = 'indoor' | 'outdoor' | 'cave' | 'stadium';
export type ArenaParticles = 'dust' | 'snow' | 'embers' | 'spores' | 'none' | 'leaves' | 'bubbles' | 'sparks' | 'petals' | 'ash' | 'stars' | 'rain';

export interface ArenaTheme {
  id: string;
  name: string;
  subtitle: string;
  kind: ArenaKind;
  era: Era;
  region: string;
  rock: [string, string, string]; // dark, mid, light (surroundings — legacy/fallback)
  floor: [string, string, string]; // dark, mid, light (battle floor — legacy/fallback)
  crack: string;
  rim: string; // accent / glowing edge colour
  crystal: [string, string] | null;
  ambient: string; // screen overlay tint
  particles: ArenaParticles;
  crowd: string[]; // spectator outfit colours (procedural fallback)
  /** fallback spectator overworld sheets (public/overworlds/<key>.png) */
  crowdKeys?: string[];
  /** world coords where spectators stand (feet), always outside FLOOR */
  crowdSpots: { x: number; y: number }[];
  /** world coords of the painted trainer pads (= TRAINER_POS) */
  trainerPads?: { x: number; y: number }[];
  /** battlefield centre markings baked into the background: 'lines' (half-way line + centre circles) or 'none' */
  centerMark: CenterMark;
  /** set once a generated backdrop (public/arenas/<id>-backdrop.png) has been loaded/painted for this arena */
  hasBackdrop?: boolean;
}

// ── spectator spot presets (world coords; feet positions) ──
const TOP = (xs: number[], y = 146) => xs.map((x) => ({ x, y }));
const BOT = (xs: number[], y = 686) => xs.map((x) => ({ x, y }));
const STD = [...TOP([170, 270, 370, 470, 810, 910, 1010, 1110]), ...BOT([170, 290, 410, 530, 750, 870, 990, 1110])];
const PADS = [{ x: 150, y: 415 }, { x: 1130, y: 415 }];

type Meta = Omit<ArenaTheme, 'era' | 'trainerPads' | 'rock' | 'floor' | 'crack' | 'crystal' | 'crowdSpots' | 'centerMark'> & {
  centerMark?: CenterMark;
  rock?: [string, string, string]; floor?: [string, string, string]; crack?: string; crystal?: [string, string] | null; crowdSpots?: { x: number; y: number }[];
};
/**
 * Centre markings per arena (default 'lines': half-way line + big and small centre circles in white paint).
 * Set 'none' for an arena whose generated backdrop already carries its own centre markings.
 */
const MARK_STYLE: Record<string, CenterMark> = {};
const A = (m: Meta): ArenaTheme => ({
  rock: ['#1d1830', '#3a3157', '#5d527f'],
  floor: ['#4a4560', '#5d5874', '#6f6a86'],
  crack: '#2e2a40',
  crystal: null,
  crowdSpots: STD,
  ...m,
  centerMark: m.centerMark ?? MARK_STYLE[m.id] ?? 'lines',
  era: arenaEra(m.id),
  trainerPads: PADS,
});

const R = {
  rocket: ['crowd-rocket-grunt-m', 'crowd-rocket-grunt-f', 'crowd-rocket-petrel', 'crowd-rocket-proton', 'crowd-rocket-ariana', 'crowd-rocket-archer'],
  league: ['crowd-ace-trainer-m', 'crowd-ace-trainer-f', 'crowd-cool-trainer-m', 'crowd-cool-trainer-f', 'crowd-veteran', 'crowd-gentleman'],
  fans: ['crowd-youngster', 'crowd-lass', 'crowd-poke-fan-m', 'crowd-poke-fan-f', 'crowd-camper', 'crowd-picnicker', 'crowd-beauty', 'crowd-gentleman'],
};

export const ARENAS: ArenaTheme[] = [
  // ───── old generation ─────
  A({ id: 'cerulean-cave', name: 'Cerulean Cave', subtitle: 'A sunken grotto of basalt columns and crystal spires', kind: 'cave', region: 'Kanto',
    rock: ['#0c0e16', '#20263a', '#3a3f4c'], floor: ['#3a3f4c', '#444a58', '#4e5464'], crack: '#0a0c12', crystal: ['#a8d8ff', '#e8f6ff'],
    rim: '#9fd0ff', ambient: 'rgba(40,80,140,0.10)', particles: 'dust', crowd: ['#2b2b33', '#3a3a44', '#7a1f2b', '#2b2b33'],
    crowdKeys: [...R.rocket, 'crowd-hiker', 'crowd-ruin-maniac'],
    crowdSpots: [...TOP([170, 270, 370, 460, 820, 910, 1010, 1110]), ...BOT([170, 290, 410, 530, 750, 870, 990, 1110])] }),
  A({ id: 'mt-silver', name: 'Mt. Silver Summit', subtitle: 'A wind-scoured summit under the aurora', kind: 'outdoor', region: 'Johto',
    rock: ['#0a0e1a', '#1e263c', '#2c3650'], floor: ['#26303e', '#2c3746', '#343f50'], crack: '#0e1420', crystal: ['#3aff9a', '#a86aff'],
    rim: '#8affc8', ambient: 'rgba(40,60,140,0.12)', particles: 'snow', crowd: ['#c0392b', '#2c3e50', '#d35400', '#34495e'],
    crowdKeys: ['crowd-hiker', 'crowd-skier-m', 'crowd-skier-f', 'crowd-boarder', 'crowd-ace-trainer-m', 'crowd-ace-trainer-f', 'crowd-black-belt', 'crowd-veteran'] }),
  A({ id: 'indigo-plateau', name: 'Indigo Plateau Stadium', subtitle: 'A clay court in an open mountain amphitheatre', kind: 'stadium', region: 'Kanto',
    rock: ['#9a7a4a', '#c8b48c', '#e4d2ac'], floor: ['#a8542e', '#b8623a', '#c87048'], crack: '#8a3a20',
    rim: '#f4ecda', ambient: 'rgba(255,220,170,0.05)', particles: 'dust', crowd: ['#e74c3c', '#3498db', '#f1c40f', '#9b59b6', '#1abc9c'],
    crowdKeys: R.fans,
    crowdSpots: [...TOP([150, 240, 330, 420, 860, 950, 1040, 1130]), ...BOT([150, 250, 350, 450, 550, 730, 830, 930, 1030, 1130])] }),
  A({ id: 'champion-room', name: "Champion's Room", subtitle: 'A candlelit hall of crimson herringbone and night windows', kind: 'indoor', region: 'Kanto',
    rock: ['#121014', '#2c2830', '#46404c'], floor: ['#6a141c', '#7e1c24', '#343032'], crack: '#0e0a0c',
    rim: '#c8a050', ambient: 'rgba(255,170,100,0.06)', particles: 'sparks', crowd: ['#7a1f2b', '#2b2b33', '#d9a93a', '#3a3a44'],
    crowdKeys: R.league,
    crowdSpots: [...TOP([150, 250, 350, 450, 830, 930, 1030, 1130]), ...BOT([150, 260, 370, 480, 800, 910, 1020, 1130])] }),
  A({ id: 'pallet-town', name: 'Pallet Town', subtitle: "Shades of your journey await — Oak's front lawn", kind: 'outdoor', region: 'Kanto',
    rock: ['#2f6b2a', '#4c9a3e', '#7cc45e'], floor: ['#5fae4b', '#6fbe58', '#86d06c'], crack: '#4c8f3c',
    rim: '#fff1b0', ambient: 'rgba(255,240,200,0.04)', particles: 'petals', crowd: ['#e74c3c', '#3498db', '#27ae60', '#f39c12'],
    crowdKeys: ['crowd-youngster', 'crowd-lass', 'crowd-camper', 'crowd-picnicker', 'crowd-gentleman', 'crowd-poke-fan-f'],
    crowdSpots: [...TOP([120, 220, 320, 960, 1060, 1160]), ...BOT([170, 290, 410, 530, 750, 870, 990, 1110])] }),
  A({ id: 'viridian-forest', name: 'Viridian Forest', subtitle: 'A natural maze — bugs rustle in the grass', kind: 'outdoor', region: 'Kanto',
    rock: ['#173a1f', '#25562b', '#3a7a3a'], floor: ['#7a5a36', '#8b6a42', '#9e7c50'], crack: '#5f4428',
    rim: '#d8f08a', ambient: 'rgba(40,90,30,0.10)', particles: 'leaves', crowd: ['#27ae60', '#f1c40f', '#8e6b3a', '#2c3e50'],
    crowdKeys: ['crowd-camper', 'crowd-picnicker', 'crowd-youngster', 'crowd-lass', 'crowd-hiker'] }),
  A({ id: 'pewter-gym', name: 'Pewter Gym', subtitle: "Brock's rock-hard battlefield", kind: 'indoor', region: 'Kanto',
    rock: ['#3a2a1e', '#5c4430', '#836248'], floor: ['#8c6a48', '#9c7a56', '#ae8c66'], crack: '#5c4430',
    rim: '#e8c890', ambient: 'rgba(120,80,40,0.06)', particles: 'dust', crowd: ['#8e6b3a', '#5c4430', '#2c3e50', '#c0392b'],
    crowdKeys: ['crowd-hiker', 'crowd-black-belt', 'crowd-camper', 'crowd-ruin-maniac', 'crowd-youngster'] }),
  A({ id: 'cerulean-gym', name: 'Cerulean Gym', subtitle: "Misty's poolside arena", kind: 'indoor', region: 'Kanto',
    rock: ['#1f5fb0', '#2f8fe8', '#7fd0ff'], floor: ['#9fd8f0', '#b8e6f7', '#d8f4ff'], crack: '#7fbcd8',
    rim: '#7fd0ff', ambient: 'rgba(80,170,255,0.05)', particles: 'bubbles', crowd: ['#3498db', '#e74c3c', '#f1c40f', '#ffffff'],
    crowdKeys: ['crowd-beauty', 'crowd-lass', 'crowd-picnicker', 'crowd-poke-fan-f', 'crowd-cool-trainer-f', 'crowd-youngster'] }),
  A({ id: 'vermilion-gym', name: 'Vermilion Gym', subtitle: 'Lt. Surge’s lightning-wired gym', kind: 'indoor', region: 'Kanto',
    rock: ['#2c3038', '#474d58', '#6b7380'], floor: ['#8a8f78', '#9ea38a', '#b4b89c'], crack: '#5e6352',
    rim: '#ffe14a', ambient: 'rgba(255,230,80,0.04)', particles: 'sparks', crowd: ['#f1c40f', '#2c3e50', '#7f8c8d', '#e67e22'],
    crowdKeys: ['crowd-worker', 'crowd-super-nerd', 'crowd-veteran', 'crowd-roughneck', 'crowd-gentleman'] }),
  A({ id: 'celadon-gym', name: 'Celadon Gym', subtitle: "Erika's greenhouse garden", kind: 'indoor', region: 'Kanto',
    rock: ['#1f4a26', '#2f6e36', '#4f9a4a'], floor: ['#6cb85a', '#7cc868', '#94d880'], crack: '#4f9a4a',
    rim: '#ffb3d9', ambient: 'rgba(255,200,230,0.05)', particles: 'petals', crowd: ['#e91e63', '#27ae60', '#f8bbd0', '#ffffff'],
    crowdKeys: ['crowd-beauty', 'crowd-lass', 'crowd-picnicker', 'crowd-poke-fan-f', 'crowd-cool-trainer-f'] }),
  A({ id: 'fuchsia-gym', name: 'Fuchsia Gym', subtitle: 'Invisible walls and poison mist — a ninja dojo', kind: 'indoor', region: 'Kanto',
    rock: ['#2a1a2e', '#44284a', '#64406a'], floor: ['#a8784a', '#b88a58', '#ca9e6a'], crack: '#7a5432',
    rim: '#c070ff', ambient: 'rgba(160,80,200,0.06)', particles: 'spores', crowd: ['#6c3483', '#2c3e50', '#884ea0', '#1b1b22'],
    crowdKeys: ['crowd-burglar', 'crowd-black-belt', 'crowd-veteran', 'crowd-cool-trainer-m', 'crowd-cool-trainer-f'] }),
  A({ id: 'saffron-gym', name: 'Saffron Gym', subtitle: "Sabrina's psychic warp-panel maze", kind: 'indoor', region: 'Kanto',
    rock: ['#24163a', '#3c2660', '#5a3c8a'], floor: ['#6a4a9a', '#7a58ac', '#8e6cc0'], crack: '#4a3270',
    rim: '#ff7af0', ambient: 'rgba(200,100,255,0.07)', particles: 'stars', crowd: ['#8e44ad', '#f1c40f', '#2c3e50', '#d35400'],
    crowdKeys: ['crowd-super-nerd', 'crowd-gentleman', 'crowd-beauty', 'crowd-cool-trainer-f', 'crowd-scientist-f'] }),
  A({ id: 'cinnabar-gym', name: 'Cinnabar Gym', subtitle: "Blaine's quiz-machine furnace", kind: 'indoor', region: 'Kanto',
    rock: ['#2a1414', '#4d2420', '#733a2c'], floor: ['#6a3a2e', '#7c4838', '#905846'], crack: '#3a1e18',
    rim: '#ff7a2f', ambient: 'rgba(255,100,30,0.06)', particles: 'embers', crowd: ['#c0392b', '#2b2b33', '#e67e22', '#7f8c8d'],
    crowdKeys: ['crowd-scientist-m', 'crowd-scientist-f', 'crowd-super-nerd', 'crowd-firebreather', 'crowd-burglar'] }),
  A({ id: 'cinnabar-volcano', name: 'Cinnabar Volcano', subtitle: 'Magma pools bubble at the edges', kind: 'outdoor', region: 'Kanto',
    rock: ['#2a1414', '#4d2420', '#733a2c'], floor: ['#5b3b33', '#6c4a40', '#7e5a4d'], crack: '#3a221d', crystal: ['#ff5a1f', '#ffd27a'],
    rim: '#ff7a2f', ambient: 'rgba(255,90,30,0.08)', particles: 'embers', crowd: ['#2b2b33', '#8e2d1f', '#3a3a44', '#c0392b'],
    crowdKeys: ['crowd-scientist-m', 'crowd-scientist-f', 'crowd-burglar', 'crowd-firebreather', 'crowd-hiker', 'crowd-super-nerd', 'crowd-roughneck', 'crowd-worker'] }),
  A({ id: 'viridian-gym', name: 'Viridian Gym', subtitle: "Giovanni's spinner-tile lair", kind: 'indoor', region: 'Kanto',
    rock: ['#141418', '#24242c', '#3a3a46'], floor: ['#3a3a44', '#46464f', '#55555f'], crack: '#25252c',
    rim: '#ff3a3a', ambient: 'rgba(120,20,20,0.06)', particles: 'dust', crowd: ['#2b2b33', '#7a1f2b', '#3a3a44'],
    crowdKeys: [...R.rocket, 'crowd-black-belt'] }),
  A({ id: 'mt-moon', name: 'Mt. Moon', subtitle: 'Moon Stones glow among the fossils', kind: 'cave', region: 'Kanto',
    rock: ['#2a1c14', '#4a3424', '#6e5038'], floor: ['#8a6c4c', '#9a7a58', '#ac8c68'], crack: '#5a4430', crystal: ['#d8e0ff', '#ffffff'],
    rim: '#f2e8b0', ambient: 'rgba(120,90,60,0.08)', particles: 'dust', crowd: ['#2b2b33', '#7a1f2b', '#8e6b3a'],
    crowdKeys: ['crowd-rocket-grunt-m', 'crowd-rocket-grunt-f', 'crowd-super-nerd', 'crowd-hiker', 'crowd-ruin-maniac'] }),
  A({ id: 'victory-road', name: 'Victory Road', subtitle: 'Strength boulders and the last climb', kind: 'cave', region: 'Kanto',
    rock: ['#22201c', '#3c3830', '#5c564a'], floor: ['#7a7060', '#8a806e', '#9c927e'], crack: '#4c463a',
    rim: '#e0d0a0', ambient: 'rgba(90,80,60,0.08)', particles: 'dust', crowd: ['#8e6b3a', '#2c3e50', '#c0392b'],
    crowdKeys: ['crowd-black-belt', 'crowd-hiker', 'crowd-ace-trainer-m', 'crowd-ace-trainer-f', 'crowd-battle-girl', 'crowd-veteran'] }),
  A({ id: 'seafoam-islands', name: 'Seafoam Islands', subtitle: 'Frozen currents beneath the sea', kind: 'cave', region: 'Kanto',
    rock: ['#1a2a44', '#2c4468', '#4a6a94'], floor: ['#a8d4ec', '#bfe2f4', '#dcf2fc'], crack: '#7ab0d0', crystal: ['#9fe8ff', '#ffffff'],
    rim: '#bff4ff', ambient: 'rgba(120,200,255,0.08)', particles: 'snow', crowd: ['#2980b9', '#ecf0f1', '#34495e'],
    crowdKeys: ['crowd-skier-m', 'crowd-skier-f', 'crowd-boarder', 'crowd-hiker', 'crowd-cool-trainer-m', 'crowd-cool-trainer-f'] }),
  A({ id: 'pokemon-tower', name: 'Pokémon Tower', subtitle: 'Lavender Town’s haunted resting place', kind: 'indoor', region: 'Kanto',
    rock: ['#1e1a2a', '#342c48', '#4c4266'], floor: ['#5a5470', '#686280', '#787292'], crack: '#3a3450',
    rim: '#b07aff', ambient: 'rgba(100,60,160,0.12)', particles: 'ash', crowd: ['#4a3a5a', '#2b2b33', '#7a6a8a'],
    crowdKeys: ['crowd-super-nerd', 'crowd-gentleman', 'crowd-veteran', 'crowd-beauty', 'crowd-ruin-maniac'] }),
  A({ id: 'power-plant', name: 'Power Plant', subtitle: 'Generators thrum — Zapdos is near', kind: 'indoor', region: 'Kanto',
    rock: ['#1e2228', '#323842', '#4c5462'], floor: ['#5c6470', '#6a7380', '#7c8592'], crack: '#3c434e',
    rim: '#ffe14a', ambient: 'rgba(255,230,80,0.05)', particles: 'sparks', crowd: ['#f1c40f', '#7f8c8d', '#2c3e50'],
    crowdKeys: ['crowd-scientist-m', 'crowd-scientist-f', 'crowd-worker', 'crowd-super-nerd', 'crowd-roughneck'] }),
  A({ id: 'safari-zone', name: 'Safari Zone', subtitle: 'Wild savanna — mind the Tauros', kind: 'outdoor', region: 'Kanto',
    rock: ['#4a5a24', '#6a7c34', '#8ea04a'], floor: ['#c8a868', '#d4b678', '#e0c68c'], crack: '#a48850',
    rim: '#ffe9a0', ambient: 'rgba(255,220,140,0.05)', particles: 'leaves', crowd: ['#c8a868', '#27ae60', '#8e6b3a', '#e67e22'],
    crowdKeys: ['crowd-camper', 'crowd-picnicker', 'crowd-hiker', 'crowd-youngster', 'crowd-gentleman', 'crowd-poke-fan-m'] }),
  A({ id: 'dragons-den', name: "Dragon's Den", subtitle: 'A sacred shrine on still dark water', kind: 'cave', region: 'Johto',
    rock: ['#0e1e24', '#1a343e', '#2c5260'], floor: ['#5a6a70', '#68787e', '#7a8a90'], crack: '#3a484e', crystal: ['#7af0d8', '#d8fff4'],
    rim: '#7af0d8', ambient: 'rgba(40,140,140,0.08)', particles: 'bubbles', crowd: ['#2c3e50', '#16a085', '#1b1b22'],
    crowdKeys: ['crowd-ace-trainer-m', 'crowd-ace-trainer-f', 'crowd-veteran', 'crowd-cool-trainer-m', 'crowd-black-belt'] }),
  A({ id: 'ecruteak-tower', name: 'Burned Tower', subtitle: 'Charred beams over the legendary beasts’ basement', kind: 'indoor', region: 'Johto',
    rock: ['#1a1210', '#2e201a', '#4a3428'], floor: ['#5a4232', '#6a4e3c', '#7c5e48'], crack: '#2a1c14',
    rim: '#ff9a4a', ambient: 'rgba(120,60,30,0.10)', particles: 'ash', crowd: ['#2b2b33', '#5a3b22', '#7a6a5a'],
    crowdKeys: ['crowd-super-nerd', 'crowd-ruin-maniac', 'crowd-firebreather', 'crowd-gentleman', 'crowd-burglar'] }),
  A({ id: 'spear-pillar', name: 'Spear Pillar', subtitle: 'Ancient ruins above the clouds — time and space bend', kind: 'outdoor', region: 'Sinnoh',
    rock: ['#0e0a24', '#1e1648', '#3a2c78'], floor: ['#a8a490', '#bab6a2', '#ccc8b4'], crack: '#7c7866', crystal: ['#8ab4ff', '#e8f0ff'],
    rim: '#b8d0ff', ambient: 'rgba(80,60,200,0.08)', particles: 'stars', crowd: ['#3a3a8a', '#e8e8f0', '#2b2b33'],
    crowdKeys: ['crowd-ruin-maniac', 'crowd-ace-trainer-m', 'crowd-ace-trainer-f', 'crowd-veteran', 'crowd-hiker'],
    crowdSpots: [...TOP([170, 280, 390, 890, 1000, 1110]), ...BOT([200, 330, 460, 820, 950, 1080])] }),
  A({ id: 'meteor-falls', name: 'Meteor Falls', subtitle: 'A sun-baked canyon strewn with fallen stars', kind: 'outdoor', region: 'Hoenn',
    rock: ['#7a2a1a', '#b8542e', '#d88a50'], floor: ['#c08848', '#d09a58', '#e8bc80'], crack: '#8a5a2a', crystal: null,
    rim: '#ffd8a0', ambient: 'rgba(255,190,120,0.06)', particles: 'dust', crowd: ['#2c3e50', '#8e44ad', '#7f8c8d'],
    crowdKeys: ['crowd-hiker', 'crowd-ruin-maniac', 'crowd-ace-trainer-m', 'crowd-ace-trainer-f', 'crowd-veteran'] }),
  A({ id: 'mt-pyre', name: 'Mt. Pyre Summit', subtitle: 'A mountaintop shrine courtyard at sunset', kind: 'outdoor', region: 'Hoenn',
    rock: ['#3a5a2a', '#8a8478', '#aaa498'], floor: ['#8a8070', '#968c7a', '#a49a86'], crack: '#3a6a2a',
    rim: '#ffb070', ambient: 'rgba(255,140,80,0.08)', particles: 'leaves', crowd: ['#4a3a5a', '#2b2b33', '#7a8a8a'],
    crowdKeys: ['crowd-super-nerd', 'crowd-gentleman', 'crowd-veteran', 'crowd-beauty', 'crowd-ruin-maniac', 'crowd-hiker'] }),
  A({ id: 'sinnoh-champion-room', name: "Sinnoh Champion's Room", subtitle: 'A moonlit observatory beneath a glass dome', kind: 'indoor', region: 'Sinnoh',
    rock: ['#1a120c', '#3a2a1e', '#4e3a2a'], floor: ['#262a34', '#2c303a', '#323642'], crack: '#1a1d24',
    rim: '#c8d8ff', ambient: 'rgba(120,150,255,0.06)', particles: 'stars', crowd: ['#2c3e50', '#ecf0f1', '#16a085'],
    crowdKeys: R.league }),
  // ───── famous outdoor areas (old era) ─────
  A({ id: 'route-1', name: "Route 1", subtitle: "A gentle meadow where every journey starts", kind: 'outdoor', region: 'Kanto',
    rock: ['#4c9a3e','#5aac48','#6abc56'], floor: ['#68b654','#78c462','#9edc84'], crack: '#4c9a3e',
    rim: '#fff1b0', ambient: 'rgba(255,245,200,0.04)', particles: 'leaves', crowd: ['#27ae60','#e74c3c','#3498db'],
    crowdKeys: ['crowd-youngster','crowd-lass','crowd-camper','crowd-picnicker','crowd-poke-fan-m','crowd-poke-fan-f'] }),
  A({ id: 'nugget-bridge', name: "Nugget Bridge", subtitle: "A timber bridge over a rushing river", kind: 'outdoor', region: 'Kanto',
    rock: ['#1a5a7a','#2a7a9a','#7ac8e0'], floor: ['#9a6c42','#a87a4e','#b88a5a'], crack: '#1a5a7a',
    rim: '#e8f8ff', ambient: 'rgba(200,230,255,0.04)', particles: 'bubbles', crowd: ['#e67e22','#2c3e50','#27ae60'],
    crowdKeys: ['crowd-youngster','crowd-lass','crowd-camper','crowd-cool-trainer-m','crowd-cool-trainer-f'] }),
  A({ id: 'vermilion-harbor', name: "Vermilion Harbor", subtitle: "A stone quay beside a moored ocean liner", kind: 'outdoor', region: 'Kanto',
    rock: ['#5a5650','#8a847a','#bab2a4'], floor: ['#8a847a','#968f84','#a29a8e'], crack: '#5a5650',
    rim: '#fff2b0', ambient: 'rgba(220,235,255,0.04)', particles: 'none', crowd: ['#2c3e50','#ecf0f1','#c0392b'],
    crowdKeys: ['crowd-worker','crowd-gentleman','crowd-beauty','crowd-roughneck','crowd-poke-fan-m'] }),
  A({ id: 'cycling-road', name: "Cycling Road", subtitle: "A seaside highway deck at sunset", kind: 'outdoor', region: 'Kanto',
    rock: ['#3a3a7a','#5a4a8a','#c87a7a'], floor: ['#2e2c34','#34323a','#3c3a42'], crack: '#3a3a7a',
    rim: '#ffb070', ambient: 'rgba(255,140,90,0.08)', particles: 'dust', crowd: ['#e67e22','#2c3e50','#9b59b6'],
    crowdKeys: ['crowd-roughneck','crowd-boarder','crowd-cool-trainer-m','crowd-cool-trainer-f','crowd-youngster'] }),
  A({ id: 'cinnabar-beach', name: "Cinnabar Beach", subtitle: "Black volcanic sand under a smoking cone", kind: 'outdoor', region: 'Kanto',
    rock: ['#1a1618','#2a2224','#3a3434'], floor: ['#2a2628','#36322f','#443e3a'], crack: '#1a1618',
    rim: '#ff9a5a', ambient: 'rgba(255,140,80,0.05)', particles: 'ash', crowd: ['#c0392b','#2b2b33','#e67e22'],
    crowdKeys: ['crowd-firebreather','crowd-scientist-m','crowd-picnicker','crowd-hiker','crowd-beauty'] }),
  A({ id: 'route-119', name: "Route 119 Rainforest", subtitle: "A rain-soaked jungle clearing by a waterfall", kind: 'outdoor', region: 'Hoenn',
    rock: ['#1e4a1e','#285a26','#326a30'], floor: ['#4a3e28','#5a4c32','#7a6a48'], crack: '#1e4a1e',
    rim: '#c8e0f0', ambient: 'rgba(40,80,70,0.12)', particles: 'rain', crowd: ['#27ae60','#2c3e50','#16a085'],
    crowdKeys: ['crowd-camper','crowd-picnicker','crowd-hiker','crowd-ruin-maniac','crowd-youngster'] }),
  A({ id: 'sootopolis-crater', name: "Sootopolis Crater", subtitle: "A white plaza at the bottom of a sea crater", kind: 'outdoor', region: 'Hoenn',
    rock: ['#6a5a50','#7a6a5e','#8a7a6c'], floor: ['#dcdcd8','#ececea','#fafaf8'], crack: '#6a5a50',
    rim: '#8ac0ff', ambient: 'rgba(120,170,255,0.05)', particles: 'bubbles', crowd: ['#ecf0f1','#2980b9','#2c3e50'],
    crowdKeys: ['crowd-gentleman','crowd-beauty','crowd-ace-trainer-m','crowd-ace-trainer-f','crowd-veteran'] }),
  A({ id: 'mt-chimney', name: "Mt. Chimney Summit", subtitle: "An ash-grey plateau on a glowing crater rim", kind: 'outdoor', region: 'Hoenn',
    rock: ['#1a1414','#3a3230','#524640'], floor: ['#6a6662','#7a7672','#8a8682'], crack: '#1a1414',
    rim: '#ff7a2a', ambient: 'rgba(255,110,50,0.07)', particles: 'ash', crowd: ['#2b2b33','#c0392b','#7f8c8d'],
    crowdKeys: ['crowd-hiker','crowd-firebreather','crowd-scientist-f','crowd-roughneck','crowd-worker'] }),
  A({ id: 'lake-verity', name: "Lake Verity", subtitle: "A misty lakeshore meadow at dawn", kind: 'outdoor', region: 'Sinnoh',
    rock: ['#3a5a7a','#4a7a9a','#a8c8e0'], floor: ['#5a8a4a','#6a9a54','#7aaa60'], crack: '#3a5a7a',
    rim: '#f0e0f0', ambient: 'rgba(255,200,220,0.06)', particles: 'spores', crowd: ['#9b59b6','#ecf0f1','#27ae60'],
    crowdKeys: ['crowd-camper','crowd-picnicker','crowd-lass','crowd-youngster','crowd-ruin-maniac'] }),
  A({ id: 'snowpoint-temple', name: "Snowpoint Temple Grounds", subtitle: "A snowy shrine courtyard beneath a grand gate", kind: 'outdoor', region: 'Sinnoh',
    rock: ['#a8c4dc','#c4dae8','#dae8f4'], floor: ['#b8c4d0','#c8d4e0','#d8e2ec'], crack: '#a8c4dc',
    rim: '#bff4ff', ambient: 'rgba(150,200,255,0.08)', particles: 'snow', crowd: ['#2980b9','#ecf0f1','#34495e'],
    crowdKeys: ['crowd-skier-m','crowd-skier-f','crowd-boarder','crowd-ace-trainer-m','crowd-ace-trainer-f'] }),
  // ───── Johto Journey (story mode, SoulGold) ─────
  A({ id: 'violet-gym', name: "Violet Gym", subtitle: "A wooden tower open to the sky — mind the gaps", kind: 'indoor', region: 'Johto',
    rock: ['#3a2414','#8a5e36','#ac7e4e'], floor: ['#a8784a','#b88a58','#ca9e6a'], crack: '#3a2414',
    rim: '#a8e0ff', ambient: 'rgba(200,230,255,0.05)', particles: 'leaves', crowd: ['#8e6b3a','#3498db','#ecf0f1'],
    crowdKeys: ['crowd-youngster','crowd-camper','crowd-gentleman','crowd-cool-trainer-m','crowd-lass'] }),
  A({ id: 'azalea-gym', name: "Azalea Gym", subtitle: "A buzzing greenhouse of vines and webs", kind: 'indoor', region: 'Johto',
    rock: ['#2a5a2a','#3e783e','#62a050'], floor: ['#4a7a3a','#5a8a44','#6a9a50'], crack: '#2a5a2a',
    rim: '#b8ff7a', ambient: 'rgba(120,200,80,0.06)', particles: 'spores', crowd: ['#27ae60','#f1c40f','#8e6b3a'],
    crowdKeys: ['crowd-camper','crowd-picnicker','crowd-youngster','crowd-lass','crowd-super-nerd'] }),
  A({ id: 'goldenrod-gym', name: "Goldenrod Gym", subtitle: "Pink tiles, flower mazes and bright lights", kind: 'indoor', region: 'Johto',
    rock: ['#e8a0b8','#f0b0c4','#f8c0d0'], floor: ['#f0b8c8','#f8c8d6','#ffd8e4'], crack: '#e8a0b8',
    rim: '#ff9ac8', ambient: 'rgba(255,180,210,0.05)', particles: 'petals', crowd: ['#e91e63','#f8bbd0','#ffffff'],
    crowdKeys: ['crowd-beauty','crowd-lass','crowd-poke-fan-f','crowd-picnicker','crowd-cool-trainer-f'] }),
  A({ id: 'ecruteak-gym', name: "Ecruteak Gym", subtitle: "A narrow path through the dark — candles float in the void", kind: 'indoor', region: 'Johto',
    rock: ['#05030a','#241a34','#463a60'], floor: ['#3a2a50','#44325e','#4e3a6a'], crack: '#05030a',
    rim: '#b07aff', ambient: 'rgba(90,50,160,0.14)', particles: 'ash', crowd: ['#4a3a5a','#2b2b33','#7a6a8a'],
    crowdKeys: ['crowd-super-nerd','crowd-gentleman','crowd-beauty','crowd-ruin-maniac'] }),
  A({ id: 'cianwood-gym', name: "Cianwood Gym", subtitle: "A seaside dojo under a roaring waterfall", kind: 'indoor', region: 'Johto',
    rock: ['#4a2e18','#a8784a','#ca9e6a'], floor: ['#9a9a5a','#aaa866','#b8b674'], crack: '#4a2e18',
    rim: '#8ad0f8', ambient: 'rgba(120,180,230,0.05)', particles: 'bubbles', crowd: ['#c0392b','#ecf0f1','#2c3e50'],
    crowdKeys: ['crowd-black-belt','crowd-battle-girl','crowd-hiker','crowd-roughneck','crowd-veteran'] }),
  A({ id: 'olivine-gym', name: "Olivine Gym", subtitle: "Polished steel, gears and cold blue light", kind: 'indoor', region: 'Johto',
    rock: ['#2a303a','#545c6a','#9aa4b4'], floor: ['#8a94a4','#98a2b2','#a8b2c0'], crack: '#2a303a',
    rim: '#5ab0ff', ambient: 'rgba(120,170,255,0.05)', particles: 'sparks', crowd: ['#7f8c8d','#2c3e50','#3498db'],
    crowdKeys: ['crowd-gentleman','crowd-worker','crowd-scientist-m','crowd-cool-trainer-m','crowd-cool-trainer-f'] }),
  A({ id: 'mahogany-gym', name: "Mahogany Gym", subtitle: "Slick ice, icicles and frozen statues", kind: 'indoor', region: 'Johto',
    rock: ['#6aa0c8','#8abcdc','#b4dcf0'], floor: ['#b4dcf2','#d0ecfa','#ffffff'], crack: '#6aa0c8',
    rim: '#bff4ff', ambient: 'rgba(150,210,255,0.08)', particles: 'snow', crowd: ['#2980b9','#ecf0f1','#34495e'],
    crowdKeys: ['crowd-skier-m','crowd-skier-f','crowd-boarder','crowd-cool-trainer-m','crowd-cool-trainer-f'] }),
  A({ id: 'blackthorn-gym', name: "Blackthorn Gym", subtitle: "Dragon scales in stone, lava at the edges", kind: 'indoor', region: 'Johto',
    rock: ['#140c0c','#342424','#5a4040'], floor: ['#3a3436','#464042','#524c4e'], crack: '#140c0c',
    rim: '#ff7a2f', ambient: 'rgba(255,90,30,0.07)', particles: 'embers', crowd: ['#c0392b','#2b2b33','#d35400'],
    crowdKeys: ['crowd-ace-trainer-m','crowd-ace-trainer-f','crowd-veteran','crowd-black-belt','crowd-cool-trainer-m'] }),
  A({ id: 'sprout-tower', name: "Sprout Tower", subtitle: "An old pagoda that sways around its great pillar", kind: 'indoor', region: 'Johto',
    rock: ['#2a1a0c','#765432','#82603a'], floor: ['#8a6038','#9a6c42','#aa7c50'], crack: '#2a1a0c',
    rim: '#ffb060', ambient: 'rgba(160,110,60,0.08)', particles: 'dust', crowd: ['#5a3b22','#2b2b33','#8e6b3a'],
    crowdKeys: ['crowd-super-nerd','crowd-gentleman','crowd-veteran','crowd-ruin-maniac','crowd-youngster'] }),
  A({ id: 'union-cave', name: "Union Cave", subtitle: "Damp rock tunnels under the route", kind: 'cave', region: 'Johto',
    rock: ['#14100c','#3c342c','#625646'], floor: ['#6e6458','#7a7064','#887e70'], crack: '#14100c',
    rim: '#c8e0f0', ambient: 'rgba(90,80,70,0.08)', particles: 'dust', crowd: ['#8e6b3a','#2c3e50','#7f8c8d'],
    crowdKeys: ['crowd-hiker','crowd-super-nerd','crowd-camper','crowd-ruin-maniac','crowd-roughneck'] }),
  A({ id: 'slowpoke-well', name: "Slowpoke Well", subtitle: "A dripping well of mossy brick and puddles", kind: 'cave', region: 'Johto',
    rock: ['#101414','#323e38','#4e5e52'], floor: ['#3a4240','#424a48','#4c5452'], crack: '#101414',
    rim: '#9ac8c8', ambient: 'rgba(60,110,110,0.10)', particles: 'bubbles', crowd: ['#2b2b33','#7a1f2b','#16a085'],
    crowdKeys: ['crowd-rocket-grunt-m','crowd-rocket-grunt-f','crowd-hiker','crowd-super-nerd','crowd-camper'] }),
  A({ id: 'ilex-forest', name: "Ilex Forest", subtitle: "A dim, misty forest around an old shrine", kind: 'outdoor', region: 'Johto',
    rock: ['#0e2a12','#1e3e1e','#2e5a2a'], floor: ['#2e5a2a','#386634','#42723c'], crack: '#0e2a12',
    rim: '#6affe0', ambient: 'rgba(30,70,30,0.14)', particles: 'leaves', crowd: ['#27ae60','#8e6b3a','#2c3e50'],
    crowdKeys: ['crowd-camper','crowd-picnicker','crowd-youngster','crowd-hiker','crowd-lass'] }),
  A({ id: 'national-park', name: "National Park", subtitle: "Sunny lawns, flower beds and a fountain", kind: 'outdoor', region: 'Johto',
    rock: ['#3e8a34','#4a9a3e','#58a84a'], floor: ['#5aac48','#6abc56','#94d878'], crack: '#3e8a34',
    rim: '#fff1b0', ambient: 'rgba(255,245,200,0.04)', particles: 'petals', crowd: ['#e74c3c','#3498db','#f1c40f','#27ae60'],
    crowdKeys: ['crowd-youngster','crowd-lass','crowd-camper','crowd-picnicker','crowd-poke-fan-m','crowd-poke-fan-f'] }),
  A({ id: 'lake-of-rage', name: "Lake of Rage", subtitle: "A grey-sky lakeshore where something stirs", kind: 'outdoor', region: 'Johto',
    rock: ['#1a4a7a','#2a6a9a','#7ab0d8'], floor: ['#6a8a54','#b8b08a','#c8c09a'], crack: '#1a4a7a',
    rim: '#e8f4ff', ambient: 'rgba(120,140,170,0.10)', particles: 'bubbles', crowd: ['#2c3e50','#e74c3c','#7f8c8d'],
    crowdKeys: ['crowd-camper','crowd-hiker','crowd-cool-trainer-m','crowd-cool-trainer-f','crowd-gentleman'] }),
  A({ id: 'rocket-hideout', name: "Rocket Hideout", subtitle: "A secret base under the shop — alarms blaring", kind: 'indoor', region: 'Johto',
    rock: ['#0e1014','#2a2d34','#5a5e68'], floor: ['#3a3e46','#42464e','#4c5058'], crack: '#0e1014',
    rim: '#ff3a3a', ambient: 'rgba(120,10,10,0.08)', particles: 'sparks', crowd: ['#2b2b33','#7a1f2b','#3a3a44'],
    crowdKeys: ['crowd-rocket-grunt-m','crowd-rocket-grunt-f','crowd-rocket-petrel','crowd-rocket-proton','crowd-rocket-ariana','crowd-rocket-archer'] }),
  A({ id: 'ice-path', name: "Ice Path", subtitle: "Frozen tunnels and a waterfall turned to ice", kind: 'cave', region: 'Johto',
    rock: ['#0e1a2e','#344e74','#6a88b0'], floor: ['#c0e2f6','#d8f0fc','#ffffff'], crack: '#0e1a2e',
    rim: '#bff4ff', ambient: 'rgba(120,200,255,0.08)', particles: 'snow', crowd: ['#2980b9','#ecf0f1','#34495e'],
    crowdKeys: ['crowd-skier-m','crowd-skier-f','crowd-boarder','crowd-hiker','crowd-black-belt'] }),
  A({ id: 'whirl-islands', name: "Whirl Islands", subtitle: "A sea cave ringed by churning whirlpools", kind: 'cave', region: 'Johto',
    rock: ['#06101e','#1a3050','#36547e'], floor: ['#46565e','#4e5e66','#58686e'], crack: '#06101e',
    rim: '#d8ecff', ambient: 'rgba(40,80,160,0.10)', particles: 'bubbles', crowd: ['#2c3e50','#16a085','#ecf0f1'],
    crowdKeys: ['crowd-cool-trainer-m','crowd-cool-trainer-f','crowd-hiker','crowd-veteran','crowd-ace-trainer-m'] }),
  A({ id: 'tin-tower', name: "Tin Tower", subtitle: "Gold and lacquer at the top of the world", kind: 'indoor', region: 'Johto',
    rock: ['#6a4a10','#d8a83a','#e8bc50'], floor: ['#b8402a','#c84e34','#d8603e'], crack: '#6a4a10',
    rim: '#ffd86a', ambient: 'rgba(255,220,150,0.05)', particles: 'stars', crowd: ['#d9a93a','#c0392b','#ecf0f1'],
    crowdKeys: ['crowd-gentleman','crowd-veteran','crowd-ruin-maniac','crowd-ace-trainer-m','crowd-ace-trainer-f'] }),
  A({ id: 'route-grass', name: "Johto Route", subtitle: "A sunny route — tall grass rustles nearby", kind: 'outdoor', region: 'Johto',
    rock: ['#4c9a3e','#5aac48','#6abc56'], floor: ['#68b654','#78c462','#9edc84'], crack: '#4c9a3e',
    rim: '#fff1b0', ambient: 'rgba(255,245,200,0.04)', particles: 'leaves', crowd: ['#27ae60','#e74c3c','#3498db'],
    crowdKeys: ['crowd-youngster','crowd-lass','crowd-camper','crowd-picnicker','crowd-poke-fan-m','crowd-poke-fan-f'] }),
  A({ id: 'route-coast', name: "Coastal Route", subtitle: "Sand, palms and the open sea", kind: 'outdoor', region: 'Johto',
    rock: ['#ccb27a','#d8be88','#e4cc98'], floor: ['#d8c08a','#e4cc96','#f0dcae'], crack: '#ccb27a',
    rim: '#ffffff', ambient: 'rgba(255,240,200,0.04)', particles: 'bubbles', crowd: ['#3498db','#f1c40f','#e67e22'],
    crowdKeys: ['crowd-camper','crowd-picnicker','crowd-beauty','crowd-youngster','crowd-poke-fan-m'] }),
  A({ id: 'johto-league', name: "Johto League", subtitle: "Dark marble and firelight before the Elite Four", kind: 'indoor', region: 'Johto',
    rock: ['#16141c','#26242e','#4c4856'], floor: ['#2e2a36','#3a3644','#6a6478'], crack: '#16141c',
    rim: '#e8c050', ambient: 'rgba(255,200,120,0.05)', particles: 'sparks', crowd: ['#5a1a8a','#2b2b33','#d9a93a'],
    crowdKeys: ['crowd-ace-trainer-m','crowd-ace-trainer-f','crowd-cool-trainer-m','crowd-cool-trainer-f','crowd-veteran','crowd-gentleman'] }),
  // ───── new generation ─────
  A({ id: 'ns-castle', name: "N's Castle", subtitle: 'A clockwork throne hall of brass gears and velvet', kind: 'indoor', region: 'Unova',
    rock: ['#24141a', '#2c1a22', '#34202a'], floor: ['#3a2214', '#462a1a', '#523220'], crack: '#140c08',
    rim: '#d8b04a', ambient: 'rgba(160,90,200,0.06)', particles: 'sparks', crowd: ['#ecf0f1', '#2c3e50', '#6c3483'],
    crowdKeys: ['crowd-gentleman', 'crowd-veteran', 'crowd-ace-trainer-m', 'crowd-ace-trainer-f'] }),
  A({ id: 'unova-league', name: 'Unova League', subtitle: "The Champion's chamber atop the League", kind: 'indoor', region: 'Unova',
    rock: ['#1a1428', '#2c2244', '#443466'], floor: ['#d8d0e8', '#e6e0f2', '#f4f0fa'], crack: '#a89cc0',
    rim: '#f2d36a', ambient: 'rgba(180,140,255,0.05)', particles: 'sparks', crowd: ['#6c3483', '#f1c40f', '#2c3e50'],
    crowdKeys: R.league }),
  A({ id: 'nimbasa-gym', name: 'Nimbasa Gym', subtitle: "Elesa's neon runway — strike a pose", kind: 'indoor', region: 'Unova',
    rock: ['#0c0a18', '#1a1630', '#2c264c'], floor: ['#22203a', '#2c2848', '#38345a'], crack: '#14122a',
    rim: '#ffe24a', ambient: 'rgba(255,220,80,0.04)', particles: 'sparks', crowd: ['#f1c40f', '#e91e63', '#00bcd4', '#ffffff'],
    crowdKeys: ['crowd-beauty', 'crowd-poke-fan-f', 'crowd-poke-fan-m', 'crowd-lass', 'crowd-cool-trainer-f'] }),
  A({ id: 'prism-tower', name: 'Prism Tower', subtitle: 'Lumiose Gym — the city’s electric heart', kind: 'indoor', region: 'Kalos',
    rock: ['#0a1020', '#141e38', '#223258'], floor: ['#1e3050', '#263a60', '#304872'], crack: '#101c34',
    rim: '#5ae0ff', ambient: 'rgba(80,200,255,0.05)', particles: 'sparks', crowd: ['#00bcd4', '#f1c40f', '#2c3e50'],
    crowdKeys: ['crowd-scientist-m', 'crowd-super-nerd', 'crowd-worker', 'crowd-poke-fan-m'] }),
  A({ id: 'mount-lanakila', name: 'Mount Lanakila', subtitle: 'Alola League summit — snow under a tropical sky', kind: 'outdoor', region: 'Alola',
    rock: ['#3a4c6a', '#5a7092', '#8aa2c2'], floor: ['#c8dcec', '#dae8f4', '#eef6fc'], crack: '#98b4cc', crystal: ['#9fe8ff', '#ffffff'],
    rim: '#9fe8ff', ambient: 'rgba(150,220,255,0.06)', particles: 'snow', crowd: ['#e67e22', '#1abc9c', '#f1c40f', '#e74c3c'],
    crowdKeys: ['crowd-skier-m', 'crowd-skier-f', 'crowd-boarder', 'crowd-ace-trainer-m', 'crowd-ace-trainer-f', 'crowd-veteran'] }),
  A({ id: 'battle-tree', name: 'Battle Tree', subtitle: 'Legends gather beneath the great tree', kind: 'outdoor', region: 'Alola',
    rock: ['#1c3a20', '#2c5a2e', '#4a8a44'], floor: ['#b8a07a', '#c8b08a', '#d8c29c'], crack: '#8a7454',
    rim: '#ffd27a', ambient: 'rgba(255,210,120,0.05)', particles: 'leaves', crowd: ['#1abc9c', '#e67e22', '#2c3e50'],
    crowdKeys: R.league }),
  A({ id: 'wild-area', name: 'Galar Wild Area', subtitle: 'Open plains — a Max Raid den glows nearby', kind: 'outdoor', region: 'Galar',
    rock: ['#2c5a2a', '#46843c', '#6aae54'], floor: ['#8ab85a', '#9ac86a', '#acd67c'], crack: '#6a9a44',
    rim: '#ff5aa0', ambient: 'rgba(255,230,200,0.03)', particles: 'leaves', crowd: ['#e74c3c', '#3498db', '#f1c40f'],
    crowdKeys: ['crowd-camper', 'crowd-picnicker', 'crowd-hiker', 'crowd-youngster', 'crowd-cool-trainer-m', 'crowd-cool-trainer-f'] }),
  A({ id: 'wyndon-stadium', name: 'Wyndon Stadium', subtitle: 'A neon night arena — the stands glow with phone lights', kind: 'stadium', region: 'Galar',
    rock: ['#0a0a10', '#0e0e16', '#14141e'], floor: ['#16161e', '#1a1a24', '#1e1e2a'], crack: '#050508',
    rim: '#2af0ff', ambient: 'rgba(120,60,200,0.06)', particles: 'none', crowd: ['#e74c3c', '#3498db', '#f1c40f', '#9b59b6', '#ffffff'],
    crowdKeys: R.fans,
    crowdSpots: [...TOP([140, 230, 320, 410, 500, 780, 870, 960, 1050, 1140]), ...BOT([140, 240, 340, 440, 540, 740, 840, 940, 1040, 1140])] }),
  A({ id: 'mesagoza-academy', name: 'Naranja Academy', subtitle: 'The academy plaza court in Mesagoza', kind: 'outdoor', region: 'Paldea',
    rock: ['#a87a4a', '#c8986a', '#e0b88a'], floor: ['#c86a3a', '#d87a48', '#e88e5a'], crack: '#a85428',
    rim: '#ffffff', ambient: 'rgba(255,220,160,0.04)', particles: 'petals', crowd: ['#e67e22', '#8e44ad', '#ecf0f1', '#2c3e50'],
    crowdKeys: ['crowd-youngster', 'crowd-lass', 'crowd-cool-trainer-m', 'crowd-cool-trainer-f', 'crowd-scientist-f', 'crowd-poke-fan-m'] }),
  A({ id: 'area-zero', name: 'Area Zero', subtitle: 'The Great Crater — Terastal crystals shine', kind: 'cave', region: 'Paldea',
    rock: ['#142a2a', '#20443e', '#346458'], floor: ['#6a7a74', '#788882', '#8a9a94'], crack: '#44524c', crystal: ['#ff7ad8', '#8af0ff'],
    rim: '#8af0ff', ambient: 'rgba(120,255,220,0.05)', particles: 'stars', crowd: ['#ecf0f1', '#2c3e50', '#16a085'],
    crowdKeys: ['crowd-scientist-m', 'crowd-scientist-f', 'crowd-hiker', 'crowd-ace-trainer-m', 'crowd-ace-trainer-f', 'crowd-ruin-maniac'] }),
  // ───── famous outdoor areas (new era) ─────
  A({ id: 'skyarrow-bridge', name: "Skyarrow Bridge", subtitle: "A glass-and-steel walkway high above the sea", kind: 'outdoor', region: 'Unova',
    rock: ['#0a3a7a','#1a5a9a','#6aa0d8'], floor: ['#7a8494','#86909e','#929caa'], crack: '#0a3a7a',
    rim: '#c8e0ff', ambient: 'rgba(150,200,255,0.04)', particles: 'none', crowd: ['#3498db','#ecf0f1','#e74c3c'],
    crowdKeys: ['crowd-cool-trainer-m','crowd-cool-trainer-f','crowd-worker','crowd-gentleman','crowd-boarder'] }),
  A({ id: 'kalos-flower-route', name: "Kalos Flower Route", subtitle: "A cobbled path through rolling flower fields", kind: 'outdoor', region: 'Kalos',
    rock: ['#3a6a2a','#4a7a32','#5a8a3a'], floor: ['#a8a090','#b4ac9c','#c0b8a8'], crack: '#3a6a2a',
    rim: '#ffd8f0', ambient: 'rgba(255,230,240,0.04)', particles: 'petals', crowd: ['#f1c40f','#e91e63','#9b59b6'],
    crowdKeys: ['crowd-beauty','crowd-lass','crowd-picnicker','crowd-gentleman','crowd-poke-fan-f'] }),
  A({ id: 'alola-beach', name: "Alola Beach", subtitle: "White sand, turquoise surf and tiki torches", kind: 'outdoor', region: 'Alola',
    rock: ['#1aa0b8','#2ac0d0','#8aeef0'], floor: ['#e4dcc4','#f0e8d4','#faf4e4'], crack: '#1aa0b8',
    rim: '#8aeef0', ambient: 'rgba(255,240,200,0.04)', particles: 'petals', crowd: ['#1abc9c','#e67e22','#f1c40f'],
    crowdKeys: ['crowd-picnicker','crowd-beauty','crowd-youngster','crowd-camper','crowd-poke-fan-f'] }),
  A({ id: 'lumiose-plaza', name: "Lumiose Plaza", subtitle: "A café-lined city plaza under a glowing tower", kind: 'outdoor', region: 'Kalos',
    rock: ['#20202a','#34343e','#42424e'], floor: ['#3a3a48','#44445a','#4e4e66'], crack: '#20202a',
    rim: '#ffd88a', ambient: 'rgba(60,40,120,0.08)', particles: 'sparks', crowd: ['#9b59b6','#f1c40f','#2c3e50'],
    crowdKeys: ['crowd-gentleman','crowd-beauty','crowd-poke-fan-m','crowd-poke-fan-f','crowd-cool-trainer-f'] }),
];

export const ARENA_PX = PX;

export interface ArenaLayers {
  /** full-scene backdrop (e.g. generated art), drawn over the painted ground, under props */
  backdrop?: HTMLImageElement;
  /** tileable floor texture, clipped to the arena floor */
  floor?: HTMLImageElement;
}

/** Optional generated art in public/arenas/<id>-backdrop.png and <id>-floor.png. */
export async function loadArenaLayers(theme: ArenaTheme): Promise<ArenaLayers> {
  const base = `${import.meta.env.BASE_URL}arenas/${theme.id}`;
  const load = (src: string) =>
    new Promise<HTMLImageElement | undefined>((res) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => res(undefined);
      im.src = src;
    });
  const [backdrop, floor] = await Promise.all([load(`${base}-backdrop.png`), load(`${base}-floor.png`)]);
  if (backdrop) theme.hasBackdrop = true;
  return { backdrop, floor };
}


const cache = new Map<string, Built>();
const withLayers = new Map<string, Built>();
const designFor = (id: string): Design => DESIGNS[id] ?? DESIGNS['cerulean-cave'];

function built(theme: ArenaTheme, seed = 7): Built {
  return withLayers.get(theme.id) ?? cached(theme, seed);
}
function cached(theme: ArenaTheme, seed: number): Built {
  const key = `${theme.id}:${seed}`;
  let b = cache.get(key);
  if (!b) {
    b = build(designFor(theme.id), seed);
    paintCenterMark(b.bg, theme.centerMark);
    cache.set(key, b);
  }
  return b;
}

/**
 * Paint the arena background. Procedural maps are 640x380 half-res canvases; a generated backdrop is returned
 * at its native size (1280x760). Draw either at WORLD.w x WORLD.h (nearest-neighbour). Cached per id+seed.
 * With `layers.backdrop` (generated art) the backdrop is the complete base image: the procedural map is
 * skipped and only a faint floor-edge glow + vignette are added; the animated/foreground layers then keep
 * only layout-independent ambience (fog). `layers.floor` alone tiles a texture over the procedural floor.
 */
export function paintArena(theme: ArenaTheme, seed = 7, layers: ArenaLayers = {}): HTMLCanvasElement {
  if (layers.backdrop) {
    const b = buildFromBackdrop(layers, theme.rim, cached(theme, seed).anim);
    paintCenterMark(b.bg, theme.centerMark);
    withLayers.set(theme.id, b);
    theme.hasBackdrop = true;
    return b.bg;
  }
  if (layers.floor) {
    const base = cached(theme, seed);
    const bg = document.createElement('canvas');
    bg.width = base.bg.width;
    bg.height = base.bg.height;
    const g = bg.getContext('2d')!;
    g.drawImage(base.bg, 0, 0);
    const pat = g.createPattern(layers.floor, 'repeat');
    if (pat) {
      pat.setTransform(new DOMMatrix().scale(0.5));
      g.fillStyle = pat;
      g.fillRect(F.x0, F.y0, F.x1 - F.x0, F.y1 - F.y0);
    }
    paintCenterMark(bg, theme.centerMark);
    withLayers.set(theme.id, { ...base, bg });
    return bg;
  }
  return cached(theme, seed).bg;
}

/** True when this arena is currently painted from a generated backdrop. */
export function arenaHasBackdrop(theme: ArenaTheme): boolean {
  return !!withLayers.get(theme.id)?.backdrop || !!theme.hasBackdrop;
}

/**
 * Per-frame animated details (water shimmer, glows, flames, floodlight beams, glints, fog…).
 * Call in WORLD coordinates (under the camera transform) right after drawing the arena background.
 */
export function drawArenaAnimated(ctx: CanvasRenderingContext2D, theme: ArenaTheme, t: number): void {
  drawAnim(ctx, built(theme).anim, t);
}

/**
 * Foreground overlay (tree canopies / pillar tops / stalactites that sit in front of actors).
 * Call in WORLD coordinates after actors and the front spectator row. No-op for arenas without one.
 */
export function drawArenaForeground(ctx: CanvasRenderingContext2D, theme: ArenaTheme, _t = 0): void {
  drawFg(ctx, built(theme).fg);
}

/** Time (ms) the last cold paint of this arena took (debug / preview). */
export function arenaPaintMs(theme: ArenaTheme, seed = 7): number {
  return cached(theme, seed).ms;
}
/** Drop cached paints (debug / preview). */
export function clearArenaCache(): void {
  cache.clear();
  withLayers.clear();
}
