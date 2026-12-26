import { applyChromaComposite, applyDeepFry } from '../tools/shared/pixel-ops.js';

self.addEventListener('message', (event) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;
  const { id, type } = message;
  try {
    const data = new Uint8ClampedArray(message.buffer);
    if (type === 'fry') {
      applyDeepFry(data, message.width, message.height, message.settings || {});
    } else if (type === 'chroma') {
      const background = new Uint8ClampedArray(message.bgBuffer);
      applyChromaComposite(data, background, message.width, message.height, message.settings || {});
    } else {
      throw new Error('Unknown pixel operation.');
    }
    self.postMessage({ id, buffer: data.buffer }, [data.buffer]);
  } catch (error) {
    self.postMessage({ id, error: error?.message || 'Pixel operation failed.' });
  }
});
