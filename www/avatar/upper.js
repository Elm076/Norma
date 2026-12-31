import { X, Y, Z, add, sub, sin, cos, pitch, rotate } from './geometry.js';
import { tube, handle, cable, pulley, dumbbell, plate, bar, bench, seat, pullStation, guides, chestSupport } from './equipment.js';
import { shoulder, hip, lerp, reach, armArc, legArc, legTo, standing, seated, flatLegs, hangingArms, pose, weights } from './rig.js';

function incline(m) {
  bench(m,51,30,62,104);
  m.group([0,13,-8],pitch(42)).box('pad',[0,-6,0],[27,93,6],1.4);
  tube(m,[0,8,-17],[0,100,39],3);
}

function press(c) {
  const { key, gear, p, n } = c;
  const close = key === 'bench_close_triceps', db = gear === 'dumbbell';
  const up = key === 'incline_press', down = key === 'decline_press';
  const floor = n.includes('suelo'), together = /compresion|hexagonal/.test(n);
  const x = close ? 20 : together ? 9 : db ? 20+20*p : n.includes('abierto') ? 47 : 39;
  const z = up ? 7+17*p : down ? -5+8*p : 2+9*p;
  const y = up ? -54+50*p : -54+(floor ? 30 : 36)*p;
  const arms = reach([x,y,z],close || together ? [.35,0,1] : [1,.15,.65]);
  const legs = up ? [[15,56,75],[18,97,79]] : down ? [[14,-21,92],[15,17,110]] :
    floor ? [[16,-27,86],[18,5,111]] : n.includes('pies elevados') ? [[14,-41,67],[14,-43,110]] : flatLegs;
  return pose(c,{lean:up?-42:down?-106:-90,legs,arms,yaw:close?68:50,elevation:up?15:23},(m,hands)=>{
    if (up) incline(m);
    else if (down) {
      bench(m,23,-34,68,54,16);
      tube(m,[0,3,56],[0,13,113],3); handle(m,[0,16,111],20);
    } else if (floor) m.box('pad',[0,15,37],[59,2,161],.48);
    else bench(m,13,-34,66,56);
    if (db) weights(m,hands,gear,together ? Z : X);
    else if (/polea|maquina/.test(n)) {
      for (const point of hands) {
        const fixed = [Math.sign(point[0])*52,35,13];
        handle(m,point); cable(m,fixed,point);
      }
    } else {
      bar(m,y,z,66,16);
      if (n.includes('multipower')) for (const x of [-59,59]) tube(m,[x,-65,2],[x,50,12]);
    }
  });
}

function chest(c) {
  const { key, gear, p, n, single } = c;
  const fly = key === 'chest_fly', db = gear === 'dumbbell';
  const lie = fly && db;
  const sit = /maquina|deck|sentado/.test(n);
  const lean = lie ? (/inclinada/.test(n) ? -42 : /declinada/.test(n) ? -106 : -90) : 0;
  let arms;
  if (fly) {
    const sweep = 88-95*p;
    const spread = /mundo/.test(n) ? 5+155*p : 0;
    const drop = /inferior/.test(n) ? 27-48*p : /superior/.test(n) ? 21*p-10 : 4;
    const side = (angle, distance) => [
      distance*sin(angle)*cos(spread)*cos(drop),distance*(sin(drop)+sin(spread)*sin(angle)*cos(drop)),distance*cos(angle)*cos(drop),
    ];
    const toWorld = v => rotate(pitch(-lean),v);
    const elbow = add(shoulder,toWorld(side(sweep,30)));
    arms = [elbow,add(elbow,toWorld(side(sweep-20,28))),toWorld([0,-1,0])];
  } else {
    const x = gear === 'plate' ? 10 : 35-(/convergente/.test(n)?18:4)*p;
    arms = reach([x,7,21+34*p],[1,.65,0]);
  }
  const legs = !lie ? sit ? seated : standing() :
    lean === -42 ? [[15,56,75],[18,97,79]] : lean === -106 ? [[14,-21,92],[15,17,110]] : flatLegs;
  return pose(c,{lean,arms,legs,farArm:single?hangingArms:null,yaw:lie?42:fly?28:51,elevation:lie?29:15},(m,hands)=>{
    if (lie) {
      if (lean === -42) incline(m);
      else bench(m,13,-34,66,56,lean === -106 ? 16 : 0);
      weights(m,hands,'dumbbell',Z);
    } else if (gear === 'plate') weights(m,hands,'plate');
    else {
      if (sit) seat(m);
      for (const hand of single ? [hands[1]] : hands) {
        const s = Math.sign(hand[0]);
        if (gear === 'resistance_band') cable(m,hand,[s*22,5,-12]);
        else if (sit && !n.includes('polea')) {
          const pivot = [s*39,-36,-15];
          const grip = add(hand,[0,-36,0]);
          tube(m,[s*39,107,-15],pivot,2.7); tube(m,pivot,grip);
          tube(m,grip,hand); m.rod('pad',add(hand,[0,-8,0]),add(hand,[0,8,0]),2.4);
        } else {
          const anchor = [s*87,n.includes('inferior') ? 128 : n.includes('superior') ? -36 : 0,-12];
          pulley(m,anchor,-39,145); cable(m,anchor,hand);
        }
      }
    }
  });
}

function pushUp(c) {
  const { n,p } = c;
  const knees = n.includes('rodillas'), feet = n.includes('declinada'), incline = n.includes('inclinada');
  const clap = n.includes('palmada') ? Math.max(0,1-6*p) : 0;
  const narrow = /cerrado|diamante/.test(n);
  const tap = /toques/.test(n), one = /una mano/.test(n);
  const y = 55-36*(tap ? .04 : p)+clap*9;
  const lean = 90-Math.asin((y+(incline?29:0)-(feet?31:0)-12)/(knees ? 95 : 139))*180/Math.PI;
  const z = -139*cos(90-lean);
  const support = [narrow ? n.includes('diamante') ? 4 : 15 : 32-27*clap,y-17*clap,0];
  const arms = reach(support,[.65,0,-1]);
  const leg = legArc(lean, -lean, knees ? -134 : -lean,-31);
  const farArm = one ? [[32,4,-27],[12,-13,-39]] :
    tap ? reach(lerp(support,[-16,11,0],p),[.7,0,-1]) : null;
  return pose(c,{root:[0,-y,0],lean,nod:-7,arms,farArm,legs:leg,yaw:51,elevation:8},(m,hands,w,t)=>{
    for (const hand of hands) {
      m.oval('skin',add(hand,[0,3,4]),[4.4,2,9]);
      if (n.includes('anilla')) cable(m,hand,[hand[0],-49,0]);
    }
    if (n.includes('lastre')) plate(t.group([0,19,-18],[Y,Z,X]),[0,0,0],15,4);
    if (feet || incline) w.box('pad',[0,20,feet?z:0],[88,30,44]);
  });
}

function kneeAssist(m,knee) {
  const y = knee[1]+9;
  m.box('pad',[0,y,knee[2]],[43,7,28]);
  tube(m,[0,y,knee[2]],[0,y+44,knee[2]],3);
}

function dip(c) {
  const { n,p,key } = c;
  const floor = n.includes('suelo'), seatedDip = /banco|suelo/.test(n), chest = key === 'dip_chest';
  const y = 56-(floor?18:30)*p, lean = floor ? -35-24*p : seatedDip ? -7 : chest ? 14+22*p : 4+9*p;
  const z = seatedDip ? -13 : -4-15*p;
  const arms = reach([seatedDip?25:30,y,z],[.28,.25,-1]);
  const legs = seatedDip ? legTo(lean,[17,y+(floor?-5:44),75],floor?0:36,8,[0,-1,0]) : legArc(lean,10,-61,-30);
  return pose(c,{lean,root:[0,-y,-z],arms,legs,yaw:chest?40:116},(m,hands,w,t)=>{
    if (n.includes('banco')) bench(w,5,-35,1,55);
    else if (n.includes('suelo')) w.box('pad',[0,5,39],[74,3,121]);
    else if (n.includes('anillas')) {
      for (const x of [-30,30]) {
        tube(w,[x,0,-8],[x,0,8]);
        for (const z of [-8,8]) cable(w,[x,0,z],[x,-85,0]);
      }
    } else for (const x of [-30,30]) {
      tube(w,[x,0,-30],[x,0,28],2.35);
      const base = c.gear === 'none' ? 85 : 117;
      tube(w,[x,0,-28],[x,base,-28],2.4);
      tube(w,[x,base,-42],[x,base,28],2.7);
      if (c.gear !== 'none') tube(w,[x,0,26],[x,base,26],2.4);
    }
    if (n.includes('asistido')) kneeAssist(m,legs[0]);
    if (/lastre/.test(n)) dumbbell(t,[0,75,3]);
  });
}

function pull(c) {
  const { n,p,key,single } = c;
  const up = key === 'pullup', narrow = /cerrado|supin|neutro/.test(n);
  const hang = /suspension|front lever/.test(n), lever = n.includes('lever');
  const makeUp = n.includes('muscle up'), kneel = n.includes('rodillas');
  const t = hang ? .02+.04*p : n.includes('escapular') ? p*.24 :
    n.includes('negativa') ? (1+cos(c.t<265?180*c.t/265:180+180*(c.t-265)/95))/2 : p;
  const lean = lever ? -(n.includes('isometrico') ? 86+2*p : 3+84*p) :
    n.includes('kipping') ? 15-35*p : n.includes('gironda') ? -5-37*p : -5-6*t;
  const x = narrow || lever ? 25 : n.includes('abiertas') ? 54 : 42;
  const y = up ? makeUp ? -52+99*p : -Math.sqrt(57.7**2-(x-21)**2)+42*t : -50+55*t;
  const z = makeUp ? 6+18*sin(180*t)-14*t : (up ? 3+12*t : 10+9*t);
  const arms = reach([x,y,z],narrow ? [.3,1,-1] : [1,1,-.28]);
  const shift = sub(hip(0),hip(lean));
  const legs = lever ? legArc(lean,-lean,-lean,68) : up ? legArc(lean,6,-48,-28,-1,-9) :
    kneel ? [sub([16,96,4],shift),sub([16,96,-39],shift),-65] : seated.map(v=>sub(v,shift));
  return pose(c,{root:up?[0,-y,-z]:shift,lean,arms,legs,farArm:single ? hangingArms:null,
    yaw:lever?114:up?151:139,elevation:7},(m,hands,w,torso)=>{
    if (up) {
      if (n.includes('anillas')) {
        for (const s of [-1,1]) {
          handle(w,[s*x,0,0],8);
          cable(w,[s*x,0,0],[s*x,-40,0]);
        }
      } else if (n.includes('neutro')) {
        pullStation(w,-9,191);
        for (const s of [-1,1]) {
          tube(w,[s*x,-9,0],[s*x,0,0],1.8);
          tube(w,[s*x,0,-13],[s*x,0,13],1.8);
        }
      } else if (c.gear === 'none') tube(w,[-70,0,0],[70,0,0],1.75);
      else pullStation(w,0,makeUp?217:191);
      if (n.includes('asistida')) kneeAssist(m,legs[0]);
      if (n.includes('lastre')) dumbbell(torso,[0,75,4]);
      if (n.includes('banda')) for (const side of [-1,1]) cable(m,[side*x,y,z],[side*legs[0][0],legs[0][1],legs[0][2]]);
    } else {
      if (kneel) w.box('pad',[0,103,-9],[56,3,78]);
      else {
        bench(w,66,-5,50,108);
        w.cylinder('pad',[-26,48,38],[26,48,38],5.5);
      }
      if (n.includes('banda')) {
        for (const hand of hands) cable(w,add(hand,shift),[0,-78,36]);
      } else if (n.includes('maquina')) {
        for (const hand of hands) {
          const pivot = [Math.sign(hand[0])*40,1,-29];
          tube(w,pivot,[pivot[0],107,-29],3);
          tube(w,pivot,add(hand,shift));
          handle(m,hand);
        }
      } else if (single) {
        handle(m,hands[1]); cable(m,hands[1],[20,-75,28]);
      } else {
        tube(m,[-x-11,y,z],[x+11,y,z],1.8);
        cable(m,[0,y,z],[0,-75,27]);
      }
    }
  });
}

function rowing(c) {
  const { n,p,gear,key,single } = c;
  if (n.includes('renegado')) {
    const arms = reach([31,54-34*p,-21*p],[.45,0,-1]);
    return pose(c,{lean:72,legs:legArc(72,-72,-72,-24,14),arms,farArm:reach([31,54,0]),yaw:122},
      (m,h) => weights(m,h,'dumbbell',Z));
  }
  if (/invertido|suspension/.test(n)) {
    const lean = -72+20*p, y = 56-37*p;
    return pose(c,{root:[0,y,0],lean,arms:reach([32,-y,7],[.55,.1,-1]),
      legs:legArc(lean,-lean,-lean,52),yaw:66},(m,h,w)=>pullStation(w,0,111));
  }
  const sit = key === 'seated_row', high = /alto/.test(n), landmine = /landmine|remo t|meadows/.test(n);
  const seal = n.includes('seal'), supported = /apoyo de pecho|guiado/.test(n);
  const meadows = n.includes('meadows'), machine = n.includes('isolateral');
  const lean = sit ? machine?5:-5 : seal ? 90 : n.includes('pendlay') ? 83 : supported ? 50 : 63;
  const grip = /en v/.test(n) ? 8 : /abierto/.test(n) ? 42 : /recto/.test(n) ? 32 : 25;
  const arms = sit ? reach([grip,high ? -19+28*p : 18,52-35*p],[.35,.2,-1]) :
    reach([landmine && !meadows ? 12 : 30,56-37*p,3-21*p],[.28,-.3,-1]);
  const legs = seal ? legArc(lean,-90,-90,-62) : machine ? seated :
    sit ? [[15,40,47],[18,56,87],45] : legTo(lean,[16,lean>80?91:104,-44]);
  const farArm = single || meadows ? sit ? reach([20,34,32]) : [[27,29,1],[25,56,5]] : null;
  return pose(c,{lean,arms,farArm,legs,yaw:sit?140:124,elevation:sit?16:23},(m,h)=>{
    const end = h[1];
    if (seal) bench(m,14,-127,10,87);
    if (supported) chestSupport(m,lean,110);
    if (machine) {
      bench(m,65,-22,27,109);
      chestSupport(m,lean,109);
      for (const point of h) {
        const base = [Math.sign(point[0])*35,105,73];
        tube(m,base,point,3); handle(m,point,8);
      }
    } else if (sit) {
      bench(m,66,-14,31,86);
      const hand = single ? end : [0,end[1],end[2]];
      handle(m,hand,single?8:grip+4); cable(m,hand,[0,high?-26:36,120]);
      m.group([0,60,95],pitch(39)).box('pad',[0,0,0],[44,37,5]);
    } else if (meadows) {
      tube(m,[-92,109,-41],add(end,[10,0,0]),2);
      plate(m,add(end,[-13,0,0]),15,7);
    } else if (landmine) {
      const start = [0,104,-133];
      tube(m,start,[0,end[1],end[2]+10],2);
      handle(m,[0,end[1],end[2]],17);
      plate(m.group([0,end[1],end[2]+11],[Z,X,Y]),[0,0,0],16,6);
    } else if (single || gear === 'dumbbell' || gear === 'kettlebell') {
      if (single) bench(m.group([-25,0,0]),60,-59,20,111);
      weights(m,h,gear === 'kettlebell' ? gear : 'dumbbell',Z,single);
    } else if (gear === 'resistance_band') {
      for (const point of h) cable(m,point,[Math.sign(point[0])*16,106,-44]);
    } else {
      bar(m,end[1],end[2],65,15);
      if (n.includes('multipower')) guides(m,57,4,109,-6);
    }
  });
}

export function upper(c) {
  const { key,p,n,gear } = c;
  switch (key) {
    case 'bench_barbell': case 'bench_dumbbell': case 'bench_close_triceps':
    case 'incline_press': case 'decline_press': return press(c);
    case 'chest_machine': case 'chest_fly': return chest(c);
    case 'pushup': return pushUp(c);
    case 'dip_chest': case 'dip_triceps': return dip(c);
    case 'pullup': case 'pulldown': return pull(c);
    case 'seated_row': case 'bent_row': return rowing(c);
    case 'straight_arm': {
      if (n.includes('maquina')) {
        const arms = armArc(153-126*p,83-109*p);
        return pose(c,{arms,legs:seated,yaw:121},(m,h)=>{
          seat(m);
          for (const hand of h) {
            const pivot = [Math.sign(hand[0])*35,0,0];
            tube(m,pivot,[pivot[0],108,-9],2.8);
            tube(m,pivot,hand,2);
            handle(m,hand);
          }
        });
      }
      const arms = armArc(116-104*p,104-104*p,5,-2);
      return pose(c,{lean:20,arms,legs:standing(20),yaw:121},(m,h)=>{
        const grip = [0,h[1][1],h[1][2]];
        if (n.includes('cuerda')) {
          grip[2] += 14;
          for (const hand of h) cable(m,grip,hand);
        } else handle(m,grip,29);
        pulley(m,[0,-55,87],-59,143); cable(m,grip,[0,-55,87]);
      });
    }
    case 'pullover': {
      const arms = armArc(175+80*p,192+75*p,-12,-20);
      return pose(c,{lean:-90,arms,legs:flatLegs,yaw:-117,elevation:21},(m,h)=>{
        bench(m,13,-34,66,56);
        dumbbell(m,[0,h[1][1],h[1][2]],Y);
      });
    }
    case 'face_pull': {
      const arms = reach([21+8*p,-3-14*p,56-37*p],[1,.4,-.2]);
      return pose(c,{arms,yaw:142},(m,h)=>{
        const ring = [0,-19,arms[1][2]+22];
        for (const point of h) cable(m,point,ring);
        cable(m,ring,[0,-23,102]); pulley(m,[0,-23,102],-28,145);
      });
    }
    case 'shrug': {
      const lift = 7*p, lean = n.includes('kelso') ? 52 : 0;
      const arms = armArc(11,17,9,7,[21,-lift,0]);
      const jump = n.includes('salto') ? -15*p**3 : 0;
      return pose(c,{root:[0,jump,0],lean,legs:standing(lean),lift,arms,yaw:149},(m,h)=>{
        if (lean) chestSupport(m,lean,standing(lean)[1][1]+6);
        if (gear === 'barbell' || n.includes('multipower')) {
          bar(m,arms[1][1],arms[1][2],61,14);
          if (n.includes('multipower')) guides(m,52,18,145,arms[1][2]);
        } else if (gear === 'machine') {
          for (const hand of h) {
            const anchor = [hand[0],141,26];
            handle(m,hand,8);
            if (n.includes('polea')) cable(m,hand,anchor);
            else tube(m,hand,anchor,3);
          }
        } else weights(m,h,'dumbbell',Z);
      });
    }
  }
}
