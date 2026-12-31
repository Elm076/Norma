import { athlete } from './body.js';
import { Model, Z, X, Y, add, sub, mul, dot, unit, cos, sin, rotate, pitch } from './geometry.js';
import { bar, dumbbell, plate, handle } from './equipment.js';

// Las coordenadas de las extremidades son relativas al centro de hombros.
// Ángulos en grados desde la vertical, hacia delante en el plano sagital.
export const shoulder = [21,0,0];
export const hip = lean => rotate(pitch(-lean), [9.1,54,0]);
export const step = (a, angle, length, side = 0) =>
  add(a,[length*sin(side),length*cos(side)*cos(angle),length*cos(side)*sin(angle)]);
export const mix = (a,b,t) => a+(b-a)*t;
export const lerp = (a,b,t) => a.map((n,i) => mix(n,b[i],t));

// Resuelve el codo o la rodilla en el plano definido por la dirección de flexión.
// Permite apoyar una mano o un pie en un punto fijo mientras se desplaza el tronco.
function joint(start, end, bend, a, b) {
  const delta = sub(end,start);
  const length = Math.hypot(...delta);
  const axis = unit(delta);
  const along = (length*length+a*a-b*b)/(2*length);
  let normal = sub(bend,mul(axis,dot(axis,bend)));
  if (Math.hypot(...normal)<.0001) {
    const hint = Math.abs(axis[2]) < .9 ? Z : X;
    normal = sub(hint,mul(axis,dot(axis,hint)));
  }
  const out = Math.sqrt(Math.max(0,a*a-along*along));
  return add(start,add(mul(axis,along),mul(unit(normal),out)));
}
export function reach(wrist, bend = [1,0,-1], start = shoulder) {
  const elbow = joint(start,wrist,bend,30,28);
  return [elbow,wrist,unit(mul(bend,-1))];
}
export function legTo(lean, ankle, sole = 0, toe = 9, bend = Z) {
  return [joint(hip(lean),ankle,bend,43,43),ankle,sole,toe];
}
export function armArc(upper, lower, side = 7, spread = 0, start = shoulder) {
  const elbow = step(start,upper,30,side);
  return [elbow,step(elbow,lower,28,spread), [0,-sin(upper),cos(upper)]];
}
export function legArc(lean, thigh, shin, sole = 0, side = 3, spread = 1) {
  const knee = step(hip(lean),thigh,43,side);
  return [knee,step(knee,shin,43,spread),sole];
}
export function standing(lean = 0) {
  return legTo(lean,add(hip(lean),[6,85.5,-1]));
}
export const seated = [[15,59,42],[17,101.9,42]];
export const flatLegs = [[18,6,95],[23,48.5,91],0,18];
export const hangingArms = armArc(0,6,12,8);
export const folded = [[29,26,10],[6,14,20]];

// Las poses compuestas pueden incluir giros o inclinaciones que desplacen
// el origen. Reajusta la cadena conservando la dirección del codo o rodilla.
function fit(start, chain, upper, lower) {
  const [pivot,end,...angles] = chain;
  const delta = sub(end,start);
  const a = sub(pivot,start);
  if (Math.abs(Math.hypot(...a)-upper)<1 && Math.abs(Math.hypot(...sub(end,pivot))-lower)<1) return chain;
  const length = Math.hypot(...delta);
  if (length > upper+lower) {
    const axis = unit(delta);
    return [add(start,mul(axis,upper)),add(start,mul(axis,upper+lower)),...angles];
  }
  return [joint(start,end,a,upper,lower),end,...angles];
}

const regions = {
  cardio_run: ['quadriceps','calves'], pullup: ['lats','biceps'], squat: ['quadriceps','glutes'],
  plank: ['abdominals','shoulders'], shrug: ['traps'], deadlift: ['glutes','hamstrings','traps'],
  lunge: ['quadriceps','hamstrings'],
};

export function pose(context, options, equipment) {
  const { root=[0,0,0], yaw=44, elevation=11, targets, ...joints } = options;
  const axes = joints.axes || pitch(-(joints.lean || 0));
  for (const sign of [1,-1]) {
    const local = (x,y) => {
      const [side,down,forward] = rotate(axes,[sign*x,y,0]);
      return [sign*side,down,forward];
    };
    const arm = sign === 1 ? 'arms' : 'farArm', leg = sign === 1 ? 'legs' : 'farLeg';
    if (joints[arm] || joints.axes) joints[arm] = fit(local(21,-(joints.lift||0)),joints[arm] || options.arms,30,28);
    if (joints[leg] || joints.axes) joints[leg] = fit(local(9.1,54),joints[leg] || options.legs,43,43);
  }
  const { model,hands,torso } = athlete({ neckPivot: true, ...joints });
  const world = new Model();
  equipment?.(model,hands,world,torso);
  for (const shape of model.shapes) shape.center = add(shape.center,root);
  model.shapes.push(...world.shapes);
  const focus = ['cardio','full_body','other'].includes(context.muscle) ?
    regions[context.key] || ['abdominals','quadriceps'] : [context.muscle];
  return { shapes: model.shapes, yaw, elevation, targets: targets || focus };
}

export function kettlebell(m,p) {
  const bell = m.group(p);
  bell.oval('weight',[0,14,0],[9,9,8]);
  handle(bell,[0,0,0],6);
  for (const x of [-6,6]) bell.rod('pad',[x,0,0],[x,11,0],1.65);
}
export function weights(m,hands,gear,axis=X,single=false) {
  const hand = hands[1];
  if (gear === 'barbell') bar(m,hand[1],hand[2],Math.max(46,hand[0]+22),12);
  else if (gear === 'plate') plate(m.group([0,hand[1],hand[2]],[Z,X,Y]),[0,0,0],14,4);
  else if (gear !== 'none') {
    for (const p of single ? [hand] : hands) {
      if (gear === 'kettlebell') kettlebell(m,p);
      else dumbbell(m,p,axis);
    }
  }
}
