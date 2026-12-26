import test from 'node:test';
import assert from 'node:assert/strict';
import { formatBio, buildInvisibleOutput, bioCharacterCount } from '../../js/tools/symbols/render.js';
import { normalizeSymbolsState, validateBioText } from '../../js/tools/symbols/state.js';
import { generateAura, auraSeedString, normalizeAuraState, buildAuraReadingText } from '../../js/tools/aura/state.js';
import { wrapCaption, initialsFromName } from '../../js/tools/post/render.js';
import { normalizePostState, platformDimensions, POST_PLATFORMS } from '../../js/tools/post/state.js';
import {
  nextMessageId, normalizeChatState, moveMessage, addMessage, removeMessage, updateMessage,
  buildChatTranscript, DEFAULT_STATE as CHAT_DEFAULT, MAX_MESSAGES,
} from '../../js/tools/chat/state.js';
import { initialsForContact } from '../../js/tools/chat/render.js';
import {
  normalizeFriedState, normalizeLayers, addLayer, MAX_LAYERS, DEFAULT_STATE as FRIED_DEFAULT,
} from '../../js/tools/fried/state.js';
import { exportDimensions, previewSourceSize, layerAtPoint, layoutFriedLayer } from '../../js/tools/fried/render.js';
import {
  validateMotionFile, validateMotionDimensions, normalizeMotionState, formatClock,
} from '../../js/tools/motion/state.js';
import { motionDimensions, motionProcessingSize, drawMotionCaption } from '../../js/tools/motion/render.js';
import { createHistory } from '../../js/utils/history.js';
import { negotiateVideoMime, extensionForMime } from '../../js/utils/export.js';
import { shareText } from '../../js/utils/share.js';

function createFakeCtx(charWidth = 10) {
  const ctx = {
    font: '16px sans-serif',
    fillStyle: '#000',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineJoin: 'miter',
    lineWidth: 1,
    strokeStyle: '#000',
    measureText(text) {
      return { width: String(text).length * charWidth };
    },
    save() {}, restore() {},
  };
  return ctx;
}

function fakeFile(name, type, size = 1024) {
  return { name, type, size };
}

// ---------- Font Lab covered by unicode tests ----------

// ---------- Symbol Vault ----------
test('bio formatter keeps words and punctuation, limits rows and applies styles', () => {
  const text = 'designer, maker & friend!\nbased online · open to ideas\nthird line\nfourth\nfifth\nsixth row ignored';
  const aesthetic = formatBio(text, 'aesthetic');
  assert.equal(aesthetic.split('\n').length, 5);
  assert.ok(aesthetic.includes('designer, maker & friend!'));
  assert.ok(aesthetic.includes('based online · open to ideas'));
  assert.equal(aesthetic.includes('sixth row ignored'), false);
  assert.equal(aesthetic.includes('Made with Vireo Studio'), false);
  const withCredit = formatBio(text, 'lines', { credit: true });
  assert.ok(withCredit.endsWith('Made with Vireo Studio'));
  assert.ok(withCredit.startsWith('designer, maker & friend!'));
  const small = formatBio('Hello, World!', 'smallCaps');
  assert.ok(small.includes(','));
  assert.ok(small.includes('!'));
  assert.equal(bioCharacterCount('abc'), 3);
  assert.equal(buildInvisibleOutput({ invisibleCount: 3, invisibleChar: '\u200B' }), '\u200B\u200B\u200B');
  assert.equal(buildInvisibleOutput({ invisibleCount: 999, invisibleChar: '\u200B' }).length, 80);
  assert.equal(validateBioText('   ').ok, false);
  assert.equal(normalizeSymbolsState({ bioText: 'x'.repeat(500) }).bioText.length, 200);
  assert.equal(normalizeSymbolsState({ invisibleCount: 500 }).invisibleCount, 80);
});

// ---------- Aura ----------
test('seeded aura generation is deterministic, bounded and changes with inputs', () => {
  const base = { subject: 'Maya', vibe: 'cozy', intention: 'make slow things', seedOffset: 0 };
  const first = generateAura(base);
  const second = generateAura({ ...base });
  assert.deepEqual(first, second);
  assert.equal(auraSeedString(base), auraSeedString({ ...base }));
  assert.ok(first.score >= 52 && first.score <= 99);
  assert.equal(first.traits.length, 3);
  assert.equal(new Set(first.traits).size, 3);
  assert.ok(first.luckyNumber >= 0 && first.luckyNumber <= 99);
  assert.ok(first.luckyHour.includes(':'));
  assert.match(first.colors[0], /^#[0-9a-f]{6}$/i);
  assert.equal(first.vibeLabel, 'Cozy');
  const rerolled = generateAura({ ...base, seedOffset: 1 });
  assert.notDeepEqual(first, rerolled);
  const otherSubject = generateAura({ ...base, subject: 'Leo' });
  assert.notDeepEqual(first, otherSubject);
  assert.equal(generateAura(normalizeAuraState({ ...base, subject: '  Maya  ' })).title, first.title);
  const reading = buildAuraReadingText({ credit: true }, first);
  assert.ok(reading.includes('AURA RECEIPT for Maya'));
  assert.ok(reading.includes('Made with Vireo Studio'));
  assert.equal(buildAuraReadingText({ credit: false }, first).includes('Made with Vireo Studio'), false);
});

// ---------- Social Post Studio ----------
test('social post caption wrapping truncates with an ellipsis and never splits surrogate pairs', () => {
  const ctx = createFakeCtx(10);
  const short = wrapCaption(ctx, 'Short caption', 200, 3);
  assert.deepEqual(short, { lines: ['Short caption'], truncated: false });
  const longText = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen';
  const wrapped = wrapCaption(ctx, longText, 120, 3);
  assert.equal(wrapped.lines.length, 3);
  assert.equal(wrapped.truncated, true);
  assert.ok(wrapped.lines[2].endsWith('…'));
  const emojiText = `family 👨‍👩‍👧‍👦 ${'word '.repeat(30)}`;
  const emojiWrapped = wrapCaption(ctx, emojiText, 100, 2);
  assert.equal(emojiWrapped.truncated, true);
  for (const line of emojiWrapped.lines) {
    assert.doesNotMatch(line, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    assert.ok(ctx.measureText(line).width <= 100 + 0.5, `line should fit: ${line}`);
  }
  assert.equal(initialsFromName('Vireo Studio'), 'VS');
  assert.equal(initialsFromName('Maya'), 'MA');
  assert.equal(initialsFromName('   '), 'V');
  for (const platform of POST_PLATFORMS) {
    const dims = platformDimensions(platform.id);
    assert.equal(dims.width, platform.width);
    assert.equal(dims.height, platform.height);
  }
  assert.equal(normalizePostState({ text: 'x', platform: 'nope', theme: 'nope' }).platform, 'instagram');
  assert.equal(normalizePostState({ text: 'x'.repeat(900) }).text.length, 280);
});

// ---------- Chat Meme ----------
test('chat message IDs stay stable through edits and reordering, and new IDs are unique', () => {
  const initial = normalizeChatState(CHAT_DEFAULT);
  const ids = initial.messages.map((message) => message.id);
  assert.deepEqual(ids, ['msg_1', 'msg_2', 'msg_3', 'msg_4']);
  const edited = updateMessage(initial.messages, 1, { text: 'edited text' });
  assert.equal(edited[1].id, 'msg_2');
  assert.equal(edited[1].text, 'edited text');
  const movedUp = moveMessage(initial.messages, 2, -1);
  assert.deepEqual(movedUp.map((message) => message.id), ['msg_1', 'msg_3', 'msg_2', 'msg_4']);
  assert.equal(movedUp[1].text, initial.messages[2].text);
  const movedEdge = moveMessage(initial.messages, 0, -1);
  assert.deepEqual(movedEdge.map((message) => message.id), ids);
  const reordered = normalizeChatState({ ...initial, messages: movedUp });
  assert.deepEqual(reordered.messages.map((message) => message.id), ['msg_1', 'msg_3', 'msg_2', 'msg_4']);
  assert.deepEqual(reordered.messages.map((message) => message.text), movedUp.map((message) => message.text));
  const added = addMessage(initial.messages, { sender: 'me', text: 'new' });
  assert.equal(added.length, 5);
  assert.equal(added[4].id, 'msg_5');
  assert.equal(nextMessageId(added), 'msg_6');
  const removed = removeMessage(added, 0);
  assert.deepEqual(removed.map((message) => message.id), ['msg_2', 'msg_3', 'msg_4', 'msg_5']);
  assert.equal(removeMessage([initial.messages[0]], 0).length, 1, 'the last message cannot be removed');
  let many = initial.messages;
  for (let index = 0; index < 20; index += 1) many = addMessage(many, { text: `m${index}` });
  assert.equal(many.length, MAX_MESSAGES);
  assert.equal(new Set(many.map((message) => message.id)).size, many.length);
  const duplicates = normalizeChatState({ ...initial, messages: [{ id: 'dup', sender: 'them', text: 'a' }, { id: 'dup', sender: 'me', text: 'b' }] });
  assert.notEqual(duplicates.messages[0].id, duplicates.messages[1].id);
  assert.equal(normalizeChatState(duplicates).messages[1].id, duplicates.messages[1].id);
  assert.ok(buildChatTranscript(initial).includes('Sam:'));
  assert.ok(buildChatTranscript({ ...initial, credit: true }).endsWith('Made with Vireo Studio'));
  assert.equal(initialsForContact('Sam Lee'), 'SL');
});

// ---------- Deep-Fried Meme Editor ----------
test('deep-fried layers keep stable IDs, clamp positions, and undo restores moves', () => {
  const state = normalizeFriedState(FRIED_DEFAULT);
  assert.deepEqual(state.layers.map((layer) => layer.id), ['layer_1', 'layer_2']);
  const edited = normalizeFriedState({ ...state, layers: [{ ...state.layers[0], x: 1.5, y: -3, fontSize: 99, color: '#bad' }] });
  assert.equal(edited.layers[0].x, 0.98);
  assert.equal(edited.layers[0].y, 0.02);
  assert.equal(edited.layers[0].fontSize, 18);
  assert.equal(edited.layers[0].color, '#ffffff');
  assert.equal(normalizeLayers([{ id: 'dup', text: 'a' }, { id: 'dup', text: 'b' }])[1].id !== 'dup', true);
  let layers = state.layers;
  for (let index = 0; index < 10; index += 1) layers = addLayer(layers);
  assert.equal(layers.length, MAX_LAYERS);
  assert.equal(new Set(layers.map((layer) => layer.id)).size, MAX_LAYERS);

  const history = createHistory(state.layers, 5);
  const moved = state.layers.map((layer, index) => (index === 0 ? { ...layer, x: 0.7 } : layer));
  assert.equal(history.commit(moved), true);
  assert.equal(history.current[0].x, 0.7);
  const undone = history.undo();
  assert.equal(undone[0].x, state.layers[0].x);
  assert.equal(history.redo()[0].x, 0.7);

  assert.deepEqual(exportDimensions(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(exportDimensions(800, 600), { width: 800, height: 600 });
  assert.deepEqual(previewSourceSize(4000, 3000, 720), { width: 720, height: 540 });
  const ctx = createFakeCtx(10);
  const layer = { id: 'layer_1', text: 'HELLO', x: 0.5, y: 0.5, fontSize: 8, color: '#ffffff' };
  const layout = layoutFriedLayer(ctx, layer, 1000, 1000);
  assert.ok(layout.width > 0 && layout.height > 0);
  const hit = layerAtPoint(ctx, [layer], 0.5, 0.5, 1000, 1000);
  assert.equal(hit?.id, 'layer_1');
  assert.equal(layerAtPoint(ctx, [layer], 0.02, 0.98, 1000, 1000), null);
  // Topmost layer wins when two layers overlap.
  const top = { ...layer, id: 'layer_2', text: 'TOP' };
  assert.equal(layerAtPoint(ctx, [layer, top], 0.5, 0.5, 1000, 1000).id, 'layer_2');
});

// ---------- Video Caption Maker ----------
test('motion file validation rejects bad types, oversized and mismatched files', () => {
  assert.equal(validateMotionFile(fakeFile('clip.mp4', 'video/mp4', 2_000_000)).kind, 'video');
  assert.equal(validateMotionFile(fakeFile('clip.webm', '', 2_000_000)).kind, 'video');
  assert.equal(validateMotionFile(fakeFile('loop.gif', 'image/gif', 500_000)).kind, 'gif');
  assert.equal(validateMotionFile(fakeFile('photo.png', 'image/png', 500_000)).kind, 'image');
  assert.equal(validateMotionFile(fakeFile('notes.txt', 'text/plain', 100)).ok, false);
  assert.equal(validateMotionFile(fakeFile('clip.exe', 'video/mp4', 100)).ok, false);
  assert.equal(validateMotionFile(fakeFile('empty.mp4', 'video/mp4', 0)).code, 'empty');
  assert.equal(validateMotionFile(fakeFile('huge.mp4', 'video/mp4', 31 * 1024 * 1024)).code, 'size');
  assert.equal(validateMotionFile(fakeFile('huge.gif', 'image/gif', 13 * 1024 * 1024)).code, 'size');
  assert.equal(validateMotionDimensions(1920, 1080).ok, true);
  assert.equal(validateMotionDimensions(5000, 1000).ok, false);
  assert.equal(validateMotionDimensions(4000, 4000).ok, false);
  assert.equal(validateMotionDimensions(0, 100).ok, false);
  const normalized = normalizeMotionState({ caption: 'x'.repeat(500), tolerance: 4, sourceId: 'id_1', sourceKind: 'video' });
  assert.equal(normalized.caption.length, 140);
  assert.equal(normalized.tolerance, 0.7);
  assert.equal(normalized.sourceKind, 'video');
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(75.4), '1:15');
  assert.deepEqual(motionDimensions(1920, 1080), { width: 1280, height: 720 });
  assert.deepEqual(motionDimensions(640, 360), { width: 640, height: 360 });
  assert.deepEqual(motionProcessingSize(1920, 1080, 640), { width: 640, height: 360 });
});

test('drawMotionCaption fits text and respects an empty caption', () => {
  const ctx = createFakeCtx(10);
  ctx.createLinearGradient = () => ({ addColorStop() {} });
  ctx.fillRect = () => {};
  ctx.beginPath = () => {};
  ctx.moveTo = () => {};
  ctx.lineTo = () => {};
  ctx.quadraticCurveTo = () => {};
  ctx.closePath = () => {};
  ctx.fill = () => {};
  ctx.stroke = () => {};
  ctx.strokeText = () => {};
  ctx.fillText = () => {};
  ctx.setLineDash = () => {};
  ctx.arc = () => {};
  let drawCalls = 0;
  ctx.fillText = () => { drawCalls += 1; };
  drawMotionCaption(ctx, 1280, 720, '', 'bottom');
  assert.equal(drawCalls, 0);
  drawMotionCaption(ctx, 1280, 720, 'A caption that wraps on a narrow canvas', 'top');
  assert.ok(drawCalls > 0);
});

// ---------- Video MIME negotiation and text share ----------
test('video MIME negotiation never claims an unsupported container', () => {
  assert.equal(negotiateVideoMime({ isTypeSupported: () => false }), null);
  assert.equal(negotiateVideoMime({}), null);
  const webmOnly = negotiateVideoMime({ isTypeSupported: (mime) => mime === 'video/webm;codecs=vp8' });
  assert.equal(webmOnly.extension, 'webm');
  assert.equal(extensionForMime('video/webm;codecs=vp8'), 'webm');
  const mp4Only = negotiateVideoMime({ isTypeSupported: (mime) => mime === 'video/mp4' });
  assert.equal(mp4Only.extension, 'mp4');
  assert.equal(extensionForMime('video/mp4;codecs=avc1'), 'mp4');
  const prefersFirst = negotiateVideoMime({ isTypeSupported: () => true });
  assert.equal(prefersFirst.mime, 'video/mp4;codecs=avc1.42E01E');
  assert.equal(prefersFirst.extension, 'mp4');
});

test('shareText reports unsupported, cancelled, blocked and shared outcomes', async () => {
  assert.deepEqual(await shareText({ text: 'hi', navigator: {} }), { shared: false, reason: 'unsupported' });
  const shared = [];
  const ok = await shareText({ text: 'hi', title: 'T', navigator: { share: async (data) => { shared.push(data); } } });
  assert.deepEqual(ok, { shared: true, reason: 'shared' });
  assert.equal(shared[0].text, 'hi');
  const cancelled = await shareText({ text: 'hi', navigator: { share: async () => { throw new DOMException('cancel', 'AbortError'); } } });
  assert.equal(cancelled.reason, 'cancelled');
  const blocked = await shareText({ text: 'hi', navigator: { share: async () => { throw new Error('blocked'); } } });
  assert.equal(blocked.reason, 'blocked');
});
