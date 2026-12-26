import { clamp } from '../../utils/canvas.js';
import { createSeededRandom, pickOne, randomInt } from '../../utils/random.js';

export const TOOL_ID = 'aura';
export const MAX_SUBJECT = 48;
export const MAX_INTENTION = 80;
export const MAX_SEED_OFFSET = 9999;

export const AURA_VIBES = Object.freeze([
  { id: 'cozy', label: 'Cozy' },
  { id: 'chaotic', label: 'Chaotic' },
  { id: 'magnetic', label: 'Magnetic' },
  { id: 'ethereal', label: 'Ethereal' },
  { id: 'grounded', label: 'Grounded' },
  { id: 'feral', label: 'Feral' },
  { id: 'lucky', label: 'Lucky' },
  { id: 'nocturnal', label: 'Nocturnal' },
]);

export const AURA_FORMATS = Object.freeze([
  { id: 'receipt', label: 'Receipt · long' },
  { id: 'card', label: 'Card · square-ish' },
]);

export const AURA_THEMES = Object.freeze([
  { id: 'midnight', label: 'Midnight' },
  { id: 'cream', label: 'Cream paper' },
  { id: 'acid', label: 'Acid lime' },
]);

export const DEFAULT_STATE = Object.freeze({
  subject: 'Maya',
  vibe: 'cozy',
  intention: 'make slow things',
  seedOffset: 0,
  format: 'receipt',
  theme: 'midnight',
  credit: false,
});

export function normalizeAuraState(raw, defaults = DEFAULT_STATE) {
  const base = defaults ?? DEFAULT_STATE;
  const next = {
    subject: typeof base.subject === 'string' ? base.subject.slice(0, MAX_SUBJECT) : DEFAULT_STATE.subject,
    vibe: AURA_VIBES.some((vibe) => vibe.id === base.vibe) ? base.vibe : DEFAULT_STATE.vibe,
    intention: typeof base.intention === 'string' ? base.intention.slice(0, MAX_INTENTION) : DEFAULT_STATE.intention,
    seedOffset: clamp(Math.round(Number(base.seedOffset) || 0), 0, MAX_SEED_OFFSET),
    format: AURA_FORMATS.some((format) => format.id === base.format) ? base.format : DEFAULT_STATE.format,
    theme: AURA_THEMES.some((theme) => theme.id === base.theme) ? base.theme : DEFAULT_STATE.theme,
    credit: Boolean(base.credit),
  };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return next;
  if (typeof raw.subject === 'string') next.subject = raw.subject.slice(0, MAX_SUBJECT);
  if (AURA_VIBES.some((vibe) => vibe.id === raw.vibe)) next.vibe = raw.vibe;
  if (typeof raw.intention === 'string') next.intention = raw.intention.slice(0, MAX_INTENTION);
  if (raw.seedOffset !== undefined) {
    const offset = Number(raw.seedOffset);
    if (Number.isFinite(offset)) next.seedOffset = clamp(Math.round(offset), 0, MAX_SEED_OFFSET);
  }
  if (AURA_FORMATS.some((format) => format.id === raw.format)) next.format = raw.format;
  if (AURA_THEMES.some((theme) => theme.id === raw.theme)) next.theme = raw.theme;
  if (typeof raw.credit === 'boolean') next.credit = raw.credit;
  return next;
}

export function validateAuraState(state) {
  const normalized = normalizeAuraState(state);
  const issues = [];
  if (!normalized.subject.trim()) issues.push({ field: 'subject', message: 'Add a name for the reading.' });
  return { ok: issues.length === 0, issues, state: normalized };
}

export function auraSeedString(state) {
  const normalized = normalizeAuraState(state);
  return `${normalized.subject.trim().toLowerCase()}|${normalized.vibe}|${normalized.intention.trim().toLowerCase()}|${normalized.seedOffset}`;
}

const AURA_TITLES = Object.freeze([
  'Honeyed Static', 'Velvet Static', 'Peach Eclipse', 'Quiet Gold', 'Neon Hush', 'Citrus Halo',
  'Midnight Bloom', 'Soft Thunder', 'Lilac Static', 'Copper Daydream', 'Feral Glow', 'Cloud Static',
  'Molten Pearl', 'Electric Linen', 'Slow Meteor', 'Ocean Static', 'Salted Amber', 'Rosy Voltage',
]);

const AURA_COLORS = Object.freeze([
  { name: 'Peach Ember', colors: ['#ffb38a', '#ff7a59', '#2a1612'] },
  { name: 'Lime Signal', colors: ['#d7f36b', '#5ad8c5', '#0d1a14'] },
  { name: 'Cobalt Dusk', colors: ['#8ca8ff', '#5e7bff', '#0d1230'] },
  { name: 'Rose Quartz', colors: ['#ffb3c7', '#ff6f91', '#2a101c'] },
  { name: 'Gold Hour', colors: ['#ffe08a', '#f5b942', '#2a1f0b'] },
  { name: 'Lilac Fog', colors: ['#d9c2ff', '#a678ff', '#1a102b'] },
  { name: 'Sea Glass', colors: ['#a6f0dc', '#3ec6b8', '#08211f'] },
  { name: 'Ember Ink', colors: ['#ff9d7a', '#e24d3a', '#1c0e0c'] },
]);

const AURA_TRAITS = Object.freeze([
  'quietly magnetic', 'softly unhinged', 'sun in the morning', 'moon on a Tuesday', 'allergic to small talk',
  'collects good light', 'thinks in side quests', 'old soul, new playlist', 'warm to strangers', 'calm under static',
  'lucky near water', 'makes tea like a ritual', 'notices small details', 'laughs one beat late', 'glows after midnight',
  'honest with soft edges', 'patient with good ideas', 'loud in color', 'gentle chaos', 'steady in a storm',
  'draws outside the lines', 'keeps promises', 'dreams in receipts', 'walks the long way', 'kind to their past self',
]);

const ELEMENTS = Object.freeze(['Rose quartz', 'Sea salt', 'Storm glass', 'Wild mint', 'Cedar smoke', 'Moon water', 'Copper wire', 'Honey light']);
const PLANETS = Object.freeze(['Mercury in retrograde', 'Venus, obviously', 'Saturn at a party', 'The Moon, off duty', 'Jupiter on a walk', 'Neptune in headphones', 'Mars in a bath', 'Pluto, unbothered']);
const HOURS = Object.freeze(['11:11', '3:33', '7:07', '9:09', '4:44', '12:12', '6:06', '10:10', '22:22']);
const MANTRAS = Object.freeze([
  'Slow is a frequency, not a failure.',
  'The next small step is already enough.',
  'You are allowed to take up soft space.',
  'Make the thing only you would make.',
  'Good energy needs a firm boundary.',
  'Drink water, answer the message, trust the timing.',
  'Your calm is not up for negotiation.',
  'Keep one promise to yourself today.',
]);

/**
 * Deterministic aura reading. Same state always gives the same result.
 * Every value is derived from the seeded PRNG in a fixed order.
 */
export function generateAura(state) {
  const normalized = normalizeAuraState(state);
  const seed = auraSeedString(normalized);
  const random = createSeededRandom(seed);
  const title = pickOne(random, AURA_TITLES);
  const color = pickOne(random, AURA_COLORS);
  const score = 52 + Math.floor(random() * 48);
  const traits = [];
  while (traits.length < 3) {
    const trait = pickOne(random, AURA_TRAITS);
    if (!traits.includes(trait)) traits.push(trait);
  }
  const luckyNumber = randomInt(random, 1, 99);
  const luckyHour = pickOne(random, HOURS);
  const element = pickOne(random, ELEMENTS);
  const planet = pickOne(random, PLANETS);
  const mantra = pickOne(random, MANTRAS);
  const vibeLabel = AURA_VIBES.find((vibe) => vibe.id === normalized.vibe)?.label ?? 'Unreadable';
  const serial = String(1000 + (randomInt(random, 0, 8999) + normalized.seedOffset) % 9000).padStart(4, '0');
  return {
    seed,
    subject: normalized.subject.trim() || 'Mystery Guest',
    vibe: normalized.vibe,
    vibeLabel,
    title,
    colorName: color.name,
    colors: [...color.colors],
    score,
    traits,
    luckyNumber: luckyNumber % 100,
    luckyHour,
    element,
    planet,
    mantra,
    serial,
  };
}

export function buildAuraReadingText(state, aura = generateAura(state)) {
  const lines = [
    `AURA RECEIPT for ${aura.subject}`,
    `Vibe: ${aura.vibeLabel}`,
    `Aura: ${aura.title} (${aura.score}% energy)`,
    `Palette: ${aura.colorName}`,
    `Traits: ${aura.traits.join(' · ')}`,
    `Element: ${aura.element} · Planet: ${aura.planet}`,
    `Lucky number: ${aura.luckyNumber} · Lucky hour: ${aura.luckyHour}`,
    `Mantra: ${aura.mantra}`,
  ];
  if (state?.credit) lines.push('Made with Vireo Studio');
  return lines.join('\n');
}
