// Sistema del modelo en centímetros. X es lateral, Y apunta al suelo y Z al frente.
export const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const basis = [X, Y, Z];
export const mul = (a, k) => a.map(n => n * k);
export const add = (a, b) => a.map((n, i) => n + b[i]);
export const sub = (a, b) => add(a, mul(b, -1));
const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
const cross = ([x,y,z], [u,v,w]) => [y*w-z*v, z*u-x*w, x*v-y*u];
const unit = v => mul(v, 1 / Math.hypot(...v));
const mid = (a, b) => mul(add(a,b), .5);
const rad = n => n * Math.PI / 180;
export const sin = a => Math.sin(rad(a));
export const cos = a => Math.cos(rad(a));
export const pitch = a => [X, [0, cos(a), sin(a)], [0, -sin(a), cos(a)]];
const rotate = (axes, v) => axes.reduce((p, a, i) => add(p, mul(a,v[i])), [0,0,0]);

// Orientación local de un hueso. El eje Y une sus extremos y Z es la cara anterior.
function frame(direction, forward) {
  const y = unit(direction);
  const x = unit(cross(y, Math.abs(dot(y,forward)) > .995 ? (Math.abs(y[0]) > .8 ? Y : X) : forward));
  return [x, y, cross(x,y)];
}

export class Model {
  shapes = [];
  constructor(origin = [0,0,0], axes = basis) {
    this.origin = origin;
    this.axes = axes;
  }
  point(p) { return add(this.origin, rotate(this.axes,p)); }
  group(p, axes = basis) {
    const child = new Model(this.point(p), axes.map(v => rotate(this.axes,v)));
    child.shapes = this.shapes;
    return child;
  }
  bone(a,b,forward = Z) { return this.group(a,frame(sub(b,a),forward)); }
  solid(type, name, p, r, blend, bevel = 0, axes = basis) {
    if (!r.every(n => n > 0) || !p.every(Number.isFinite)) throw Error('Sólido inválido ' + name);
    this.shapes.push({ type, name, center:this.point(p), r, blend, bevel,
      axes:axes.map(v => rotate(this.axes,v)) });
  }
  oval(name, p, radius, blend = 1, squared = false) {
    this.solid(+squared, name, p, radius, blend);
  }
  muscle(name, a, b, width, depth, blend = 1.5, forward = Z) {
    const delta = sub(b,a);
    this.solid(0, name, mid(a,b), [width,Math.hypot(...delta)/2,depth], blend, 0, frame(delta,forward));
  }
  rod(name, a, b, radius, blend = .08) {
    const delta = sub(b,a);
    this.solid(2, name, mid(a,b), [radius,Math.hypot(...delta)/2,radius], blend, 0, frame(delta,Z));
  }
  cylinder(name,a,b,radius,bevel = .25) {
    const delta = sub(b,a);
    const edge = Math.min(radius*.4, Math.hypot(...delta)*.2, bevel);
    this.solid(3, name, mid(a,b), [radius-edge,Math.hypot(...delta)/2-edge,radius-edge], .03, edge, frame(delta,Z));
  }
  box(name,p,size,edge = .7) {
    this.solid(4,name,p,size.map(n => n/2-edge),.03,edge);
  }
}

const upper = 'neck chest shoulders biceps triceps forearms abdominals obliques upper_back lats traps lower_back'.split(' ');
const lower = 'quadriceps hamstrings adductors abductors glutes calves'.split(' ');

export function scene(model, { yaw=0, elevation=0, targets=[], width, height, samples=2, margin=.045 }) {
  const camera = [[cos(yaw),0,-sin(yaw)], [sin(yaw)*sin(elevation),cos(elevation),cos(yaw)*sin(elevation)],
    [sin(yaw)*cos(elevation),-sin(elevation),cos(yaw)*cos(elevation)]];
  const view = p => camera.map(v => dot(v,p));
  const active = new Set(targets);
  if (active.has('full_body') || active.has('upper_region')) upper.forEach(k => active.add(k));
  if (active.has('full_body') || active.has('lower_region')) lower.forEach(k => active.add(k));
  const palette = { glutes:3, abductors:3, shorts:3, weight:4, steel:5, pad:6, red:2 };
  let x0=Infinity, x1=-Infinity, y0=Infinity, y1=-Infinity;
  const rows = model.shapes.map(({type,name,center,axes,r,blend,bevel}) => {
    const p = view(center), vectors = axes.map(view);
    const extent = basis.map((_,i) => {
      const [x,y,z] = vectors.map((v,j) => Math.abs(v[i]*r[j]));
      if (type === 0) return Math.hypot(x,y,z);
      if (type === 1 || type === 5) return (x**(4/3)+y**(4/3)+z**(4/3))**.75;
      if (type === 2) return y+r[0];
      if (type === 3) return Math.hypot(x,z)+y+bevel;
      return x+y+z+bevel;
    });
    x0 = Math.min(x0,p[0]-extent[0]); x1 = Math.max(x1,p[0]+extent[0]);
    y0 = Math.min(y0,p[1]-extent[1]); y1 = Math.max(y1,p[1]+extent[1]);
    const region = name === 'torso' && (active.has('full_body') || active.has('upper_region')) ||
      name === 'leg' && (active.has('full_body') || active.has('lower_region'));
    const material = region || active.has(name) ? 2 : palette[name] || 1;
    return [type,material,...p,...vectors.flat(),...r,blend,bevel,...extent.map(n=>n+blend+1)].join(' ');
  });
  const step = Math.max((x1-x0)/width, (y1-y0)/height)/(1-2*margin);
  const header = [width,height,samples,step,(x1+x0-width*step)/2,(y1+y0-height*step)/2];
  return [header.join(' '),...rows].join('\n');
}
