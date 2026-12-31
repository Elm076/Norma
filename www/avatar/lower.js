import { Y, Z, add, sub, pitch, sin, cos, rotate } from './geometry.js';
import { tube, handle, cable, pulley, dumbbell, plate, bar, bench, seat, guides } from './equipment.js';
import { hip, step, reach, armArc, legArc, legTo, standing, seated, hangingArms, folded, pose, kettlebell, weights } from './rig.js';

// Cinemática desde los pies hacia arriba para mantener el contacto con el suelo.
export function squatBase(p, lean, { width=20, thigh=89, shin=26, jump=0 } = {}) {
  const ankle = [width,-8-jump,0];
  const knee = step(ankle,180-shin*p,43);
  const a = 4+(thigh-4)*p;
  const length = Math.sqrt(43**2-(width-9.1)**2);
  const pelvis = [9.1,knee[1]-length*cos(a),knee[2]-length*sin(a)];
  const root = sub(pelvis,hip(lean));
  return { lean,root,legs:[sub(knee,root),sub(ankle,root),0,17] };
}

function squat(c) {
  const { n,p,gear } = c;
  const wide = n.includes('sumo'), front = /frontal|zercher/.test(n);
  const goblet = /goblet|sumo con pesa/.test(n), belt = n.includes('cinturon');
  const freeHack = n.includes('hack libre'), zercher = n.includes('zercher');
  const pistol = n.includes('pistol'), wall = n.includes('pared');
  const upper = /sentadilla y press/.test(n);
  const high = /salto/.test(n) ? Math.max(0,1-p*4)*15 : 0;
  const depth = wall ? .94+.04*p : n.includes('pausa') ? Math.min(1,1.22*p) : upper ? Math.min(1,p*2) : p;
  const lean = wall ? 0 : freeHack ? 6+12*p : n.includes('pendular') ? 3-27*depth :
    n.includes('hack') ? -17 : 5+depth*(front||goblet ? 19 : 29);
  const base = squatBase(depth,lean,{width:wide?34:pistol?12:20,thigh:/profunda|pistol/.test(n)?105:88,
    shin:pistol?41:wall?0:26,jump:high});
  const free = gear === 'none' || high || wall || pistol || belt;
  const db = gear === 'dumbbell';
  const press = upper ? Math.max(0,1-2*p) : 0;
  const local = v => rotate(pitch(-lean),v);
  const arms = upper ? reach([12,7-44*press,22+10*press],[.8,1,0]) :
    goblet ? reach(local([7,5,21]),[.5,1,0]) : freeHack ? armArc(-12,-19) :
    zercher ? armArc(35-lean,151-lean,-3,-26) :
    free ? armArc(35+47*depth,51+40*depth,4,-3) : db ? armArc(0,5,16,14) :
    n.includes('remo') ? reach([23,10,26+25*p],[.2,.3,-1]) :
    front ? reach(local([19,0,15]),[.4,0,1]) : reach(local([43,-6,-10]),[0,1,-.4]);
  const farLeg = pistol ? legArc(lean,85,90,78,3,1) : null;
  return pose(c,{...base,nod:-lean*.5,arms,farLeg,yaw:57,elevation:13},(m,h,w,t)=>{
    if (wall) w.box('pad',[0,-80,-57],[70,153,5]);
    if (n.includes('cajon')) w.box('weight',[0,-17,-38],[50,34,43]);
    if (belt) {
      const joint = hip(lean);
      m.rod('weight',[-13,joint[1],joint[2]],[13,joint[1],joint[2]],9);
      cable(w,[0,-6,0],add(base.root,[0,joint[1],joint[2]]));
      for (const x of [-20,20]) w.box('pad',[x,5,0],[22,10,47]);
    } else if (pistol && n.includes('asistida')) {
      for (const point of h) cable(w,add(point,base.root),[0,-178,136]);
    } else if (zercher) bar(m,arms[0][1]-3,arms[0][2],62,15);
    else if (freeHack) bar(m,h[1][1],h[1][2],62,16);
    else if (upper) tube(w,add(h[1],base.root),[0,0,159],2.7);
    else if (goblet) {
      const grip = [0,h[1][1],h[1][2]];
      if (db) dumbbell(m,add(grip,[0,8,0]),Y);
      else kettlebell(m,grip);
    }
    else if (n.includes('remo') || gear === 'suspension') {
      for (const point of h) cable(w,add(point,base.root),[0,-139,122]);
    } else if (db && !free) weights(m,h,gear,Z);
    else if (gear === 'resistance_band') {
      for (const point of h) cable(m,point,[Math.sign(point[0])*20,base.legs[1][1],base.legs[1][2]]);
    } else if (!free && gear !== 'none') {
      if (/maquina|hack|pendular/.test(n)) {
        t.box('pad',[0,20,-17],[32,80,7]);
        for (const x of [-35,35]) tube(w,[x,-164,-31],[x,-6,-72],3);
      }
      bar(m,h[1][1],h[1][2],73,17);
      if (n.includes('multipower')) guides(w,63,-161,0,-12);
    }
  });
}

function lunge(c) {
  const { p,n,gear } = c;
  const lateral = /lateral/.test(n);
  const bulgarian = n.includes('bulgara');
  const jump = n.includes('salto') ? Math.max(0,1-5*p)*12 : 0;
  const lean = 6+10*p;
  const moving = !/split|bulgara|estiramiento/.test(n);
  const depth = moving ? p : .33+.67*p;
  const base = squatBase(depth,lean,{width:14,thigh:82,shin:14,jump});
  const distance = moving ? 24+59*sin(90*p) : bulgarian ? 88 : 67;
  const rear = [n.includes('cruzada')?-12:14,-18-jump-(bulgarian?30:0),-distance];
  let farLeg = legTo(lean,sub(rear,base.root),-55,2,[0,1,.65]);
  if (lateral) {
    base.root[0] = 33*p;
    base.root[2] *= .5;
    base.legs = legTo(lean,sub([45,-8,0],base.root),0,21,[.2,0,1]);
    farLeg = legTo(lean,sub([45,-8,0],[-base.root[0],base.root[1],base.root[2]]),0,21);
  }
  const overhead = n.includes('cabeza'), free = gear === 'none' || n.includes('sin peso');
  const bag = n.includes('saco');
  const arms = overhead ? armArc(178,171,4,0) : free ? folded :
    gear === 'barbell' || bag ? reach(rotate(pitch(-lean),[43,-6,-10]),[0,1,-.4]) : hangingArms;
  if (!lateral && moving && !/atras|cruzada/.test(n)) base.root[2] += distance-24;
  return pose(c,{...base,arms,farLeg,yaw:lateral?19:60},(m,h,w)=>{
    if (bulgarian) bench(w,-32,-103,-67,0);
    if (bag) m.rod('pad',h[0],h[1],7);
    else if (!free) weights(m,h,gear,Z);
  });
}

function stepUp(c) {
  const { p,n } = c;
  const jump = n.includes('salto');
  const y = jump ? 47*p+14*sin(180*p) : 38*p;
  const lean = 16-12*p;
  const lateral = n.includes('lateral');
  const root = [lateral?51*(1-p):0,-54*cos(lean)-89-y,lateral?41:7+34*p];
  const legs = jump ? legArc(lean,10+38*sin(180*p),-15*sin(180*p)) : legTo(lean,sub([15,-46,38],root));
  const farLeg = jump ? legs : legArc(lean,6+50*p,-22+21*p);
  const arms = jump ? armArc(110*p-25,140*p-25) : hangingArms;
  return pose(c,{root,legs,farLeg,lean,arms,yaw:lateral?19:62},(m,h,w)=>{
    w.box('weight',[0,-19,42],[56,38,44],2);
    if (!jump && n.includes('peso')) weights(m,h,'dumbbell',Z);
  });
}

function press(c, calf = false) {
  const { p,n,single } = c;
  const horizontal = n.includes('horizontal') || n.includes('extension'), lean = horizontal ? -12 : -45;
  const base = hip(lean);
  const pendulum = n.includes('pendular');
  const angle = horizontal ? 90 : pendulum ? 115+26*p : 131;
  const ankle = step(base,angle,calf ? 84 : 84-41*p,6);
  const tilt = calf ? 12-45*p : 0;
  const legs = legTo(lean,ankle,angle+tilt,9,[0,-1,0]);
  const farLeg = single ? legArc(lean,64,-15) : null;
  return pose(c,{legs,lean,farLeg,arms:[[26,29,1],[25,44,26]],nod:14,yaw:71,elevation:14},m=>{
    m.group([0,24,3],pitch(-lean)).box('pad',[0,0,0],[39,97,9]);
    // En gemelos el talón queda libre y la plataforma sigue el antepié.
    const platform = step([0,ankle[1],ankle[2]],angle,3+8*cos(tilt)-14*sin(tilt));
    m.group(platform,pitch(angle-90)).box('weight',[0,calf?-21:0,0],[62,calf?27:56,6]);
    for (const x of [-35,35]) {
      const rail = [x,base[1]+24,base[2]-7];
      if (pendulum) tube(m,[x,-68,37],[x,platform[1],platform[2]],3);
      else tube(m,rail,step(rail,angle,145),2.65);
      tube(m,rail,[x,rail[1],147],3);
      plate(m,[x,platform[1],platform[2]],15,6);
    }
    m.box('pad',[0,base[1]+12,base[2]+10],[44,8,36]);
  });
}

function knee(c) {
  const { key,n,p,single } = c;
  const extend = key === 'leg_extension', prone = key === 'prone_curl';
  if (/nordico|gluteos y femorales/.test(n)) {
    const lean = 68*p;
    const knee = step(hip(lean),-lean,43);
    const root = [0,-knee[1],-knee[2]];
    const legs = [knee,step(knee,-90,43),-77];
    return pose(c,{root,lean,legs,arms:folded,yaw:117},(m,h,w)=>{
      w.box('pad',[0,8,-20],[41,5,75]);
      w.cylinder('steel',[-22,-7,-38],[22,-7,-38],5);
    });
  }
  const stand = n.includes('de pie');
  const lean = prone ? 90 : 0;
  const pivot = prone ? [13,0,-96] : stand ? [13,97,0] : [15,59,42];
  const angle = prone ? -92-103*p : stand ? -109*p : extend ? 2+89*p : 82-105*p;
  const legs = [pivot,step(pivot,angle,43),angle*.82];
  const farLeg = stand ? standing() : single ? seated : null;
  const arms = prone ? [[22,30,1],[18,32,29]] : [[23,29,-5],[26,55,1]];
  return pose(c,{lean,arms,legs,farLeg,yaw:extend?52:118,elevation:extend?20:14},m=>{
    if (prone) bench(m,14,-99,7,60);
    else if (!stand) { seat(m); handle(m,[0,55,1],29); }
    const pad = step(step(pivot,angle,36),angle+(extend?90:-90),9);
    const [,y,z] = pad;
    tube(m,[-26,pivot[1],pivot[2]],[-26,y,z],2.8);
    m.cylinder('pad',[-26,y,z],[26,y,z],5.9);
  });
}

function calves(c) {
  const { p,n,single,gear } = c;
  if (n.startsWith('press') || n.startsWith('extension')) return press(c,true);
  const sit = n.includes('sentado'), donkey = n.includes('burra');
  const lean = donkey ? 61 : 0;
  const legs = sit ? [...seated] : legArc(lean,0,0);
  const angle = 13-43*p;
  legs[2] = angle;
  const root = [0,-legs[1][1]-8*cos(angle)+14*sin(angle),-legs[1][2]+14*(1-cos(angle))-8*sin(angle)];
  const farLeg = single ? legArc(lean,0,-57,-51) : null;
  const onBar = gear === 'barbell' || n.includes('multipower');
  const arms = sit ? reach([21,45,33]) : donkey ? armArc(48,26) :
    onBar ? reach([43,-6,-10],[0,1,-.4]) : hangingArms;
  return pose(c,{lean,legs,root,arms,farLeg,yaw:125,elevation:8},(m,h,w)=>{
    if (sit) {
      bench(m,67,-16,28,109); handle(m,[0,46,34],26);
      plate(m,[0,37,35],10,6);
    } else if (donkey) {
      m.box('pad',add(hip(lean),[-9,-14,0]),[38,7,30]);
      handle(m,[0,h[1][1],h[1][2]],31);
    } else if (onBar) {
      bar(m,h[1][1],h[1][2],62,15);
      if (n.includes('multipower')) {
        for (const x of [-53,53]) tube(w,[x,-169,-10],[x,0,-10],2);
      }
    } else if (n.includes('maquina')) {
      for (const x of [-18,18]) m.box('pad',[x,-10,1],[15,6,27]);
    } else weights(m,h,gear,Z);
    w.box('pad',[0,5,14],[51,10,18]);
  });
}

function deadlift(c) {
  const { p,n,gear,key,single } = c;
  const hinge = key === 'rdl', morning = n.includes('buenos dias');
  const wide = n.includes('sumo'), rack = n.includes('rack'), trap = n.includes('hexagonal');
  const high = n.includes('tiron alto') ? Math.max(0,1-p*2) : 0;
  const depth = n.includes('tiron alto') ? Math.max(0,p*2-1) : p;
  const lean = 4+(hinge ? 65 : wide ? 43 : rack ? 32 : 57)*depth;
  const base = squatBase(depth,lean,{width:wide?33:15,thigh:n.includes('estiradas')?7:hinge?21:rack?30:74,shin:hinge?5:27});
  const farLeg = single ? legArc(lean,-lean,-lean,-lean) : null;
  const x = wide ? 17 : trap ? 32 : 26;
  const z = (trap ? 3 : 18)-base.root[2]+5*sin(180*depth);
  const arms = morning ? reach(rotate(pitch(-lean),[43,-6,-10]),[0,1,-.4]) :
    reach([x,Math.sqrt(Math.max(100,57.8**2-(x-21)**2-z*z))-49*high,z],[.95,-.5*high,-.2]);
  return pose(c,{...base,farLeg,arms,nod:-lean*.48,yaw:hinge?119:125,elevation:12},(m,h,w)=>{
    if (n.includes('pull through')) {
      for (const v of h) cable(w,add(base.root,v),[0,-7,-90]);
    } else if (gear === 'resistance_band') {
      for (const v of h) cable(w,add(base.root,v),[Math.sign(v[0])*15,-4,0]);
    } else if (gear === 'dumbbell') weights(m,h,'dumbbell',Z,single);
    else if (trap) {
      const center = m.group([0,h[1][1],h[1][2]]);
      for (const side of [-1,1]) {
        tube(center,[side*x,0,-25],[side*x,0,25]);
        tube(center,[side*x,0,0],[side*72,0,0]);
        plate(center,[side*61,0,0],19,8);
        for (const d of [-1,1]) tube(center,[side*x,0,d*25],[0,0,d*35]);
      }
    } else {
      bar(m,h[1][1],h[1][2],68,19);
      if (n.includes('multipower')) guides(w,59,-101,0,18);
      if (rack) {
        for (const x of [-51,51]) w.box('weight',[x,-29,12],[12,58,51]);
      }
    }
  });
}

function thrust(c) {
  const { p,n,gear,key,single } = c;
  const floor = key === 'glute_bridge';
  const lift = n.includes('parcial') ? .55+.45*p : p;
  const lean = floor ? -91-26*lift : -55-35*lift;
  const pelvis = hip(lean);
  const legs = legTo(lean,[16,floor?6:46,floor?102:92],0,/frog/.test(n)?34:12,[0,-1,0]);
  const farLeg = single ? legArc(lean,136,68,31) : null;
  const grip = add(pelvis,[14,-13,-2]);
  const loaded = gear !== 'none' && !n.includes('sin peso');
  return pose(c,{lean,legs,farLeg,nod:25,arms:loaded?reach(grip,[0,1,.1]):armArc(82,91,16,8),yaw:108,elevation:8},m=>{
    if (floor) m.box('pad',[0,15,37],[59,2,158],.48);
    else bench(m,13,-21,9,54);
    if (loaded) {
      if (gear === 'dumbbell') dumbbell(m,[0,grip[1],grip[2]]);
      else if (n.includes('maquina')) {
        m.rod('pad',[-24,grip[1],grip[2]],[24,grip[1],grip[2]],6);
        for (const side of [-1,1]) tube(m,[side*23,grip[1],grip[2]],[side*26,52,5],3);
      } else {
        bar(m,grip[1],grip[2],56,14);
        if (n.includes('multipower')) guides(m,48,-34,51,50);
      }
    }
  });
}

function hipMachine(c) {
  const { n,key,p } = c;
  const outer = key === 'hip_abduction';
  if (/polea|lateral|almeja/.test(n)) {
    const legs = legArc(0,2,0,0,outer ? 4+37*p : 34-42*p,outer ? 2+40*p : 34-42*p);
    return pose(c,{legs,farLeg:standing(),arms:folded,yaw:outer?150:19},m=>{
      if (n.includes('polea')) {
        const anchor = [outer ? -59 : 82,133,-6];
        pulley(m,anchor,11,146); cable(m,legs[1],anchor);
      }
    });
  }
  const angle = 7+51*(outer ? p : 1-p);
  const legs = legArc(0,83,0,0,angle,0);
  return pose(c,{legs,arms:armArc(-8,8,8,-3),yaw:outer?130:26,elevation:28},m=>{
    if (outer) bench(m,66,-16,30,109); else seat(m);
    for (const s of [-1,1]) {
      const x = s*(legs[0][0]+(outer?9:-9)), z = legs[0][2];
      tube(m,[0,95,13],[x,80,z],2.7);
      m.cylinder('pad',[x,51,z],[x,80,z],4.7);
    }
  });
}

function kick(c) {
  const { p,n,key } = c;
  if (/burro|bird dog|cuadrupedia/.test(n)) {
    const bird = n.includes('bird'), side = key === 'hip_abduction';
    return pose(c,{lean:85,arms:armArc(3,3),farArm:bird?armArc(7+78*p,4+84*p):null,
      legs:legArc(85,-5-(side?0:82*p),-91-(bird||side?0:74*p),-45,4+(side?55*p:0)),
      farLeg:legArc(85,1,-91,-80),yaw:115,elevation:18},m=>m.box('pad',[0,62,-34],[59,3,161]));
  }
  const lean = 27;
  const legs = legArc(lean,-4-55*p,-16-56*p,-39);
  return pose(c,{lean,legs,farLeg:standing(lean),arms:reach([24,19,49]),yaw:114},m=>{
    handle(m,[0,19,49],27);
    if (n.includes('maquina')) {
      tube(m,[0,19,49],[0,139,49],3);
      const pad = add(legs[1],[0,2,-7]);
      m.box('pad',pad,[19,22,6]);
      tube(m,pad,[31,78,-25],3);
    } else {
      pulley(m,[0,128,51],-17,140);
      cable(m,[0,128,51],legs[1]);
    }
  });
}

export function lower(c) {
  if (c.n.includes('cuadrupedia')) return kick(c);
  switch (c.key) {
    case 'squat': return /lateral/.test(c.n) ? lunge(c) : squat(c);
    case 'lunge': return lunge(c);
    case 'step_up': return stepUp(c);
    case 'leg_press': return press(c);
    case 'leg_extension': case 'leg_curl': case 'prone_curl': return knee(c);
    case 'calf_raise': return calves(c);
    case 'deadlift': case 'rdl': return deadlift(c);
    case 'hip_thrust': case 'glute_bridge': return thrust(c);
    case 'hip_abduction': case 'hip_adduction': return hipMachine(c);
    case 'glute_kickback': return kick(c);
  }
}
