import { Model, X, Y, Z, sub, mul, pitch, sin, cos } from './geometry.js';

function torso(t) {
  t.oval('torso',[0,12,0],[20.8,22,12.95],2);
  t.oval('torso',[0,31,.5],[13.65,21,10.45],4);
  t.oval('torso',[0,45,0],[14.5,12,9.8],3.8);
  t.oval('neck',[0,-7,-1],[7.2,13,7.7],3.6);
  for (const s of [-1,1]) {
    const h = t.group([0,0,0],[mul(X,s),Y,Z]);
    // Cintura escapular, clavícula y pectorales.
    h.muscle('traps',[3,-9,-3],[23,1,-3],4.7,6.6,2.4);
    h.muscle('neck',[5,-15,2],[2,-3,6],1.7,1.3,1.7);
    h.muscle('torso',[.3,.5,10],[20,-2,4.2],1.4,1.35,2.1);
    h.oval('chest',[9.7,7.5,9.25],[9.75,7.55,5.8],1.9,5);
    h.muscle('chest',[.6,10,12.2],[23.2,2,6.3],5.35,4.1,2.6);
    h.muscle('chest',[1.2,12.8,12.2],[18,10,9.8],2.65,2.65,2.75);
    // Fibras laterales y pared abdominal.
    h.muscle('obliques',[15,15,6],[12,39,4.2],3.65,4.3,2);
    for (let j=0; j<3; j++) {
      h.muscle('torso',[17-j,13+j*3,6.2],[11-j,19+j*3,10],1.6,1.55,1.4);
    }
    h.muscle('torso',[14,36,3.8],[5,46,9],2.35,1.9,1.8);
    for (const [y,z,w,l] of [[17.85,11.95,4.95,4.5],[24.6,11.1,4.8,4.05],[31.4,10.55,4.65,4.2],[39.5,9.8,3.9,5.8]]) {
      h.oval('abdominals',[w-.2,y,z],[w,l,2.05],1.48,5);
    }
    // Espalda y masa lumbar.
    h.muscle('lats',[19,4,-3.3],[10,34,-5.7],6.1,6.2,2);
    h.muscle('lats',[19,11,-4],[5,29,-9],4.9,4.5,2);
    h.muscle('upper_back',[21,.4,-5.1],[6,14,-10.6],6.6,4.2,1.8);
    h.muscle('upper_back',[21,9,-7],[10,17,-10.2],3,3.6,1.3);
    h.muscle('traps',[5,-7,-6],[17,-2,-7.3],4.4,3.5,2);
    h.muscle('traps',[8,-3,-9],[2,21,-12],4.1,3.5,2);
    h.muscle('lower_back',[3,20,-9],[4.4,47,-8.5],3.6,3.5,2.1);
  }
  t.oval('shorts',[0,53.35,0],[17.7,9.3,11.9],1.75,5);
  t.oval('pad',[0,46,0],[15.65,2.05,11.45],.65,5);
  for (const s of [-1,1]) {
    t.oval('shorts',[s*7.2,53,-3.8],[10.5,10,9.8],1.5);
    t.oval('glutes',[s*8.15,54,-6.75],[9.8,9.45,8.8],1.7);
    t.oval('abductors',[s*15.6,52.4,-2],[3.75,7.2,7.25],1.2);
  }
}

function head(h) {
  h.oval('skin',[0,0,0],[8.3,10.1,9.75],2.2);
  h.oval('skin',[0,4.5,2.35],[7.2,7.45,7.95],2.25,5);
  h.oval('skin',[0,8.8,5.75],[4.5,4.25,4.1],2.05);
  for (const s of [-1,1]) h.oval('skin',[s*7.5,3.7,0],[1.22,3.1,1.75],.75);
}

function arm(model,s,start,elbow,wrist,forward,grip) {
  const b = model.bone(start,elbow,forward);
  const u = b.group([0,0,0],[mul(X,s),Y,Z]);
  const l = Math.hypot(...sub(start,elbow));
  u.rod('torso',[0,0,0],[0,l,0],4.15,2.2);
  u.oval('shoulders',[0,.75,0],[8.6,9,9.3],2.6);
  u.muscle('shoulders',[3,-5,1],[5,12,.2],4.45,7.45,1.8);
  u.muscle('shoulders',[-2,-5,5],[2,9,5],5.25,4.9,1.5);
  u.muscle('shoulders',[-1,-5,-5],[2,8.5,-5],5.3,4.9,1.4);
  u.muscle('biceps',[0,4.4,2.6],[-.3,l-1,2.4],5.1,5.3,1.5);
  u.muscle('biceps',[3,10,1.9],[2.5,l,.55],3.1,3.25,1.4);
  u.muscle('triceps',[-.7,3,-2.5],[1,l,-2.65],5.7,5.6,1.55);
  u.muscle('triceps',[3.5,6,-3.1],[5,l-5,-.5],3.05,3.55,1.5);
  const f = model.bone(elbow,wrist,forward);
  const n = Math.hypot(...sub(elbow,wrist));
  f.rod('forearms',[0,0,0],[0,n,0],2.67,1.4);
  f.muscle('forearms',[0,-4,0],[0,n-1,.4],4.65,4.35,1.6);
  f.muscle('forearms',[s*1.65,-4,.8],[s*1.65,n-5,1],3.65,4.1,1.15);
  f.muscle('forearms',[0,1,-2],[0,n,-.8],3.5,3.4,1.1);
  if (grip) {
    f.oval('skin',[0,n+1.6,0],[3.8,4.6,4.85],1,true);
    f.oval('skin',[-s*2.7,n+1.1,2.4],[2.25,3.4,2.3],.65);
  } else {
    f.oval('skin',[0,n+4.4,0],[2.6,5.8,4],1.2,true);
    for(let i=0;i<4;i++) f.rod('skin',[0,n+7,i*1.8-2.8],[-1.3*s,n+12+(i===1?1.4:i===0?-1:.4),i*1.75-2.85],1.06,.54);
    f.rod('skin',[0,n+2,2],[-2.2*s,n+7.3,4.1],1.48,.9);
  }
}

function leg(model,s,hip,knee,ankle,sole,toe) {
  const frame = (a,b) => {
    const [,y,z] = sub(b,a);
    const norm = Math.hypot(y,z);
    return model.bone(a,b,norm ? [0,-z/norm,y/norm] : Z);
  };
  const b = frame(hip,knee).group([0,0,0],[mul(X,s),Y,Z]);
  const l = Math.hypot(...sub(hip,knee));
  b.rod('leg',[0,0,0],[0,l,0],5.25,2.15);
  b.muscle('adductors',[-3.4,-3,1.5],[-5.2,l-8,3.2],5.55,7.25,2.3);
  b.muscle('hamstrings',[0,-7,-3.6],[1,l,-1.7],8,7.8,2.25);
  b.muscle('hamstrings',[4,-3,-5],[4.6,l-4,-3.05],4.75,5.6,1.2);
  b.muscle('hamstrings',[-3,-1,-5.7],[-4,l-2,-2.3],4.15,5,1.3);
  b.muscle('quadriceps',[1,-4,2.7],[.3,l-1,2.7],8.3,7.95,2);
  b.muscle('quadriceps',[4,.5,1],[4.7,l-3,3],5.3,7.5,1.1);
  b.muscle('quadriceps',[1.5,1,6.35],[0,l-6,6.6],4.3,5.4,.9);
  b.muscle('quadriceps',[-3.4,15,5.5],[-4.4,l+.5,4.3],4.15,4.7,1.55);
  b.oval('leg',[0,l,2.4],[4.9,6.75,3.4],2.05);
  b.oval('shorts',[0,2.8,-.4],[10.05,7.6,11.45],1.05,5);
  b.oval('abductors',[7.45,3.05,-.8],[2.8,7.55,7.9],1.25);
  const c = frame(knee,ankle).group([0,0,0],[mul(X,s),Y,Z]);
  const n = Math.hypot(...sub(ankle,knee));
  c.rod('leg',[0,0,0],[0,n,0],3.3,1.7);
  c.muscle('leg',[0,-8,.9],[0,n,1.1],4.9,3.55,2.35);
  c.muscle('calves',[.5,0,-1.65],[.4,n-5,-3],5.55,5.3,1.9);
  c.muscle('calves',[-1.75,3,-3],[-2.7,n-11,-4],4.1,5.6,1.2);
  c.muscle('calves',[2.2,2,-2],[3.7,n-9,-3],3.45,5.5,1.35);
  c.muscle('leg',[3,6,1],[1.75,n,2.1],2.7,2.8,1.1);
  c.rod('leg',[0,n-17,-3],[0,n,-3.7],1.6,1.2);
  const angle = s*toe;
  const foot = model.group(ankle,pitch(sole)).group([0,0,0],[
    [cos(angle),0,-sin(angle)],Y,[sin(angle),0,cos(angle)]]);
  foot.oval('skin',[0,2,-.4],[4.1,4.8,5.45],1.2,true);
  foot.muscle('skin',[0,1,-3],[0,6,15],4.9,4.9,1.6,Y);
  foot.oval('skin',[0,4.8,11.7],[4.9,2.95,7.7],1.2,true);
  foot.oval('steel',[0,7.3,6.7],[5.15,1.13,13.1],.25,true);
}

// Cada pareja de articulaciones se describe para el lado derecho.
// Una segunda pareja explícita permite posturas asimétricas.
export const relaxed = { grip:false, arms:[[30,29,1],[39,54,4]], legs:[[14,97,0],[20,139,0],0,18] };
export function athlete({lean=0, nod=0, arms=relaxed.arms, legs=relaxed.legs, farArm, farLeg, grip=true, axes=pitch(-lean), lift=0, neckPivot=false}={}) {
  const model = new Model();
  const t = model.group([0,0,0],axes);
  torso(t);
  if (neckPivot) {
    const neck = t.group([0,-11,0],pitch(-nod));
    neck.oval('neck',[0,-2,0],[6.8,7.8,7.1],2);
    head(neck.group([0,-12,1]));
  } else head(t.group([0,-23,1],pitch(-nod)));
  const hands=[];
  for(const s of [-1,1]) {
    const reflect = ([x,y,z]) => [s*x,y,z];
    const [elbow,wrist,facing] = s<0 && farArm ? farArm : arms;
    const [knee,ankle,sole=0,toe=6] = s<0 && farLeg ? farLeg : legs;
    const shoulder = t.point([s*21,-lift,0]);
    const hip = t.point([s*9.1,54,0]);
    const hand = reflect(wrist);
    hands.push(hand);
    arm(model,s,shoulder,reflect(elbow),hand,facing ? reflect(facing) : t.axes[2],grip);
    leg(model,s,hip,reflect(knee),reflect(ankle),sole,toe);
  }
  return {model,hands,torso:t};
}
