import { X, Y, Z, add, cos, sin, pitch } from './geometry.js';
import { tube, handle, cable, pulley, dumbbell, bar, bench, seat, chestSupport, ezBar } from './equipment.js';
import { mix, reach, armArc, legArc, standing, seated, flatLegs, hangingArms, pose, kettlebell, weights } from './rig.js';

function incline(m) {
  bench(m,59,17,60,106);
  m.group([0,17,-10],pitch(22)).box('pad',[0,0,0],[27,90,6],1.4);
}
const inclinedLegs = [[15,57,62],[18,100,64]];
function machine(m, hands, anchor, single = false) {
  for (const point of single ? [hands[1]] : hands) {
    const fixed = [Math.sign(point[0])*anchor[0],anchor[1],anchor[2]];
    cable(m,point,fixed);
    handle(m,point,7);
    if (fixed[0] > 45 || single) pulley(m,fixed,Math.min(-24,fixed[1]-4),144);
  }
}

function shoulders(c) {
  const { key,n,p,t,gear,single } = c;
  const sit = n.includes('sentado') || n.includes('maquina');
  const legs = sit ? seated : standing();
  if (/halo|alrededor del mundo/.test(n)) {
    const head = n.includes('halo');
    const grip = [30*sin(t),head ? -30 : 39,31*cos(t)];
    const arm = side => reach([side*grip[0]+5,grip[1],grip[2]],[1,head?-1:1,0]);
    return pose(c,{arms:arm(1),farArm:arm(-1),yaw:38},m=>kettlebell(m,grip));
  }
  if (/pino|pica/.test(n)) {
    const pike = n.includes('pica'), y = 55-16*p;
    return pose(c,{root:[0,-y,0],lean:pike ? 154 : 180,arms:reach([34,y,0],[1,.1,-.4]),
      legs:pike?legArc(154,-64,-66,-30):legArc(180,178,180,-14),yaw:54});
  }
  if (key === 'overhead_press') {
    const landmine = n.includes('landmine');
    const arnold = n.includes('arnold');
    const x = landmine ? 16 : arnold ? 12+13*p : gear === 'barbell'?36:42-18*p;
    const wrist = [x,-9-46*p,landmine ? 31-13*p : 20-18*p];
    const arms = reach(wrist,[arnold ? .5+p : 1,.45,arnold?1-p:0]);
    const push = n.includes('push press') ? 6*(1-p) : 0;
    return pose(c,{legs:push ? legToPush(push) : legs,root:[0,push,0],arms,farArm:single?hangingArms:null,yaw:35},
      (m,h)=>{
        if (sit) seat(m);
        if (landmine) tube(m,wrist,[16,145,124],2.5);
        else if (sit && gear === 'machine') machine(m,h,[46,82,-25]);
        else if (gear === 'barbell' || n.includes('multipower')) bar(m,wrist[1],wrist[2],68,14);
        else weights(m,h,gear === 'kettlebell'?gear:'dumbbell',arnold?[sin(180*p),0,cos(180*p)]:X,single);
      });
  }
  if (key === 'upright_row') {
    const arms = reach([18,53-47*p,18],[1,-.45,0]);
    return pose(c,{arms,yaw:23},(m,h)=>{
      if (gear === 'machine') { handle(m,[0,arms[1][1],18],24); cable(m,[0,arms[1][1],18],[0,143,45]); }
      else weights(m,h,gear);
    });
  }
  const front = key === 'front_raise', rear = key === 'reverse_fly';
  const raise = n.includes('isometrica') ? Math.min(1,2.4*p) : p;
  const lean = rear && !sit && !n.includes('polea') ? 63 : 0;
  let arms;
  if (front) arms = armArc(5+raise*(n.includes('encima')?149:86),13+raise*87,1,gear==='plate'?-22:0);
  else if (rear) {
    const start = 90-lean;
    const high = n.includes('en y') ? 33*raise : 0;
    arms = armArc(start+high,start+18+high,7+82*raise,69*raise-3);
  } else arms = armArc(4,8+62*raise,12+76*raise,8+62*raise);
  const farArm = single ? hangingArms : null;
  return pose(c,{lean,arms,farArm,legs:lean?standing(lean):legs,yaw:rear?145:front?58:21,elevation:rear?31:14},(m,h)=>{
    if (sit) seat(m);
    if (n.includes('apoyo de pecho')) chestSupport(m,lean,standing(lean)[1][1]+6);
    if (gear === 'machine') machine(m,h,rear?[82,-5,60]:[single?58:21,sit?102:136,18],single);
    else if (gear === 'resistance_band') {
      for (const v of h) cable(m,v,[15*Math.sign(v[0]),142,0]);
    } else weights(m,h,gear,front?X:Z,single);
  });
}

function legToPush(bend) {
  const knee = 43-bend/2;
  return [[16,54+knee,Math.sqrt(43*43-knee*knee)],[20,140-bend,0]];
}

function curl(c) {
  const { key,n,gear,single,t } = c;
  const spider = n.includes('arana'), waiter = n.includes('camarero');
  const scott = key === 'scott_curl' && !spider, recline = key === 'incline_curl';
  const cableCurl = key === 'cable_curl', high = n.includes('alta');
  const concentration = n.includes('concentrado');
  // El curl 21 alterna recorridos parciales de la mitad inferior y superior con uno completo.
  const segments = [0,.5,0,1,.5,1,0];
  const index = Math.floor(t/60);
  const p = n.includes('21') ? mix(segments[index],segments[index+1],(1-cos((t%60)*3))/2) : c.p;
  const behind = n.includes('tras el cuerpo'), hammer = /martillo|pinwheel/.test(n);
  const alternating = n.includes('pinwheel');
  const lean = scott ? 15 : recline ? -22 : concentration ? 31 : spider ? 50 : 0;
  const legs = recline ? inclinedLegs : scott ? [[15,57,28],[16,100,29]] :
    concentration ? [[28,53,11],[29,95,16]] : standing(lean);
  const elbow = scott ? 43 : behind ? -21 : n.includes('arrastre') ? -24*p : 5;
  const spread = /cruzado|pinwheel/.test(n) ? -55*p : waiter ? -28 : gear === 'plate' ? -22 : scott ? 0 : 4;
  const angle = scott ? 50+92*p : behind ? 0+95*p : 14+114*p;
  const arms = high ? reach([76-49*p,-11-15*p,7],[1,.4,.7]) :
    armArc(elbow,angle,scott||concentration||waiter?-2:6,spread);
  const farArm = single || concentration ? [[22,24,16],[25,47,5]] :
    alternating ? armArc(elbow,142-angle,6,spread) : null;
  return pose(c,{arms,farArm,legs,lean,yaw:scott?55:cableCurl?40:32,elevation:14},(m,h)=>{
    if (scott) {
      bench(m,66,-27,12,108);
      m.group([0,20,10],pitch(47)).box('pad',[0,0,0],[54,41,7]);
      tube(m,[0,26,10],[0,107,10],2.6);
    } else if (recline) incline(m);
    else if (spider) chestSupport(m,lean,legs[1][1]+6);
    else if (concentration) bench(m,56,-48,0,103);
    if (n.includes('maquina')) {
      for (const point of h) {
        const pivot = [Math.sign(point[0])*36,arms[0][1],arms[0][2]];
        tube(m,[pivot[0],scott?105:145,pivot[2]],pivot,2.8);
        tube(m,pivot,point);
        handle(m,point,8);
      }
    } else if (waiter) dumbbell(m,add(h[1],[0,9,0]),Y);
    else if (n.includes('barra ez')) ezBar(m,h[1]);
    else if (cableCurl) {
      const grip = [single?h[1][0]:0,h[1][1],h[1][2]];
      if (high) machine(m,h,[95,-33,0]);
      else {
        const anchor = [0,140,behind?-65:62];
        if (n.includes('cuerda') || hammer) {
          grip[1] += 18;
          for (const point of h) cable(m,point,grip);
        } else handle(m,grip,single?9:32);
        cable(m,grip,anchor); pulley(m,anchor,70,146);
      }
    } else if (gear === 'resistance_band') {
      for (const v of h) cable(m,v,[Math.sign(v[0])*15,143,0]);
    } else {
      const twist = 90-90*Math.tanh(3*sin(t));
      const axis = n.includes('zottman') ? [cos(twist),0,sin(twist)] : hammer ? Z : X;
      weights(m,h,gear,axis,single);
    }
  });
}

function triceps(c) {
  const { n,p,key,gear,single } = c;
  const overhead = key === 'tricep_overhead', skull = key === 'skullcrusher';
  const kick = key === 'tricep_kickback';
  const down = key === 'tricep_pushdown', sit = down && /sentado|maquina/.test(n);
  const lean = skull ? -90 : kick ? 63 : down && !sit ? 9 : 0;
  const legs = skull ? flatLegs : kick ? [[12,51,-13],[13,93,-18]] : sit ? seated : standing(lean);
  const arms = overhead ? armArc(186,292-100*p,1,single||gear==='barbell'?3:-32) :
    n.includes('codos abiertos') ? reach([10+12*p,-22-34*p,14],[1,0,-.2]) :
    n.includes('press jm') ? reach([21,-21-36*p,-1+7*p],[.35,0,1]) :
    skull ? armArc(194,284-85*p,0,-6) :
    kick ? armArc(-79,25-101*p,7,0) :
    sit ? reach([31,23+33*p,4],[.4,0,-1]) : armArc(-4,101-85*p,5,-21);
  const farArm = kick ? [[25,28,2],[24,56,4]] : single ? hangingArms : null;
  return pose(c,{lean,arms,legs,farArm,yaw:skull?60:kick?116:overhead?127:106,elevation:skull?23:14},(m,h)=>{
    const grip = [single || kick ? h[1][0] : 0,h[1][1],h[1][2]];
    if (skull) bench(m,13,-34,66,56);
    if (sit) { seat(m); machine(m,h,[32,104,4]); return; }
    if (n.includes('polea') || down || gear === 'machine') {
      const anchor = overhead ? [0,110,-57] : kick ? [18,95,60] : [0,-43,58];
      pulley(m,anchor,anchor[1]-5,145);
      if (n.includes('cuerda')) {
        const rope = add(grip,[0,-17,9]);
        cable(m,rope,anchor);
        for (const v of h) cable(m,v,rope);
      } else {
        handle(m,grip,single||kick ? 8 : 20);
        cable(m,grip,anchor);
      }
    } else if (overhead && gear !== 'barbell') dumbbell(m,grip,Y);
    else if (kick) dumbbell(m,h[1]);
    else weights(m,h,gear,n.includes('codos abiertos')?Y:X);
  });
}

function wrist(c) {
  const { n,p,gear,t } = c;
  const back = n.includes('espalda');
  const y = back?56:32, z = back?-17:25;
  const bend = (n.includes('extension')?-1:1)*(39-80*p);
  const arms = back ? armArc(-14,-16,3,1) : [[21,y-3,z-27],[20,y,z]];
  return pose(c,{lean:back?0:18,arms,legs:back?standing():[[15,55,26],[15,98,26]],yaw:back?137:55,elevation:22},(m,h)=>{
    if (!back) bench(m,64,-39,3,106);
    if (n.includes('cierre')) {
      for (const v of h) for (const d of [-1,1]) {
        m.cylinder('steel',add(v,[0,-4,4]),add(v,[d*(6-4*p),5,4]),1.2);
      }
    } else {
      const grip = add(h[1],back?[0,4,6*sin(bend)]:[0,6*sin(bend),5]);
      for (const v of h) m.oval('skin',[v[0],grip[1],grip[2]],[3.6,4,4.2]);
      if (n.includes('rodillo')) {
        handle(m,[0,y,z],25);
        cable(m,[0,y,z],[0,y+23+12*cos(t),z]);
        dumbbell(m,[0,y+23+12*cos(t),z]);
      } else if (n.includes('barra z')) ezBar(m,grip);
      else weights(m,[[-grip[0],grip[1],grip[2]],grip],gear);
    }
  });
}

export function arms(c) {
  switch (c.key) {
    case 'overhead_press': case 'lateral_raise': case 'front_raise':
    case 'reverse_fly': case 'upright_row': return shoulders(c);
    case 'bicep_curl': case 'cable_curl': case 'scott_curl': case 'incline_curl': return curl(c);
    case 'tricep_pushdown': case 'tricep_overhead':
    case 'skullcrusher': case 'tricep_kickback': return triceps(c);
    case 'wrist_curl': return wrist(c);
  }
}
