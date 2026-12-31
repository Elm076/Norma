// Proyección ortográfica del mismo modelo que genera las miniaturas. La profundidad
// por píxel resuelve los cruces de extremidades, discos y cables también sin WebGL.
import { cameraAt, dot, mul, add } from './geometry.js';

const palette = { shorts: 3, glutes: 3, abductors: 3, weight: 4, steel: 5, pad: 6 };
const colors = [
  null, [.225,.26,.33,.80,.78,.74,1], [.38,.009,.045,.73,.15,.18,.91],
  [.056,.072,.104,.16,.166,.18,.44], [.045,.05,.075,.14,.15,.17,.7],
  [.18,.20,.26,.36,.39,.42,1], [.025,.03,.05,.095,.10,.11,.35],
];

// Calcula un encuadre fijo para toda la repetición, incluso al girar la cámara.
export function framing(samples, angle, width, height) {
  const view = cameraAt(samples[0].yaw + angle, samples[0].elevation);
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const { shapes } of samples) {
    for (const { axes, center, r, type, bevel } of shapes) {
      function extent(v) {
        const a = Math.abs(dot(axes[0],v) * r[0]), b = Math.abs(dot(axes[1],v) * r[1]);
        const c = Math.abs(dot(axes[2],v) * r[2]);
        if (type <= 1) return Math.hypot(a,b,c);
        if (type === 2) return b + r[0];
        return (type === 3 ? Math.hypot(a,c) : a+c) + b + bevel;
      }
      const x = dot(center,view[0]), y = dot(center,view[1]);
      const w = extent(view[0]), h = extent(view[1]);
      left = Math.min(left,x-w); right = Math.max(right,x+w);
      top = Math.min(top,y-h); bottom = Math.max(bottom,y+h);
    }
  }
  const scale = .9 * Math.min(width/(right-left), height/(bottom-top));
  return { view, scale, x: (width-(left+right)*scale)/2, y: (height-(top+bottom)*scale)/2 };
}

export function renderer(width, height) {
  const size = width * height;
  const depth = new Float32Array(size);
  const surface = new Uint8Array(size);
  const smooth = new Float32Array(size);
  let blend, material, scale;

  function hit(i, z) {
    const prev = depth[i], delta = z - prev;
    if (delta > (material === 2 ? -.32 * scale : 0)) surface[i] = material;
    if (delta >= blend) depth[i] = z;
    else if (delta > -blend) {
      const t = blend + delta;
      depth[i] = prev + t * t / (4 * blend);
    }
  }

  // Descomposición triangular de la elipse proyectada. Cada fila tiene
  // exactamente un intervalo visible, sin marchar un rayo por cada músculo.
  function oval([cx,cy,cz], a, b, c) {
    const ry = Math.hypot(a[1],b[1],c[1]);
    const xy = (a[0]*a[1]+b[0]*b[1]+c[0]*c[1]) / ry;
    const zy = (a[2]*a[1]+b[2]*b[1]+c[2]*c[1]) / ry;
    const rx = Math.sqrt(a[0]**2+b[0]**2+c[0]**2-xy**2);
    const zx = (a[2]*a[0]+b[2]*b[0]+c[2]*c[0]-zy*xy) / rx;
    const rz = Math.sqrt(Math.max(0, a[2]**2+b[2]**2+c[2]**2-zy**2-zx**2));
    const end = Math.min(height-1, Math.floor(cy+ry));
    for (let y=Math.max(0, Math.ceil(cy-ry)); y<=end; y++) {
      const v = (y-cy)/ry, chord = 1-v*v, dx = Math.sqrt(chord)*rx;
      const mid = cx+v*xy, z = cz+v*zy;
      const xmax = Math.min(width-1, Math.floor(mid+dx));
      for (let x=Math.max(0, Math.ceil(mid-dx)); x<=xmax; x++) {
        const u = (x-mid)/rx;
        hit(y*width+x, z+u*zx+rz*Math.sqrt(Math.max(0, chord-u*u)));
      }
    }
  }

  function cylinder(center, axis, radius, length, rounded) {
    const [cx,cy,cz] = center;
    const [ax,ay,az] = axis[2] < 0 ? mul(axis,-1) : axis;
    const side = Math.hypot(ax,ay);
    const ux = side ? ax/side : 1, uy = side ? ay/side : 0;
    const dx = Math.abs(ax)*length+radius, dy = Math.abs(ay)*length+radius;
    const x0 = Math.max(0, Math.ceil(cx-dx)), x1 = Math.min(width-1, Math.floor(cx+dx));
    const y0 = Math.max(0, Math.ceil(cy-dy)), y1 = Math.min(height-1, Math.floor(cy+dy));
    for (let y=y0; y<=y1; y++) {
      for (let x=x0; x<=x1; x++) {
        const u = ux*(x-cx)+uy*(y-cy), v = uy*(x-cx)-ux*(y-cy);
        if (Math.abs(v) > radius) continue;
        const arc = Math.sqrt(radius*radius-v*v);
        if (Math.abs(u) > length*side+arc*az) continue;
        const z = u+az*arc > length*side || !side ? (length-u*side)/az : (arc+u*az)/side;
        hit(y*width+x, cz+z);
      }
    }
    if (rounded) {
      const a = [radius,0,0], b = [0,radius,0], c = [0,0,radius];
      for (const s of [-1,1]) oval(add(center,mul(axis,s*length)),a,b,c);
    }
  }

  function box(center, vectors) {
    for (let i=0; i<3; i++) {
      const normal = vectors[i], u = vectors[(i+1)%3], v = vectors[(i+2)%3];
      const det = u[0]*v[1]-u[1]*v[0];
      if (Math.abs(det)<.001) continue;
      const [cx,cy,cz] = add(center,mul(normal,Math.sign(normal[2])));
      const dx = Math.abs(u[0])+Math.abs(v[0]), dy = Math.abs(u[1])+Math.abs(v[1]);
      const right = Math.min(width-1,cx+dx), bottom = Math.min(height-1,cy+dy);
      for (let y=Math.max(0,Math.ceil(cy-dy)); y<=bottom; y++) {
        for (let x=Math.max(0,Math.ceil(cx-dx)); x<=right; x++) {
          const a = ((x-cx)*v[1]-(y-cy)*v[0])/det, b = ((y-cy)*u[0]-(x-cx)*u[1])/det;
          if (Math.abs(a)<=1 && Math.abs(b)<=1) hit(y*width+x,cz+u[2]*a+v[2]*b);
        }
      }
    }
  }

  // Evita confundir el salto de profundidad del fondo con la normal de una cara.
  function slope(i, stride, z) {
    const a = z-smooth[i-stride], b = smooth[i+stride]-z;
    return Math.abs(a-b) < 1.8 ? (a+b)/2 : Math.abs(a) < Math.abs(b) ? a : b;
  }

  function shade(output) {
    const offsets = [];
    for (let k=0; k<14; k++) {
      const r = (1.3+k*.68)*scale;
      const dx = Math.round(r*Math.cos(k*2.4)), dy = Math.round(r*Math.sin(k*2.4));
      offsets.push([dy*width+dx,dx,dy,dx*dx+dy*dy]);
    }
    const falloff = .014/(scale*scale);
    // Suaviza la unión entre músculos vecinos, sin difuminar siluetas ni material.
    smooth.fill(-100000);
    const reach = Math.max(1,Math.round(scale*.55));
    const limit = 2.8*scale;
    for (let i=0; i<size; i++) {
      if (!surface[i]) continue;
      const z = depth[i];
      let sum = 0, count = 0;
      if (surface[i] <= 3) {
        for (let y=-reach; y<=reach; y++) {
          const row = i+y*width;
          for (let j=row-reach; j<=row+reach; j++) {
            const dz = depth[j]-z;
            if (Math.abs(dz) < limit) { sum += dz; count++; }
          }
        }
      }
      smooth[i] = z + sum / (1 + count);
    }
    for (let i=0; i<size; i++) {
      if (!surface[i]) continue;
      const z = smooth[i], sx = -slope(i,1,z), sy = -slope(i,width,z);
      const nz = 1/Math.sqrt(sx*sx+sy*sy+1), nx = sx*nz, ny = sy*nz;
      let ao = 0;
      for (let j=0; j<offsets.length; j++) {
        const o = offsets[j], dz = smooth[i+o[0]]-z;
        if (!(dz > -14*scale && dz < 28*scale)) continue;
        const d = o[3]+dz*dz;
        ao += Math.max(0,(nx*o[1]+ny*o[2]+nz*dz)/Math.sqrt(d)-.065)/(1+falloff*d);
      }
      const brightness = 255*(1-Math.min(.6,ao*.198));
      const k = Math.min(1.05,Math.max(.02,.42-.18*nx-.405*ny+.38*nz));
      const shine = Math.max(0,-.31*nx-.43*ny+.846*nz);
      const rim = Math.max(0,.88*Math.abs(nx)-.43*ny+.16*nz);
      const light = (.15*shine**24+.25*rim**8);
      const c = colors[surface[i]];
      const edge = 1-.34*(1-nz)**2;
      for (let j=0; j<3; j++) output[4*i+j] = brightness*(edge*(c[j]+c[j+3]*k)+light*c[6]);
      output[4*i+3] = 255;
    }
  }

  return (pose, frame, output = new Uint8ClampedArray(size*4)) => {
    depth.fill(-100000);
    surface.fill(0);
    output.fill(0);
    scale = frame.scale;
    const { view } = frame;
    const project = v => [dot(v,view[0]),dot(v,view[1]),dot(v,view[2])];
    for (const shape of pose.shapes) {
      const { name, type, axes, r, bevel } = shape;
      const center = mul(project(shape.center),scale);
      center[0] += frame.x;
      center[1] += frame.y;
      material = pose.targets.includes(name) ? 2 : palette[name] || 1;
      blend = shape.blend*scale*(material <= 3 ? 2.1 : 1);
      if (type === 2 || type === 3) {
        cylinder(center,project(axes[1]),(r[0]+bevel)*scale,(r[1]+bevel)*scale,type===2);
      } else {
        const vectors = axes.map((v,i) => mul(project(v),(r[i]+bevel)*scale));
        if (type === 4) box(center,vectors);
        else oval(center,...vectors);
      }
    }
    shade(output);
    return output;
  };
}
