/**
 * Central tool registry. Metadata lives here; each tool module is loaded on demand
 * the first time its route opens. No other file hard-codes tool paths or loaders.
 */
const entries = [
  {
    id: 'fontlab',
    name: 'Font Lab',
    shortName: 'Font Lab',
    category: 'Type Studio',
    workflow: 'Cursed font',
    accent: '#ff7a59',
    icon: 'fontlab',
    tagline: 'Cursed and aesthetic Unicode fonts.',
    description: 'Transform text into styled Unicode fonts, add bounded Zalgo noise, copy it or export a display card.',
    load: () => import('../tools/fontlab/index.js'),
  },
  {
    id: 'symbols',
    name: 'Symbol Vault',
    shortName: 'Symbols',
    category: 'Text Studio',
    workflow: 'Bio & symbols',
    accent: '#5ad8c5',
    icon: 'symbols',
    tagline: 'Invisible characters, bio styles and glyphs.',
    description: 'Copy invisible characters, format a bio with clean line breaks and pick symbols from a copy-ready vault.',
    load: () => import('../tools/symbols/index.js'),
  },
  {
    id: 'aura',
    name: 'Aura Receipt',
    shortName: 'Aura',
    category: 'Aura Studio',
    workflow: 'Aura reading',
    accent: '#b9f27c',
    icon: 'aura',
    tagline: 'Seeded aura receipts and glowing cards.',
    description: 'Get a deterministic aura reading for any name and export it as a thermal receipt or a glowing aura card.',
    load: () => import('../tools/aura/index.js'),
  },
  {
    id: 'post',
    name: 'Social Post Studio',
    shortName: 'Post',
    category: 'Post Studio',
    workflow: 'Mock social post',
    accent: '#f5c56b',
    icon: 'post',
    tagline: 'Realistic fake social posts.',
    description: 'Build a realistic mock social post with your own copy, photo and stats, then export a sharp PNG.',
    load: () => import('../tools/post/index.js'),
  },
  {
    id: 'chat',
    name: 'Chat Meme',
    shortName: 'Chat',
    category: 'Chat Studio',
    workflow: 'Chat screenshot',
    accent: '#8ca8ff',
    icon: 'chat',
    tagline: 'Realistic fake chat memes.',
    description: 'Write a short chat scene, reorder the bubbles, choose a theme and export a realistic chat screenshot.',
    load: () => import('../tools/chat/index.js'),
  },
  {
    id: 'fried',
    name: 'Deep-Fried Meme Editor',
    shortName: 'Deep-Fried',
    category: 'Meme Studio',
    workflow: 'Deep-fried meme',
    accent: '#ff6f91',
    icon: 'fried',
    tagline: 'Deep-fry photos and drag captions.',
    description: 'Deep-fry a photo, stack draggable captions, nudge with keys, undo any move and export a meme.',
    load: () => import('../tools/fried/index.js'),
  },
  {
    id: 'motion',
    name: 'Video Caption Maker',
    shortName: 'Motion',
    category: 'Motion Studio',
    workflow: 'Caption & greenscreen',
    accent: '#e0a6ff',
    icon: 'motion',
    tagline: 'Captions and greenscreen for video.',
    description: 'Add captions to video or GIF, replace a green screen, record a silent clip or export a PNG still.',
    load: () => import('../tools/motion/index.js'),
  },
];

const registry = new Map(entries.map((entry) => [entry.id, Object.freeze({ ...entry })]));

export function listTools() {
  return entries.map((entry) => registry.get(entry.id));
}

export function getTool(id) {
  return registry.get(id) ?? null;
}

export function hasTool(id) {
  return registry.has(id);
}

export function toolCount() {
  return registry.size;
}
