import { movement } from './movement.js';
import { framing, renderer } from './render.js';

export function scene(spec) {
  const at = movement(spec);
  const samples = Array.from({ length: 12 }, (_, i) => at(i/12));
  let draw, frame, lastAngle, w, h;
  return ({ width, height, angle, phase, buffer }) => {
    if (width !== w || height !== h) {
      w = width;
      h = height;
      draw = renderer(w,h);
      frame = null;
    }
    if (!frame || angle !== lastAngle) {
      lastAngle = angle;
      frame = framing(samples,angle,w,h);
    }
    const pixels = buffer?.byteLength === w*h*4 ? new Uint8ClampedArray(buffer) : undefined;
    return draw(at(phase),frame,pixels).buffer;
  };
}
