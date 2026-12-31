import { X, Y, Z, add, sub, sin, cos, rotate, pitch, roll, turn } from './geometry.js';
import { tube, cable, pulley, plate, handle, bench, pullStation } from './equipment.js';
import { hip, reach, armArc, legArc, legTo, standing, seated, folded, pose, weights } from './rig.js';

function lumbar(c) {
  const { n,p } = c;
  const extended = /inversa|superman/.test(n);
  if (extended) {
    const lift = n.includes('superman');
    const lean = lift ? 89-11*p : 90;
    const knee = lift ? -87-17*p : -6-86*p;
    return pose(c,{lean,nod:-9,legs:legArc(lean,knee,knee,-69),
      arms:lift?armArc(88+19*p,89+20*p):armArc(17,62),yaw:122,elevation:24},m=>{
      if (!lift) bench(m,14,-54,22,117);
    });
  }
  if (n.includes('maquina')) {
    const lean = 38-51*p;
    const root = sub(hip(0),hip(lean));
    return pose(c,{root,lean,arms:folded,legs:seated.map(v=>sub(v,root)),yaw:115},(m,h,w,t)=>{
      bench(w,67,-20,35,111); t.cylinder('pad',[-25,3,-17],[25,3,-17],6);
    });
  }
  const lean = 45+64*p;
  const root = sub(hip(45),hip(lean));
  const legs = legArc(45,-45,-45,-40);
  return pose(c,{lean,root,arms:armArc(20-lean,99-lean,7,-46),legs:[sub(legs[0],root),sub(legs[1],root),-40],yaw:116,elevation:14},
    (m,h,w,t)=>{
      tube(w,[0,53,-50],[0,118,-89],3);
      tube(w,[0,118,-127],[0,118,-29],3);
      w.group([0,53,-44],pitch(-50)).box('pad',[0,0,0],[44,26,10]);
      tube(w,[0,118,-88],[0,100,-108],3);
      w.cylinder('pad',[-24,83,-106],[24,83,-106],5);
      if (n.includes('lastre')) plate(t.group([0,16,19],[Z,X,Y]),[0,0,0],13,4);
    });
}

function abs(c) {
  const { n,p,t } = c;
  const kneel = n.includes('polea');
  if (kneel || n.includes('maquina')) {
    const lean = (kneel ? 19 : -8)+56*p;
    const root = sub(hip(0),hip(lean));
    const legs = kneel ? [[14,95,12],[15,95,-30]] : seated;
    const arms = reach(rotate(pitch(-lean),[14,-16,11]),[.5,1,1]);
    return pose(c,{root,lean,nod:16,legs:[sub(legs[0],root),sub(legs[1],root),kneel?-73:0],arms,yaw:57},(m,h,w)=>{
      if (!kneel) bench(w,66,-16,34,110);
      for (const hand of h) cable(w,add(hand,root),[0,-45,72]);
      pulley(w,[0,-45,72],-52,101);
    });
  }
  const raise = /piernas tumbado|rodillas tumbado|inverso/.test(n);
  const dragon = n.includes('dragon');
  const v = /navaja|en v/.test(n);
  const bug = n.includes('dead bug'), bike = n.includes('bicicleta');
  const decline = n.includes('declinado'), inverse = n.includes('inverso');
  const flutter = /aleteo|tijeras|pilates/.test(n);
  const ankle = n.includes('talon'), toes = n.includes('toque de pies');
  const hollow = n.includes('hollow');
  const situp = n.includes('completo');
  const lean = dragon ? -90-52*p : inverse ? -90-20*p : raise ? -88 : decline ? -108+33*p :
    bug ? -90 : hollow ? -69+10*sin(t) : bike||flutter||ankle ? -74 :
    -89+(situp?66:v?49:26)*p;
  const root = dragon || inverse ? [0,0,0] : sub(hip(decline?-108:-90),hip(lean));
  const absHip = hip(lean);
  let legs = legTo(lean,add(absHip,[8,5,60]));
  let farLeg;
  if (decline) {
    legs = legTo(lean,sub([15,-42,102],root),38,7,[0,-1,0]);
  } else if (bike || bug || flutter) {
    const kick = sign => {
      const bent = .5+.5*sign*sin(t);
      if (n.includes('tijeras')) return legArc(lean,112,112,50,5+18*sign*cos(t),-6+13*sign*cos(t));
      const thigh = flutter ? 111+18*sign*cos(t) : n.includes('elevadas') ? 143+57*bent : 102+82*bent;
      if (bug) return legArc(lean,99+81*bent,99-9*bent,52);
      return legArc(lean,thigh,flutter?thigh:101-50*bent,42);
    };
    legs = kick(1); farLeg = kick(-1);
  } else if (dragon) {
    legs = legArc(lean,-lean,n.includes('tuck')?12:-lean,60);
  } else if (v || toes || raise || hollow) {
    const angle = toes ? 171 : inverse ? 139+67*p : hollow ? 112-10*sin(t) : 96+(v?48:78)*p;
    legs = legArc(lean,angle,/rodillas|inverso/.test(n)?angle-71:angle,42);
  }
  let arms = reach(rotate(pitch(-lean),[11,-16,7]),[1,0,1]);
  if (raise || ankle) arms = armArc(85,89,17,1);
  if (v || toes || hollow) arms = armArc(toes ? 150+22*p : 242-104*p,toes?162:239-104*p);
  if (dragon) arms = armArc(-65,-170);
  const bugArm = s => armArc(221+41*s*sin(t),221+41*s*sin(t));
  if (bug) arms = bugArm(1);
  const tilt = ankle ? sin(t)*12 : n.includes('oblicuo') ? 19*p : bike ? 12*sin(t) : 0;
  const axes = pitch(-lean).map(v=>rotate(turn(tilt),v));
  return pose(c,{lean,root,axes,nod:bug?0:20,arms,farArm:bug?bugArm(-1):null,legs,farLeg,yaw:58,elevation:23},(m,h,w,torso)=>{
    if (decline) {
      bench(w,24,-34,86,44,18);
      tube(w,[0,-7,79],[0,-35,105],3);
      w.cylinder('pad',[-26,-37,104],[26,-37,104],6);
    } else w.box('weight',[0,15,38],[60,2,176],.48);
    if (n.includes('lastre')) plate(torso.group([0,14,20],[Z,X,Y]),[0,0,0],13,5);
  });
}

function raise(c) {
  const { n,p } = c;
  const low = n.includes('sit'), parallel = low || n.includes('paralelas');
  const knees = n.includes('rodillas');
  const a = low ? 90+3*p : 4+(/pies|codos/.test(n) ? 156 : knees?112:91)*p;
  const lean = low?0:-9*p;
  return pose(c,{lean,legs:legArc(lean,a,knees?a-82*p:a,35*p),
    arms:parallel?armArc(4,0,9,7):reach([34,-56,0]),yaw:49},m=>{
    if (parallel) {
      for (const x of [-29,29]) {
        tube(m,[x,57,-25],[x,57,32]);
        tube(m,[x,57,-20],[x,low?70:156,-20]);
      }
    } else pullStation(m,-56,150);
  });
}

function plank(c) {
  const { n,p,t } = c;
  if (n.includes('pilates')) {
    const lean = -69;
    return pose(c,{lean,arms:armArc(92+8*sin(t),93+8*sin(t),19,3),legs:legArc(lean,122,122,45),
      yaw:58,nod:21},m=>m.box('pad',[0,33,55],[60,2,184],.6));
  }
  const rollOut = n.includes('rueda');
  const side = n.includes('lateral'), reverse = n.includes('inversa');
  const dog = /perro|yoga/.test(n), spider = /spiderman|escaladores/.test(n);
  if (side) {
    const axes = roll(-73+1.2*p);
    return pose(c,{axes,arms:[[30,-48,2],[31,-76,0]],farArm:[[-3,50,1],[-3,50,29]],
      legs:[[97,19,0],[139,34,0]],farLeg:[[-91,38,0],[-132,47,0]],yaw:9,elevation:8},
      m=>m.box('pad',[65,57,9],[185,2,58],.53));
  }
  if (rollOut) {
    const lean = 58+21*p;
    const legs = legArc(lean,-12-67*p,-95,-83);
    const y = legs[0][1]+5;
    const arms = reach([13,y-12,Math.sqrt(Math.max(0,55**2-(y-12)**2))],[1,0,-1]);
    const root = sub([9,0,0],legs[0]);
    return pose(c,{root,lean,legs,arms,yaw:63,elevation:8},(m,h)=>{
      const x = [0,h[1][1],h[1][2]];
      plate(m,x,12,8); handle(m,x,21);
    });
  }
  if (dog) {
    const lean = 138-11*p;
    return pose(c,{lean,arms:armArc(45,45),legs:legArc(lean,-38,-34,-48),yaw:61});
  }
  const sideStep = n.includes('spiderman');
  const lean = reverse ? -66-1.6*p : spider ? 71 : 81+1.4*p;
  const stride = s => legArc(lean,-lean+(sideStep?109:93)*s,-lean-8*s,-44,3+(sideStep?54:15)*s);
  const legs = spider ? stride(p) : legArc(lean,-lean,-lean,reverse ? 30 : -37);
  const farLeg = spider ? stride(1-p) : null;
  const arms = spider || reverse ? armArc(0,3) : [[24,30,2],[20,31,30]];
  return pose(c,{lean,legs,farLeg,arms,yaw:61,elevation:8},m=>{
    m.box('weight',[0,spider||reverse?64:37,reverse ? 55 : -52],[59,2,191],.55);
  });
}

function turnCore(c) {
  const { t,n,p } = c;
  const sit = n.includes('ruso'), fixed = n.includes('pallof'), side = n.includes('lateral');
  const angle = 54*sin(t);
  const lean = sit ? -35 : 0;
  const axes = side ? roll(21*p) : pitch(-lean).map(v=>rotate(turn(fixed?0:angle),v));
  const root = sub([0,54,0],rotate(axes,[0,54,0]));
  const y = n.includes('alta') ? 7+35*sin(t) : n.includes('baja') ? 6-35*sin(t) : 6;
  const wrist = fixed ? [5,7,18+34*p] : rotate(axes,[6,y,sit ? 41 : 42]);
  const arm = sign => {
    const target = add(wrist,[-6+sign*5,0,0]);
    const start = rotate(axes,[sign*21,0,0]);
    const result = reach(target,[sign*.9,1,0],start);
    return result.map(([x,y,z])=>[x*sign,y,z]);
  };
  const machine = n.includes('maquina') || n.includes('rotacion de torso');
  const legs = sit ? legArc(0,107,48,28) : machine ? seated : standing();
  const fixedLegs = [sub(legs[0],root),sub(legs[1],root),legs[2]];
  const sideArm = sign => {
    const start = rotate(axes,[sign*21,0,0]);
    return armArc(-6,8,14,9,[sign*start[0],start[1],0]);
  };
  return pose(c,{axes,root,arms:side?sideArm(1):arm(1),farArm:side?sideArm(-1):arm(-1),legs:fixedLegs,yaw:23,elevation:18},(m,h,w)=>{
    if (n.includes('polea')) {
      const anchor = [-88,fixed?2:n.includes('alta')?-35:136,32];
      pulley(w,anchor,-39,140); cable(w,anchor,add(root,h[0]));
    } else if (machine) {
      bench(w,66,-22,27,110);
      handle(m,wrist,19);
      tube(m,wrist,add(wrist,[0,46,0]),2.4);
    } else if (n.includes('landmine')) tube(m,wrist,[0,143,134],2.7);
    else if (/con lastre|con peso/.test(n)) weights(m,h,c.gear,Z,true);
  });
}

export function core(c) {
  switch (c.key) {
    case 'lower_back_ext': return lumbar(c);
    case 'neck_curl': {
      const neck = c.n.includes('flexion');
      const lean = neck ? -90 : 90, sign = neck?1:-1;
      const nod = sign*(59*c.p-17);
      return pose(c,{lean,nod,legs:legArc(lean,-lean,-lean,60*sign),
        arms:armArc(-lean,-lean,13),yaw:neck?108:70,elevation:19},(m,h,w,t)=>{
        bench(m,14,neck?-6:-132,neck?132:6,56);
        if (c.n.includes('lastre')) {
          const pivot = t.group([0,-11,0],pitch(-nod));
          plate(pivot.group([0,-16,13*sign],[Z,X,Y]),[0,0,0],8,3);
        }
      });
    }
    case 'crunch': return abs(c);
    case 'hang_raise': return raise(c);
    case 'pallof': return turnCore(c);
    case 'plank': return plank(c);
  }
}
