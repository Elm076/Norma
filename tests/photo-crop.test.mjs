import test from 'node:test';
import assert from 'node:assert/strict';
import '../www/photo-crop.js';

class Element extends EventTarget {
  dataset = {};
  open = false;
  width = 512;
  height = 512;
  setAttribute() {}
  setPointerCapture() {}
  showModal() { this.open = true; }
  close() {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 400, height: 400 }; }
  getContext() {
    return {
      fillRect() {},
      clearRect() {},
      drawImage: (source, ...coordinates) => { this.drawn = coordinates; },
    };
  }
  toDataURL() { return 'data:image/jpeg;base64,/9j/AAAA'; }
}

function fixture(t) {
  const elements = new Map();
  const byId = id => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const owner = new Element();
  owner.showModal();
  const bitmap = { width: 1600, height: 1000, closed: 0, close() { this.closed++; } };
  const output = new Element();
  const frames = new Map();
  let nextFrame = 0;
  const globals = {
    document: { getElementById: byId, createElement: () => output },
    createImageBitmap: async () => bitmap,
    requestAnimationFrame(fn) {
      frames.set(++nextFrame, fn);
      return nextFrame;
    },
    cancelAnimationFrame: key => frames.delete(key),
  };
  Object.assign(globalThis, globals);
  t.after(() => {
    for (const key of Object.keys(globals)) delete globalThis[key];
  });
  async function open(options) {
    const result = FormaPhotoCrop.edit({ type: 'image/png', size: 1024 }, { owner, size: 320, maxLength: 160000, ...options });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(byId('photoCropDialog').open, true);
    return { result };
  }
  function dispatch(id, type, values) {
    byId(id).dispatchEvent(Object.assign(new Event(type), values));
  }
  function render() {
    for (const [key, fn] of frames) {
      frames.delete(key);
      fn();
    }
    return byId('photoCropCanvas').drawn.slice(0, 4);
  }
  return { byId, bitmap, output, owner, open, dispatch, render };
}

test('el JPEG usa el mismo encuadre que la vista previa tras hacer zoom y arrastrar', async t => {
  const { byId, bitmap, output, open, dispatch, render } = fixture(t);
  const { result } = await open({ round: true });
  assert.equal(byId('photoCropStage').dataset.shape, 'circle');
  assert.deepEqual(render(), [300, 0, 1000, 1000]);
  byId('photoCropZoom').value = '200';
  dispatch('photoCropZoom', 'input');
  dispatch('photoCropStage', 'pointerdown', { pointerId: 1, button: 0, clientX: 150, clientY: 200 });
  dispatch('photoCropStage', 'pointermove', { pointerId: 1, clientX: 350, clientY: 600 });
  dispatch('photoCropStage', 'pointerup', { pointerId: 1 });
  const preview = render();
  assert.deepEqual(preview, [300, 0, 500, 500]);
  dispatch('applyPhotoCrop', 'click');
  assert.match(await result, /^data:image\/jpeg;base64,/);
  assert.deepEqual(output.drawn, [...preview, 0, 0, 320, 320]);
  assert.equal(bitmap.closed, 1);
});

test('el gesto de dos dedos ajusta el zoom, restablecer centra y cancelar descarta el recorte', async t => {
  const { byId, bitmap, output, owner, open, dispatch, render } = fixture(t);
  const { result } = await open({ size: 240 });
  assert.equal(byId('photoCropStage').dataset.shape, 'square');
  dispatch('photoCropStage', 'pointerdown', { pointerId: 1, button: 0, clientX: 125, clientY: 200 });
  dispatch('photoCropStage', 'pointerdown', { pointerId: 2, button: 0, clientX: 225, clientY: 200 });
  dispatch('photoCropStage', 'pointermove', { pointerId: 2, clientX: 325, clientY: 200 });
  assert.equal(byId('photoCropZoom').value, '200');
  dispatch('resetPhotoCrop', 'click');
  assert.deepEqual(render(), [300, 0, 1000, 1000]);
  dispatch('cancelPhotoCrop', 'click');
  assert.equal(await result, null);
  assert.equal(output.drawn, undefined);
  assert.equal(bitmap.closed, 1);
  const second = await open({ size: 240 });
  owner.close();
  assert.equal(await second.result, null);
  assert.equal(byId('photoCropDialog').open, false);
  assert.equal(bitmap.closed, 2);
});
