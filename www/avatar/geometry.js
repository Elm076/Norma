// Sistema del modelo en centímetros. X es lateral, Y apunta al suelo y Z al frente.
export const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const basis = [X, Y, Z];
export const mul = (a, k) => a.map(n => n * k);
export const add = (a, b) => a.map((n, i) => n + b[i]);
export const sub = (a, b) => add(a, mul(b, -1));
export const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
export const cross = ([x,y,z], [u,v,w]) => [y*w-z*v, z*u-x*w, x*v-y*u];
export const unit = v => mul(v, 1 / Math.hypot(...v));
const mid = (a, b) => mul(add(a,b), .5);
const rad = n => n * Math.PI / 180;
export const sin = a => Math.sin(rad(a));
export const cos = a => Math.cos(rad(a));
export const pitch = a => [X, [0, cos(a), sin(a)], [0, -sin(a), cos(a)]];
export const rotate = (axes, v) => axes.reduce((p, a, i) => add(p, mul(a,v[i])), [0,0,0]);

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
    if (!r.every(n => n > 0) || !p.every(Number.isFinite) || !axes.flat().every(Number.isFinite)) throw Error('Sólido inválido ' + name);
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

export const turn = a => [[cos(a),0,-sin(a)], Y, [sin(a),0,cos(a)]];
export const roll = a => [[cos(a),sin(a),0], [-sin(a),cos(a),0], Z];
export const cameraAt = (yaw, elevation) => [
  [cos(yaw),0,-sin(yaw)], [sin(yaw)*sin(elevation),cos(elevation),cos(yaw)*sin(elevation)],
  [sin(yaw)*cos(elevation),-sin(elevation),cos(yaw)*cos(elevation)],
];
