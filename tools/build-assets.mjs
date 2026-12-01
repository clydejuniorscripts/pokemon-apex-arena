#!/usr/bin/env node
// Build the third-party asset packs the game ships (overworld NPC sheets, SFX, music, Emerald UI icons)
// and GENERATE src/data/overworlds.ts + src/data/audio.ts from the manifests below.
//
// Usage: node tools/build-assets.mjs            (idempotent: unchanged outputs are left untouched)
//
// Everything under vendor/ is treated as untrusted DATA: we only read PNG/WAV/MP3 bytes and zip
// directory records; nothing from vendor/ is executed. Image slicing shells out to `python -I` (Pillow)
// with the code passed on stdin and cwd = project root (never inside vendor/).
//
// Licensing: the Gen 4 overworlds pack says "do not redistribute" — we copy ONLY the sheets listed here
// into the game build, never the pack. See CREDITS.md.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { pngSize } from './png.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = (...p) => path.join(ROOT, ...p);

// ───────────────────────── sources ─────────────────────────
const OW_SRC = R('vendor', 'gen4-overworlds', 'x', 'Ultimate Gen 4 Overworlds Pack');
const OW_OFFICIAL = 'All Official Overworlds';
const OW_ZAFFRE = "Zaffre's Overworlds";
const OW_BETA = 'DP Beta Overworlds';
const SFX_SRC = R('vendor', 'gen4-sfx', 'x', 'Gen 4 Sound Effects (Essentials v17.2)');
const MUSIC_ZIP = R('vendor', 'battle-music', 'pack.zip');
const MUSIC_X = R('vendor', 'battle-music', 'x');
const UI_SRC = R('vendor', 'emerald-ui', 'Emerald UI Pack 1.2', 'Graphics', 'UI');

// ───────────────────────── outputs ─────────────────────────
const OUT_OW = R('public', 'overworlds');
const OUT_SFX = R('public', 'audio', 'sfx');
const OUT_MUSIC = R('public', 'audio', 'music');
const OUT_UI = R('public', 'ui', 'emerald');
const OUT_OW_TS = R('src', 'data', 'overworlds.ts');
const OUT_AUDIO_TS = R('src', 'data', 'audio.ts');

// DiegoWT's "Gen 5 Characters in Gen 4 OW style" (Eevee Expo resource 370)
const G5_SRC = R('vendor', 'gen5-overworlds', 'x', 'OW PACK');

// ───────────────────────── manifests (single source of truth) ─────────────────────────
// Every overworld sheet is an RPG Maker XP charset: 4 cols (walk frames: stand, step, stand, step)
// x 4 rows (down, left, right, up). Almost all are 256x256 = 64x64 cells (character ~x14-48, y8-62 of a cell);
// a few Gen 5 sheets are wider (Caitlin: 272x256 = 68x64 cells, character centred). The frame size is read
// from each PNG and emitted per sheet.
const SHEET = { cols: 4, rows: 4, dirRow: { down: 0, left: 1, right: 2, up: 3 } };

/** source helpers: [packLabel, absolute path] */
const g4 = (f) => ['gen4', path.join(OW_SRC, OW_OFFICIAL, f)];
const zf = (f) => ['gen4-zaffre', path.join(OW_SRC, OW_ZAFFRE, f)];
const g5 = (f) => ['gen5', path.join(G5_SRC, f)];
const SD = 'https://play.pokemonshowdown.com/sprites/trainers/';

/**
 * Real named trainers. Each becomes public/overworlds/<id>.png when it has a sheet (`ow`), and a spectator of its
 * era unless `spectator: false`. `art` = Showdown trainer sprite name (every one verified HTTP 200), used only for
 * people with no overworld sheet. Era comes from region (Kanto/Johto/Hoenn/Sinnoh = old, the rest = new).
 */
const PEOPLE = [
  // ── Kanto ──
  { id: 'oak', name: 'Professor Oak', region: 'Kanto', ow: g4('NPC_136_Prof_Oak.png') },
  { id: 'red', name: 'Red', region: 'Kanto', ow: g4('NPC_180_Champion_Red.png') },
  { id: 'blue', name: 'Blue', region: 'Kanto', ow: g4('NPC_179_Champion_Blue_Oak.png') },
  { id: 'leaf', name: 'Leaf', region: 'Kanto', art: 'leaf-gen3' },
  { id: 'giovanni', name: 'Giovanni', region: 'Kanto', ow: g4('NPC_190_Rocket_Boss_Giovanni.png') },
  { id: 'brock', name: 'Brock', region: 'Kanto', ow: g4('NPC_148_Gym_Leader_Brock.png') },
  { id: 'misty', name: 'Misty', region: 'Kanto', ow: g4('NPC_149_Gym_Leader_Misty.png') },
  { id: 'ltsurge', name: 'Lt. Surge', region: 'Kanto', ow: g4('NPC_150_Gym_Leader_Lt_Surge.png') },
  { id: 'erika', name: 'Erika', region: 'Kanto', ow: g4('NPC_151_Gym_Leader_Erika.png') },
  { id: 'sabrina', name: 'Sabrina', region: 'Kanto', ow: g4('NPC_152_Gym_Leader_Sabrina.png') },
  { id: 'blaine', name: 'Blaine', region: 'Kanto', ow: g4('NPC_154_Gym_Leader_Blaine.png') },
  { id: 'koga', name: 'Koga', region: 'Kanto', ow: g4('NPC_172_Elite_Four_Koga.png') },
  { id: 'bruno', name: 'Bruno', region: 'Kanto', ow: g4('NPC_173_Elite_Four_Bruno.png') },
  { id: 'lorelei', name: 'Lorelei', region: 'Kanto', ow: zf('NPC_Z35_Elite_Four_Lorelei.png') },
  { id: 'agatha', name: 'Agatha', region: 'Kanto', ow: zf('NPC_Z36_Elite_Four_Agatha.png') },
  { id: 'lance', name: 'Lance', region: 'Kanto', ow: g4('NPC_181_Champion_Lance.png') },
  // ── Johto ──
  { id: 'gold', name: 'Gold', region: 'Johto', ow: g4('NPC_203_Ethan.png') },
  { id: 'lyra', name: 'Lyra', region: 'Johto', ow: g4('NPC_206_Lyra.png') },
  { id: 'silver', name: 'Silver', region: 'Johto', ow: g4('NPC_139_Silver.png') },
  { id: 'falkner', name: 'Falkner', region: 'Johto', ow: g4('NPC_155_Gym_Leader_Falkner.png') },
  { id: 'bugsy', name: 'Bugsy', region: 'Johto', ow: g4('NPC_156_Gym_Leader_Bugsy.png') },
  { id: 'whitney', name: 'Whitney', region: 'Johto', ow: g4('NPC_157_Gym_Leader_Whitney.png') },
  { id: 'morty', name: 'Morty', region: 'Johto', ow: g4('NPC_158_Gym_Leader_Morty.png') },
  { id: 'chuck', name: 'Chuck', region: 'Johto', ow: g4('NPC_159_Gym_Leader_Chuck.png') },
  { id: 'jasmine', name: 'Jasmine', region: 'Johto', ow: g4('NPC_160_Gym_Leader_Jasmine.png') },
  { id: 'pryce', name: 'Pryce', region: 'Johto', ow: g4('NPC_161_Gym_Leader_Pryce.png') },
  { id: 'clair', name: 'Clair', region: 'Johto', ow: g4('NPC_162_Gym_Leader_Clair.png') },
  { id: 'janine', name: 'Janine', region: 'Johto', ow: g4('NPC_153_Gym_Leader_Janine.png') },
  { id: 'will', name: 'Will', region: 'Johto', ow: g4('NPC_171_Elite_Four_Will.png') },
  { id: 'karen', name: 'Karen', region: 'Johto', ow: g4('NPC_174_Elite_Four_Karen.png') },
  { id: 'eusine', name: 'Eusine', region: 'Johto', ow: g4('NPC_147_Eusine.png') },
  { id: 'archer', name: 'Archer', region: 'Johto', ow: g4('NPC_189_Rocket_Executive_Archer.png') },
  { id: 'ariana', name: 'Ariana', region: 'Johto', ow: g4('NPC_188_Rocket_Executive_Ariana.png') },
  { id: 'proton', name: 'Proton', region: 'Johto', ow: g4('NPC_187_Rocket_Executive_Proton.png') },
  { id: 'petrel', name: 'Petrel', region: 'Johto', ow: g4('NPC_186_Rocket_Executive_Petrel.png') },
  // ── Hoenn ──
  { id: 'steven', name: 'Steven', region: 'Hoenn', ow: g4('NPC_182_Champion_Steven_Stone.png') },
  { id: 'wallace', name: 'Wallace', region: 'Hoenn', ow: zf('NPC_Z37_Champion_Wallace.png') },
  { id: 'maxie', name: 'Maxie', region: 'Hoenn', ow: zf('NPC_Z39_Team_Magma_Boss_Maxie.png') },
  { id: 'archie', name: 'Archie', region: 'Hoenn', ow: zf('NPC_Z40_Team_Aqua_Boss_Archie.png') },
  { id: 'roxanne', name: 'Roxanne', region: 'Hoenn', ow: zf('NPC_Z16_Gym_Leader_Roxanne.png') },
  { id: 'brawly', name: 'Brawly', region: 'Hoenn', ow: zf('NPC_Z17_Gym_Leader_Brawly.png') },
  { id: 'wattson', name: 'Wattson', region: 'Hoenn', ow: zf('NPC_Z18_Gym_Leader_Wattson.png') },
  { id: 'flannery', name: 'Flannery', region: 'Hoenn', ow: zf('NPC_Z19_Gym_Leader_Flannery.png') },
  { id: 'norman', name: 'Norman', region: 'Hoenn', ow: zf('NPC_Z20_Gym_Leader_Norman.png') },
  { id: 'winona', name: 'Winona', region: 'Hoenn', ow: zf('NPC_Z21_Gym_Leader_Winona.png') },
  { id: 'tate', name: 'Tate', region: 'Hoenn', ow: zf('NPC_Z22_Gym_Leader_Tate.png') },
  { id: 'liza', name: 'Liza', region: 'Hoenn', ow: zf('NPC_Z23_Gym_Leader_Liza.png') },
  { id: 'juan', name: 'Juan', region: 'Hoenn', ow: zf('NPC_Z24_Gym_Leader_Juan.png') },
  { id: 'brendan', name: 'Brendan', region: 'Hoenn', art: 'brendan' },
  { id: 'may', name: 'May', region: 'Hoenn', art: 'may' },
  { id: 'wally', name: 'Wally', region: 'Hoenn', art: 'wally' },
  { id: 'sidney', name: 'Sidney', region: 'Hoenn', art: 'sidney' },
  { id: 'phoebe', name: 'Phoebe', region: 'Hoenn', art: 'phoebe-gen3' },
  { id: 'glacia', name: 'Glacia', region: 'Hoenn', art: 'glacia' },
  { id: 'drake', name: 'Drake', region: 'Hoenn', art: 'drake-gen3' },
  // ── Sinnoh ──
  { id: 'cynthia', name: 'Cynthia', region: 'Sinnoh', ow: g4('NPC_183_Champion_Cynthia.png') },
  { id: 'cyrus', name: 'Cyrus', region: 'Sinnoh', ow: g4('NPC_197_Galactic_Boss_Cyrus.png') },
  { id: 'mars', name: 'Mars', region: 'Sinnoh', ow: g4('NPC_193_Galactic_Commander_Mars.png') },
  { id: 'jupiter', name: 'Jupiter', region: 'Sinnoh', ow: g4('NPC_194_Galactic_Commander_Jupiter.png') },
  { id: 'saturn', name: 'Saturn', region: 'Sinnoh', ow: g4('NPC_195_Galactic_Commander_Saturn.png') },
  { id: 'charon', name: 'Charon', region: 'Sinnoh', ow: g4('NPC_196_Galactic_Commander_Charon.png') },
  { id: 'lucas', name: 'Lucas', region: 'Sinnoh', ow: g4('NPC_198_Lucas.png') },
  { id: 'dawn', name: 'Dawn', region: 'Sinnoh', ow: g4('NPC_201_Dawn.png') },
  { id: 'barry', name: 'Barry', region: 'Sinnoh', ow: g4('NPC_140_Barry.png') },
  { id: 'roark', name: 'Roark', region: 'Sinnoh', ow: g4('NPC_163_Gym_Leader_Roark.png') },
  { id: 'gardenia', name: 'Gardenia', region: 'Sinnoh', ow: g4('NPC_164_Gym_Leader_Gardenia.png') },
  { id: 'maylene', name: 'Maylene', region: 'Sinnoh', ow: g4('NPC_165_Gym_Leader_Maylene.png') },
  { id: 'crasherwake', name: 'Crasher Wake', region: 'Sinnoh', ow: g4('NPC_166_Gym_Leader_Crasher_Wake.png') },
  { id: 'fantina', name: 'Fantina', region: 'Sinnoh', ow: g4('NPC_167_Gym_Leader_Fantina.png') },
  { id: 'byron', name: 'Byron', region: 'Sinnoh', ow: g4('NPC_168_Gym_Leader_Byron.png') },
  { id: 'candice', name: 'Candice', region: 'Sinnoh', ow: g4('NPC_169_Gym_Leader_Candice.png') },
  { id: 'volkner', name: 'Volkner', region: 'Sinnoh', ow: g4('NPC_170_Gym_Leader_Volkner.png') },
  { id: 'aaron', name: 'Aaron', region: 'Sinnoh', ow: g4('NPC_175_Elite_Four_Aaron.png') },
  { id: 'bertha', name: 'Bertha', region: 'Sinnoh', ow: g4('NPC_176_Elite_Four_Bertha.png') },
  { id: 'flint', name: 'Flint', region: 'Sinnoh', ow: g4('NPC_177_Elite_Four_Flint.png') },
  { id: 'lucian', name: 'Lucian', region: 'Sinnoh', ow: g4('NPC_178_Elite_Four_Lucian.png') },
  { id: 'cheryl', name: 'Cheryl', region: 'Sinnoh', ow: g4('NPC_130_Cheryl.png') },
  { id: 'riley', name: 'Riley', region: 'Sinnoh', ow: g4('NPC_131_Riley.png') },
  { id: 'marley', name: 'Marley', region: 'Sinnoh', ow: g4('NPC_132_Marley.png') },
  { id: 'buck', name: 'Buck', region: 'Sinnoh', ow: g4('NPC_133_Buck.png') },
  { id: 'mira', name: 'Mira', region: 'Sinnoh', ow: g4('NPC_134_Mira.png') },
  { id: 'palmer', name: 'Palmer', region: 'Sinnoh', ow: g4('NPC_141_Tower_Tycoon_Palmer.png') },
  { id: 'thorton', name: 'Thorton', region: 'Sinnoh', ow: g4('NPC_142_Factory_Head_Thorton.png') },
  { id: 'argenta', name: 'Argenta', region: 'Sinnoh', ow: g4('NPC_143_Hall_Matron_Argenta.png') },
  { id: 'dahlia', name: 'Dahlia', region: 'Sinnoh', ow: g4('NPC_144_Arcade_Star_Dahlia.png') },
  { id: 'darach', name: 'Darach', region: 'Sinnoh', ow: g4('NPC_145_Castle_Valet_Darach.png') },
  // (Gen 4's Castle Valet Caitlin, NPC_146, is the same person as Unova's Elite Four Caitlin -> new era below.)
  // ── Unova (DiegoWT Gen 5 pack; ids in the pack are internal: identified visually) ──
  { id: 'n', name: 'N', region: 'Unova', ow: g5('trTeamPlasmaN.png') },
  { id: 'ghetsis', name: 'Ghetsis', region: 'Unova', ow: g5('trTeamPlasmaSevenSage7.png') },
  { id: 'colress', name: 'Colress', region: 'Unova', ow: zf('NPC_Z49_Team_Plasma_Leader_Colress.png') },
  { id: 'alder', name: 'Alder', region: 'Unova', ow: g5('trChampion01.png') },
  { id: 'iris', name: 'Iris', region: 'Unova', ow: g5('trChampion02.png') },
  { id: 'chili', name: 'Chili', region: 'Unova', ow: g5('trGymLeader01.png') },
  { id: 'cilan', name: 'Cilan', region: 'Unova', ow: g5('trGymLeader01_2.png') },
  { id: 'cress', name: 'Cress', region: 'Unova', ow: g5('trGymLeader01_3.png') },
  { id: 'lenora', name: 'Lenora', region: 'Unova', ow: g5('trGymLeader02.png') },
  { id: 'burgh', name: 'Burgh', region: 'Unova', ow: g5('trGymLeader03.png') },
  { id: 'elesa', name: 'Elesa', region: 'Unova', ow: g5('trGymLeader04.png') },
  { id: 'clay', name: 'Clay', region: 'Unova', ow: g5('trGymLeader05.png') },
  { id: 'skyla', name: 'Skyla', region: 'Unova', ow: g5('trGymLeader06.png') },
  { id: 'brycen', name: 'Brycen', region: 'Unova', ow: g5('trGymLeader07.png') },
  { id: 'drayden', name: 'Drayden', region: 'Unova', ow: g5('trGymLeader08.png') },
  { id: 'cheren', name: 'Cheren', region: 'Unova', ow: g5('trGymLeader09.png') },
  { id: 'roxie', name: 'Roxie', region: 'Unova', ow: g5('trGymLeader10.png') },
  { id: 'marlon', name: 'Marlon', region: 'Unova', ow: g5('trGymLeader11.png') },
  { id: 'shauntal', name: 'Shauntal', region: 'Unova', ow: g5('trElite4_1.png') },
  { id: 'grimsley', name: 'Grimsley', region: 'Unova', ow: g5('trElite4_2.png') },
  { id: 'caitlin', name: 'Caitlin', region: 'Unova', ow: g5('trElite4_3.png') },
  { id: 'marshal', name: 'Marshal', region: 'Unova', ow: g5('trElite4_4.png') },
  { id: 'bianca', name: 'Bianca', region: 'Unova', ow: g5('trBianca.png') },
  { id: 'hugh', name: 'Hugh', region: 'Unova', ow: g5('trRival03.png') },
  { id: 'benga', name: 'Benga', region: 'Unova', ow: g5('trBenga.png') },
  { id: 'ingo', name: 'Ingo', region: 'Unova', ow: g5('trSubwayBoss_2.png') },
  { id: 'emmet', name: 'Emmet', region: 'Unova', ow: g5('trSubwayBoss.png') },
  { id: 'hilbert', name: 'Hilbert', region: 'Unova', ow: g5('BW Protagonists/trProtag_BoyWalk.png') },
  { id: 'hilda', name: 'Hilda', region: 'Unova', ow: g5('BW Protagonists/trProtag_GirlWalk.png') },
  { id: 'nate', name: 'Nate', region: 'Unova', ow: g5('B2W2 Protagonists/trProtag_BoyWalk.png') },
  { id: 'rosa', name: 'Rosa', region: 'Unova', ow: g5('B2W2 Protagonists/trProtag_GirlWalk.png') },
  // ── Kalos ──
  { id: 'lysandre', name: 'Lysandre', region: 'Kalos', ow: zf('NPC_Z41_Team_Flare_Boss_Lysandre.png') },
  ...[
    ['diantha', 'Diantha'], ['calem', 'Calem'], ['serena', 'Serena'], ['shauna', 'Shauna'], ['tierno', 'Tierno'], ['trevor', 'Trevor'],
    ['sycamore', 'Professor Sycamore'], ['viola', 'Viola'], ['grant', 'Grant'], ['korrina', 'Korrina'], ['ramos', 'Ramos'],
    ['clemont', 'Clemont'], ['valerie', 'Valerie'], ['olympia', 'Olympia'], ['wulfric', 'Wulfric'], ['malva', 'Malva'],
    ['siebold', 'Siebold'], ['wikstrom', 'Wikstrom'], ['drasna', 'Drasna'],
  ].map(([id, name]) => ({ id, name, region: 'Kalos', art: id })),
  // ── Alola ──
  { id: 'nanu', name: 'Nanu', region: 'Alola', ow: zf('NPC_Z34_Island_Kahuna_Nanu.png') },
  { id: 'guzma', name: 'Guzma', region: 'Alola', ow: zf('NPC_Z42_Team_Skull_Boss_Guzma.png') },
  { id: 'faba', name: 'Faba', region: 'Alola', ow: zf('NPC_Z43_Aether_Branch_Chief_Faba.png') },
  ...[
    ['kukui', 'Professor Kukui'], ['hau', 'Hau'], ['lillie', 'Lillie'], ['gladion', 'Gladion'], ['elio', 'Elio'], ['selene', 'Selene'],
    ['hala', 'Hala'], ['olivia', 'Olivia'], ['hapu', 'Hapu'], ['ilima', 'Ilima'], ['lana', 'Lana'], ['kiawe', 'Kiawe'],
    ['mallow', 'Mallow'], ['sophocles', 'Sophocles'], ['acerola', 'Acerola'], ['mina', 'Mina'], ['kahili', 'Kahili'],
    ['molayne', 'Molayne'], ['plumeria', 'Plumeria'], ['lusamine', 'Lusamine'],
  ].map(([id, name]) => ({ id, name, region: 'Alola', art: id })),
  // ── Galar ──
  { id: 'piers', name: 'Piers', region: 'Galar', ow: zf('NPC_Z44_Team_Yell_Captain_Piers.png') },
  // Leon: battle sprite uses a stand-in sheet (no real overworld exists); as a spectator he uses Showdown art.
  { id: 'leon', name: 'Leon', region: 'Galar', ow: ['gen4-beta', path.join(OW_SRC, OW_BETA, 'DP_Beta010.png')], art: 'leon', standIn: true },
  ...[
    ['hop', 'Hop'], ['marnie', 'Marnie'], ['bede', 'Bede'], ['victor', 'Victor'], ['gloria', 'Gloria'], ['raihan', 'Raihan'],
    ['milo', 'Milo'], ['nessa', 'Nessa'], ['kabu', 'Kabu'], ['bea', 'Bea'], ['allister', 'Allister'], ['opal', 'Opal'],
    ['gordie', 'Gordie'], ['melony', 'Melony'], ['rose', 'Chairman Rose'], ['oleana', 'Oleana'], ['peony', 'Peony'],
    ['mustard', 'Mustard'], ['klara', 'Klara'], ['avery', 'Avery'],
  ].map(([id, name]) => ({ id, name, region: 'Galar', art: id })),
  // ── Paldea ──
  ...[
    ['nemona', 'Nemona', 'nemona-v'], ['arven', 'Arven', 'arven-v'], ['penny', 'Penny'], ['geeta', 'Geeta'], ['iono', 'Iono'],
    ['larry', 'Larry'], ['rika', 'Rika'], ['poppy', 'Poppy'], ['hassel', 'Hassel'], ['katy', 'Katy'], ['brassius', 'Brassius'],
    ['kofu', 'Kofu'], ['ryme', 'Ryme'], ['tulip', 'Tulip'], ['grusha', 'Grusha'], ['clavell', 'Director Clavell', 'clavell-s'],
    ['sada', 'Professor Sada'], ['turo', 'Professor Turo'], ['kieran', 'Kieran'], ['carmine', 'Carmine'], ['drayton', 'Drayton'],
    ['lacey', 'Lacey'], ['crispin', 'Crispin'], ['amarys', 'Amarys'],
  ].map(([id, name, art]) => ({ id, name, region: 'Paldea', art: art ?? id })),
];

/** trainer ids that reuse another sheet (no extra file, not spectators) */
const TRAINER_ALIAS = { rocketgrunt: 'crowd-rocket-grunt-m' };

/** crowd sheet key -> [folder, file]. Output: public/overworlds/crowd-<key>.png (legacy crowdPool(); also referenced by trainers.ts) */
const CROWD_OW = {
  'rocket-grunt-m': [OW_OFFICIAL, 'NPC_184_Rocket_Grunt_M.png'],
  'rocket-grunt-f': [OW_OFFICIAL, 'NPC_185_Rocket_Grunt_F.png'],
  'rocket-petrel': [OW_OFFICIAL, 'NPC_186_Rocket_Executive_Petrel.png'],
  'rocket-proton': [OW_OFFICIAL, 'NPC_187_Rocket_Executive_Proton.png'],
  'rocket-ariana': [OW_OFFICIAL, 'NPC_188_Rocket_Executive_Ariana.png'],
  'rocket-archer': [OW_OFFICIAL, 'NPC_189_Rocket_Executive_Archer.png'],
  hiker: [OW_OFFICIAL, 'NPC_046_Hiker.png'],
  'ruin-maniac': [OW_OFFICIAL, 'NPC_081_Ruin_Maniac.png'],
  'skier-m': [OW_OFFICIAL, 'NPC_011_Skier_M.png'],
  'skier-f': [OW_OFFICIAL, 'NPC_012_Skier_F.png'],
  boarder: [OW_OFFICIAL, 'NPC_010_Boarder.png'],
  'ace-trainer-m': [OW_OFFICIAL, 'NPC_001_Ace_Trainer_M.png'],
  'ace-trainer-f': [OW_OFFICIAL, 'NPC_002_Ace_Trainer_F.png'],
  'black-belt': [OW_OFFICIAL, 'NPC_007_Black_Belt.png'],
  'battle-girl': [OW_OFFICIAL, 'NPC_009_Battle_Girl.png'],
  veteran: [OW_ZAFFRE, 'NPC_Z04_Veteran.png'],
  youngster: [OW_OFFICIAL, 'NPC_023_Youngster.png'],
  lass: [OW_OFFICIAL, 'NPC_025_Lass.png'],
  'cool-trainer-m': [OW_OFFICIAL, 'NPC_003_Ace_Trainer_M.png'],
  'cool-trainer-f': [OW_OFFICIAL, 'NPC_004_Ace_Trainer_F.png'],
  gentleman: [OW_OFFICIAL, 'NPC_036_Gentleman.png'],
  beauty: [OW_OFFICIAL, 'NPC_044_Beauty.png'],
  'poke-fan-m': [OW_OFFICIAL, 'NPC_039_Poke_Fan_M.png'],
  'poke-fan-f': [OW_OFFICIAL, 'NPC_041_Poke_Fan_F.png'],
  camper: [OW_OFFICIAL, 'NPC_015_Camper.png'],
  picnicker: [OW_OFFICIAL, 'NPC_016_Picnicker.png'],
  'scientist-m': [OW_OFFICIAL, 'NPC_054_Scientist_M.png'],
  'scientist-f': [OW_OFFICIAL, 'NPC_055_Scientist_F.png'],
  burglar: [OW_OFFICIAL, 'NPC_085_Burglar.png'],
  firebreather: [OW_OFFICIAL, 'NPC_048_Firebreather.png'],
  'super-nerd': [OW_OFFICIAL, 'NPC_053_Super_Nerd.png'],
  roughneck: [OW_OFFICIAL, 'NPC_017_Roughneck.png'],
  worker: [OW_OFFICIAL, 'NPC_080_Worker.png'],
};

/** arena id (src/render/arena.ts ARENAS) -> crowd keys */
const CROWD_POOLS = {
  'cerulean-cave': ['rocket-grunt-m', 'rocket-grunt-f', 'rocket-petrel', 'rocket-proton', 'rocket-ariana', 'rocket-archer', 'hiker', 'ruin-maniac'],
  'mt-silver': ['hiker', 'skier-m', 'skier-f', 'boarder', 'ace-trainer-m', 'ace-trainer-f', 'black-belt', 'battle-girl', 'veteran'],
  'indigo-plateau': ['youngster', 'lass', 'cool-trainer-m', 'cool-trainer-f', 'gentleman', 'beauty', 'poke-fan-m', 'poke-fan-f', 'camper', 'picnicker'],
  'cinnabar-volcano': ['scientist-m', 'scientist-f', 'burglar', 'firebreather', 'hiker', 'super-nerd', 'roughneck', 'worker'],
};

/** SFX key -> [out name, source path relative to SFX_SRC]. Every key of SFX must exist. */
const SFX = {
  throw: ['ball-throw', 'SE/Battle throw.wav'],
  sendOut: ['ball-drop', 'SE/Battle ball drop.wav'],
  recall: ['recall', 'SE/Battle recall.wav'],
  hit: ['damage-normal', 'SE (Gen 3)/Battle damage nor.wav'],
  hitSuper: ['damage-super', 'SE (Gen 3)/Battle damage super.wav'],
  hitWeak: ['damage-weak', 'SE (Gen 3)/Battle damage weak.wav'],
  faint: ['faint', 'SE (Gen 3)/Pkmn faint.wav'],
  // The pack's "GUI sel cursor/decision/cancel" are byte-identical (the one Gen 4 select beep), so
  // confirm/cancel use other Gen 4 GUI sounds chosen by waveform: choose = steady ~2 kHz tone,
  // close = descending pitch.
  cursor: ['menu-cursor', 'SE/GUI sel cursor.wav'],
  confirm: ['menu-confirm', 'SE/se_gui_choose.wav'],
  cancel: ['menu-cancel', 'SE/se_gui_close.wav'],
  menuOpen: ['menu-open', 'SE/GUI menu open.wav'],
  vsIntro: ['battle-ready', 'SE/se_gui_battle_ready.wav'],
  buzzer: ['buzzer', 'SE (Gen 3)/GUI sel buzzer.wav'],
  victory: ['level-up', 'SE (Gen 3)/Pkmn move learnt.wav'],
  heal: ['healing', 'ME/Pkmn healing.wav'],
  itemGet: ['item-get', 'ME/Item get.wav'],
};
/** Extra SFX shipped for optional use (not part of the required SFX record). */
const SFX_EXTRA = {
  vsSwoosh: ['battle-swoosh', 'SE/se_gui_battle_swoosh.wav'],
  expFull: ['exp-full', 'SE (Gen 3)/Pkmn exp full.wav'],
  evolution: ['evolution-fanfare', 'ME/Evolution success.wav'],
  flee: ['flee', 'SE (Gen 3)/Battle flee.wav'],
  ballShake: ['ball-shake', 'SE/Battle ball shake.wav'],
};

const ZIP_ROOT = 'Ultimate Trainer Battle Music/';
/** music: all 320 kbps CBR MP3 OST rips that play the loop ~twice and FADE OUT over the last ~4 s. */
const MUSIC = [
  { id: 'hgss-trainer-kanto', title: 'Battle! Trainer (Kanto) — HeartGold/SoulSilver', zip: 'Hgss/Battle! Trainer (Kanto).mp3', kind: 'battle', arranger: 'Hitomi Sato' },
  { id: 'hgss-team-rocket', title: 'Battle! Team Rocket — HeartGold/SoulSilver', zip: 'Hgss/Battle! Team Rocket.mp3', kind: 'battle', arranger: 'Shota Kageyama' },
  { id: 'hgss-gym-leader-kanto', title: 'Battle! Gym Leader (Kanto) — HeartGold/SoulSilver', zip: 'Hgss/Battle! Gym Leader (Kanto).mp3', kind: 'battle', arranger: 'Go Ichinose' },
  { id: 'hgss-champion', title: 'Battle! Champion — HeartGold/SoulSilver', zip: 'Hgss/This is the best one by far!!!.mp3', kind: 'battle', arranger: 'Shota Kageyama' },
  { id: 'hgss-rival', title: 'Battle! Rival — HeartGold/SoulSilver', zip: 'Hgss/Battle! Rival.mp3', kind: 'battle', arranger: 'Go Ichinose' },
  { id: 'dppt-champion', title: 'Battle! Champion — Diamond/Pearl', zip: 'Dppt/Battle! Champion.mp3', kind: 'battle', arranger: undefined },
];

/** Emerald UI: files copied verbatim (published name -> source relative to UI_SRC) */
const UI_COPY = {
  'icon_statuses.png': 'Battle/icon_statuses.png',
  'statuses.png': 'statuses.png',
  'category.png': 'category.png',
  'icon_ball.png': 'Battle/icon_ball.png',
  'icon_ball_faint.png': 'Battle/icon_ball_faint.png',
  'icon_ball_status.png': 'Battle/icon_ball_status.png',
  'icon_ball_empty.png': 'Battle/icon_ball_empty.png',
  'shiny.png': 'shiny.png',
};
/** slices: [source rel, expected w, expected h, rowHeight, [out names per row | null to skip]] */
const UI_SLICES = [
  // icon_statuses.png (44x128): SLP, PSN, BRN, PAR, FRZ, DRW(drowsy), FBT(frostbite), TOX (dark-purple PSN)
  ['Battle/icon_statuses.png', 44, 128, 16, ['status-slp', 'status-psn', 'status-brn', 'status-par', 'status-frz', 'status-drw', 'status-fbt', 'status-tox']],
  // statuses.png (44x112): SLP, PSN, BRN, PAR, FRZ, FNT, PKRS (summary-screen style) — only the extras
  ['statuses.png', 44, 112, 16, [null, null, null, null, null, 'status-fnt', 'status-pkrs']],
  // category.png (56x66): physical, special, status
  ['category.png', 56, 66, 22, ['cat-physical', 'cat-special', 'cat-status']],
];

// ───────────────────────── helpers ─────────────────────────
const stats = { written: 0, unchanged: 0, removed: 0 };
const mkdir = (d) => fs.mkdirSync(d, { recursive: true });

/** Write bytes only when they differ from what is on disk. */
function writeIfChanged(dest, buf) {
  mkdir(path.dirname(dest));
  try {
    const cur = fs.readFileSync(dest);
    if (cur.equals(buf)) { stats.unchanged++; return false; }
  } catch { /* missing */ }
  fs.writeFileSync(dest, buf);
  stats.written++;
  return true;
}
const copyIfChanged = (src, dest) => writeIfChanged(dest, fs.readFileSync(src));

/** Delete files in an output dir we own that the manifest no longer produces. */
function prune(dir, keep) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isFile() && !keep.has(f)) { fs.unlinkSync(p); stats.removed++; console.log(`  pruned ${path.relative(ROOT, p)}`); }
  }
}

function die(msg) { console.error(`build-assets: ${msg}`); process.exit(1); }

function checkWav(file) {
  const b = Buffer.alloc(36);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, b, 0, 36, 0); } finally { fs.closeSync(fd); }
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') die(`not a WAV: ${file}`);
  // first chunk is 'fmt ' in all of these files; format 1 = PCM (browser-safe; ADPCM is not)
  if (b.toString('ascii', 12, 16) === 'fmt ' && b.readUInt16LE(20) !== 1) die(`non-PCM WAV (format ${b.readUInt16LE(20)}): ${file}`);
}

/** Minimal zip reader: returns Map(name -> {method, csize, size, crc, localOffset}). */
function readZipDir(zipPath) {
  const fd = fs.openSync(zipPath, 'r');
  const size = fs.fstatSync(fd).size;
  const tailLen = Math.min(size, 65557);
  const tail = Buffer.alloc(tailLen);
  fs.readSync(fd, tail, 0, tailLen, size - tailLen);
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) { fs.closeSync(fd); die('zip: no EOCD'); }
  const count = tail.readUInt16LE(eocd + 10);
  const cdSize = tail.readUInt32LE(eocd + 12);
  const cdOff = tail.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOff === 0xffffffff) { fs.closeSync(fd); die('zip64 not supported'); }
  const cd = Buffer.alloc(cdSize);
  fs.readSync(fd, cd, 0, cdSize, cdOff);
  const entries = new Map();
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) die('zip: bad central directory');
    const flags = cd.readUInt16LE(p + 8);
    const method = cd.readUInt16LE(p + 10);
    const crc = cd.readUInt32LE(p + 16);
    const csize = cd.readUInt32LE(p + 20);
    const usize = cd.readUInt32LE(p + 24);
    const nlen = cd.readUInt16LE(p + 28), xlen = cd.readUInt16LE(p + 30), clen = cd.readUInt16LE(p + 32);
    const localOffset = cd.readUInt32LE(p + 42);
    const name = cd.toString(flags & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + nlen);
    entries.set(name, { method, crc, csize, size: usize, localOffset, encrypted: !!(flags & 1) });
    p += 46 + nlen + xlen + clen;
  }
  return { fd, entries };
}

function readZipEntry(fd, e) {
  if (e.encrypted) die('zip: encrypted entry');
  const lh = Buffer.alloc(30);
  fs.readSync(fd, lh, 0, 30, e.localOffset);
  if (lh.readUInt32LE(0) !== 0x04034b50) die('zip: bad local header');
  const dataOff = e.localOffset + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
  const comp = Buffer.alloc(e.csize);
  fs.readSync(fd, comp, 0, e.csize, dataOff);
  let out;
  if (e.method === 0) out = comp;
  else if (e.method === 8) out = zlib.inflateRawSync(comp, { maxOutputLength: e.size + 1 });
  else die(`zip: unsupported method ${e.method}`);
  if (out.length !== e.size) die('zip: size mismatch');
  if (zlib.crc32(out) !== e.crc) die('zip: CRC mismatch');
  return out;
}

/** Walk MPEG-1/2 Layer III frames: duration in seconds + set of bitrates. */
function mp3Info(buf) {
  let p = 0;
  if (buf.toString('latin1', 0, 3) === 'ID3') p = 10 + ((buf[6] << 21) | (buf[7] << 14) | (buf[8] << 7) | buf[9]);
  const BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  const SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
  let t = 0; const rates = new Set(); let sampleRate = 0;
  while (p + 4 <= buf.length) {
    const h = buf.readUInt32BE(p);
    const ver = (h >>> 19) & 3, layer = (h >>> 17) & 3, bri = (h >>> 12) & 15, sri = (h >>> 10) & 3, pad = (h >>> 9) & 1;
    if ((h >>> 21) !== 0x7ff || layer !== 1 || ver === 1 || bri === 0 || bri === 15 || sri === 3) { p++; continue; }
    const br = (ver === 3 ? BR1 : BR2)[bri] * 1000;
    const sr = SR[ver][sri];
    const len = Math.floor(((ver === 3 ? 144 : 72) * br) / sr) + pad;
    rates.add(br / 1000); sampleRate = sr;
    t += (ver === 3 ? 1152 : 576) / sr;
    p += len;
  }
  return { duration: Math.round(t * 10) / 10, bitrates: [...rates], sampleRate };
}

function python(code, args) {
  const r = spawnSync('python', ['-I', '-', ...args], { input: code, cwd: ROOT, encoding: 'utf8' });
  if (r.error) die(`python: ${r.error.message}`);
  if (r.status !== 0) die(`python failed:\n${r.stderr}`);
  return r.stdout;
}

const tsStr = (s) => JSON.stringify(s);
const fmtMB = (n) => `${(n / 1048576).toFixed(2)} MB`;
const dirBytes = (d) => (fs.existsSync(d) ? fs.readdirSync(d).reduce((s, f) => s + fs.statSync(path.join(d, f)).size, 0) : 0);

// ───────────────────────── 1. overworlds ─────────────────────────
console.log('overworlds…');
const owKeep = new Set();
/** key -> {fw, fh} of every sheet written */
const owGeom = new Map();
function placeSheet(outName, src) {
  if (!fs.existsSync(src)) die(`missing overworld ${src}`);
  const { w, h } = pngSize(src);
  if (w % SHEET.cols || h % SHEET.rows) die(`${src}: ${w}x${h} is not divisible into ${SHEET.cols}x${SHEET.rows} frames`);
  if (owGeom.has(outName)) die(`duplicate overworld key ${outName}`);
  copyIfChanged(src, path.join(OUT_OW, `${outName}.png`));
  owKeep.add(`${outName}.png`);
  owGeom.set(outName, { fw: w / SHEET.cols, fh: h / SHEET.rows });
}
const OLD_REGIONS = new Set(['Kanto', 'Johto', 'Hoenn', 'Sinnoh']);
const seenPeople = new Set();
for (const p of PEOPLE) {
  if (seenPeople.has(p.id)) die(`duplicate person ${p.id}`);
  seenPeople.add(p.id);
  if (!p.ow && !p.art) die(`${p.id}: needs a sheet or Showdown art`);
  p.era = OLD_REGIONS.has(p.region) ? 'old' : 'new';
  if (p.ow) placeSheet(p.id, p.ow[1]);
}
// crowd sheets that are the same file as a named person's sheet reuse that key (no duplicate PNG)
const personBySrc = new Map(PEOPLE.filter((p) => p.ow).map((p) => [path.resolve(p.ow[1]), p.id]));
const crowdKey = {};
const usedCrowd = new Set(Object.values(CROWD_POOLS).flat());
for (const k of usedCrowd) {
  if (!CROWD_OW[k]) die(`crowd key ${k} has no sheet`);
  const src = path.join(OW_SRC, ...CROWD_OW[k]);
  crowdKey[k] = personBySrc.get(path.resolve(src)) ?? `crowd-${k}`;
  if (!owGeom.has(crowdKey[k])) placeSheet(crowdKey[k], src);
}
for (const [id, key] of Object.entries(TRAINER_ALIAS)) if (!owGeom.has(key)) die(`alias ${id} -> missing sheet ${key}`);
prune(OUT_OW, owKeep);

// ───────────────────────── 2. SFX ─────────────────────────
console.log('sfx…');
const sfxKeep = new Set();
for (const [, [name, rel]] of [...Object.entries(SFX), ...Object.entries(SFX_EXTRA)]) {
  const src = path.join(SFX_SRC, rel);
  if (!fs.existsSync(src)) die(`missing sfx ${src}`);
  checkWav(src);
  copyIfChanged(src, path.join(OUT_SFX, `${name}.wav`));
  sfxKeep.add(`${name}.wav`);
}
prune(OUT_SFX, sfxKeep);

// ───────────────────────── 3. music ─────────────────────────
console.log('music…');
const musicKeep = new Set();
let zip = null;
for (const m of MUSIC) {
  // extracted copy lives in vendor/battle-music/x/<same relative path>; we construct the path ourselves
  const extracted = path.join(MUSIC_X, ...m.zip.split('/'));
  if (!fs.existsSync(extracted)) {
    zip ??= readZipDir(MUSIC_ZIP);
    const e = zip.entries.get(ZIP_ROOT + m.zip);
    if (!e) die(`zip entry not found: ${ZIP_ROOT + m.zip}`);
    mkdir(path.dirname(extracted));
    fs.writeFileSync(extracted, readZipEntry(zip.fd, e));
    console.log(`  extracted ${m.zip}`);
  }
  const buf = fs.readFileSync(extracted);
  const info = mp3Info(buf);
  if (!info.duration) die(`not an MP3: ${extracted}`);
  Object.assign(m, info, { bytes: buf.length });
  copyIfChanged(extracted, path.join(OUT_MUSIC, `${m.id}.mp3`));
  musicKeep.add(`${m.id}.mp3`);
}
if (zip) fs.closeSync(zip.fd);
prune(OUT_MUSIC, musicKeep);

// ───────────────────────── 4. Emerald UI ─────────────────────────
console.log('ui…');
const uiKeep = new Set();
for (const [out, rel] of Object.entries(UI_COPY)) {
  const src = path.join(UI_SRC, rel);
  if (!fs.existsSync(src)) die(`missing ui ${src}`);
  copyIfChanged(src, path.join(OUT_UI, out));
  uiKeep.add(out);
}
const sliceJobs = [];
for (const [rel, ew, eh, rh, names] of UI_SLICES) {
  const src = path.join(UI_SRC, rel);
  const { w, h } = pngSize(src);
  if (w !== ew || h !== eh) die(`${rel}: expected ${ew}x${eh}, got ${w}x${h}`);
  names.forEach((n, i) => { if (n) { sliceJobs.push({ src, box: [0, i * rh, w, (i + 1) * rh], n }); uiKeep.add(`${n}.png`); } });
}
// Slice in Python/Pillow into a temp dir, then write-if-changed (keeps the step idempotent).
// convert('RGBA') before crop keeps palette transparency; crop is pixel-exact (no resampling).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'build-assets-'));
try {
  python(
    `import sys, json, os
from PIL import Image
jobs = json.loads(sys.argv[1]); out = sys.argv[2]
for j in jobs:
    im = Image.open(j['src']).convert('RGBA')
    im.crop(tuple(j['box'])).save(os.path.join(out, j['n'] + '.png'), optimize=True)
`,
    [JSON.stringify(sliceJobs), tmp],
  );
  for (const j of sliceJobs) copyIfChanged(path.join(tmp, `${j.n}.png`), path.join(OUT_UI, `${j.n}.png`));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
prune(OUT_UI, uiKeep);

// ───────────────────────── 5. generated TS ─────────────────────────
const HEADER = '// GENERATED by tools/build-assets.mjs — do not edit by hand; change the manifest there and re-run\n// `node tools/build-assets.mjs`. Asset credits: CREDITS.md.\n';

const geomArgs = (key) => { const g = owGeom.get(key); return g.fw === 64 && g.fh === 64 ? '' : `, ${g.fw}, ${g.fh}`; };
const spectatorLine = (p) => {
  const useSheet = p.ow && !p.standIn;
  const parts = [`id: ${tsStr(p.id)}`, `name: ${tsStr(p.name)}`, `region: ${tsStr(p.region)}`, `era: ${tsStr(p.era)}`];
  if (useSheet) parts.push(`sheet: S[${tsStr(p.id)}]`);
  else parts.push(`art: ${tsStr(SD + p.art + '.png')}`);
  return `  { ${parts.join(', ')} },`;
};
const owTs = `${HEADER}
import type { Era } from './era';

const BASE = import.meta.env.BASE_URL;

/** RPG Maker XP charset: cols = walk frames (stand, step, stand, step — col 0 is the idle pose). */
export interface OverworldSheet {
  src: string;
  cols: number;
  rows: number;
  /** row index for each facing */
  dirRow: { down: number; left: number; right: number; up: number };
  /**
   * Frame size in px (sheet is cols*fw x rows*fh). Usually 64x64 (character ~x14-48, y8-62, feet at ~y60);
   * some Gen 5 sheets are wider (Caitlin 68x64) with the character centred — anchor at (fw/2, bottom).
   */
  fw: number;
  fh: number;
}

const sheet = (file: string, fw = 64, fh = 64): OverworldSheet => ({
  src: \`\${BASE}overworlds/\${file}.png\`,
  cols: ${SHEET.cols},
  rows: ${SHEET.rows},
  dirRow: { down: ${SHEET.dirRow.down}, left: ${SHEET.dirRow.left}, right: ${SHEET.dirRow.right}, up: ${SHEET.dirRow.up} },
  fw,
  fh,
});

/** Every named-trainer sheet in public/overworlds/, keyed by trainer id. */
const S: Record<string, OverworldSheet> = {
${PEOPLE.filter((p) => p.ow).map((p) => `  ${tsStr(p.id)}: sheet(${tsStr(p.id)}${geomArgs(p.id)}), // ${p.ow[0]}: ${path.basename(p.ow[1])}${p.standIn ? ' (stand-in)' : ''}`).join('\n')}
};

/** trainer ids that reuse another sheet */
const ALIAS: Record<string, OverworldSheet> = {
${Object.entries(TRAINER_ALIAS).map(([id, key]) => `  ${tsStr(id)}: sheet(${tsStr(key)}${geomArgs(key)}),`).join('\n')}
};

export function trainerOverworld(trainerId: string): OverworldSheet | undefined {
  return S[trainerId] ?? ALIAS[trainerId];
}

/** A real, named trainer who can watch the match. \`art\` (Showdown trainer sprite URL) is set only when there is no sheet. */
export interface Spectator {
  id: string;
  name: string;
  region: string;
  era: Era;
  sheet?: OverworldSheet;
  art?: string;
}

const PEOPLE: Spectator[] = [
${PEOPLE.filter((p) => p.spectator !== false).map(spectatorLine).join('\n')}
];

/** Every recognisable real trainer of an era (old = Kanto/Johto/Hoenn/Sinnoh, new = Unova→Paldea), minus \`exclude\` ids. */
export function spectators(era: Era, exclude: string[] = []): Spectator[] {
  return PEOPLE.filter((p) => p.era === era && !exclude.includes(p.id));
}

/** @deprecated generic NPC crowd per arena — use spectators(). */
const POOLS: Record<string, OverworldSheet[]> = {
${Object.entries(CROWD_POOLS).map(([arena, keys]) => `  ${tsStr(arena)}: [${keys.map((k) => `sheet(${tsStr(crowdKey[k])}${geomArgs(crowdKey[k])})`).join(', ')}],`).join('\n')}
};

/** @deprecated Spectator sheets for an arena (empty array for unknown arenas). Use spectators(). */
export function crowdPool(arenaId: string): OverworldSheet[] {
  return POOLS[arenaId] ?? [];
}
`;
writeIfChanged(OUT_OW_TS, Buffer.from(owTs));

const sfxLine = ([key, [name, rel]]) => `  ${key}: \`\${SFX_DIR}${name}.wav\`, // ${rel}`;
const audioTs = `${HEADER}
const BASE = import.meta.env.BASE_URL;
const SFX_DIR = \`\${BASE}audio/sfx/\`;
const MUSIC_DIR = \`\${BASE}audio/music/\`;

export type SfxKey = ${Object.keys(SFX).map(tsStr).join(' | ')};

/** 16-bit PCM WAV (Gen 4 SFX pack by Deo; damage/faint/buzzer/level-up are Gen 3 rips by iteachvader). */
export const SFX: Record<SfxKey, string> = {
${Object.entries(SFX).map(sfxLine).join('\n')}
};

/** Optional extras shipped alongside SFX. */
export const SFX_EXTRA: Record<${Object.keys(SFX_EXTRA).map(tsStr).join(' | ')}, string> = {
${Object.entries(SFX_EXTRA).map(sfxLine).join('\n')}
};

export interface MusicTrack {
  id: string;
  title: string;
  src: string;
  kind: 'battle' | 'victory' | 'menu';
  /** seconds (from MP3 frame count) */
  duration: number;
  /**
   * These are OST rips (loop played ~twice, then a ~4 s fade-out) — NOT seamless loops.
   * Loop by restarting/crossfading before \`fadeStart\`; MP3 encoder padding also prevents sample-exact gapless.
   */
  fadeStart: number;
}

/** 320 kbps CBR MP3. No victory/menu tracks exist in the source pack. */
export const MUSIC: MusicTrack[] = [
${MUSIC.map((m) => `  { id: ${tsStr(m.id)}, title: ${tsStr(m.title)}, src: \`\${MUSIC_DIR}${m.id}.mp3\`, kind: ${tsStr(m.kind)}, duration: ${m.duration}, fadeStart: ${Math.max(0, Math.round((m.duration - 5) * 10) / 10)} },`).join('\n')}
];
`;
writeIfChanged(OUT_AUDIO_TS, Buffer.from(audioTs));

// ───────────────────────── summary ─────────────────────────
const sizes = { overworlds: dirBytes(OUT_OW), sfx: dirBytes(OUT_SFX), music: dirBytes(OUT_MUSIC), ui: dirBytes(OUT_UI) };
const total = Object.values(sizes).reduce((a, b) => a + b, 0);
console.log(`done: ${stats.written} written, ${stats.unchanged} unchanged, ${stats.removed} pruned`);
console.log(`  overworlds ${owKeep.size} files ${fmtMB(sizes.overworlds)} | sfx ${sfxKeep.size} ${fmtMB(sizes.sfx)} | music ${musicKeep.size} ${fmtMB(sizes.music)} | ui ${uiKeep.size} ${fmtMB(sizes.ui)} | total ${fmtMB(total)} (${total} B)`);
for (const m of MUSIC) console.log(`  ♪ ${m.id}: ${m.duration}s ${m.bitrates.join('/')}kbps ${m.sampleRate}Hz ${fmtMB(m.bytes)}`);
