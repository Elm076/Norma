// Algunos iconos agrupan ejercicios con apoyos o trayectorias diferentes.
// Se resuelven antes de escoger la familia de movimiento de la miniatura.
import { Z, add, sub, roll, sin, cos, rotate, pitch } from './geometry.js';
import { tube, cable, handle, dumbbell } from './equipment.js';
import { lerp, hip, reach, armArc, legArc, legTo, pose, kettlebell } from './rig.js';

function getUp(c) {
  // Pelvis, pie delantero y pie de apoyo en coordenadas del suelo.
  const stops = [
    [-90, -13,54, 105, -9,133],
    [-52, -22,54, 105, -9,118],
    [-31, -42,56, 105, -9,68],
    [5, -52,63, 105, -17,19],
    [9, -65,77, 105, -17,31],
    [0, -93,103, 105, -8,104],
  ];
  const v = c.p*(stops.length-1), i = Math.min(Math.floor(v),stops.length-2);
  const [lean,y,z,foot,backY,backZ] = lerp(stops[i],stops[i+1],v-i);
  const root = sub([9.1,y,z],hip(lean));
  const legs = legTo(lean,sub([17,-8,foot],root),0,13,[0,-1,.4]);
  // La rodilla acompaña al pie de apoyo cuando pasa de delante a detrás de la cadera.
  const farLeg = legTo(lean,sub([18,backY,backZ],root),-43*sin(180*c.p),0,[0,z-backZ,backY-y]);
  const farArm = armArc(31*c.p-20,21*c.p-8,20,15);
  return pose(c,{lean,root,arms:armArc(180,180,4,0),farArm,legs,farLeg,targets:['shoulders','abdominals','quadriceps'],yaw:55},
    (m,h)=>kettlebell(m,h[1]));
}

function suspension(c) {
  const { key,p } = c;
  const jack = key === 'crunch';
  if (jack) {
    const lean = 75+39*p;
    const legs = legTo(lean,[14,37,-135+52*p],-44,5,[0,-1,0]);
    return pose(c,{lean,arms:armArc(0,0,9),legs,yaw:57},m=>{
      for (const x of [-14,14]) {
        const grip = [x,38,legs[1][2]];
        handle(m,grip,6); cable(m,grip,[0,-92,-133]);
      }
    });
  }
  const curl = key === 'bicep_curl', row = key === 'seated_row';
  const faceUp = curl || row;
  const lean = (faceUp ? -1 : 1)*(faceUp ? 53-18*p : 23+22*p);
  const root = [0,-138*cos(lean)-8,138*sin(lean)];
  const arms = curl ? armArc(119,119+107*p,3,-8) : row ? reach([25,-29+33*p,47-23*p],[.45,0,-1]) :
    key === 'front_raise' ? armArc(65+45*p,67+50*p,6,-3) :
    key === 'tricep_overhead' ? armArc(62,71+92*p,6,-13) :
    armArc(59,79,6+71*p,1+53*p);
  return pose(c,{lean,root,arms,legs:legArc(lean,-lean,-lean,-8),yaw:row?139:49},(m,h,w)=>{
    for (const point of h) {
      handle(m,point,8);
      cable(w,add(point,root),[0,-184,31]);
    }
  });
}

function sideLeg(c) {
  const clam = c.n.includes('almeja');
  const axes = roll(-90);
  const knee = [clam?91:97,-9-(clam?32:38)*c.p,clam?22:0];
  const ankle = clam ? [126,-12,-4] : [139-42*c.p,-10-70*c.p,0];
  const farLeg = clam ? [[-91,9,22],[-126,9,-4]] : [[-97,9,0],[-139,9,0]];
  return pose(c,{axes,legs:[knee,ankle,0],farLeg,arms:[[30,-25,0],[54,-11,0]],
    farArm:[[27,13,0],[8,-7,4]],yaw:158,elevation:26},m=>{
    m.box('pad',[54,24,8],[217,3,68]);
    if (clam) for (const x of [83,85,87]) tube(m,[x,knee[1]-3,23],[x,14,23],1.2);
  });
}

function bandWalk(c) {
  const x = 20*c.p;
  const knee = s => legTo(18,[19+17*Math.max(0,s*sin(c.t)),130,-17],0,9,[0,0,1]);
  const legs = knee(1), farLeg = knee(-1);
  return pose(c,{root:[x,0,0],lean:18,legs,farLeg,arms:reach([5,12,30],[.4,1,0]),yaw:152},m=>{
    const from = [-farLeg[0][0],farLeg[0][1],farLeg[0][2]+5];
    for (const y of [-3,0,3]) m.rod('weight',add(from,[0,y,0]),add(legs[0],[0,y,5]),1.9);
  });
}

function sissy(c) {
  const lean = -39*c.p;
  const legs = legArc(lean,-lean,-5-36*c.p);
  const ankle = legs[1];
  return pose(c,{lean,root:[0,-ankle[1]-8,-ankle[2]],legs,arms:reach(rotate(pitch(-lean),[9,15,19]),[1,1,0]),yaw:61},
    (m,h,w)=>{
      w.cylinder('pad',[-26,-34,-10],[26,-34,-10],7);
      w.cylinder('pad',[-26,-12,9],[26,-12,9],6);
      w.box('weight',[0,0,0],[56,4,60]);
      if (c.n.includes('peso')) dumbbell(m,[0,h[1][1],h[1][2]]);
    });
}

function lateralBench(c) {
  const axes = roll(44);
  const origin = rotate(axes,[21,0,0]);
  const arm = armArc(10,25,11+69*c.p,6+55*c.p,origin);
  return pose(c,{axes,arms:arm,farArm:[[-4,53,14],[-27,67,13]],legs:[[-58,75,0],[-84,109,0]],
    farLeg:[[77,60,0],[103,94,0]],yaw:23},(m,h)=>{
    m.group([-41,21,0],roll(44)).box('pad',[0,0,0],[9,108,31]);
    tube(m,[-41,22,0],[-41,106,0],3);
    dumbbell(m,h[1],Z);
  });
}

export function variant(c) {
  if (c.gear === 'suspension' && c.key !== 'squat') return suspension(c);
  switch (c.n) {
    case 'levantamiento turco con pesa rusa': return getUp(c);
    case 'almeja': case 'elevaciones laterales de pierna': return sideLeg(c);
    case 'caminata lateral con banda elastica': return bandWalk(c);
    case 'sentadilla sissy con peso': case 'sentadilla sissy en hack': return sissy(c);
    case 'elevacion lateral en banco a 45°': return lateralBench(c);
  }
}
