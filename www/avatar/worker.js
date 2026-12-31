import { scene } from './scene.js';

let render;
self.onmessage = ({ data }) => {
  if (data.spec) render = scene(data.spec);
  const buffer = render(data);
  self.postMessage(buffer, [buffer]);
};
