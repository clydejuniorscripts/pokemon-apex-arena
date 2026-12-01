// Preset trainers & teams for the VS screen. Matchups follow the "Pokemon Battlegrounds" series
// (Professor Oak vs Giovanni in Cerulean Cave, etc.) plus the original gym leaders, Elite Four,
// champions, rivals and villain bosses, each tied to a home arena (docs/arenas.md ids).
//
// Art: Pokémon Showdown trainer sprites — every URL below was verified to return HTTP 200.
// Overworld: keys of public/overworlds/<key>.png (only keys that exist there are referenced).
// Levels: champions / Elite Four / bosses 100, gym leaders 80-90, rival 90, grunt 75.
// Every species, ability and move is validated by tools/data-smoke.ts (getSpecies / getMove / canLearn).

import type { PokemonSet, TrainerDef } from '../types.ts';

const ART = (name: string) => `https://play.pokemonshowdown.com/sprites/trainers/${name}.png`;

function mon(
  species: string,
  ability: string,
  item: string | undefined,
  moves: string[],
  nature?: string,
  level = 100,
): PokemonSet {
  const set: PokemonSet = { species, level, ability, moves };
  if (item) set.item = item;
  if (nature) set.nature = nature;
  return set;
}

/** Set every member of a team to one level. */
function lv(level: number, team: PokemonSet[]): PokemonSet[] {
  for (const p of team) p.level = level;
  return team;
}

export const REGIONS = ['Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Unova', 'Kalos', 'Alola', 'Galar', 'Paldea'] as const;

function tr(
  id: string, name: string, title: string, region: string, home: string, art: string, color: string, team: PokemonSet[],
): TrainerDef {
  return { id, name, title, region, home, art: ART(art), color, team };
}

export const TRAINERS: TrainerDef[] = [
  // ───────────────────────── Series originals (ids are persisted in menu state — keep them) ─────────────────────────
  {
    id: 'oak',
    name: 'Professor Oak',
    title: 'Pokémon Professor',
    region: 'Kanto',
    home: 'pallet-town',
    overworld: 'oak',
    art: ART('oak'),
    color: '#c9a86a',
    team: [
      mon('tauros', 'Intimidate', 'Life Orb', ['doubleedge', 'ragingbull', 'earthquake', 'closecombat'], 'Jolly'),
      mon('gyarados', 'Intimidate', 'Leftovers', ['waterfall', 'dragondance', 'earthquake', 'icefang'], 'Adamant'),
      mon('exeggutor', 'Chlorophyll', 'Sitrus Berry', ['psychic', 'gigadrain', 'hypnosis', 'leafstorm'], 'Modest'),
      mon('venusaur', 'Chlorophyll', 'Heat Rock', ['solarbeam', 'sludgebomb', 'sunnyday', 'earthquake'], 'Modest'),
      mon('arcanine', 'Intimidate', 'Choice Band', ['flareblitz', 'extremespeed', 'wildcharge', 'closecombat'], 'Adamant'),
      // Oak "brought a surprise".
      mon('mew', 'Synchronize', 'Life Orb', ['psychic', 'aurasphere', 'icebeam', 'nastyplot'], 'Timid'),
    ],
  },
  {
    // The series' Cerulean Cave version (Viridian Gym is his alt arena).
    id: 'giovanni',
    name: 'Giovanni',
    title: 'Team Rocket Boss',
    region: 'Kanto',
    home: 'cerulean-cave',
    overworld: 'giovanni',
    art: ART('giovanni'),
    color: '#e0463e',
    team: [
      mon('dugtrio', 'Arena Trap', 'Focus Sash', ['earthquake', 'sandstorm', 'stoneedge', 'suckerpunch'], 'Jolly'),
      mon('garchomp', 'Rough Skin', 'Choice Scarf', ['outrage', 'brickbreak', 'rockslide', 'earthquake'], 'Jolly'),
      mon('persian', 'Technician', 'Silk Scarf', ['payday', 'fakeout', 'knockoff', 'uturn'], 'Jolly'),
      mon('nidoking', 'Sheer Force', 'Life Orb', ['earthpower', 'sludgewave', 'icebeam', 'thunderbolt'], 'Timid'),
      mon('rhyperior', 'Solid Rock', 'Weakness Policy', ['rockwrecker', 'earthquake', 'megahorn', 'rockpolish'], 'Adamant'),
      // Deliberate era exception: the series' Oak vs Giovanni video ends with Mega Mewtwo Y.
      mon('mewtwomegay', 'Insomnia', 'Mewtwonite Y', ['psystrike', 'fireblast', 'icebeam', 'aurasphere'], 'Timid'),
    ],
  },
  {
    id: 'red',
    name: 'Red',
    title: 'Pokémon Trainer',
    region: 'Kanto',
    home: 'mt-silver',
    overworld: 'red',
    art: ART('red'),
    color: '#d8323c',
    team: [
      mon('pikachu', 'Static', 'Light Ball', ['volttackle', 'irontail', 'quickattack', 'thunderbolt'], 'Hasty'),
      mon('lapras', 'Water Absorb', 'Leftovers', ['hydropump', 'icebeam', 'thunderbolt', 'bodyslam'], 'Modest'),
      mon('snorlax', 'Thick Fat', 'Leftovers', ['bodyslam', 'earthquake', 'rest', 'curse'], 'Adamant'),
      mon('venusaur', 'Overgrow', 'Black Sludge', ['gigadrain', 'sludgebomb', 'sleeppowder', 'leechseed'], 'Calm'),
      // Deliberate era exception: the channel's Red vs Blue ends with Red's Charizard Mega Evolving (Mega X).
      // The sim starts megas in base form and Mega Evolves them mid-battle.
      mon('charizardmegax', 'Tough Claws', 'Charizardite X', ['flareblitz', 'dragonclaw', 'earthquake', 'dragondance'], 'Jolly'),
      mon('blastoise', 'Torrent', 'White Herb', ['hydropump', 'icebeam', 'shellsmash', 'earthquake'], 'Modest'),
    ],
  },
  {
    id: 'gold',
    name: 'Gold',
    title: 'Pokémon Trainer',
    region: 'Johto',
    home: 'route-1',
    overworld: 'gold',
    art: ART('ethan'), // Showdown files Gold under "ethan"
    color: '#f2b632',
    team: [
      mon('typhlosion', 'Blaze', 'Choice Specs', ['eruption', 'fireblast', 'focusblast', 'shadowball'], 'Timid'),
      mon('togekiss', 'Serene Grace', 'Leftovers', ['airslash', 'dazzlinggleam', 'thunderwave', 'roost'], 'Timid'),
      mon('ampharos', 'Static', 'Assault Vest', ['thunderbolt', 'dragonpulse', 'focusblast', 'voltswitch'], 'Modest'),
      mon('heracross', 'Guts', 'Flame Orb', ['closecombat', 'megahorn', 'knockoff', 'stoneedge'], 'Jolly'),
      mon('espeon', 'Magic Bounce', 'Life Orb', ['psychic', 'dazzlinggleam', 'calmmind', 'morningsun'], 'Timid'),
      mon('hooh', 'Regenerator', 'Heavy-Duty Boots', ['sacredfire', 'bravebird', 'earthquake', 'recover'], 'Adamant'),
    ],
  },
  {
    id: 'blue',
    name: 'Blue',
    title: 'Kanto Champion',
    region: 'Kanto',
    home: 'champion-room',
    overworld: 'blue',
    art: ART('blue'),
    color: '#3b6fd8',
    team: [
      mon('pidgeot', 'Keen Eye', 'Heavy-Duty Boots', ['hurricane', 'heatwave', 'uturn', 'roost'], 'Timid'),
      mon('alakazam', 'Magic Guard', 'Life Orb', ['psychic', 'focusblast', 'shadowball', 'nastyplot'], 'Timid'),
      mon('rhydon', 'Lightning Rod', 'Eviolite', ['earthquake', 'stoneedge', 'megahorn', 'swordsdance'], 'Adamant'),
      mon('gyarados', 'Moxie', 'Lum Berry', ['waterfall', 'dragondance', 'earthquake', 'stoneedge'], 'Jolly'),
      mon('exeggutor', 'Harvest', 'Sitrus Berry', ['psychic', 'gigadrain', 'leechseed', 'hypnosis'], 'Bold'),
      mon('arcanine', 'Intimidate', 'Leftovers', ['flareblitz', 'extremespeed', 'crunch', 'morningsun'], 'Adamant'),
    ],
  },
  {
    id: 'lance',
    name: 'Lance',
    title: 'Elite Four / Champion',
    region: 'Kanto',
    home: 'champion-room',
    overworld: 'lance',
    art: ART('lance'),
    color: '#8a3fc4',
    team: [
      mon('dragonite', 'Multiscale', 'Lum Berry', ['outrage', 'extremespeed', 'earthquake', 'dragondance'], 'Adamant'),
      mon('gyarados', 'Intimidate', 'Leftovers', ['waterfall', 'dragondance', 'icefang', 'earthquake'], 'Adamant'),
      mon('aerodactyl', 'Rock Head', 'Life Orb', ['stoneedge', 'doubleedge', 'earthquake', 'aerialace'], 'Jolly'),
      mon('charizard', 'Blaze', 'Life Orb', ['flareblitz', 'dragonclaw', 'earthquake', 'dragondance'], 'Jolly'),
      mon('kingdra', 'Swift Swim', 'Choice Specs', ['hydropump', 'dracometeor', 'icebeam', 'surf'], 'Modest'),
      mon('salamence', 'Intimidate', 'Choice Band', ['outrage', 'dualwingbeat', 'earthquake', 'firefang'], 'Adamant'),
    ],
  },
  {
    id: 'cynthia',
    name: 'Cynthia',
    title: 'Sinnoh Champion',
    region: 'Sinnoh',
    home: 'sinnoh-champion-room',
    overworld: 'cynthia',
    art: ART('cynthia'),
    color: '#2b2b33',
    team: [
      mon('spiritomb', 'Infiltrator', 'Leftovers', ['shadowball', 'darkpulse', 'willowisp', 'painsplit'], 'Calm'),
      mon('roserade', 'Technician', 'Life Orb', ['gigadrain', 'sludgebomb', 'shadowball', 'spikes'], 'Timid'),
      mon('togekiss', 'Serene Grace', 'Leftovers', ['airslash', 'dazzlinggleam', 'nastyplot', 'roost'], 'Timid'),
      mon('lucario', 'Inner Focus', 'Life Orb', ['aurasphere', 'flashcannon', 'vacuumwave', 'nastyplot'], 'Timid'),
      mon('milotic', 'Marvel Scale', 'Flame Orb', ['scald', 'icebeam', 'recover', 'dragontail'], 'Bold'),
      mon('garchomp', 'Rough Skin', 'Life Orb', ['earthquake', 'outrage', 'stoneedge', 'swordsdance'], 'Jolly'),
    ],
  },
  {
    id: 'steven',
    name: 'Steven',
    title: 'Hoenn Champion',
    region: 'Hoenn',
    home: 'meteor-falls',
    overworld: 'steven',
    art: ART('steven'),
    color: '#6f8fae',
    team: [
      mon('skarmory', 'Sturdy', 'Rocky Helmet', ['bravebird', 'spikes', 'roost', 'irondefense'], 'Impish'),
      // SoulGold gives Claydol only the hack-custom Allseeing Idol (Levitate is gone).
      mon('claydol', 'Allseeing Idol', 'Leftovers', ['earthpower', 'psychic', 'rapidspin', 'stealthrock'], 'Bold'),
      mon('aggron', 'Rock Head', 'Choice Band', ['headsmash', 'heavyslam', 'earthquake', 'icepunch'], 'Adamant'),
      mon('cradily', 'Storm Drain', 'Leftovers', ['gigadrain', 'stoneedge', 'recover', 'stealthrock'], 'Careful'),
      mon('armaldo', 'Battle Armor', 'Life Orb', ['stoneedge', 'xscissor', 'earthquake', 'swordsdance'], 'Adamant'),
      mon('metagross', 'Clear Body', 'Life Orb', ['meteormash', 'zenheadbutt', 'earthquake', 'bulletpunch'], 'Adamant'),
    ],
  },
  {
    id: 'n',
    name: 'N',
    title: 'King of Team Plasma',
    region: 'Unova',
    home: 'ns-castle',
    overworld: 'n',
    art: ART('n'),
    color: '#55a86a',
    team: [
      mon('zoroark', 'Illusion', 'Life Orb', ['darkpulse', 'flamethrower', 'focusblast', 'nastyplot'], 'Timid'),
      // Carracosta has no PMD sprite; Sigilyph (N's Chargestone pick) stands in.
      mon('sigilyph', 'Magic Guard', 'Life Orb', ['psychic', 'airslash', 'heatwave', 'calmmind'], 'Timid'),
      mon('vanilluxe', 'Snow Warning', 'Never-Melt Ice', ['blizzard', 'freezedry', 'flashcannon', 'explosion'], 'Modest'),
      mon('archeops', 'Defeatist', 'Life Orb', ['acrobatics', 'stoneedge', 'earthquake', 'uturn'], 'Jolly'),
      mon('klinklang', 'Clear Body', 'Leftovers', ['geargrind', 'shiftgear', 'wildcharge', 'steelbeam'], 'Adamant'),
      mon('zekrom', 'Teravolt', 'Life Orb', ['boltstrike', 'outrage', 'dragondance', 'crunch'], 'Adamant'),
    ],
  },
  {
    id: 'leon',
    name: 'Leon',
    title: 'Galar Champion',
    region: 'Galar',
    home: 'wyndon-stadium',
    overworld: 'leon',
    art: ART('leon'),
    color: '#b3262e',
    team: [
      mon('aegislash', 'Stance Change', 'Leftovers', ['shadowball', 'flashcannon', 'kingsshield', 'shadowsneak'], 'Quiet'),
      mon('dragapult', 'Infiltrator', 'Choice Specs', ['dracometeor', 'shadowball', 'flamethrower', 'uturn'], 'Timid'),
      mon('haxorus', 'Mold Breaker', 'Lum Berry', ['outrage', 'earthquake', 'closecombat', 'dragondance'], 'Jolly'),
      mon('seismitoad', 'Swift Swim', 'Life Orb', ['hydropump', 'earthpower', 'sludgewave', 'raindance'], 'Modest'),
      // Era rule: Rhyperior & Charizard are old-gen; Leon's Galar starters stand in (his Gigantamax Rillaboom / Cinderace options).
      mon('rillaboom', 'Grassy Surge', 'Choice Band', ['woodhammer', 'grassyglide', 'knockoff', 'uturn'], 'Adamant'),
      mon('cinderace', 'Libero', 'Life Orb', ['pyroball', 'highjumpkick', 'suckerpunch', 'uturn'], 'Jolly'),
    ],
  },

  // ───────────────────────── Kanto gym leaders ─────────────────────────
  {
    id: 'brock',
    name: 'Brock',
    title: 'Pewter City Gym Leader',
    region: 'Kanto',
    home: 'pewter-gym',
    art: ART('brock'),
    color: '#9a7b4f',
    team: lv(80, [
      mon('onix', 'Sturdy', 'Eviolite', ['stealthrock', 'rockslide', 'earthquake', 'explosion'], 'Impish'),
      mon('golem', 'Sturdy', 'Custap Berry', ['stoneedge', 'earthquake', 'explosion', 'firepunch'], 'Adamant'),
      mon('omastar', 'Swift Swim', 'White Herb', ['shellsmash', 'hydropump', 'icebeam', 'earthpower'], 'Modest'),
      mon('kabutops', 'Swift Swim', 'Life Orb', ['stoneedge', 'liquidation', 'aquajet', 'swordsdance'], 'Adamant'),
      mon('aerodactyl', 'Rock Head', 'Choice Band', ['stoneedge', 'earthquake', 'doubleedge', 'crunch'], 'Jolly'),
      mon('rhyperior', 'Solid Rock', 'Weakness Policy', ['rockwrecker', 'earthquake', 'megahorn', 'icepunch'], 'Adamant'),
    ]),
  },
  {
    id: 'misty',
    name: 'Misty',
    title: 'Cerulean City Gym Leader',
    region: 'Kanto',
    home: 'cerulean-gym',
    art: ART('misty'),
    color: '#2f9bdc',
    team: lv(81, [
      mon('starmie', 'Natural Cure', 'Life Orb', ['hydropump', 'psychic', 'icebeam', 'thunderbolt'], 'Timid'),
      mon('gyarados', 'Intimidate', 'Leftovers', ['waterfall', 'dragondance', 'icefang', 'bounce'], 'Adamant'),
      mon('lapras', 'Water Absorb', 'Leftovers', ['surf', 'icebeam', 'thunderbolt', 'confuseray'], 'Modest'),
      mon('golduck', 'Cloud Nine', 'Life Orb', ['hydropump', 'icebeam', 'psychic', 'calmmind'], 'Timid'),
      mon('politoed', 'Drizzle', 'Damp Rock', ['hydropump', 'icebeam', 'hypnosis', 'focusblast'], 'Modest'),
      mon('dewgong', 'Thick Fat', 'Leftovers', ['surf', 'icebeam', 'aquajet', 'encore'], 'Calm'),
    ]),
  },
  {
    id: 'ltsurge',
    name: 'Lt. Surge',
    title: 'Vermilion City Gym Leader',
    region: 'Kanto',
    home: 'vermilion-harbor',
    art: ART('ltsurge'),
    color: '#e8b923',
    team: lv(82, [
      mon('raichu', 'Lightning Rod', 'Life Orb', ['thunderbolt', 'focusblast', 'grassknot', 'nastyplot'], 'Timid'),
      mon('electivire', 'Motor Drive', 'Life Orb', ['wildcharge', 'icepunch', 'crosschop', 'earthquake'], 'Jolly'),
      mon('magnezone', 'Magnet Pull', 'Choice Specs', ['thunderbolt', 'flashcannon', 'voltswitch', 'bodypress'], 'Modest'),
      mon('electrode', 'Aftermath', 'Focus Sash', ['thunderbolt', 'voltswitch', 'taunt', 'explosion'], 'Timid'),
      mon('jolteon', 'Volt Absorb', 'Choice Specs', ['thunderbolt', 'shadowball', 'voltswitch', 'hypervoice'], 'Timid'),
      mon('ampharos', 'Static', 'Leftovers', ['thunderbolt', 'dragonpulse', 'thunderwave', 'focusblast'], 'Modest'),
    ]),
  },
  {
    id: 'erika',
    name: 'Erika',
    title: 'Celadon City Gym Leader',
    region: 'Kanto',
    home: 'celadon-gym',
    art: ART('erika'),
    color: '#5bb85c',
    team: lv(83, [
      mon('vileplume', 'Effect Spore', 'Black Sludge', ['gigadrain', 'sludgebomb', 'sleeppowder', 'moonblast'], 'Calm'),
      mon('victreebel', 'Chlorophyll', 'Life Orb', ['powerwhip', 'sludgebomb', 'knockoff', 'swordsdance'], 'Adamant'),
      mon('tangrowth', 'Regenerator', 'Rocky Helmet', ['gigadrain', 'knockoff', 'sleeppowder', 'earthquake'], 'Relaxed'),
      mon('bellossom', 'Chlorophyll', 'Heat Rock', ['quiverdance', 'gigadrain', 'moonblast', 'sunnyday'], 'Modest'),
      mon('jumpluff', 'Infiltrator', 'Leftovers', ['acrobatics', 'leechseed', 'sleeppowder', 'uturn'], 'Jolly'),
      mon('roserade', 'Natural Cure', 'Life Orb', ['leafstorm', 'sludgebomb', 'shadowball', 'sleeppowder'], 'Timid'),
    ]),
  },
  {
    id: 'koga',
    name: 'Koga',
    title: 'Fuchsia City Gym Leader',
    region: 'Kanto',
    home: 'fuchsia-gym',
    art: ART('koga'),
    color: '#6a3d8f',
    team: lv(84, [
      mon('crobat', 'Infiltrator', 'Heavy-Duty Boots', ['bravebird', 'crosspoison', 'uturn', 'roost'], 'Jolly'),
      mon('weezing', 'Levitate', 'Black Sludge', ['sludgebomb', 'flamethrower', 'willowisp', 'toxicspikes'], 'Bold'),
      mon('muk', 'Poison Touch', 'Black Sludge', ['gunkshot', 'knockoff', 'drainpunch', 'shadowsneak'], 'Adamant'),
      mon('venomoth', 'Tinted Lens', 'Heavy-Duty Boots', ['quiverdance', 'bugbuzz', 'sludgebomb', 'sleeppowder'], 'Timid'),
      mon('ariados', 'Swarm', 'Focus Sash', ['megahorn', 'poisonjab', 'suckerpunch', 'stickyweb'], 'Jolly'),
      mon('forretress', 'Sturdy', 'Rocky Helmet', ['spikes', 'gyroball', 'rapidspin', 'toxicspikes'], 'Relaxed'),
    ]),
  },
  {
    id: 'sabrina',
    name: 'Sabrina',
    title: 'Saffron City Gym Leader',
    region: 'Kanto',
    home: 'saffron-gym',
    art: ART('sabrina'),
    color: '#c8418f',
    team: lv(85, [
      mon('alakazam', 'Magic Guard', 'Life Orb', ['psychic', 'focusblast', 'shadowball', 'calmmind'], 'Timid'),
      mon('espeon', 'Magic Bounce', 'Leftovers', ['psychic', 'dazzlinggleam', 'calmmind', 'morningsun'], 'Timid'),
      mon('mrmime', 'Filter', 'Light Clay', ['psychic', 'dazzlinggleam', 'reflect', 'lightscreen'], 'Timid'),
      mon('slowbro', 'Regenerator', 'Leftovers', ['scald', 'psychic', 'slackoff', 'thunderwave'], 'Bold'),
      mon('hypno', 'Insomnia', 'Leftovers', ['psychic', 'hypnosis', 'focusblast', 'nastyplot'], 'Modest'),
      mon('gardevoir', 'Trace', 'Choice Scarf', ['moonblast', 'psychic', 'mysticalfire', 'trick'], 'Timid'),
    ]),
  },
  {
    id: 'blaine',
    name: 'Blaine',
    title: 'Cinnabar Island Gym Leader',
    region: 'Kanto',
    home: 'cinnabar-beach',
    art: ART('blaine'),
    color: '#e8582a',
    team: lv(86, [
      mon('magmortar', 'Flame Body', 'Life Orb', ['fireblast', 'thunderbolt', 'focusblast', 'psychic'], 'Modest'),
      mon('arcanine', 'Intimidate', 'Choice Band', ['flareblitz', 'extremespeed', 'wildcharge', 'closecombat'], 'Adamant'),
      mon('rapidash', 'Flash Fire', 'Life Orb', ['flareblitz', 'wildcharge', 'highhorsepower', 'morningsun'], 'Jolly'),
      mon('ninetales', 'Drought', 'Heat Rock', ['fireblast', 'solarbeam', 'nastyplot', 'willowisp'], 'Timid'),
      mon('magcargo', 'Flame Body', 'White Herb', ['shellsmash', 'fireblast', 'earthpower', 'ancientpower'], 'Modest'),
      mon('flareon', 'Flash Fire', 'Flame Orb', ['flareblitz', 'facade', 'superpower', 'quickattack'], 'Adamant'),
    ]),
  },

  // ───────────────────────── Kanto Elite Four ─────────────────────────
  {
    id: 'lorelei',
    name: 'Lorelei',
    title: 'Elite Four',
    region: 'Kanto',
    home: 'seafoam-islands',
    art: ART('lorelei-gen1'),
    color: '#5b7fd6',
    team: [
      mon('dewgong', 'Thick Fat', 'Leftovers', ['surf', 'icebeam', 'protect', 'toxic'], 'Calm'),
      mon('cloyster', 'Skill Link', 'King\'s Rock', ['shellsmash', 'iciclespear', 'rockblast', 'liquidation'], 'Jolly'),
      mon('slowbro', 'Oblivious', 'Leftovers', ['surf', 'psychic', 'icebeam', 'slackoff'], 'Bold'),
      mon('jynx', 'Dry Skin', 'Life Orb', ['icebeam', 'psychic', 'lovelykiss', 'nastyplot'], 'Timid'),
      mon('lapras', 'Shell Armor', 'Leftovers', ['freezedry', 'hydropump', 'thunderbolt', 'sing'], 'Modest'),
      mon('mamoswine', 'Thick Fat', 'Life Orb', ['iciclecrash', 'earthquake', 'iceshard', 'knockoff'], 'Adamant'),
    ],
  },
  {
    id: 'bruno',
    name: 'Bruno',
    title: 'Elite Four',
    region: 'Kanto',
    home: 'victory-road',
    art: ART('bruno'),
    color: '#8c5a2b',
    team: [
      mon('steelix', 'Sturdy', 'Leftovers', ['earthquake', 'ironhead', 'stealthrock', 'curse'], 'Impish'),
      mon('hitmonchan', 'Iron Fist', 'Life Orb', ['drainpunch', 'machpunch', 'icepunch', 'thunderpunch'], 'Adamant'),
      mon('hitmonlee', 'Reckless', 'Life Orb', ['highjumpkick', 'knockoff', 'machpunch', 'stoneedge'], 'Jolly'),
      mon('hitmontop', 'Intimidate', 'Leftovers', ['closecombat', 'rapidspin', 'suckerpunch', 'tripleaxel'], 'Impish'),
      mon('machamp', 'No Guard', 'Life Orb', ['dynamicpunch', 'stoneedge', 'knockoff', 'bulletpunch'], 'Adamant'),
      mon('poliwrath', 'Swift Swim', 'Life Orb', ['liquidation', 'closecombat', 'icepunch', 'bulkup'], 'Adamant'),
    ],
  },
  {
    id: 'agatha',
    name: 'Agatha',
    title: 'Elite Four',
    region: 'Kanto',
    home: 'pokemon-tower',
    art: ART('agatha-gen1'),
    color: '#5e3d7a',
    team: [
      mon('gengar', 'Cursed Body', 'Life Orb', ['shadowball', 'sludgebomb', 'focusblast', 'nastyplot'], 'Timid'),
      mon('crobat', 'Inner Focus', 'Heavy-Duty Boots', ['bravebird', 'poisonfang', 'uturn', 'roost'], 'Jolly'),
      mon('arbok', 'Intimidate', 'Black Sludge', ['gunkshot', 'earthquake', 'glare', 'suckerpunch'], 'Adamant'),
      mon('banette', 'Frisk', 'Life Orb', ['shadowclaw', 'gunkshot', 'shadowsneak', 'willowisp'], 'Adamant'),
      mon('dusclops', 'Frisk', 'Eviolite', ['nightshade', 'willowisp', 'painsplit', 'trickroom'], 'Relaxed'),
      mon('mismagius', 'Levitate', 'Life Orb', ['shadowball', 'mysticalfire', 'dazzlinggleam', 'nastyplot'], 'Timid'),
    ],
  },

  // ───────────────────────── Johto gym leaders & Elite Four ─────────────────────────
  {
    id: 'falkner',
    name: 'Falkner',
    title: 'Violet City Gym Leader',
    region: 'Johto',
    home: 'indigo-plateau',
    art: ART('falkner'),
    color: '#6fa8dc',
    team: lv(80, [
      mon('pidgeot', 'Big Pecks', 'Heavy-Duty Boots', ['hurricane', 'heatwave', 'uturn', 'roost'], 'Timid'),
      mon('noctowl', 'Tinted Lens', 'Leftovers', ['hurricane', 'psychic', 'roost', 'nastyplot'], 'Modest'),
      mon('skarmory', 'Sturdy', 'Rocky Helmet', ['bravebird', 'spikes', 'roost', 'whirlwind'], 'Impish'),
      mon('xatu', 'Magic Bounce', 'Leftovers', ['psychic', 'airslash', 'uturn', 'roost'], 'Timid'),
      mon('dodrio', 'Early Bird', 'Choice Band', ['bravebird', 'drillrun', 'knockoff', 'swordsdance'], 'Jolly'),
      mon('honchkrow', 'Super Luck', 'Life Orb', ['bravebird', 'suckerpunch', 'heatwave', 'roost'], 'Adamant'),
    ]),
  },
  {
    id: 'bugsy',
    name: 'Bugsy',
    title: 'Azalea Town Gym Leader',
    region: 'Johto',
    home: 'viridian-forest',
    art: ART('bugsy'),
    color: '#7cb342',
    team: lv(81, [
      mon('scizor', 'Technician', 'Life Orb', ['bulletpunch', 'uturn', 'knockoff', 'swordsdance'], 'Adamant'),
      mon('heracross', 'Guts', 'Flame Orb', ['closecombat', 'megahorn', 'knockoff', 'facade'], 'Jolly'),
      mon('pinsir', 'Moxie', 'Life Orb', ['xscissor', 'closecombat', 'stoneedge', 'swordsdance'], 'Jolly'),
      mon('yanmega', 'Speed Boost', 'Life Orb', ['bugbuzz', 'airslash', 'gigadrain', 'uturn'], 'Timid'),
      mon('shuckle', 'Sturdy', 'Mental Herb', ['stickyweb', 'stealthrock', 'encore', 'infestation'], 'Bold'),
      mon('beedrill', 'Sniper', 'Scope Lens', ['poisonjab', 'xscissor', 'drillrun', 'uturn'], 'Jolly'),
    ]),
  },
  {
    id: 'whitney',
    name: 'Whitney',
    title: 'Goldenrod City Gym Leader',
    region: 'Johto',
    home: 'indigo-plateau',
    art: ART('whitney'),
    color: '#f48fb1',
    team: lv(82, [
      mon('miltank', 'Thick Fat', 'Leftovers', ['bodyslam', 'rollout', 'milkdrink', 'earthquake'], 'Careful'),
      mon('clefable', 'Magic Guard', 'Life Orb', ['moonblast', 'flamethrower', 'softboiled', 'calmmind'], 'Bold'),
      mon('wigglytuff', 'Competitive', 'Leftovers', ['hypervoice', 'dazzlinggleam', 'fireblast', 'sing'], 'Modest'),
      mon('girafarig', 'Sap Sipper', 'Life Orb', ['psychic', 'hypervoice', 'thunderbolt', 'nastyplot'], 'Timid'),
      mon('ursaring', 'Guts', 'Flame Orb', ['facade', 'closecombat', 'crunch', 'swordsdance'], 'Jolly'),
      mon('blissey', 'Natural Cure', 'Heavy-Duty Boots', ['seismictoss', 'softboiled', 'thunderwave', 'stealthrock'], 'Bold'),
    ]),
  },
  {
    id: 'morty',
    name: 'Morty',
    title: 'Ecruteak City Gym Leader',
    region: 'Johto',
    home: 'ecruteak-tower',
    art: ART('morty'),
    color: '#7b5ea7',
    team: lv(83, [
      mon('gengar', 'Cursed Body', 'Choice Specs', ['shadowball', 'sludgebomb', 'focusblast', 'thunderbolt'], 'Timid'),
      mon('mismagius', 'Levitate', 'Leftovers', ['shadowball', 'willowisp', 'painsplit', 'nastyplot'], 'Timid'),
      mon('drifblim', 'Unburden', 'Sitrus Berry', ['shadowball', 'airslash', 'willowisp', 'calmmind'], 'Timid'),
      mon('dusknoir', 'Frisk', 'Leftovers', ['poltergeist', 'earthquake', 'shadowsneak', 'icepunch'], 'Adamant'),
      mon('sableye', 'Prankster', 'Leftovers', ['knockoff', 'willowisp', 'recover', 'foulplay'], 'Careful'),
      mon('froslass', 'Cursed Body', 'Focus Sash', ['icebeam', 'shadowball', 'spikes', 'destinybond'], 'Timid'),
    ]),
  },
  {
    id: 'chuck',
    name: 'Chuck',
    title: 'Cianwood City Gym Leader',
    region: 'Johto',
    home: 'victory-road',
    art: ART('chuck'),
    color: '#c0763a',
    team: lv(84, [
      mon('poliwrath', 'Water Absorb', 'Leftovers', ['liquidation', 'closecombat', 'bulkup', 'rest'], 'Adamant'),
      // Era rule: Annihilape (Gen 9) -> its pre-evolution Primeape, Chuck's HGSS original.
      mon('primeape', 'Defiant', 'Eviolite', ['closecombat', 'uturn', 'stoneedge', 'bulkup'], 'Jolly'),
      mon('hariyama', 'Guts', 'Flame Orb', ['closecombat', 'knockoff', 'bulletpunch', 'headlongrush'], 'Adamant'),
      mon('medicham', 'Pure Power', 'Choice Band', ['highjumpkick', 'zenheadbutt', 'bulletpunch', 'icepunch'], 'Jolly'),
      mon('breloom', 'Technician', 'Life Orb', ['machpunch', 'bulletseed', 'spore', 'rocktomb'], 'Jolly'),
      // Era rule: Conkeldurr (Gen 5) -> Machamp.
      mon('machamp', 'Guts', 'Flame Orb', ['closecombat', 'facade', 'knockoff', 'bulletpunch'], 'Adamant'),
    ]),
  },
  {
    id: 'jasmine',
    name: 'Jasmine',
    title: 'Olivine City Gym Leader',
    region: 'Johto',
    home: 'indigo-plateau',
    art: ART('jasmine'),
    color: '#90a4ae',
    team: lv(85, [
      mon('steelix', 'Sturdy', 'Leftovers', ['ironhead', 'earthquake', 'stealthrock', 'dragontail'], 'Impish'),
      mon('magnezone', 'Sturdy', 'Leftovers', ['thunderbolt', 'flashcannon', 'voltswitch', 'thunderwave'], 'Modest'),
      mon('skarmory', 'Sturdy', 'Rocky Helmet', ['bravebird', 'spikes', 'roost', 'irondefense'], 'Impish'),
      mon('forretress', 'Sturdy', 'Leftovers', ['gyroball', 'voltswitch', 'rapidspin', 'spikes'], 'Relaxed'),
      mon('empoleon', 'Competitive', 'Leftovers', ['hydropump', 'flashcannon', 'icebeam', 'roost'], 'Modest'),
      // Amphy, the Glitter Lighthouse Ampharos.
      mon('ampharos', 'Static', 'Life Orb', ['thunderbolt', 'dragonpulse', 'powergem', 'agility'], 'Modest'),
    ]),
  },
  {
    id: 'pryce',
    name: 'Pryce',
    title: 'Mahogany Town Gym Leader',
    region: 'Johto',
    home: 'seafoam-islands',
    art: ART('pryce'),
    color: '#8fd3f4',
    team: lv(86, [
      mon('mamoswine', 'Thick Fat', 'Choice Band', ['iciclecrash', 'earthquake', 'iceshard', 'knockoff'], 'Adamant'),
      mon('dewgong', 'Thick Fat', 'Leftovers', ['surf', 'icebeam', 'perishsong', 'protect'], 'Calm'),
      mon('walrein', 'Thick Fat', 'Leftovers', ['surf', 'icebeam', 'superfang', 'protect'], 'Bold'),
      mon('glaceon', 'Ice Body', 'Life Orb', ['icebeam', 'shadowball', 'freezedry', 'calmmind'], 'Modest'),
      mon('abomasnow', 'Snow Warning', 'Life Orb', ['blizzard', 'gigadrain', 'earthquake', 'iceshard'], 'Mild'),
      mon('weavile', 'Pressure', 'Choice Band', ['tripleaxel', 'knockoff', 'iceshard', 'lowkick'], 'Jolly'),
    ]),
  },
  {
    id: 'clair',
    name: 'Clair',
    title: 'Blackthorn City Gym Leader',
    region: 'Johto',
    home: 'dragons-den',
    art: ART('clair'),
    color: '#3d5afe',
    team: lv(88, [
      mon('kingdra', 'Swift Swim', 'Life Orb', ['hydropump', 'dracometeor', 'icebeam', 'raindance'], 'Modest'),
      mon('dragonite', 'Multiscale', 'Heavy-Duty Boots', ['dragondance', 'outrage', 'extremespeed', 'earthquake'], 'Adamant'),
      mon('dragonair', 'Shed Skin', 'Eviolite', ['dragontail', 'thunderwave', 'waterfall', 'extremespeed'], 'Adamant'),
      mon('altaria', 'Natural Cure', 'Leftovers', ['dracometeor', 'roost', 'flamethrower', 'cottonguard'], 'Bold'),
      mon('flygon', 'Levitate', 'Choice Scarf', ['earthquake', 'outrage', 'uturn', 'stoneedge'], 'Jolly'),
      mon('gyarados', 'Intimidate', 'Life Orb', ['waterfall', 'dragondance', 'earthquake', 'outrage'], 'Adamant'),
    ]),
  },
  {
    id: 'janine',
    name: 'Janine',
    title: 'Fuchsia City Gym Leader',
    region: 'Johto',
    home: 'fuchsia-gym',
    art: ART('janine'),
    color: '#ab47bc',
    team: lv(84, [
      mon('crobat', 'Infiltrator', 'Heavy-Duty Boots', ['crosspoison', 'bravebird', 'uturn', 'taunt'], 'Jolly'),
      mon('weezing', 'Neutralizing Gas', 'Black Sludge', ['sludgebomb', 'fireblast', 'painsplit', 'toxicspikes'], 'Bold'),
      mon('ariados', 'Insomnia', 'Black Sludge', ['poisonjab', 'leechlife', 'stickyweb', 'toxicspikes'], 'Impish'),
      mon('venomoth', 'Tinted Lens', 'Heavy-Duty Boots', ['quiverdance', 'bugbuzz', 'sludgebomb', 'sleeppowder'], 'Timid'),
      mon('toxicroak', 'Dry Skin', 'Life Orb', ['gunkshot', 'drainpunch', 'suckerpunch', 'swordsdance'], 'Adamant'),
      mon('drapion', 'Sniper', 'Scope Lens', ['knockoff', 'poisonjab', 'earthquake', 'swordsdance'], 'Jolly'),
    ]),
  },
  {
    id: 'will',
    name: 'Will',
    title: 'Elite Four',
    region: 'Johto',
    home: 'saffron-gym',
    art: ART('will'),
    color: '#8e44ad',
    team: [
      mon('xatu', 'Magic Bounce', 'Leftovers', ['psychic', 'airslash', 'thunderwave', 'roost'], 'Timid'),
      mon('exeggutor', 'Harvest', 'Sitrus Berry', ['psychic', 'gigadrain', 'leechseed', 'hypnosis'], 'Bold'),
      mon('slowbro', 'Regenerator', 'Leftovers', ['scald', 'psyshock', 'slackoff', 'calmmind'], 'Bold'),
      mon('jynx', 'Dry Skin', 'Life Orb', ['icebeam', 'psychic', 'lovelykiss', 'nastyplot'], 'Timid'),
      mon('bronzong', 'Levitate', 'Leftovers', ['gyroball', 'earthquake', 'stealthrock', 'trickroom'], 'Relaxed'),
      mon('gallade', 'Sharpness', 'Life Orb', ['psychocut', 'sacredsword', 'leafblade', 'swordsdance'], 'Jolly'),
    ],
  },
  {
    id: 'karen',
    name: 'Karen',
    title: 'Elite Four',
    region: 'Johto',
    home: 'champion-room',
    art: ART('karen'),
    color: '#37474f',
    team: [
      mon('umbreon', 'Synchronize', 'Leftovers', ['foulplay', 'wish', 'protect', 'yawn'], 'Calm'),
      mon('houndoom', 'Flash Fire', 'Life Orb', ['fireblast', 'darkpulse', 'sludgebomb', 'nastyplot'], 'Timid'),
      mon('honchkrow', 'Moxie', 'Life Orb', ['bravebird', 'suckerpunch', 'heatwave', 'roost'], 'Adamant'),
      mon('gengar', 'Cursed Body', 'Life Orb', ['shadowball', 'sludgebomb', 'focusblast', 'nastyplot'], 'Timid'),
      mon('vileplume', 'Effect Spore', 'Black Sludge', ['gigadrain', 'sludgebomb', 'sleeppowder', 'strengthsap'], 'Calm'),
      mon('tyranitar', 'Sand Stream', 'Life Orb', ['stoneedge', 'crunch', 'earthquake', 'dragondance'], 'Adamant'),
    ],
  },

  // ───────────────────────── Champions ─────────────────────────
  {
    id: 'wallace',
    name: 'Wallace',
    title: 'Hoenn Champion',
    region: 'Hoenn',
    home: 'sootopolis-crater',
    art: ART('wallace'),
    color: '#26a69a',
    team: [
      mon('wailord', 'Water Veil', 'Leftovers', ['waterspout', 'hydropump', 'icebeam', 'hypervoice'], 'Modest'),
      mon('tentacruel', 'Clear Body', 'Black Sludge', ['scald', 'sludgebomb', 'rapidspin', 'toxicspikes'], 'Timid'),
      mon('ludicolo', 'Swift Swim', 'Life Orb', ['hydropump', 'gigadrain', 'icebeam', 'raindance'], 'Modest'),
      mon('whiscash', 'Oblivious', 'Leftovers', ['earthquake', 'liquidation', 'dragondance', 'stoneedge'], 'Adamant'),
      mon('gyarados', 'Intimidate', 'Leftovers', ['waterfall', 'dragondance', 'earthquake', 'icefang'], 'Jolly'),
      mon('milotic', 'Marvel Scale', 'Flame Orb', ['scald', 'icebeam', 'recover', 'haze'], 'Bold'),
    ],
  },
  {
    id: 'alder',
    name: 'Alder',
    title: 'Unova Champion',
    region: 'Unova',
    home: 'unova-league',
    art: ART('alder'),
    color: '#d84315',
    team: [
      mon('accelgor', 'Sticky Hold', 'Focus Sash', ['bugbuzz', 'focusblast', 'spikes', 'energyball'], 'Timid'),
      // Bouffalant has no PMD sprite; Braviary (Unova Normal-type bruiser) stands in.
      mon('braviary', 'Defiant', 'Choice Band', ['bravebird', 'closecombat', 'uturn', 'rockslide'], 'Jolly'),
      mon('druddigon', 'Rough Skin', 'Rocky Helmet', ['outrage', 'gunkshot', 'suckerpunch', 'stealthrock'], 'Adamant'),
      mon('vanilluxe', 'Snow Warning', 'Life Orb', ['blizzard', 'freezedry', 'flashcannon', 'explosion'], 'Modest'),
      mon('escavalier', 'Swarm', 'Choice Band', ['megahorn', 'ironhead', 'knockoff', 'drillrun'], 'Adamant'),
      mon('volcarona', 'Flame Body', 'Heavy-Duty Boots', ['quiverdance', 'fierydance', 'bugbuzz', 'gigadrain'], 'Timid'),
    ],
  },
  {
    id: 'diantha',
    name: 'Diantha',
    title: 'Kalos Champion',
    region: 'Kalos',
    home: 'lumiose-plaza',
    art: ART('diantha'),
    color: '#ec407a',
    team: [
      mon('hawlucha', 'Unburden', 'Electric Seed', ['closecombat', 'bravebird', 'swordsdance', 'acrobatics'], 'Jolly'),
      mon('tyrantrum', 'Strong Jaw', 'Life Orb', ['headsmash', 'outrage', 'earthquake', 'dragondance'], 'Jolly'),
      mon('aurorus', 'Refrigerate', 'Choice Specs', ['hypervoice', 'freezedry', 'earthpower', 'ancientpower'], 'Modest'),
      mon('gourgeist', 'Frisk', 'Leftovers', ['poltergeist', 'powerwhip', 'willowisp', 'synthesis'], 'Impish'),
      mon('goodra', 'Sap Sipper', 'Assault Vest', ['dracometeor', 'fireblast', 'sludgebomb', 'thunderbolt'], 'Modest'),
      mon('gardevoirmega', 'Pixilate', 'Gardevoirite', ['hypervoice', 'psyshock', 'mysticalfire', 'calmmind'], 'Timid'),
    ],
  },
  {
    id: 'geeta',
    name: 'Geeta',
    title: 'Paldea Top Champion',
    region: 'Paldea',
    home: 'area-zero',
    art: ART('geeta'),
    color: '#455a64',
    team: [
      // Espathra has no PMD sprite; Farigiraf (Paldea's Psychic signature) stands in.
      mon('farigiraf', 'Armor Tail', 'Sitrus Berry', ['psychic', 'hypervoice', 'nastyplot', 'trickroom'], 'Modest'),
      mon('gogoat', 'Sap Sipper', 'Leftovers', ['hornleech', 'earthquake', 'bulkup', 'milkdrink'], 'Adamant'),
      mon('veluza', 'Sharpness', 'Life Orb', ['aquacutter', 'psychocut', 'nightslash', 'filletaway'], 'Adamant'),
      mon('avalugg', 'Sturdy', 'Heavy-Duty Boots', ['avalanche', 'bodypress', 'rapidspin', 'recover'], 'Impish'),
      mon('kingambit', 'Supreme Overlord', 'Black Glasses', ['kowtowcleave', 'ironhead', 'suckerpunch', 'swordsdance'], 'Adamant'),
      mon('glimmora', 'Toxic Debris', 'Focus Sash', ['powergem', 'sludgewave', 'earthpower', 'spikes'], 'Timid'),
    ],
  },

  // ───────────────────────── Rivals & villains ─────────────────────────
  {
    id: 'silver',
    name: 'Silver',
    title: 'Rival',
    region: 'Johto',
    home: 'cycling-road',
    art: ART('silver'),
    color: '#b71c1c',
    team: lv(90, [
      mon('weavile', 'Pressure', 'Life Orb', ['tripleaxel', 'knockoff', 'iceshard', 'swordsdance'], 'Jolly'),
      mon('crobat', 'Infiltrator', 'Heavy-Duty Boots', ['bravebird', 'crosspoison', 'uturn', 'roost'], 'Jolly'),
      mon('magnezone', 'Magnet Pull', 'Choice Specs', ['thunderbolt', 'flashcannon', 'voltswitch', 'triattack'], 'Modest'),
      mon('gengar', 'Cursed Body', 'Life Orb', ['shadowball', 'sludgebomb', 'focusblast', 'thunderbolt'], 'Timid'),
      mon('alakazam', 'Magic Guard', 'Life Orb', ['psychic', 'focusblast', 'shadowball', 'calmmind'], 'Timid'),
      mon('feraligatr', 'Sheer Force', 'Life Orb', ['liquidation', 'crunch', 'icepunch', 'dragondance'], 'Adamant'),
    ]),
  },
  {
    id: 'archie',
    name: 'Archie',
    title: 'Team Aqua Leader',
    region: 'Hoenn',
    home: 'seafoam-islands',
    art: ART('archie-gen3'),
    color: '#1565c0',
    team: [
      mon('mightyena', 'Intimidate', 'Choice Band', ['crunch', 'playrough', 'suckerpunch', 'firefang'], 'Adamant'),
      mon('crobat', 'Inner Focus', 'Heavy-Duty Boots', ['bravebird', 'crosspoison', 'uturn', 'roost'], 'Jolly'),
      mon('muk', 'Poison Touch', 'Black Sludge', ['gunkshot', 'knockoff', 'drainpunch', 'shadowsneak'], 'Adamant'),
      mon('crawdaunt', 'Adaptability', 'Life Orb', ['crabhammer', 'knockoff', 'aquajet', 'swordsdance'], 'Adamant'),
      mon('sharpedo', 'Speed Boost', 'Life Orb', ['liquidation', 'crunch', 'closecombat', 'protect'], 'Adamant'),
      mon('kyogre', 'Drizzle', 'Choice Specs', ['waterspout', 'originpulse', 'icebeam', 'thunder'], 'Modest'),
    ],
  },
  {
    id: 'maxie',
    name: 'Maxie',
    title: 'Team Magma Leader',
    region: 'Hoenn',
    home: 'mt-chimney',
    art: ART('maxie-gen3'),
    color: '#c62828',
    team: [
      mon('mightyena', 'Intimidate', 'Choice Band', ['crunch', 'playrough', 'suckerpunch', 'firefang'], 'Adamant'),
      mon('crobat', 'Inner Focus', 'Heavy-Duty Boots', ['bravebird', 'crosspoison', 'uturn', 'roost'], 'Jolly'),
      mon('weezing', 'Levitate', 'Black Sludge', ['sludgebomb', 'fireblast', 'willowisp', 'painsplit'], 'Bold'),
      mon('camerupt', 'Solid Rock', 'Leftovers', ['eruption', 'earthpower', 'stealthrock', 'yawn'], 'Modest'),
      mon('torkoal', 'Drought', 'Heat Rock', ['eruption', 'solarbeam', 'stealthrock', 'rapidspin'], 'Quiet'),
      mon('groudon', 'Drought', 'Life Orb', ['precipiceblades', 'heatcrash', 'stoneedge', 'swordsdance'], 'Adamant'),
    ],
  },
  {
    id: 'cyrus',
    name: 'Cyrus',
    title: 'Team Galactic Boss',
    region: 'Sinnoh',
    home: 'spear-pillar',
    art: ART('cyrus'),
    color: '#3949ab',
    team: [
      mon('houndoom', 'Flash Fire', 'Life Orb', ['fireblast', 'darkpulse', 'sludgebomb', 'nastyplot'], 'Timid'),
      mon('honchkrow', 'Moxie', 'Life Orb', ['bravebird', 'suckerpunch', 'heatwave', 'roost'], 'Adamant'),
      mon('crobat', 'Infiltrator', 'Heavy-Duty Boots', ['bravebird', 'crosspoison', 'uturn', 'roost'], 'Jolly'),
      mon('gyarados', 'Moxie', 'Lum Berry', ['waterfall', 'dragondance', 'earthquake', 'crunch'], 'Jolly'),
      mon('weavile', 'Pressure', 'Choice Band', ['tripleaxel', 'knockoff', 'iceshard', 'lowkick'], 'Jolly'),
      mon('dialga', 'Pressure', 'Life Orb', ['roaroftime', 'flashcannon', 'fireblast', 'thunderbolt'], 'Modest'),
    ],
  },
  {
    id: 'ghetsis',
    name: 'Ghetsis',
    title: 'Team Plasma Leader',
    region: 'Unova',
    home: 'ns-castle',
    art: ART('ghetsis'),
    color: '#5c4b8a',
    team: [
      mon('cofagrigus', 'Mummy', 'Leftovers', ['shadowball', 'willowisp', 'painsplit', 'trickroom'], 'Bold'),
      // Bouffalant has no PMD sprite; Krookodile (BW2 Plasma bruiser) stands in.
      mon('krookodile', 'Intimidate', 'Choice Scarf', ['earthquake', 'knockoff', 'closecombat', 'stoneedge'], 'Jolly'),
      mon('seismitoad', 'Water Absorb', 'Leftovers', ['scald', 'earthpower', 'stealthrock', 'knockoff'], 'Relaxed'),
      mon('bisharp', 'Defiant', 'Life Orb', ['knockoff', 'ironhead', 'suckerpunch', 'swordsdance'], 'Adamant'),
      mon('eelektross', 'Levitate', 'Assault Vest', ['thunderbolt', 'flamethrower', 'gigadrain', 'knockoff'], 'Modest'),
      mon('hydreigon', 'Levitate', 'Life Orb', ['darkpulse', 'dracometeor', 'flamethrower', 'nastyplot'], 'Timid'),
    ],
  },
  {
    id: 'lysandre',
    name: 'Lysandre',
    title: 'Team Flare Boss',
    region: 'Kalos',
    home: 'prism-tower',
    art: ART('lysandre'),
    color: '#e64a19',
    team: [
      mon('mienshao', 'Regenerator', 'Life Orb', ['closecombat', 'knockoff', 'uturn', 'fakeout'], 'Jolly'),
      // Era rule: Honchkrow (Gen 4) -> Talonflame, Kalos' signature bird.
      mon('talonflame', 'Gale Wings', 'Heavy-Duty Boots', ['bravebird', 'flareblitz', 'uturn', 'roost'], 'Jolly'),
      // Pyroar has no PMD sprite; Malamar (Team Flare's Kalos pick) stands in.
      mon('malamar', 'Contrary', 'Leftovers', ['superpower', 'knockoff', 'psychocut', 'rest'], 'Adamant'),
      // Era rule: (Mega) Gyarados has no usable new-era sprite -> Mega Manectric, Team Flare's Mega Evolution.
      mon('manectricmega', 'Intimidate', 'Manectite', ['thunderbolt', 'overheat', 'voltswitch', 'snarl'], 'Timid'),
      // Era rule: Houndoom (Gen 2) -> Pangoro.
      mon('pangoro', 'Iron Fist', 'Life Orb', ['drainpunch', 'knockoff', 'gunkshot', 'bulletpunch'], 'Adamant'),
      mon('yveltal', 'Dark Aura', 'Life Orb', ['oblivionwing', 'darkpulse', 'suckerpunch', 'roost'], 'Modest'),
    ],
  },
  {
    id: 'rocketgrunt',
    name: 'Team Rocket Grunt',
    title: 'Team Rocket',
    region: 'Kanto',
    home: 'mt-moon',
    overworld: 'crowd-rocket-grunt-m',
    art: ART('rocketgrunt'),
    color: '#212121',
    team: lv(75, [
      mon('raticate', 'Guts', 'Flame Orb', ['facade', 'suckerpunch', 'uturn', 'superfang'], 'Jolly'),
      mon('arbok', 'Intimidate', 'Black Sludge', ['gunkshot', 'earthquake', 'glare', 'suckerpunch'], 'Adamant'),
      mon('weezing', 'Levitate', 'Black Sludge', ['sludgebomb', 'fireblast', 'willowisp', 'explosion'], 'Bold'),
      mon('golbat', 'Inner Focus', 'Eviolite', ['bravebird', 'poisonfang', 'uturn', 'roost'], 'Jolly'),
      mon('muk', 'Sticky Hold', 'Black Sludge', ['gunkshot', 'knockoff', 'shadowsneak', 'curse'], 'Adamant'),
      mon('persian', 'Technician', 'Silk Scarf', ['payday', 'fakeout', 'knockoff', 'uturn'], 'Jolly'),
    ]),
  },

  // ═════════════════════════ OLD GENERATION additions (Hoenn / Sinnoh / Johto, from the channel's videos) ═════════════════════════

  // ───────────────────────── Protagonists & rivals ─────────────────────────
  // Channel: Cynthia vs Dawn in the Sinnoh Champion's Room ("Go, Staraptor!").
  tr('dawn', 'Dawn', 'Pokémon Trainer', 'Sinnoh', 'sinnoh-champion-room', 'dawn', '#ec407a', [
    mon('empoleon', 'Competitive', 'Leftovers', ['hydropump', 'flashcannon', 'icebeam', 'roost'], 'Modest'),
    mon('staraptor', 'Reckless', 'Choice Band', ['bravebird', 'closecombat', 'doubleedge', 'uturn'], 'Jolly'),
    mon('luxray', 'Intimidate', 'Life Orb', ['wildcharge', 'crunch', 'icefang', 'voltswitch'], 'Adamant'),
    mon('lopunny', 'Limber', 'Life Orb', ['highjumpkick', 'return', 'icepunch', 'fakeout'], 'Jolly'),
    mon('mamoswine', 'Thick Fat', 'Life Orb', ['iciclecrash', 'earthquake', 'iceshard', 'knockoff'], 'Adamant'),
    mon('togekiss', 'Serene Grace', 'Leftovers', ['airslash', 'dazzlinggleam', 'nastyplot', 'roost'], 'Timid'),
  ]),
  // Channel: Brendan vs Steven at Meteor Falls.
  tr('brendan', 'Brendan', 'Pokémon Trainer', 'Hoenn', 'meteor-falls', 'brendan', '#43a047', [
    mon('sceptile', 'Unburden', 'Life Orb', ['leafstorm', 'dragonpulse', 'focusblast', 'gigadrain'], 'Timid'),
    mon('salamence', 'Intimidate', 'Life Orb', ['dracometeor', 'fireblast', 'earthquake', 'roost'], 'Naive'),
    mon('manectric', 'Lightning Rod', 'Choice Specs', ['thunderbolt', 'flamethrower', 'voltswitch', 'overheat'], 'Timid'),
    mon('breloom', 'Technician', 'Life Orb', ['machpunch', 'bulletseed', 'spore', 'rocktomb'], 'Jolly'),
    mon('flygon', 'Levitate', 'Choice Scarf', ['earthquake', 'outrage', 'uturn', 'stoneedge'], 'Jolly'),
    mon('absol', 'Super Luck', 'Scope Lens', ['knockoff', 'suckerpunch', 'playrough', 'swordsdance'], 'Jolly'),
  ]),
  tr('may', 'May', 'Pokémon Trainer', 'Hoenn', 'route-119', 'may', '#e53935', [
    mon('blaziken', 'Speed Boost', 'Life Orb', ['flareblitz', 'closecombat', 'knockoff', 'swordsdance'], 'Adamant'),
    mon('venusaur', 'Chlorophyll', 'Life Orb', ['gigadrain', 'sludgebomb', 'sleeppowder', 'earthpower'], 'Modest'),
    mon('glaceon', 'Ice Body', 'Life Orb', ['icebeam', 'shadowball', 'freezedry', 'calmmind'], 'Modest'),
    mon('snorlax', 'Thick Fat', 'Leftovers', ['bodyslam', 'earthquake', 'rest', 'curse'], 'Careful'),
    mon('gardevoir', 'Trace', 'Choice Scarf', ['moonblast', 'psychic', 'mysticalfire', 'trick'], 'Timid'),
    mon('swellow', 'Guts', 'Flame Orb', ['facade', 'bravebird', 'quickattack', 'uturn'], 'Jolly'),
  ]),
  tr('barry', 'Barry', 'Rival', 'Sinnoh', 'indigo-plateau', 'barry', '#fbc02d', lv(90, [
    mon('staraptor', 'Intimidate', 'Choice Scarf', ['bravebird', 'closecombat', 'doubleedge', 'uturn'], 'Jolly'),
    mon('heracross', 'Moxie', 'Choice Scarf', ['closecombat', 'megahorn', 'knockoff', 'stoneedge'], 'Jolly'),
    mon('roserade', 'Natural Cure', 'Life Orb', ['leafstorm', 'sludgebomb', 'shadowball', 'sleeppowder'], 'Timid'),
    mon('snorlax', 'Thick Fat', 'Leftovers', ['bodyslam', 'earthquake', 'rest', 'curse'], 'Adamant'),
    mon('floatzel', 'Water Veil', 'Life Orb', ['liquidation', 'icespinner', 'aquajet', 'bulkup'], 'Jolly'),
    mon('infernape', 'Blaze', 'Life Orb', ['flareblitz', 'closecombat', 'machpunch', 'uturn'], 'Jolly'),
  ])),
  tr('lucas', 'Lucas', 'Pokémon Trainer', 'Sinnoh', 'lake-verity', 'lucas', '#1e88e5', [
    mon('torterra', 'Overgrow', 'Leftovers', ['woodhammer', 'earthquake', 'stoneedge', 'synthesis'], 'Adamant'),
    mon('garchomp', 'Rough Skin', 'Choice Scarf', ['earthquake', 'outrage', 'stoneedge', 'firefang'], 'Jolly'),
    mon('lucario', 'Justified', 'Life Orb', ['closecombat', 'meteormash', 'extremespeed', 'swordsdance'], 'Adamant'),
    mon('honchkrow', 'Moxie', 'Life Orb', ['bravebird', 'suckerpunch', 'heatwave', 'roost'], 'Adamant'),
    mon('gastrodon', 'Storm Drain', 'Leftovers', ['scald', 'earthpower', 'recover', 'icebeam'], 'Calm'),
    mon('togekiss', 'Serene Grace', 'Leftovers', ['airslash', 'aurasphere', 'thunderwave', 'roost'], 'Timid'),
  ]),
  tr('lyra', 'Lyra', 'Pokémon Trainer', 'Johto', 'indigo-plateau', 'lyra', '#ef5350', [
    mon('meganium', 'Overgrow', 'Leftovers', ['gigadrain', 'dragontail', 'leechseed', 'synthesis'], 'Bold'),
    mon('ampharos', 'Static', 'Assault Vest', ['thunderbolt', 'dragonpulse', 'focusblast', 'voltswitch'], 'Modest'),
    mon('jumpluff', 'Infiltrator', 'Leftovers', ['acrobatics', 'leechseed', 'sleeppowder', 'uturn'], 'Jolly'),
    mon('azumarill', 'Huge Power', 'Choice Band', ['liquidation', 'playrough', 'aquajet', 'superpower'], 'Adamant'),
    mon('clefable', 'Magic Guard', 'Life Orb', ['moonblast', 'flamethrower', 'softboiled', 'calmmind'], 'Bold'),
    mon('sudowoodo', 'Rock Head', 'Choice Band', ['headsmash', 'woodhammer', 'earthquake', 'suckerpunch'], 'Adamant'),
  ]),

  // ───────────────────────── Hoenn Elite Four ─────────────────────────
  tr('sidney', 'Sidney', 'Elite Four', 'Hoenn', 'champion-room', 'sidney', '#455a64', [
    mon('absol', 'Super Luck', 'Scope Lens', ['knockoff', 'suckerpunch', 'playrough', 'swordsdance'], 'Jolly'),
    mon('mightyena', 'Intimidate', 'Choice Band', ['crunch', 'playrough', 'suckerpunch', 'firefang'], 'Adamant'),
    mon('shiftry', 'Chlorophyll', 'Life Orb', ['leafstorm', 'darkpulse', 'heatwave', 'suckerpunch'], 'Naive'),
    mon('cacturne', 'Water Absorb', 'Life Orb', ['seedbomb', 'suckerpunch', 'drainpunch', 'swordsdance'], 'Adamant'),
    mon('crawdaunt', 'Adaptability', 'Life Orb', ['crabhammer', 'knockoff', 'aquajet', 'swordsdance'], 'Adamant'),
    mon('sharpedo', 'Speed Boost', 'Life Orb', ['liquidation', 'crunch', 'closecombat', 'protect'], 'Adamant'),
  ]),
  // Channel: Sceptile vs Gengar on the Mt. Pyre summit.
  tr('phoebe', 'Phoebe', 'Elite Four', 'Hoenn', 'mt-pyre', 'phoebe-gen3', '#7e57c2', [
    mon('dusknoir', 'Frisk', 'Leftovers', ['poltergeist', 'earthquake', 'shadowsneak', 'icepunch'], 'Adamant'),
    mon('banette', 'Frisk', 'Life Orb', ['shadowclaw', 'gunkshot', 'shadowsneak', 'willowisp'], 'Adamant'),
    mon('sableye', 'Prankster', 'Leftovers', ['knockoff', 'willowisp', 'recover', 'foulplay'], 'Careful'),
    mon('dusclops', 'Frisk', 'Eviolite', ['nightshade', 'willowisp', 'painsplit', 'trickroom'], 'Relaxed'),
    mon('gengar', 'Cursed Body', 'Life Orb', ['shadowball', 'sludgebomb', 'focusblast', 'nastyplot'], 'Timid'),
    mon('froslass', 'Cursed Body', 'Focus Sash', ['icebeam', 'shadowball', 'spikes', 'destinybond'], 'Timid'),
  ]),
  tr('glacia', 'Glacia', 'Elite Four', 'Hoenn', 'seafoam-islands', 'glacia', '#80deea', [
    mon('walrein', 'Thick Fat', 'Leftovers', ['surf', 'icebeam', 'superfang', 'protect'], 'Bold'),
    mon('glalie', 'Inner Focus', 'Life Orb', ['freezedry', 'earthquake', 'explosion', 'spikes'], 'Naive'),
    mon('froslass', 'Cursed Body', 'Focus Sash', ['icebeam', 'shadowball', 'spikes', 'destinybond'], 'Timid'),
    mon('abomasnow', 'Snow Warning', 'Life Orb', ['blizzard', 'gigadrain', 'earthquake', 'iceshard'], 'Mild'),
    mon('lapras', 'Water Absorb', 'Leftovers', ['freezedry', 'hydropump', 'thunderbolt', 'sing'], 'Modest'),
    mon('regice', 'Clear Body', 'Leftovers', ['icebeam', 'thunderbolt', 'focusblast', 'thunderwave'], 'Calm'),
  ]),
  tr('drake', 'Drake', 'Elite Four', 'Hoenn', 'meteor-falls', 'drake-gen3', '#5c6bc0', [
    mon('salamence', 'Moxie', 'Lum Berry', ['dragondance', 'outrage', 'earthquake', 'dualwingbeat'], 'Jolly'),
    mon('flygon', 'Levitate', 'Life Orb', ['earthquake', 'dragonclaw', 'uturn', 'firepunch'], 'Jolly'),
    mon('altaria', 'Natural Cure', 'Leftovers', ['dracometeor', 'roost', 'flamethrower', 'cottonguard'], 'Bold'),
    mon('kingdra', 'Sniper', 'Scope Lens', ['hydropump', 'dracometeor', 'icebeam', 'focusenergy'], 'Modest'),
    mon('dragonite', 'Multiscale', 'Heavy-Duty Boots', ['dragondance', 'outrage', 'extremespeed', 'earthquake'], 'Adamant'),
    mon('latios', 'Levitate', 'Life Orb', ['dracometeor', 'psychic', 'surf', 'calmmind'], 'Timid'),
  ]),

  // ───────────────────────── Hoenn gym leaders ─────────────────────────
  tr('roxanne', 'Roxanne', 'Rustboro City Gym Leader', 'Hoenn', 'pewter-gym', 'roxanne', '#a1887f', lv(80, [
    mon('probopass', 'Magnet Pull', 'Leftovers', ['powergem', 'flashcannon', 'stealthrock', 'thunderwave'], 'Modest'),
    mon('golem', 'Sturdy', 'Custap Berry', ['stoneedge', 'earthquake', 'explosion', 'firepunch'], 'Adamant'),
    mon('relicanth', 'Rock Head', 'Choice Band', ['headsmash', 'waterfall', 'earthquake', 'doubleedge'], 'Adamant'),
    mon('aerodactyl', 'Rock Head', 'Choice Band', ['stoneedge', 'earthquake', 'doubleedge', 'crunch'], 'Jolly'),
    mon('cradily', 'Storm Drain', 'Leftovers', ['gigadrain', 'stoneedge', 'recover', 'stealthrock'], 'Careful'),
    mon('rampardos', 'Sheer Force', 'Life Orb', ['headsmash', 'earthquake', 'firepunch', 'zenheadbutt'], 'Adamant'),
  ])),
  tr('brawly', 'Brawly', 'Dewford Town Gym Leader', 'Hoenn', 'victory-road', 'brawly', '#ff7043', lv(81, [
    mon('hariyama', 'Guts', 'Flame Orb', ['closecombat', 'knockoff', 'bulletpunch', 'headlongrush'], 'Adamant'),
    mon('medicham', 'Pure Power', 'Choice Band', ['highjumpkick', 'zenheadbutt', 'bulletpunch', 'icepunch'], 'Jolly'),
    mon('breloom', 'Technician', 'Life Orb', ['machpunch', 'bulletseed', 'spore', 'rocktomb'], 'Jolly'),
    mon('machamp', 'No Guard', 'Life Orb', ['dynamicpunch', 'stoneedge', 'knockoff', 'bulletpunch'], 'Adamant'),
    mon('hitmontop', 'Intimidate', 'Leftovers', ['closecombat', 'rapidspin', 'suckerpunch', 'tripleaxel'], 'Impish'),
    mon('lucario', 'Justified', 'Life Orb', ['closecombat', 'meteormash', 'extremespeed', 'swordsdance'], 'Adamant'),
  ])),
  tr('wattson', 'Wattson', 'Mauville City Gym Leader', 'Hoenn', 'power-plant', 'wattson', '#fdd835', lv(82, [
    mon('manectric', 'Lightning Rod', 'Choice Specs', ['thunderbolt', 'flamethrower', 'voltswitch', 'overheat'], 'Timid'),
    mon('magnezone', 'Magnet Pull', 'Choice Specs', ['thunderbolt', 'flashcannon', 'voltswitch', 'bodypress'], 'Modest'),
    mon('electrode', 'Aftermath', 'Focus Sash', ['thunderbolt', 'voltswitch', 'taunt', 'explosion'], 'Timid'),
    mon('ampharos', 'Static', 'Leftovers', ['thunderbolt', 'dragonpulse', 'thunderwave', 'focusblast'], 'Modest'),
    mon('raichu', 'Lightning Rod', 'Life Orb', ['thunderbolt', 'focusblast', 'grassknot', 'nastyplot'], 'Timid'),
    mon('luxray', 'Intimidate', 'Life Orb', ['wildcharge', 'crunch', 'icefang', 'voltswitch'], 'Adamant'),
  ])),
  tr('flannery', 'Flannery', 'Lavaridge Town Gym Leader', 'Hoenn', 'mt-chimney', 'flannery', '#f4511e', lv(83, [
    mon('torkoal', 'Drought', 'Heat Rock', ['eruption', 'solarbeam', 'stealthrock', 'rapidspin'], 'Quiet'),
    mon('camerupt', 'Solid Rock', 'Leftovers', ['eruption', 'earthpower', 'stealthrock', 'yawn'], 'Modest'),
    mon('magcargo', 'Flame Body', 'White Herb', ['shellsmash', 'fireblast', 'earthpower', 'ancientpower'], 'Modest'),
    mon('ninetales', 'Drought', 'Heat Rock', ['fireblast', 'solarbeam', 'nastyplot', 'willowisp'], 'Timid'),
    mon('houndoom', 'Flash Fire', 'Life Orb', ['fireblast', 'darkpulse', 'sludgebomb', 'nastyplot'], 'Timid'),
    mon('magmortar', 'Flame Body', 'Life Orb', ['fireblast', 'thunderbolt', 'focusblast', 'psychic'], 'Modest'),
  ])),
  tr('norman', 'Norman', 'Petalburg City Gym Leader', 'Hoenn', 'indigo-plateau', 'norman', '#5d4037', lv(85, [
    mon('slaking', 'Truant', 'Choice Band', ['gigaimpact', 'earthquake', 'knockoff', 'firepunch'], 'Adamant'),
    mon('kangaskhan', 'Scrappy', 'Life Orb', ['doubleedge', 'earthquake', 'suckerpunch', 'fakeout'], 'Adamant'),
    mon('linoone', 'Gluttony', 'Sitrus Berry', ['extremespeed', 'bellydrum', 'shadowclaw', 'seedbomb'], 'Jolly'),
    mon('swellow', 'Guts', 'Flame Orb', ['facade', 'bravebird', 'quickattack', 'uturn'], 'Jolly'),
    mon('ursaring', 'Guts', 'Flame Orb', ['facade', 'closecombat', 'crunch', 'swordsdance'], 'Jolly'),
    mon('snorlax', 'Thick Fat', 'Leftovers', ['bodyslam', 'earthquake', 'rest', 'curse'], 'Careful'),
  ])),
  tr('winona', 'Winona', 'Fortree City Gym Leader', 'Hoenn', 'indigo-plateau', 'winona', '#4fc3f7', lv(86, [
    mon('altaria', 'Natural Cure', 'Leftovers', ['dragondance', 'outrage', 'earthquake', 'roost'], 'Jolly'),
    mon('skarmory', 'Sturdy', 'Rocky Helmet', ['bravebird', 'spikes', 'roost', 'whirlwind'], 'Impish'),
    mon('swellow', 'Guts', 'Flame Orb', ['facade', 'bravebird', 'quickattack', 'uturn'], 'Jolly'),
    mon('pelipper', 'Drizzle', 'Damp Rock', ['hurricane', 'scald', 'uturn', 'roost'], 'Bold'),
    mon('tropius', 'Harvest', 'Sitrus Berry', ['airslash', 'gigadrain', 'leechseed', 'substitute'], 'Bold'),
    mon('staraptor', 'Reckless', 'Choice Band', ['bravebird', 'closecombat', 'doubleedge', 'uturn'], 'Jolly'),
  ])),
  tr('tateandliza', 'Tate & Liza', 'Mossdeep City Gym Leaders', 'Hoenn', 'saffron-gym', 'tateandliza-gen3', '#9575cd', lv(87, [
    mon('solrock', 'Levitate', 'Leftovers', ['stoneedge', 'zenheadbutt', 'stealthrock', 'morningsun'], 'Impish'),
    mon('lunatone', 'Levitate', 'Life Orb', ['psychic', 'powergem', 'earthpower', 'nastyplot'], 'Modest'),
    // SoulGold gives Claydol only the hack-custom Allseeing Idol (Levitate is gone).
    mon('claydol', 'Allseeing Idol', 'Leftovers', ['earthpower', 'psychic', 'rapidspin', 'stealthrock'], 'Bold'),
    mon('xatu', 'Magic Bounce', 'Leftovers', ['psychic', 'airslash', 'uturn', 'roost'], 'Timid'),
    mon('gallade', 'Sharpness', 'Life Orb', ['psychocut', 'sacredsword', 'leafblade', 'swordsdance'], 'Jolly'),
    mon('gardevoir', 'Trace', 'Choice Scarf', ['moonblast', 'psychic', 'mysticalfire', 'trick'], 'Timid'),
  ])),
  tr('juan', 'Juan', 'Sootopolis City Gym Leader', 'Hoenn', 'sootopolis-crater', 'juan', '#3949ab', lv(88, [
    mon('kingdra', 'Swift Swim', 'Life Orb', ['hydropump', 'dracometeor', 'icebeam', 'raindance'], 'Modest'),
    mon('walrein', 'Thick Fat', 'Leftovers', ['surf', 'icebeam', 'superfang', 'protect'], 'Bold'),
    mon('crawdaunt', 'Adaptability', 'Life Orb', ['crabhammer', 'knockoff', 'aquajet', 'swordsdance'], 'Adamant'),
    mon('whiscash', 'Oblivious', 'Leftovers', ['earthquake', 'liquidation', 'dragondance', 'stoneedge'], 'Adamant'),
    mon('milotic', 'Marvel Scale', 'Flame Orb', ['scald', 'icebeam', 'recover', 'haze'], 'Bold'),
    mon('swampert', 'Torrent', 'Leftovers', ['earthquake', 'liquidation', 'stealthrock', 'flipturn'], 'Adamant'),
  ])),

  // ───────────────────────── Sinnoh gym leaders ─────────────────────────
  tr('roark', 'Roark', 'Oreburgh City Gym Leader', 'Sinnoh', 'mt-moon', 'roark', '#8d6e63', lv(80, [
    mon('rampardos', 'Sheer Force', 'Life Orb', ['headsmash', 'earthquake', 'firepunch', 'zenheadbutt'], 'Adamant'),
    mon('probopass', 'Sturdy', 'Leftovers', ['powergem', 'flashcannon', 'stealthrock', 'thunderwave'], 'Modest'),
    mon('golem', 'Sturdy', 'Custap Berry', ['stoneedge', 'earthquake', 'explosion', 'firepunch'], 'Adamant'),
    mon('aerodactyl', 'Rock Head', 'Choice Band', ['stoneedge', 'earthquake', 'doubleedge', 'crunch'], 'Jolly'),
    mon('rhyperior', 'Solid Rock', 'Weakness Policy', ['rockwrecker', 'earthquake', 'megahorn', 'icepunch'], 'Adamant'),
    mon('tyranitar', 'Sand Stream', 'Leftovers', ['stoneedge', 'crunch', 'earthquake', 'stealthrock'], 'Adamant'),
  ])),
  tr('gardenia', 'Gardenia', 'Eterna City Gym Leader', 'Sinnoh', 'celadon-gym', 'gardenia', '#43a047', lv(81, [
    mon('roserade', 'Technician', 'Life Orb', ['gigadrain', 'sludgebomb', 'shadowball', 'spikes'], 'Timid'),
    mon('cherrim', 'Flower Gift', 'Life Orb', ['solarbeam', 'weatherball', 'sunnyday', 'synthesis'], 'Modest'),
    mon('tangrowth', 'Regenerator', 'Rocky Helmet', ['gigadrain', 'knockoff', 'sleeppowder', 'earthquake'], 'Relaxed'),
    mon('leafeon', 'Chlorophyll', 'Life Orb', ['leafblade', 'xscissor', 'knockoff', 'swordsdance'], 'Jolly'),
    mon('torterra', 'Overgrow', 'Leftovers', ['woodhammer', 'earthquake', 'stoneedge', 'synthesis'], 'Adamant'),
    mon('abomasnow', 'Snow Warning', 'Life Orb', ['blizzard', 'gigadrain', 'earthquake', 'iceshard'], 'Mild'),
  ])),
  tr('maylene', 'Maylene', 'Veilstone City Gym Leader', 'Sinnoh', 'victory-road', 'maylene', '#ec407a', lv(82, [
    mon('lucario', 'Inner Focus', 'Life Orb', ['aurasphere', 'flashcannon', 'vacuumwave', 'nastyplot'], 'Timid'),
    mon('medicham', 'Pure Power', 'Choice Band', ['highjumpkick', 'zenheadbutt', 'bulletpunch', 'icepunch'], 'Jolly'),
    mon('toxicroak', 'Dry Skin', 'Life Orb', ['gunkshot', 'drainpunch', 'suckerpunch', 'swordsdance'], 'Adamant'),
    mon('infernape', 'Iron Fist', 'Life Orb', ['flareblitz', 'closecombat', 'machpunch', 'thunderpunch'], 'Jolly'),
    mon('gallade', 'Sharpness', 'Life Orb', ['psychocut', 'sacredsword', 'leafblade', 'swordsdance'], 'Jolly'),
    mon('heracross', 'Guts', 'Flame Orb', ['closecombat', 'megahorn', 'knockoff', 'facade'], 'Jolly'),
  ])),
  tr('crasherwake', 'Crasher Wake', 'Pastoria City Gym Leader', 'Sinnoh', 'cerulean-gym', 'crasherwake', '#0277bd', lv(83, [
    mon('floatzel', 'Water Veil', 'Life Orb', ['liquidation', 'icespinner', 'aquajet', 'bulkup'], 'Jolly'),
    mon('gyarados', 'Intimidate', 'Leftovers', ['waterfall', 'dragondance', 'earthquake', 'icefang'], 'Adamant'),
    mon('quagsire', 'Unaware', 'Leftovers', ['earthquake', 'scald', 'recover', 'toxic'], 'Relaxed'),
    mon('ludicolo', 'Swift Swim', 'Life Orb', ['hydropump', 'gigadrain', 'icebeam', 'raindance'], 'Modest'),
    mon('gastrodon', 'Storm Drain', 'Leftovers', ['scald', 'earthpower', 'recover', 'icebeam'], 'Calm'),
    mon('politoed', 'Drizzle', 'Damp Rock', ['hydropump', 'icebeam', 'hypnosis', 'focusblast'], 'Modest'),
  ])),
  tr('fantina', 'Fantina', 'Hearthome City Gym Leader', 'Sinnoh', 'pokemon-tower', 'fantina', '#8e24aa', lv(84, [
    mon('mismagius', 'Levitate', 'Life Orb', ['shadowball', 'mysticalfire', 'dazzlinggleam', 'nastyplot'], 'Timid'),
    mon('drifblim', 'Unburden', 'Sitrus Berry', ['shadowball', 'airslash', 'willowisp', 'calmmind'], 'Timid'),
    mon('gengar', 'Cursed Body', 'Choice Specs', ['shadowball', 'sludgebomb', 'focusblast', 'thunderbolt'], 'Timid'),
    mon('dusknoir', 'Frisk', 'Leftovers', ['poltergeist', 'earthquake', 'shadowsneak', 'icepunch'], 'Adamant'),
    mon('froslass', 'Cursed Body', 'Focus Sash', ['icebeam', 'shadowball', 'spikes', 'destinybond'], 'Timid'),
    // Base Rotom: era.ts's NEW_FORM regex matches "ash" inside "Wash", so Rotom-Wash would count as new-era.
    mon('rotom', 'Levitate', 'Choice Specs', ['shadowball', 'thunderbolt', 'voltswitch', 'trick'], 'Timid'),
  ])),
  tr('byron', 'Byron', 'Canalave City Gym Leader', 'Sinnoh', 'pewter-gym', 'byron', '#78909c', lv(85, [
    mon('bastiodon', 'Sturdy', 'Leftovers', ['stealthrock', 'ironhead', 'foulplay', 'roar'], 'Impish'),
    mon('steelix', 'Sturdy', 'Leftovers', ['ironhead', 'earthquake', 'stealthrock', 'dragontail'], 'Impish'),
    mon('bronzong', 'Levitate', 'Leftovers', ['gyroball', 'earthquake', 'stealthrock', 'trickroom'], 'Relaxed'),
    mon('magnezone', 'Sturdy', 'Leftovers', ['thunderbolt', 'flashcannon', 'voltswitch', 'thunderwave'], 'Modest'),
    mon('skarmory', 'Sturdy', 'Rocky Helmet', ['bravebird', 'spikes', 'roost', 'irondefense'], 'Impish'),
    mon('empoleon', 'Competitive', 'Leftovers', ['hydropump', 'flashcannon', 'icebeam', 'roost'], 'Modest'),
  ])),
  tr('candice', 'Candice', 'Snowpoint City Gym Leader', 'Sinnoh', 'snowpoint-temple', 'candice', '#4dd0e1', lv(86, [
    mon('froslass', 'Snow Cloak', 'Focus Sash', ['icebeam', 'shadowball', 'spikes', 'destinybond'], 'Timid'),
    mon('abomasnow', 'Snow Warning', 'Life Orb', ['blizzard', 'gigadrain', 'earthquake', 'iceshard'], 'Mild'),
    mon('mamoswine', 'Thick Fat', 'Choice Band', ['iciclecrash', 'earthquake', 'iceshard', 'knockoff'], 'Adamant'),
    mon('weavile', 'Pressure', 'Life Orb', ['tripleaxel', 'knockoff', 'iceshard', 'swordsdance'], 'Jolly'),
    mon('glaceon', 'Ice Body', 'Life Orb', ['icebeam', 'shadowball', 'freezedry', 'calmmind'], 'Modest'),
    mon('medicham', 'Pure Power', 'Choice Band', ['highjumpkick', 'zenheadbutt', 'bulletpunch', 'icepunch'], 'Jolly'),
  ])),
  tr('volkner', 'Volkner', 'Sunyshore City Gym Leader', 'Sinnoh', 'vermilion-gym', 'volkner', '#fbc02d', lv(88, [
    mon('electivire', 'Motor Drive', 'Life Orb', ['wildcharge', 'icepunch', 'crosschop', 'earthquake'], 'Jolly'),
    mon('luxray', 'Guts', 'Flame Orb', ['facade', 'wildcharge', 'crunch', 'icefang'], 'Adamant'),
    mon('raichu', 'Lightning Rod', 'Life Orb', ['thunderbolt', 'focusblast', 'grassknot', 'nastyplot'], 'Timid'),
    mon('jolteon', 'Volt Absorb', 'Choice Specs', ['thunderbolt', 'shadowball', 'voltswitch', 'hypervoice'], 'Timid'),
    mon('ambipom', 'Technician', 'Life Orb', ['fakeout', 'doublehit', 'uturn', 'lowkick'], 'Jolly'),
    mon('octillery', 'Sniper', 'Scope Lens', ['hydropump', 'fireblast', 'icebeam', 'energyball'], 'Modest'),
  ])),

  // ───────────────────────── Sinnoh Elite Four ─────────────────────────
  tr('aaron', 'Aaron', 'Elite Four', 'Sinnoh', 'viridian-forest', 'aaron', '#7cb342', [
    mon('drapion', 'Sniper', 'Scope Lens', ['knockoff', 'poisonjab', 'earthquake', 'swordsdance'], 'Jolly'),
    mon('vespiquen', 'Pressure', 'Leftovers', ['attackorder', 'defendorder', 'healorder', 'roost'], 'Impish'),
    mon('heracross', 'Guts', 'Flame Orb', ['closecombat', 'megahorn', 'knockoff', 'facade'], 'Jolly'),
    mon('scizor', 'Technician', 'Life Orb', ['bulletpunch', 'uturn', 'knockoff', 'swordsdance'], 'Adamant'),
    mon('yanmega', 'Speed Boost', 'Life Orb', ['bugbuzz', 'airslash', 'gigadrain', 'uturn'], 'Timid'),
    mon('forretress', 'Sturdy', 'Rocky Helmet', ['spikes', 'gyroball', 'rapidspin', 'toxicspikes'], 'Relaxed'),
  ]),
  tr('bertha', 'Bertha', 'Elite Four', 'Sinnoh', 'victory-road', 'bertha', '#a1887f', [
    mon('hippowdon', 'Sand Stream', 'Leftovers', ['earthquake', 'slackoff', 'stealthrock', 'whirlwind'], 'Impish'),
    mon('gliscor', 'Poison Heal', 'Toxic Orb', ['earthquake', 'knockoff', 'protect', 'swordsdance'], 'Jolly'),
    mon('rhyperior', 'Solid Rock', 'Weakness Policy', ['rockwrecker', 'earthquake', 'megahorn', 'icepunch'], 'Adamant'),
    mon('whiscash', 'Oblivious', 'Leftovers', ['earthquake', 'liquidation', 'dragondance', 'stoneedge'], 'Adamant'),
    mon('golem', 'Sturdy', 'Custap Berry', ['stoneedge', 'earthquake', 'explosion', 'firepunch'], 'Adamant'),
    mon('donphan', 'Sturdy', 'Leftovers', ['earthquake', 'iceshard', 'knockoff', 'rapidspin'], 'Adamant'),
  ]),
  tr('flint', 'Flint', 'Elite Four', 'Sinnoh', 'cinnabar-volcano', 'flint', '#e64a19', [
    mon('infernape', 'Iron Fist', 'Life Orb', ['flareblitz', 'closecombat', 'machpunch', 'thunderpunch'], 'Jolly'),
    mon('magmortar', 'Flame Body', 'Life Orb', ['fireblast', 'thunderbolt', 'focusblast', 'psychic'], 'Modest'),
    mon('rapidash', 'Flash Fire', 'Life Orb', ['flareblitz', 'wildcharge', 'highhorsepower', 'morningsun'], 'Jolly'),
    mon('houndoom', 'Flash Fire', 'Life Orb', ['fireblast', 'darkpulse', 'sludgebomb', 'nastyplot'], 'Timid'),
    mon('flareon', 'Flash Fire', 'Flame Orb', ['flareblitz', 'facade', 'superpower', 'quickattack'], 'Adamant'),
    mon('steelix', 'Sturdy', 'Leftovers', ['earthquake', 'ironhead', 'stealthrock', 'curse'], 'Impish'),
  ]),
  tr('lucian', 'Lucian', 'Elite Four', 'Sinnoh', 'saffron-gym', 'lucian', '#6a1b9a', [
    mon('bronzong', 'Levitate', 'Leftovers', ['gyroball', 'earthquake', 'stealthrock', 'trickroom'], 'Relaxed'),
    mon('alakazam', 'Magic Guard', 'Life Orb', ['psychic', 'focusblast', 'shadowball', 'calmmind'], 'Timid'),
    mon('gallade', 'Sharpness', 'Life Orb', ['psychocut', 'sacredsword', 'leafblade', 'swordsdance'], 'Jolly'),
    mon('espeon', 'Magic Bounce', 'Leftovers', ['psychic', 'dazzlinggleam', 'calmmind', 'morningsun'], 'Timid'),
    mon('girafarig', 'Sap Sipper', 'Life Orb', ['psychic', 'hypervoice', 'thunderbolt', 'nastyplot'], 'Timid'),
    mon('mrmime', 'Filter', 'Light Clay', ['psychic', 'dazzlinggleam', 'reflect', 'lightscreen'], 'Timid'),
  ]),

  // ───────────────────────── Team Galactic commanders ─────────────────────────
  tr('mars', 'Mars', 'Team Galactic Commander', 'Sinnoh', 'spear-pillar', 'mars', '#e53935', lv(90, [
    mon('purugly', 'Thick Fat', 'Choice Band', ['return', 'uturn', 'knockoff', 'fakeout'], 'Jolly'),
    mon('bronzong', 'Levitate', 'Leftovers', ['gyroball', 'earthquake', 'stealthrock', 'trickroom'], 'Relaxed'),
    mon('crobat', 'Infiltrator', 'Heavy-Duty Boots', ['bravebird', 'crosspoison', 'uturn', 'roost'], 'Jolly'),
    mon('skuntank', 'Aftermath', 'Black Sludge', ['crunch', 'poisonjab', 'suckerpunch', 'fireblast'], 'Adamant'),
    mon('toxicroak', 'Dry Skin', 'Life Orb', ['gunkshot', 'drainpunch', 'suckerpunch', 'swordsdance'], 'Adamant'),
    mon('honchkrow', 'Moxie', 'Life Orb', ['bravebird', 'suckerpunch', 'heatwave', 'roost'], 'Adamant'),
  ])),
  tr('jupiter', 'Jupiter', 'Team Galactic Commander', 'Sinnoh', 'spear-pillar', 'jupiter', '#8e24aa', lv(90, [
    mon('skuntank', 'Aftermath', 'Black Sludge', ['crunch', 'poisonjab', 'suckerpunch', 'fireblast'], 'Adamant'),
    mon('bronzong', 'Heatproof', 'Leftovers', ['gyroball', 'earthquake', 'stealthrock', 'trickroom'], 'Relaxed'),
    mon('crobat', 'Infiltrator', 'Heavy-Duty Boots', ['bravebird', 'crosspoison', 'uturn', 'roost'], 'Jolly'),
    mon('drapion', 'Sniper', 'Scope Lens', ['knockoff', 'poisonjab', 'earthquake', 'swordsdance'], 'Jolly'),
    mon('weavile', 'Pressure', 'Choice Band', ['tripleaxel', 'knockoff', 'iceshard', 'lowkick'], 'Jolly'),
    mon('gengar', 'Cursed Body', 'Life Orb', ['shadowball', 'sludgebomb', 'focusblast', 'nastyplot'], 'Timid'),
  ])),
  tr('saturn', 'Saturn', 'Team Galactic Commander', 'Sinnoh', 'spear-pillar', 'saturn', '#3949ab', lv(90, [
    mon('toxicroak', 'Dry Skin', 'Life Orb', ['gunkshot', 'drainpunch', 'suckerpunch', 'swordsdance'], 'Adamant'),
    mon('bronzong', 'Levitate', 'Leftovers', ['gyroball', 'earthquake', 'stealthrock', 'trickroom'], 'Relaxed'),
    mon('crobat', 'Infiltrator', 'Heavy-Duty Boots', ['bravebird', 'crosspoison', 'uturn', 'roost'], 'Jolly'),
    mon('alakazam', 'Magic Guard', 'Life Orb', ['psychic', 'focusblast', 'shadowball', 'calmmind'], 'Timid'),
    mon('magnezone', 'Magnet Pull', 'Choice Specs', ['thunderbolt', 'flashcannon', 'voltswitch', 'bodypress'], 'Modest'),
    mon('houndoom', 'Flash Fire', 'Life Orb', ['fireblast', 'darkpulse', 'sludgebomb', 'nastyplot'], 'Timid'),
  ])),

  // ═════════════════════════ NEW GENERATION (Gen 5-9) — only new-era species (src/data/era.ts) ═════════════════════════

  // ───────────────────────── Unova ─────────────────────────
  tr('cheren', 'Cheren', 'Aspertia City Gym Leader', 'Unova', 'skyarrow-bridge', 'cheren-gen5bw2', '#3f51b5', lv(80, [
    mon('serperior', 'Contrary', 'Leftovers', ['leafstorm', 'dragonpulse', 'glare', 'leechseed'], 'Timid'),
    mon('stoutland', 'Scrappy', 'Choice Band', ['return', 'superpower', 'crunch', 'wildcharge'], 'Adamant'),
    mon('unfezant', 'Super Luck', 'Scope Lens', ['bravebird', 'nightslash', 'uturn', 'roost'], 'Jolly'),
    mon('liepard', 'Prankster', 'Leftovers', ['foulplay', 'thunderwave', 'encore', 'uturn'], 'Timid'),
    mon('simisage', 'Gluttony', 'Life Orb', ['gigadrain', 'focusblast', 'nastyplot', 'grassknot'], 'Timid'),
    mon('gigalith', 'Sand Stream', 'Leftovers', ['stoneedge', 'earthquake', 'stealthrock', 'explosion'], 'Adamant'),
  ])),
  tr('bianca', 'Bianca', 'Pokémon Trainer', 'Unova', 'skyarrow-bridge', 'bianca', '#f9a825', lv(85, [
    mon('emboar', 'Reckless', 'Life Orb', ['flareblitz', 'headsmash', 'wildcharge', 'closecombat'], 'Adamant'),
    mon('musharna', 'Synchronize', 'Leftovers', ['psychic', 'moonlight', 'calmmind', 'shadowball'], 'Bold'),
    // Simipour has no PMD sprite; Swanna (Bianca's B2W2 bird) stands in.
    mon('swanna', 'Hydration', 'Heavy-Duty Boots', ['hurricane', 'scald', 'icebeam', 'roost'], 'Timid'),
    mon('stoutland', 'Intimidate', 'Leftovers', ['return', 'superpower', 'crunch', 'thunderwave'], 'Adamant'),
    mon('chandelure', 'Flash Fire', 'Choice Specs', ['shadowball', 'fireblast', 'energyball', 'trick'], 'Timid'),
    // Zebstrika has no PMD sprite; Galvantula stands in.
    mon('galvantula', 'Compound Eyes', 'Focus Sash', ['thunder', 'bugbuzz', 'stickyweb', 'voltswitch'], 'Timid'),
  ])),
  tr('elesa', 'Elesa', 'Nimbasa City Gym Leader', 'Unova', 'nimbasa-gym', 'elesa-gen5bw2', '#ffd600', lv(84, [
    mon('emolga', 'Motor Drive', 'Heavy-Duty Boots', ['thunderbolt', 'airslash', 'voltswitch', 'encore'], 'Timid'),
    mon('eelektross', 'Levitate', 'Assault Vest', ['thunderbolt', 'flamethrower', 'gigadrain', 'uturn'], 'Modest'),
    mon('galvantula', 'Compound Eyes', 'Life Orb', ['thunder', 'bugbuzz', 'gigadrain', 'stickyweb'], 'Timid'),
    mon('heliolisk', 'Dry Skin', 'Choice Specs', ['thunderbolt', 'hypervoice', 'surf', 'voltswitch'], 'Timid'),
    mon('togedemaru', 'Iron Barbs', 'Rocky Helmet', ['zingzap', 'ironhead', 'uturn', 'spikyshield'], 'Jolly'),
    // Zebstrika (her ace) has no PMD sprite; Boltund — another sprinting Electric runner — stands in.
    mon('boltund', 'Strong Jaw', 'Choice Band', ['psychicfangs', 'firefang', 'crunch', 'wildcharge'], 'Jolly'),
  ])),
  tr('skyla', 'Skyla', 'Mistralton City Gym Leader', 'Unova', 'unova-league', 'skyla', '#4fc3f7', lv(85, [
    mon('swanna', 'Hydration', 'Leftovers', ['hurricane', 'scald', 'raindance', 'roost'], 'Timid'),
    mon('unfezant', 'Super Luck', 'Scope Lens', ['bravebird', 'nightslash', 'uturn', 'roost'], 'Jolly'),
    mon('swoobat', 'Simple', 'Leftovers', ['storedpower', 'airslash', 'calmmind', 'roost'], 'Timid'),
    mon('sigilyph', 'Magic Guard', 'Life Orb', ['psychic', 'airslash', 'heatwave', 'calmmind'], 'Timid'),
    mon('archeops', 'Defeatist', 'Life Orb', ['acrobatics', 'stoneedge', 'earthquake', 'uturn'], 'Jolly'),
    mon('braviary', 'Defiant', 'Choice Band', ['bravebird', 'closecombat', 'uturn', 'rockslide'], 'Jolly'),
  ])),
  tr('clay', 'Clay', 'Driftveil City Gym Leader', 'Unova', 'unova-league', 'clay', '#8d6e63', lv(83, [
    mon('excadrill', 'Mold Breaker', 'Choice Scarf', ['earthquake', 'ironhead', 'rockslide', 'rapidspin'], 'Jolly'),
    mon('krookodile', 'Intimidate', 'Life Orb', ['earthquake', 'knockoff', 'closecombat', 'stealthrock'], 'Jolly'),
    mon('seismitoad', 'Water Absorb', 'Leftovers', ['scald', 'earthpower', 'stealthrock', 'knockoff'], 'Relaxed'),
    mon('golurk', 'No Guard', 'Life Orb', ['dynamicpunch', 'poltergeist', 'earthquake', 'stoneedge'], 'Adamant'),
    mon('stunfisk', 'Static', 'Leftovers', ['earthpower', 'discharge', 'stealthrock', 'foulplay'], 'Bold'),
    mon('gigalith', 'Sand Stream', 'Leftovers', ['stoneedge', 'earthquake', 'stealthrock', 'explosion'], 'Adamant'),
  ])),
  tr('burgh', 'Burgh', 'Castelia City Gym Leader', 'Unova', 'unova-league', 'burgh', '#9ccc65', lv(81, [
    mon('leavanny', 'Swarm', 'Life Orb', ['leafblade', 'xscissor', 'knockoff', 'swordsdance'], 'Jolly'),
    mon('scolipede', 'Speed Boost', 'Life Orb', ['megahorn', 'poisonjab', 'earthquake', 'swordsdance'], 'Jolly'),
    mon('escavalier', 'Swarm', 'Choice Band', ['megahorn', 'ironhead', 'knockoff', 'drillrun'], 'Adamant'),
    mon('durant', 'Hustle', 'Choice Scarf', ['firstimpression', 'ironhead', 'xscissor', 'rockslide'], 'Jolly'),
    // Crustle has no PMD sprite; Galvantula stands in.
    mon('galvantula', 'Compound Eyes', 'Focus Sash', ['thunder', 'bugbuzz', 'stickyweb', 'voltswitch'], 'Timid'),
    mon('accelgor', 'Sticky Hold', 'Focus Sash', ['bugbuzz', 'focusblast', 'spikes', 'energyball'], 'Timid'),
  ])),
  tr('lenora', 'Lenora', 'Nacrene City Gym Leader', 'Unova', 'unova-league', 'lenora', '#ef6c00', lv(82, [
    mon('stoutland', 'Intimidate', 'Leftovers', ['return', 'superpower', 'crunch', 'thunderwave'], 'Adamant'),
    mon('watchog', 'Illuminate', 'Life Orb', ['hyperfang', 'knockoff', 'lowkick', 'swordsdance'], 'Jolly'),
    mon('audino', 'Regenerator', 'Leftovers', ['hypervoice', 'flamethrower', 'healbell', 'wish'], 'Bold'),
    mon('cinccino', 'Skill Link', 'King\'s Rock', ['tailslap', 'bulletseed', 'rockblast', 'uturn'], 'Jolly'),
    mon('sawsbuck', 'Sap Sipper', 'Life Orb', ['hornleech', 'doubleedge', 'highhorsepower', 'swordsdance'], 'Jolly'),
    mon('braviary', 'Sheer Force', 'Life Orb', ['bravebird', 'superpower', 'rockslide', 'bulkup'], 'Adamant'),
  ])),
  tr('roxie', 'Roxie', 'Virbank City Gym Leader', 'Unova', 'unova-league', 'roxie', '#d500f9', lv(82, [
    mon('scolipede', 'Speed Boost', 'Life Orb', ['megahorn', 'poisonjab', 'earthquake', 'swordsdance'], 'Jolly'),
    mon('garbodor', 'Aftermath', 'Black Sludge', ['gunkshot', 'drainpunch', 'toxicspikes', 'spikes'], 'Adamant'),
    mon('toxtricity', 'Punk Rock', 'Throat Spray', ['overdrive', 'boomburst', 'sludgebomb', 'voltswitch'], 'Modest'),
    mon('salazzle', 'Corrosion', 'Life Orb', ['fireblast', 'sludgewave', 'nastyplot', 'toxic'], 'Timid'),
    mon('dragalge', 'Adaptability', 'Choice Specs', ['dracometeor', 'sludgewave', 'focusblast', 'flipturn'], 'Modest'),
    // Amoonguss has no PMD sprite; Toxapex stands in.
    mon('toxapex', 'Regenerator', 'Black Sludge', ['scald', 'toxic', 'recover', 'haze'], 'Bold'),
  ])),
  tr('marlon', 'Marlon', 'Humilau City Gym Leader', 'Unova', 'unova-league', 'marlon', '#0288d1', lv(86, [
    mon('jellicent', 'Water Absorb', 'Leftovers', ['scald', 'shadowball', 'willowisp', 'recover'], 'Bold'),
    mon('samurott', 'Torrent', 'Life Orb', ['hydropump', 'icebeam', 'grassknot', 'aquajet'], 'Modest'),
    mon('alomomola', 'Regenerator', 'Leftovers', ['scald', 'wish', 'protect', 'knockoff'], 'Relaxed'),
    mon('basculin', 'Adaptability', 'Choice Band', ['wavecrash', 'aquajet', 'headsmash', 'flipturn'], 'Jolly'),
    // Carracosta has no PMD sprite; Golisopod stands in.
    mon('golisopod', 'Emergency Exit', 'Leftovers', ['firstimpression', 'liquidation', 'knockoff', 'spikes'], 'Adamant'),
    mon('seismitoad', 'Swift Swim', 'Life Orb', ['hydropump', 'earthpower', 'sludgewave', 'raindance'], 'Modest'),
  ])),
  tr('drayden', 'Drayden', 'Opelucid City Gym Leader', 'Unova', 'unova-league', 'drayden', '#6d4c41', lv(88, [
    mon('haxorus', 'Mold Breaker', 'Lum Berry', ['outrage', 'earthquake', 'closecombat', 'dragondance'], 'Jolly'),
    mon('druddigon', 'Rough Skin', 'Rocky Helmet', ['outrage', 'gunkshot', 'suckerpunch', 'stealthrock'], 'Adamant'),
    mon('hydreigon', 'Levitate', 'Choice Specs', ['darkpulse', 'dracometeor', 'flamethrower', 'uturn'], 'Timid'),
    mon('kommoo', 'Bulletproof', 'Throat Spray', ['clangingscales', 'aurasphere', 'flamethrower', 'clangoroussoul'], 'Timid'),
    mon('noivern', 'Infiltrator', 'Choice Specs', ['dracometeor', 'boomburst', 'flamethrower', 'uturn'], 'Timid'),
    mon('flapple', 'Hustle', 'Life Orb', ['gravapple', 'outrage', 'uturn', 'dragondance'], 'Jolly'),
  ])),
  tr('iris', 'Iris', 'Unova Champion', 'Unova', 'unova-league', 'iris-gen5bw2', '#7e57c2', [
    mon('hydreigon', 'Levitate', 'Life Orb', ['darkpulse', 'dracometeor', 'flamethrower', 'nastyplot'], 'Timid'),
    mon('druddigon', 'Sheer Force', 'Life Orb', ['outrage', 'firepunch', 'suckerpunch', 'gunkshot'], 'Adamant'),
    mon('archeops', 'Defeatist', 'Life Orb', ['acrobatics', 'stoneedge', 'earthquake', 'uturn'], 'Jolly'),
    // Era rule: Aggron (Gen 3) -> Tyrantrum (Rock/Dragon), Lapras (Gen 1) -> Goodra.
    mon('tyrantrum', 'Strong Jaw', 'Life Orb', ['headsmash', 'outrage', 'earthquake', 'dragondance'], 'Jolly'),
    mon('goodra', 'Sap Sipper', 'Assault Vest', ['dracometeor', 'fireblast', 'sludgebomb', 'thunderbolt'], 'Modest'),
    mon('haxorus', 'Mold Breaker', 'Lum Berry', ['outrage', 'earthquake', 'closecombat', 'dragondance'], 'Jolly'),
  ]),
  tr('hugh', 'Hugh', 'Rival', 'Unova', 'unova-league', 'hugh', '#1e88e5', lv(90, [
    mon('samurott', 'Shell Armor', 'Life Orb', ['liquidation', 'megahorn', 'knockoff', 'swordsdance'], 'Adamant'),
    mon('unfezant', 'Super Luck', 'Scope Lens', ['bravebird', 'nightslash', 'uturn', 'roost'], 'Jolly'),
    mon('eelektross', 'Levitate', 'Assault Vest', ['thunderbolt', 'flamethrower', 'gigadrain', 'uturn'], 'Modest'),
    // Simisear has no PMD sprite; Darmanitan stands in. Flygon (Gen 3) -> Haxorus; Bouffalant (no sprite) -> Braviary.
    mon('darmanitan', 'Sheer Force', 'Choice Scarf', ['flareblitz', 'rockslide', 'uturn', 'earthquake'], 'Jolly'),
    mon('haxorus', 'Mold Breaker', 'Life Orb', ['outrage', 'earthquake', 'poisonjab', 'dragondance'], 'Jolly'),
    mon('braviary', 'Defiant', 'Choice Band', ['bravebird', 'closecombat', 'uturn', 'rockslide'], 'Jolly'),
  ])),
  tr('colress', 'Colress', 'Team Plasma Leader', 'Unova', 'ns-castle', 'colress', '#00acc1', [
    mon('klinklang', 'Clear Body', 'Leftovers', ['geargrind', 'shiftgear', 'wildcharge', 'steelbeam'], 'Adamant'),
    // Era rule: Magnezone / Metagross / Rotom / Porygon-Z are old-gen; Unova machines stand in.
    mon('beheeyem', 'Analytic', 'Life Orb', ['psychic', 'shadowball', 'thunderbolt', 'trickroom'], 'Quiet'),
    mon('golurk', 'No Guard', 'Life Orb', ['dynamicpunch', 'poltergeist', 'earthquake', 'stoneedge'], 'Adamant'),
    mon('genesect', 'Download', 'Choice Scarf', ['uturn', 'ironhead', 'flamethrower', 'icebeam'], 'Hasty'),
    mon('eelektross', 'Levitate', 'Assault Vest', ['thunderbolt', 'flamethrower', 'gigadrain', 'uturn'], 'Modest'),
    mon('cryogonal', 'Levitate', 'Leftovers', ['freezedry', 'rapidspin', 'recover', 'haze'], 'Calm'),
  ]),
  tr('shauntal', 'Shauntal', 'Elite Four', 'Unova', 'unova-league', 'shauntal', '#6a1b9a', [
    mon('cofagrigus', 'Mummy', 'Leftovers', ['shadowball', 'willowisp', 'painsplit', 'trickroom'], 'Bold'),
    mon('jellicent', 'Cursed Body', 'Leftovers', ['scald', 'shadowball', 'willowisp', 'recover'], 'Bold'),
    mon('golurk', 'Iron Fist', 'Life Orb', ['drainpunch', 'shadowpunch', 'earthquake', 'icepunch'], 'Adamant'),
    mon('chandelure', 'Flash Fire', 'Choice Specs', ['shadowball', 'fireblast', 'energyball', 'trick'], 'Timid'),
    // Era rule: Drifblim (Gen 4) -> Trevenant.
    mon('trevenant', 'Harvest', 'Sitrus Berry', ['poltergeist', 'hornleech', 'willowisp', 'trickroom'], 'Brave'),
    mon('polteageist', 'Cursed Body', 'White Herb', ['shellsmash', 'shadowball', 'gigadrain', 'storedpower'], 'Modest'),
  ]),
  tr('grimsley', 'Grimsley', 'Elite Four', 'Unova', 'unova-league', 'grimsley', '#263238', [
    mon('liepard', 'Prankster', 'Leftovers', ['foulplay', 'thunderwave', 'encore', 'uturn'], 'Timid'),
    mon('scrafty', 'Intimidate', 'Leftovers', ['closecombat', 'knockoff', 'dragondance', 'drainpunch'], 'Careful'),
    mon('krookodile', 'Moxie', 'Choice Scarf', ['earthquake', 'knockoff', 'closecombat', 'stoneedge'], 'Jolly'),
    mon('bisharp', 'Defiant', 'Life Orb', ['knockoff', 'ironhead', 'suckerpunch', 'swordsdance'], 'Adamant'),
    // Era rule: Sharpedo / Houndoom (old-gen) -> Kingambit and Grimmsnarl.
    mon('kingambit', 'Supreme Overlord', 'Black Glasses', ['kowtowcleave', 'ironhead', 'suckerpunch', 'swordsdance'], 'Adamant'),
    mon('grimmsnarl', 'Prankster', 'Light Clay', ['spiritbreak', 'thunderwave', 'reflect', 'lightscreen'], 'Careful'),
  ]),
  tr('caitlin', 'Caitlin', 'Elite Four', 'Unova', 'unova-league', 'caitlin', '#f06292', [
    mon('reuniclus', 'Magic Guard', 'Life Orb', ['psychic', 'focusblast', 'shadowball', 'calmmind'], 'Modest'),
    mon('musharna', 'Synchronize', 'Leftovers', ['psychic', 'moonlight', 'calmmind', 'shadowball'], 'Bold'),
    mon('sigilyph', 'Magic Guard', 'Life Orb', ['psychic', 'airslash', 'heatwave', 'calmmind'], 'Timid'),
    mon('gothitelle', 'Shadow Tag', 'Choice Specs', ['psychic', 'thunderbolt', 'shadowball', 'trick'], 'Modest'),
    // Era rule: Metagross / Gallade (old-gen) -> Hatterene and Meowstic.
    mon('hatterene', 'Magic Bounce', 'Leftovers', ['psychic', 'dazzlinggleam', 'mysticalfire', 'calmmind'], 'Quiet'),
    mon('meowstic', 'Prankster', 'Light Clay', ['psychic', 'reflect', 'lightscreen', 'thunderwave'], 'Bold'),
  ]),
  tr('marshal', 'Marshal', 'Elite Four', 'Unova', 'unova-league', 'marshal', '#a1887f', [
    // Throh has no PMD sprite; Grapploct stands in.
    mon('grapploct', 'Technician', 'Leftovers', ['drainpunch', 'octolock', 'bulkup', 'liquidation'], 'Careful'),
    mon('sawk', 'Sturdy', 'Choice Band', ['closecombat', 'knockoff', 'icepunch', 'stoneedge'], 'Jolly'),
    mon('conkeldurr', 'Guts', 'Flame Orb', ['drainpunch', 'machpunch', 'knockoff', 'icepunch'], 'Adamant'),
    mon('mienshao', 'Regenerator', 'Life Orb', ['highjumpkick', 'knockoff', 'uturn', 'fakeout'], 'Jolly'),
    // Era rule: Lucario (Gen 4) -> Passimian; Crabominable rounds out the fighters.
    mon('passimian', 'Defiant', 'Choice Band', ['closecombat', 'knockoff', 'uturn', 'gunkshot'], 'Jolly'),
    mon('crabominable', 'Iron Fist', 'Life Orb', ['closecombat', 'icehammer', 'earthquake', 'bulkup'], 'Adamant'),
  ]),

  // ───────────────────────── Kalos ─────────────────────────
  tr('clemont', 'Clemont', 'Lumiose City Gym Leader', 'Kalos', 'lumiose-plaza', 'clemont', '#fbc02d', lv(85, [
    mon('heliolisk', 'Dry Skin', 'Choice Specs', ['thunderbolt', 'hypervoice', 'surf', 'voltswitch'], 'Timid'),
    mon('dedenne', 'Cheek Pouch', 'Sitrus Berry', ['thunderbolt', 'dazzlinggleam', 'nuzzle', 'recycle'], 'Timid'),
    mon('vikavolt', 'Levitate', 'Choice Specs', ['thunderbolt', 'bugbuzz', 'energyball', 'voltswitch'], 'Modest'),
    mon('togedemaru', 'Iron Barbs', 'Rocky Helmet', ['zingzap', 'ironhead', 'uturn', 'spikyshield'], 'Jolly'),
    mon('kilowattrel', 'Volt Absorb', 'Heavy-Duty Boots', ['thunderbolt', 'hurricane', 'voltswitch', 'roost'], 'Timid'),
    // Era rule: Magneton (Gen 1) -> Toxtricity.
    mon('toxtricity', 'Punk Rock', 'Throat Spray', ['overdrive', 'boomburst', 'sludgebomb', 'voltswitch'], 'Modest'),
  ])),
  tr('viola', 'Viola', 'Santalune City Gym Leader', 'Kalos', 'kalos-flower-route', 'viola', '#aed581', lv(80, [
    mon('vivillon', 'Compound Eyes', 'Heavy-Duty Boots', ['quiverdance', 'hurricane', 'bugbuzz', 'sleeppowder'], 'Timid'),
    mon('ribombee', 'Shield Dust', 'Focus Sash', ['moonblast', 'bugbuzz', 'stickyweb', 'uturn'], 'Timid'),
    mon('araquanid', 'Water Bubble', 'Leftovers', ['liquidation', 'leechlife', 'stickyweb', 'mirrorcoat'], 'Adamant'),
    mon('frosmoth', 'Ice Scales', 'Heavy-Duty Boots', ['quiverdance', 'icebeam', 'bugbuzz', 'gigadrain'], 'Timid'),
    mon('lokix', 'Tinted Lens', 'Choice Band', ['firstimpression', 'suckerpunch', 'leechlife', 'uturn'], 'Adamant'),
    mon('scolipede', 'Speed Boost', 'Life Orb', ['megahorn', 'poisonjab', 'earthquake', 'swordsdance'], 'Jolly'),
  ])),
  tr('korrina', 'Korrina', 'Shalour City Gym Leader', 'Kalos', 'prism-tower', 'korrina', '#ff7043', lv(83, [
    mon('lucariomega', 'Adaptability', 'Lucarionite', ['closecombat', 'meteormash', 'extremespeed', 'swordsdance'], 'Jolly'),
    mon('hawlucha', 'Unburden', 'Electric Seed', ['closecombat', 'bravebird', 'swordsdance', 'acrobatics'], 'Jolly'),
    mon('mienshao', 'Regenerator', 'Life Orb', ['highjumpkick', 'knockoff', 'uturn', 'fakeout'], 'Jolly'),
    mon('pangoro', 'Iron Fist', 'Life Orb', ['drainpunch', 'knockoff', 'gunkshot', 'bulletpunch'], 'Adamant'),
    mon('sirfetchd', 'Scrappy', 'Leek', ['closecombat', 'bravebird', 'knockoff', 'swordsdance'], 'Adamant'),
    mon('quaquaval', 'Moxie', 'Life Orb', ['aquastep', 'closecombat', 'icespinner', 'bulkup'], 'Jolly'),
  ])),
  tr('valerie', 'Valerie', 'Laverre City Gym Leader', 'Kalos', 'kalos-flower-route', 'valerie', '#f8bbd0', lv(85, [
    mon('sylveon', 'Pixilate', 'Choice Specs', ['hypervoice', 'psyshock', 'shadowball', 'calmmind'], 'Modest'),
    mon('mawilemega', 'Huge Power', 'Mawilite', ['playrough', 'ironhead', 'suckerpunch', 'swordsdance'], 'Adamant'),
    mon('aromatisse', 'Aroma Veil', 'Leftovers', ['moonblast', 'calmmind', 'wish', 'protect'], 'Bold'),
    mon('slurpuff', 'Unburden', 'Sitrus Berry', ['bellydrum', 'playrough', 'drainpunch', 'return'], 'Adamant'),
    mon('florges', 'Flower Veil', 'Leftovers', ['moonblast', 'synthesis', 'calmmind', 'psychic'], 'Bold'),
    mon('tinkaton', 'Mold Breaker', 'Life Orb', ['gigatonhammer', 'playrough', 'knockoff', 'swordsdance'], 'Jolly'),
  ])),
  tr('wulfric', 'Wulfric', 'Snowbelle City Gym Leader', 'Kalos', 'mount-lanakila', 'wulfric', '#81d4fa', lv(88, [
    mon('avalugg', 'Sturdy', 'Heavy-Duty Boots', ['avalanche', 'bodypress', 'rapidspin', 'recover'], 'Impish'),
    // Era rule: Abomasnow (Gen 4; its Mega has no PMD sprite) -> Arctozolt.
    mon('arctozolt', 'Slush Rush', 'Choice Band', ['boltbeak', 'iciclecrash', 'lowkick', 'stompingtantrum'], 'Adamant'),
    mon('cryogonal', 'Levitate', 'Leftovers', ['freezedry', 'rapidspin', 'recover', 'haze'], 'Calm'),
    mon('beartic', 'Swift Swim', 'Life Orb', ['iciclecrash', 'superpower', 'aquajet', 'swordsdance'], 'Adamant'),
    mon('aurorus', 'Snow Warning', 'Life Orb', ['blizzard', 'freezedry', 'earthpower', 'ancientpower'], 'Modest'),
    mon('baxcalibur', 'Thermal Exchange', 'Loaded Dice', ['glaiverush', 'iciclespear', 'earthquake', 'dragondance'], 'Jolly'),
  ])),
  tr('malva', 'Malva', 'Elite Four', 'Kalos', 'prism-tower', 'malva', '#d32f2f', [
    // Era rule: Pyroar (no PMD sprite) -> Delphox; Torkoal (Gen 3) -> Volcarona.
    mon('delphox', 'Blaze', 'Choice Specs', ['fireblast', 'psychic', 'grassknot', 'shadowball'], 'Timid'),
    mon('talonflame', 'Gale Wings', 'Heavy-Duty Boots', ['bravebird', 'flareblitz', 'uturn', 'roost'], 'Jolly'),
    mon('chandelure', 'Flash Fire', 'Choice Specs', ['shadowball', 'fireblast', 'energyball', 'trick'], 'Timid'),
    mon('houndoommega', 'Solar Power', 'Houndoominite', ['fireblast', 'darkpulse', 'sludgebomb', 'nastyplot'], 'Timid'),
    mon('volcarona', 'Flame Body', 'Heavy-Duty Boots', ['quiverdance', 'fierydance', 'bugbuzz', 'gigadrain'], 'Timid'),
    mon('ceruledge', 'Flash Fire', 'Life Orb', ['bitterblade', 'poltergeist', 'closecombat', 'swordsdance'], 'Adamant'),
  ]),
  tr('siebold', 'Siebold', 'Elite Four', 'Kalos', 'prism-tower', 'siebold', '#00897b', [
    mon('clawitzer', 'Mega Launcher', 'Choice Specs', ['waterpulse', 'darkpulse', 'aurasphere', 'dragonpulse'], 'Modest'),
    mon('barbaracle', 'Tough Claws', 'White Herb', ['shellsmash', 'liquidation', 'stoneedge', 'xscissor'], 'Adamant'),
    // Era rule: Starmie / Gyarados (Gen 1) -> Greninja and Primarina.
    mon('greninja', 'Protean', 'Life Orb', ['hydropump', 'darkpulse', 'icebeam', 'uturn'], 'Timid'),
    mon('primarina', 'Liquid Voice', 'Choice Specs', ['hypervoice', 'moonblast', 'energyball', 'psychic'], 'Modest'),
    mon('inteleon', 'Sniper', 'Scope Lens', ['hydropump', 'icebeam', 'darkpulse', 'uturn'], 'Timid'),
    mon('palafin', 'Zero to Hero', 'Choice Band', ['jetpunch', 'wavecrash', 'closecombat', 'flipturn'], 'Adamant'),
  ]),

  // ───────────────────────── Alola ─────────────────────────
  tr('kukui', 'Professor Kukui', 'Alola Champion', 'Alola', 'alola-beach', 'kukui', '#ff8f00', [
    mon('lycanroc', 'Sand Rush', 'Life Orb', ['accelerock', 'stoneedge', 'closecombat', 'swordsdance'], 'Jolly'),
    mon('ninetalesalola', 'Snow Warning', 'Light Clay', ['blizzard', 'moonblast', 'auroraveil', 'nastyplot'], 'Timid'),
    mon('braviary', 'Sheer Force', 'Life Orb', ['bravebird', 'superpower', 'rockslide', 'bulkup'], 'Adamant'),
    // Era rule: Magnezone / Snorlax (old-gen) -> Alolan Golem and Bewear.
    mon('golemalola', 'Galvanize', 'Choice Band', ['explosion', 'stoneedge', 'earthquake', 'doubleedge'], 'Adamant'),
    mon('bewear', 'Fluffy', 'Choice Band', ['doubleedge', 'closecombat', 'darkestlariat', 'icepunch'], 'Adamant'),
    mon('incineroar', 'Intimidate', 'Leftovers', ['flareblitz', 'knockoff', 'uturn', 'fakeout'], 'Adamant'),
  ]),
  tr('hau', 'Hau', 'Rival', 'Alola', 'alola-beach', 'hau', '#66bb6a', lv(90, [
    mon('raichualola', 'Surge Surfer', 'Life Orb', ['thunderbolt', 'psychic', 'focusblast', 'nastyplot'], 'Timid'),
    mon('decidueye', 'Long Reach', 'Life Orb', ['spiritshackle', 'leafblade', 'bravebird', 'swordsdance'], 'Adamant'),
    mon('noivern', 'Infiltrator', 'Choice Specs', ['dracometeor', 'boomburst', 'flamethrower', 'uturn'], 'Timid'),
    mon('crabominable', 'Iron Fist', 'Life Orb', ['closecombat', 'icehammer', 'earthquake', 'bulkup'], 'Adamant'),
    // Era rule: Hau's Eeveelution (Gen 1-4) -> Sylveon; Tauros (Gen 1) -> Mudsdale.
    mon('sylveon', 'Pixilate', 'Choice Specs', ['hypervoice', 'psyshock', 'shadowball', 'calmmind'], 'Modest'),
    mon('mudsdale', 'Stamina', 'Leftovers', ['highhorsepower', 'heavyslam', 'stealthrock', 'bodypress'], 'Impish'),
  ])),
  tr('gladion', 'Gladion', 'Rival', 'Alola', 'battle-tree', 'gladion', '#5e35b1', lv(90, [
    mon('silvally', 'RKS System', 'Leftovers', ['multiattack', 'flamecharge', 'partingshot', 'swordsdance'], 'Jolly'),
    mon('zoroark', 'Illusion', 'Life Orb', ['darkpulse', 'flamethrower', 'focusblast', 'nastyplot'], 'Timid'),
    // Era rule: Crobat / Lucario / Weavile (old-gen) -> Toxapex, Midnight Lycanroc, Sneasler.
    mon('toxapex', 'Regenerator', 'Black Sludge', ['scald', 'toxic', 'recover', 'haze'], 'Bold'),
    mon('lycanrocmidnight', 'No Guard', 'Life Orb', ['stoneedge', 'closecombat', 'suckerpunch', 'swordsdance'], 'Jolly'),
    mon('sneasler', 'Poison Touch', 'Life Orb', ['direclaw', 'closecombat', 'uturn', 'swordsdance'], 'Jolly'),
    mon('golisopod', 'Emergency Exit', 'Leftovers', ['firstimpression', 'liquidation', 'knockoff', 'spikes'], 'Adamant'),
  ])),
  tr('lusamine', 'Lusamine', 'Aether Foundation President', 'Alola', 'battle-tree', 'lusamine', '#fff176', [
    mon('nihilego', 'Beast Boost', 'Choice Specs', ['powergem', 'sludgewave', 'grassknot', 'thunderbolt'], 'Timid'),
    mon('lilligant', 'Own Tempo', 'Life Orb', ['quiverdance', 'petaldance', 'sleeppowder', 'gigadrain'], 'Timid'),
    mon('bewear', 'Fluffy', 'Choice Band', ['doubleedge', 'closecombat', 'darkestlariat', 'icepunch'], 'Adamant'),
    // Era rule: Clefable / Milotic / Mismagius (old-gen) -> Florges, Primarina, Mimikyu.
    mon('florges', 'Flower Veil', 'Leftovers', ['moonblast', 'synthesis', 'calmmind', 'psychic'], 'Bold'),
    mon('primarina', 'Liquid Voice', 'Choice Specs', ['hypervoice', 'moonblast', 'energyball', 'psychic'], 'Modest'),
    mon('mimikyu', 'Disguise', 'Life Orb', ['playrough', 'shadowclaw', 'shadowsneak', 'swordsdance'], 'Jolly'),
  ]),
  tr('hapu', 'Hapu', 'Poni Island Kahuna', 'Alola', 'mount-lanakila', 'hapu', '#a1662f', lv(88, [
    mon('mudsdale', 'Stamina', 'Leftovers', ['highhorsepower', 'heavyslam', 'stealthrock', 'bodypress'], 'Impish'),
    mon('golurk', 'No Guard', 'Life Orb', ['dynamicpunch', 'poltergeist', 'earthquake', 'stoneedge'], 'Adamant'),
    mon('dugtrioalola', 'Tangling Hair', 'Life Orb', ['earthquake', 'ironhead', 'suckerpunch', 'stoneedge'], 'Jolly'),
    // Era rule: Gastrodon / Flygon (old-gen) -> Palossand and Sandaconda.
    mon('palossand', 'Water Compaction', 'Leftovers', ['shoreup', 'shadowball', 'earthpower', 'stealthrock'], 'Modest'),
    mon('sandaconda', 'Shed Skin', 'Leftovers', ['earthquake', 'stoneedge', 'glare', 'coil'], 'Impish'),
    mon('excadrill', 'Sand Rush', 'Life Orb', ['earthquake', 'ironhead', 'rockslide', 'swordsdance'], 'Jolly'),
  ])),
  tr('kahili', 'Kahili', 'Elite Four', 'Alola', 'battle-tree', 'kahili', '#29b6f6', [
    mon('toucannon', 'Skill Link', 'Life Orb', ['beakblast', 'bulletseed', 'rockblast', 'knockoff'], 'Adamant'),
    mon('oricorio', 'Dancer', 'Heavy-Duty Boots', ['revelationdance', 'hurricane', 'quiverdance', 'roost'], 'Timid'),
    mon('mandibuzz', 'Overcoat', 'Heavy-Duty Boots', ['foulplay', 'roost', 'uturn', 'defog'], 'Impish'),
    // Era rule: Skarmory / Crobat (old-gen) -> Corviknight and Talonflame.
    mon('corviknight', 'Pressure', 'Leftovers', ['bravebird', 'bodypress', 'roost', 'uturn'], 'Impish'),
    mon('talonflame', 'Gale Wings', 'Heavy-Duty Boots', ['bravebird', 'flareblitz', 'uturn', 'roost'], 'Jolly'),
    mon('hawlucha', 'Unburden', 'Electric Seed', ['closecombat', 'bravebird', 'swordsdance', 'acrobatics'], 'Jolly'),
  ]),

  // ───────────────────────── Galar ─────────────────────────
  tr('hop', 'Hop', 'Rival', 'Galar', 'wild-area', 'hop', '#7cb342', lv(90, [
    mon('dubwool', 'Bulletproof', 'Leftovers', ['bodypress', 'doubleedge', 'cottonguard', 'wildcharge'], 'Impish'),
    mon('corviknight', 'Pressure', 'Leftovers', ['bravebird', 'bodypress', 'roost', 'uturn'], 'Impish'),
    mon('pincurchin', 'Electric Surge', 'Life Orb', ['risingvoltage', 'liquidation', 'spikes', 'suckerpunch'], 'Adamant'),
    mon('rillaboom', 'Grassy Surge', 'Choice Band', ['woodhammer', 'grassyglide', 'knockoff', 'uturn'], 'Adamant'),
    // Era rule: Snorlax (Gen 1) -> Eldegoss.
    mon('eldegoss', 'Regenerator', 'Leftovers', ['gigadrain', 'leechseed', 'cottonguard', 'rapidspin'], 'Bold'),
    mon('zacian', 'Intrepid Sword', 'Rusted Sword', ['playrough', 'closecombat', 'crunch', 'swordsdance'], 'Jolly'),
  ])),
  tr('marnie', 'Marnie', 'Spikemuth Gym Leader', 'Galar', 'wild-area', 'marnie', '#e91e63', lv(88, [
    mon('liepard', 'Prankster', 'Leftovers', ['foulplay', 'thunderwave', 'encore', 'uturn'], 'Timid'),
    // Era rule: Toxicroak (Gen 4) -> Toxtricity.
    mon('toxtricity', 'Punk Rock', 'Throat Spray', ['overdrive', 'boomburst', 'sludgebomb', 'voltswitch'], 'Modest'),
    mon('scrafty', 'Intimidate', 'Leftovers', ['closecombat', 'knockoff', 'dragondance', 'drainpunch'], 'Careful'),
    mon('morpeko', 'Hunger Switch', 'Choice Band', ['aurawheel', 'knockoff', 'partingshot', 'psychicfangs'], 'Jolly'),
    mon('obstagoon', 'Guts', 'Flame Orb', ['facade', 'knockoff', 'closecombat', 'partingshot'], 'Jolly'),
    mon('grimmsnarl', 'Prankster', 'Light Clay', ['spiritbreak', 'thunderwave', 'reflect', 'lightscreen'], 'Careful'),
  ])),
  tr('bede', 'Bede', 'Ballonlea Gym Leader', 'Galar', 'wyndon-stadium', 'bede', '#f48fb1', lv(88, [
    mon('hatterene', 'Magic Bounce', 'Leftovers', ['psychic', 'dazzlinggleam', 'mysticalfire', 'calmmind'], 'Quiet'),
    mon('rapidashgalar', 'Pastel Veil', 'Life Orb', ['playrough', 'zenheadbutt', 'highhorsepower', 'swordsdance'], 'Jolly'),
    // Era rule: Mawile / Gardevoir (Gen 3) -> Tinkaton and Florges.
    mon('tinkaton', 'Mold Breaker', 'Life Orb', ['gigatonhammer', 'playrough', 'knockoff', 'swordsdance'], 'Jolly'),
    mon('florges', 'Flower Veil', 'Leftovers', ['moonblast', 'synthesis', 'calmmind', 'psychic'], 'Bold'),
    mon('slurpuff', 'Unburden', 'Sitrus Berry', ['bellydrum', 'playrough', 'drainpunch', 'return'], 'Adamant'),
    mon('alcremie', 'Aroma Veil', 'Leftovers', ['dazzlinggleam', 'mysticalfire', 'calmmind', 'recover'], 'Bold'),
  ])),
  tr('raihan', 'Raihan', 'Hammerlocke Gym Leader', 'Galar', 'wyndon-stadium', 'raihan', '#3949ab', lv(90, [
    mon('duraludon', 'Light Metal', 'Choice Specs', ['dracometeor', 'flashcannon', 'thunderbolt', 'bodypress'], 'Modest'),
    // Era rule: Flygon / Torkoal (Gen 3) -> Flapple and Turtonator.
    mon('flapple', 'Hustle', 'Life Orb', ['gravapple', 'outrage', 'uturn', 'dragondance'], 'Jolly'),
    mon('sandaconda', 'Sand Spit', 'Leftovers', ['earthquake', 'stoneedge', 'glare', 'coil'], 'Impish'),
    mon('gigalith', 'Sand Stream', 'Leftovers', ['stoneedge', 'earthquake', 'stealthrock', 'explosion'], 'Adamant'),
    mon('turtonator', 'Shell Armor', 'White Herb', ['shellsmash', 'flamethrower', 'dragonpulse', 'earthquake'], 'Modest'),
    mon('goodra', 'Sap Sipper', 'Assault Vest', ['dracometeor', 'fireblast', 'sludgebomb', 'thunderbolt'], 'Modest'),
  ])),
  tr('nessa', 'Nessa', 'Hulbury Gym Leader', 'Galar', 'wild-area', 'nessa', '#039be5', lv(84, [
    mon('drednaw', 'Swift Swim', 'Life Orb', ['liquidation', 'stoneedge', 'superpower', 'shellsmash'], 'Adamant'),
    mon('golisopod', 'Emergency Exit', 'Leftovers', ['firstimpression', 'liquidation', 'knockoff', 'spikes'], 'Adamant'),
    mon('barraskewda', 'Propeller Tail', 'Choice Band', ['liquidation', 'closecombat', 'psychicfangs', 'flipturn'], 'Adamant'),
    // Era rule: Pelipper (Gen 3) -> Cramorant.
    mon('cramorant', 'Gulp Missile', 'Heavy-Duty Boots', ['surf', 'bravebird', 'roost', 'defog'], 'Bold'),
    mon('toxapex', 'Regenerator', 'Black Sludge', ['scald', 'toxic', 'recover', 'haze'], 'Bold'),
    mon('araquanid', 'Water Bubble', 'Leftovers', ['liquidation', 'leechlife', 'stickyweb', 'mirrorcoat'], 'Adamant'),
  ])),
  tr('kabu', 'Kabu', 'Motostoke Gym Leader', 'Galar', 'wild-area', 'kabu', '#e65100', lv(84, [
    mon('centiskorch', 'Flash Fire', 'Heavy-Duty Boots', ['firelash', 'leechlife', 'knockoff', 'coil'], 'Adamant'),
    // Era rule: Arcanine (Gen 1) -> Hisuian Arcanine; Ninetales (Gen 1) -> Salazzle; Coalossal (no sprite) -> Heatmor.
    mon('arcaninehisui', 'Rock Head', 'Choice Band', ['headsmash', 'flareblitz', 'extremespeed', 'closecombat'], 'Jolly'),
    mon('salazzle', 'Corrosion', 'Life Orb', ['fireblast', 'sludgewave', 'nastyplot', 'toxic'], 'Timid'),
    mon('heatmor', 'Flash Fire', 'Life Orb', ['fireblast', 'gigadrain', 'suckerpunch', 'focusblast'], 'Modest'),
    mon('talonflame', 'Gale Wings', 'Heavy-Duty Boots', ['bravebird', 'flareblitz', 'uturn', 'roost'], 'Jolly'),
    mon('turtonator', 'Shell Armor', 'White Herb', ['shellsmash', 'flamethrower', 'dragonpulse', 'earthquake'], 'Modest'),
  ])),
  tr('piers', 'Piers', 'Spikemuth Gym Leader', 'Galar', 'wild-area', 'piers', '#424242', lv(88, [
    mon('obstagoon', 'Guts', 'Flame Orb', ['facade', 'knockoff', 'closecombat', 'partingshot'], 'Jolly'),
    mon('malamar', 'Contrary', 'Leftovers', ['superpower', 'knockoff', 'psychocut', 'rest'], 'Adamant'),
    mon('scrafty', 'Intimidate', 'Leftovers', ['closecombat', 'knockoff', 'dragondance', 'drainpunch'], 'Careful'),
    // Era rule: Skuntank / Toxicroak (Gen 4) -> Thievul and Krookodile.
    mon('thievul', 'Stakeout', 'Life Orb', ['darkpulse', 'nastyplot', 'grassknot', 'foulplay'], 'Timid'),
    mon('krookodile', 'Moxie', 'Choice Scarf', ['earthquake', 'knockoff', 'closecombat', 'stoneedge'], 'Jolly'),
    mon('toxtricity', 'Punk Rock', 'Throat Spray', ['overdrive', 'boomburst', 'sludgebomb', 'voltswitch'], 'Modest'),
  ])),

  // ───────────────────────── Paldea ─────────────────────────
  tr('nemona', 'Nemona', 'Champion Rank Rival', 'Paldea', 'mesagoza-academy', 'nemona-v', '#fdd835', [
    mon('lycanroc', 'Sand Rush', 'Life Orb', ['accelerock', 'stoneedge', 'closecombat', 'swordsdance'], 'Jolly'),
    mon('pawmot', 'Iron Fist', 'Life Orb', ['doubleshock', 'closecombat', 'machpunch', 'icepunch'], 'Jolly'),
    mon('goodra', 'Sap Sipper', 'Assault Vest', ['dracometeor', 'fireblast', 'sludgebomb', 'thunderbolt'], 'Modest'),
    mon('dudunsparce', 'Serene Grace', 'Leftovers', ['hypervoice', 'earthpower', 'calmmind', 'roost'], 'Modest'),
    mon('orthworm', 'Earth Eater', 'Leftovers', ['heavyslam', 'bodypress', 'shedtail', 'irondefense'], 'Impish'),
    mon('meowscarada', 'Protean', 'Choice Band', ['flowertrick', 'knockoff', 'uturn', 'playrough'], 'Jolly'),
  ]),
  tr('arven', 'Arven', 'Rival', 'Paldea', 'area-zero', 'arven-v', '#689f38', lv(90, [
    mon('garganacl', 'Purifying Salt', 'Leftovers', ['saltcure', 'recover', 'stealthrock', 'bodypress'], 'Careful'),
    mon('greedent', 'Cheek Pouch', 'Sitrus Berry', ['bodyslam', 'crunch', 'swordsdance', 'earthquake'], 'Adamant'),
    mon('scovillain', 'Chlorophyll', 'Life Orb', ['fireblast', 'gigadrain', 'sunnyday', 'flamethrower'], 'Modest'),
    mon('skeledirge', 'Unaware', 'Heavy-Duty Boots', ['torchsong', 'shadowball', 'slackoff', 'willowisp'], 'Bold'),
    // Mabosstiff / Toedscruel have no PMD sprite -> Boltund; Cloyster (Gen 1) -> Baxcalibur.
    mon('boltund', 'Strong Jaw', 'Choice Band', ['psychicfangs', 'firefang', 'crunch', 'wildcharge'], 'Jolly'),
    mon('baxcalibur', 'Thermal Exchange', 'Loaded Dice', ['glaiverush', 'iciclespear', 'earthquake', 'dragondance'], 'Jolly'),
  ])),
  tr('penny', 'Penny', 'Team Star Boss', 'Paldea', 'area-zero', 'penny', '#ec407a', [
    mon('sylveon', 'Pixilate', 'Choice Specs', ['hypervoice', 'psyshock', 'shadowball', 'calmmind'], 'Modest'),
    // Era rule: her other Eeveelutions are Gen 1-4, so Team Star's squad aces stand in (Starmobile Revavroom etc.).
    mon('revavroom', 'Filter', 'Leftovers', ['gunkshot', 'spinout', 'shiftgear', 'highhorsepower'], 'Jolly'),
    mon('armarouge', 'Flash Fire', 'Choice Specs', ['armorcannon', 'psychic', 'aurasphere', 'energyball'], 'Timid'),
    mon('annihilape', 'Defiant', 'Leftovers', ['ragefist', 'drainpunch', 'bulkup', 'taunt'], 'Careful'),
    mon('mukalola', 'Poison Touch', 'Black Sludge', ['knockoff', 'gunkshot', 'drainpunch', 'shadowsneak'], 'Adamant'),
    mon('kingambit', 'Supreme Overlord', 'Black Glasses', ['kowtowcleave', 'ironhead', 'suckerpunch', 'swordsdance'], 'Adamant'),
  ]),
  tr('iono', 'Iono', 'Levincia Gym Leader', 'Paldea', 'mesagoza-academy', 'iono', '#ab47bc', lv(86, [
    mon('bellibolt', 'Electromorphosis', 'Leftovers', ['thunderbolt', 'muddywater', 'slackoff', 'voltswitch'], 'Bold'),
    mon('kilowattrel', 'Volt Absorb', 'Heavy-Duty Boots', ['thunderbolt', 'hurricane', 'voltswitch', 'roost'], 'Timid'),
    // Era rule: Luxray / Mismagius (Gen 4) -> Hisuian Electrode and Polteageist.
    mon('electrodehisui', 'Aftermath', 'Choice Specs', ['thunderbolt', 'energyball', 'voltswitch', 'leafstorm'], 'Timid'),
    mon('polteageist', 'Cursed Body', 'White Herb', ['shellsmash', 'shadowball', 'gigadrain', 'storedpower'], 'Modest'),
    mon('boltund', 'Strong Jaw', 'Choice Band', ['psychicfangs', 'firefang', 'crunch', 'wildcharge'], 'Jolly'),
    mon('pawmot', 'Iron Fist', 'Life Orb', ['doubleshock', 'closecombat', 'machpunch', 'icepunch'], 'Jolly'),
  ])),
  tr('larry', 'Larry', 'Elite Four', 'Paldea', 'mesagoza-academy', 'larry', '#78909c', [
    mon('komala', 'Comatose', 'Leftovers', ['bodyslam', 'woodhammer', 'earthquake', 'uturn'], 'Adamant'),
    mon('dudunsparce', 'Serene Grace', 'Leftovers', ['hypervoice', 'earthpower', 'calmmind', 'roost'], 'Modest'),
    mon('oricorio', 'Dancer', 'Heavy-Duty Boots', ['revelationdance', 'hurricane', 'quiverdance', 'roost'], 'Timid'),
    // Era rule: Staraptor / Altaria / Tropius (old-gen) and Flamigo / Bombirdier (no sprite) -> Hisuian Braviary, Talonflame, Corviknight.
    mon('braviaryhisui', 'Sheer Force', 'Life Orb', ['esperwing', 'hurricane', 'heatwave', 'calmmind'], 'Timid'),
    mon('talonflame', 'Gale Wings', 'Heavy-Duty Boots', ['bravebird', 'flareblitz', 'uturn', 'roost'], 'Jolly'),
    mon('corviknight', 'Pressure', 'Leftovers', ['bravebird', 'bodypress', 'roost', 'uturn'], 'Impish'),
  ]),
  tr('rika', 'Rika', 'Elite Four', 'Paldea', 'area-zero', 'rika', '#a1887f', [
    mon('clodsire', 'Unaware', 'Leftovers', ['earthquake', 'poisonjab', 'recover', 'toxicspikes'], 'Careful'),
    // Era rule: Whiscash / Camerupt / Donphan / Dugtrio (old-gen) -> Palossand, Excadrill, Great Tusk, Alolan Dugtrio.
    mon('dugtrioalola', 'Tangling Hair', 'Life Orb', ['earthquake', 'ironhead', 'suckerpunch', 'stoneedge'], 'Jolly'),
    mon('greattusk', 'Protosynthesis', 'Booster Energy', ['headlongrush', 'closecombat', 'icespinner', 'rapidspin'], 'Jolly'),
    mon('palossand', 'Water Compaction', 'Leftovers', ['shoreup', 'shadowball', 'earthpower', 'stealthrock'], 'Modest'),
    mon('mudsdale', 'Stamina', 'Leftovers', ['highhorsepower', 'heavyslam', 'stealthrock', 'bodypress'], 'Impish'),
    mon('excadrill', 'Mold Breaker', 'Choice Scarf', ['earthquake', 'ironhead', 'rockslide', 'rapidspin'], 'Jolly'),
  ]),
  tr('kieran', 'Kieran', 'Blueberry League Champion', 'Paldea', 'area-zero', 'kieran-champion', '#26a69a', [
    mon('hydrapple', 'Regenerator', 'Assault Vest', ['ficklebeam', 'dracometeor', 'earthpower', 'gigadrain'], 'Modest'),
    mon('incineroar', 'Intimidate', 'Leftovers', ['flareblitz', 'knockoff', 'uturn', 'fakeout'], 'Adamant'),
    mon('kingambit', 'Supreme Overlord', 'Black Glasses', ['kowtowcleave', 'ironhead', 'suckerpunch', 'swordsdance'], 'Adamant'),
    // Era rule: Dragonite (Gen 1) -> Baxcalibur.
    mon('baxcalibur', 'Thermal Exchange', 'Loaded Dice', ['glaiverush', 'iciclespear', 'earthquake', 'dragondance'], 'Jolly'),
    mon('sinistcha', 'Hospitality', 'Leftovers', ['matchagotcha', 'shadowball', 'calmmind', 'strengthsap'], 'Bold'),
    mon('terapagos', 'Tera Shift', 'Leftovers', ['terastarstorm', 'earthpower', 'calmmind', 'rapidspin'], 'Modest'),
  ]),
];

/** Look up a trainer preset by id. */
export function getTrainer(id: string): TrainerDef | undefined {
  return TRAINERS.find((t) => t.id === id);
}

/** Trainers grouped by region (REGIONS order, then any other region, then "Other"), for menus. */
export function trainersByRegion(): { region: string; trainers: TrainerDef[] }[] {
  const groups = new Map<string, TrainerDef[]>();
  for (const r of REGIONS) groups.set(r, []);
  for (const t of TRAINERS) {
    const r = t.region ?? 'Other';
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(t);
  }
  return [...groups.entries()].filter(([, ts]) => ts.length).map(([region, trainers]) => ({ region, trainers }));
}

/** Trainers whose default arena is `arenaId`. */
export function trainersForArena(arenaId: string): TrainerDef[] {
  return TRAINERS.filter((t) => t.home === arenaId);
}
