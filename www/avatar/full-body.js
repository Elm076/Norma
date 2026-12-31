import { X, Y, Z, add, sub, sin, cos } from './geometry.js';
import { tube, cable, plate, bar, handle } from './equipment.js';
import { hip, reach, armArc, legArc, legTo, standing, hangingArms, folded, lerp, pose, kettlebell, weights } from './rig.js';
import { squatBase } from './lower.js';

function bike(c) {
  const { t,n } = c;
  const lean = n.includes('reclinada') ? -15 : n.includes('spinning') ? 45 : 31;
  const pelvis = hip(lean);
  const axle = [0,pelvis[1]+(lean>0?57:19),pelvis[2]+(lean>0?21:53)];
  const leg = phase => legTo(lean,add(axle,[14,19*cos(phase),19*sin(phase)]),4*cos(phase));
  const legs = leg(t), farLeg = leg(t+180);
  const arms = phase => reach([21,lean>0?29:48,35+(n.includes('aire') ? 10*cos(phase) : 0)],[1,.5,-1]);
  return pose(c,{lean,legs,farLeg,arms:arms(t),farArm:arms(t+180),yaw:66},(m,h)=>{
    const saddle = [0,pelvis[1]+11,pelvis[2]];
    const wheel = add(axle,[0,3,43]);
    m.box('pad',saddle,[25,6,24]);
    tube(m,saddle,axle,3); tube(m,axle,wheel,3);
    plate(m,wheel,25,9);
    for (const [s,foot] of [[1,legs[1]],[-1,farLeg[1]]]) {
      const pedal = add([s*14,foot[1],foot[2]],[0,8,7]);
      tube(m,axle,pedal); m.box('pad',pedal,[11,3,14]);
      tube(m,wheel,h[s>0?1:0]);
    }
    const base = add(axle,[0,31,-50]);
    tube(m,base,axle,3); tube(m,base,add(base,[0,0,108]),3);
  });
}

function running(c) {
  const { t,n,key } = c;
  const carry = key === 'carry_full', walk = carry || /caminar|senderismo/.test(n);
  const sled = n.includes('trineo'), push = n.includes('empuje');
  const sprint = /sprint|rodillas|hiit/.test(n);
  const skip = n.includes('skipping');
  const lean = push ? 43 : sled ? -14 : carry || skip ? 0 : walk ? 6 : 13;
  const stride = phase => {
    const forward = cos(phase), lift = Math.max(0,sin(phase));
    const thigh = skip ? 44+44*forward : (walk?4:9)+(walk?24:sprint?64:44)*forward;
    if (skip) return legArc(lean,thigh,-3-18*lift,-9);
    return legArc(lean,thigh,thigh-(walk?8:28)-(walk?27:69)*lift,-13-48*lift);
  };
  const legs = stride(t), farLeg = stride(t+180);
  const arm = sign => {
    if (sled) return armArc(push?83:69,push?79:81);
    if (carry) return armArc(5*sign*cos(t),1+6*sign*cos(t),14,9);
    const swing = -45*sign*cos(t);
    return armArc(swing-7,swing+(walk?24:71),8,-7);
  };
  const y = Math.max(legs[1][1],farLeg[1][1]);
  return pose(c,{root:[0,-y,0],lean,nod:-lean*.6,arms:arm(1),farArm:arm(-1),legs,farLeg,
    targets:carry?['forearms','traps','abdominals']:['quadriceps','calves'],yaw:carry?38:61},(m,h,w)=>{
    if (sled) {
      w.box('weight',[0,0,83],[71,9,65]);
      plate(w.group([0,-11,80],[Y,Z,X]),[0,0,0],20,14);
      for (const hand of h) {
        const base = [hand[0],0,hand[2]];
        if (push) tube(w,base,[base[0],-111,base[2]],3);
        else cable(w,add(hand,[0,-y,0]),[base[0],0,88]);
      }
    } else if (carry) weights(m,h,'dumbbell',Z,n.includes('maletin'));
    else if (n.includes('cinta')) w.box('pad',[0,14,-12],[65,11,166],2.5);
  });
}

function cardio(c) {
  const { n,p,t } = c;
  if (/bicicleta|spinning/.test(n)) return bike(c);
  if (n.includes('patinaje')) {
    const sweep = s => (1+s*sin(t))/2;
    const skate = s => legTo(34,[12+34*sweep(s),117-27*sweep(s),-11-46*sweep(s)],-6,16);
    const arm = s => armArc(58*s*sin(t)-6,58*s*sin(t)+38,15,12);
    return pose(c,{lean:34,root:[-19*sin(t),0,0],legs:skate(1),farLeg:skate(-1),
      arms:arm(-1),farArm:arm(1),yaw:27,targets:['quadriceps','glutes']},m=>{
      for (const s of [-1,1]) {
        const [x,y,z] = skate(s)[1];
        m.box('weight',[s*x,y+10,z+6],[4,5,28]);
      }
    });
  }
  if (n.includes('escaladora')) {
    const foot = s => [16,115+18*s*cos(t),14+18*s*sin(t)];
    const leg = s => legTo(13,foot(s),0,7);
    return pose(c,{lean:13,arms:reach([25,22,44]),legs:leg(1),farLeg:leg(-1),
      yaw:58,targets:['quadriceps','glutes']},m=>{
      handle(m,[0,22,44],31);
      for (const s of [-1,1]) {
        const [x,y,z] = foot(s);
        m.box('weight',[s*x,y+11,z+6],[24,6,33]);
        tube(m,[s*29,22,44],[s*29,142,64],2.6);
      }
    });
  }
  if (n.includes('remo')) {
    const lean = 22-38*p;
    const root = [0,0,-52*p];
    const legs = legTo(lean,[17,65,21+52*p],57,6,[0,-1,0]);
    const arms = reach([23,19,53-37*p],[.2,0,-1]);
    return pose(c,{lean,root,legs,arms,yaw:67},(m,h,w)=>{
      m.box('pad',[0,65,hip(lean)[2]],[31,8,26]);
      tube(w,[0,75,-81],[0,75,56],4);
      plate(w,[0,52,60],22,13);
      handle(m,[0,19,h[1][2]],28); cable(m,[0,19,h[1][2]],[0,34,60+52*p]);
    });
  }
  if (n.includes('boxeo')) {
    const punch = value => reach([15,-7,18+37*value],[.65,1,0]);
    return pose(c,{lean:10,legs:legArc(10,27,-4),farLeg:legArc(10,-6,-25,-21),
      arms:punch(p),farArm:punch(1-p),yaw:37,targets:['shoulders','triceps']},
      (m,h)=>h.forEach(v=>m.oval('weight',v,[7,7,8])));
  }
  if (/esqui|snowboard/.test(n)) {
    const board = n.includes('snow'), machine = n.includes('maquina');
    const base = squatBase(.38+.45*p,23+33*p);
    return pose(c,{...base,arms:board?armArc(9,65,72,48):armArc(121-148*p,152-161*p),
      yaw:52,targets:['quadriceps','glutes','lats']},(m,h,w)=>{
      for (const v of h) {
        if (machine) cable(w,add(v,base.root),[v[0],-193,93]);
        else if (!board) tube(m,v,[v[0],base.legs[1][1],v[2]-56],1.3);
      }
      if (!machine) for (const s of [-1,1]) w.box('weight',[20*s,2,0],[board?46:10,3,171]);
    });
  }
  if (n.includes('natacion')) {
    const stroke = a => armArc(a,a+15,18,8);
    return pose(c,{lean:90,arms:stroke(t),farArm:stroke(t+180),
      legs:legArc(90,-90+9*sin(t),-92),farLeg:legArc(90,-90-9*sin(t),-92),yaw:115,elevation:35,
      targets:['shoulders','lats','triceps']});
  }
  if (n.includes('comba')) {
    const arm = armArc(4,27+19*sin(t),24,2);
    return pose(c,{root:[0,-9*p,0],arms:arm,legs:standing(),yaw:38,targets:['calves','quadriceps']},(m,h)=>{
      let v = h[0];
      for (let i=1;i<=26;i++) {
        const a = i*180/26, dist = (89+41*p)*sin(a);
        const point = [-h[1][0]*cos(a),h[1][1]+dist*cos(t),h[1][2]+dist*sin(t)];
        cable(m,v,point); v=point;
      }
    });
  }
  if (n.includes('cuerdas')) {
    return pose(c,{...squatBase(.55,29),arms:armArc(5,45+36*sin(t)),farArm:armArc(5,45-36*sin(t)),yaw:52,
      targets:['shoulders','forearms','abdominals']},(m,h)=>{
      for (const start of h) {
        let v = start;
        for (let i=1;i<=25;i++) {
          const y = start[1]+i*2+14*sin(i*28-t)*Math.sign(start[0]);
          const point = [v[0],y,start[2]+5*i];
          tube(m,v,point,1.8); v=point;
        }
      }
    });
  }
  if (/tijera|aerobic|calentamiento/.test(n)) {
    const a = 12+147*p;
    const elbow = [21+30*sin(a),30*cos(a),1];
    const arm = [elbow,add(elbow,[28*sin(a+8),28*cos(a+8),1])];
    return pose(c,{arms:arm,legs:legArc(0,0,0,0,3+19*p,3+19*p),root:[0,6*p-9*sin(180*p),0],
      yaw:18,targets:['shoulders','calves']});
  }
  if (/eliptica|escalada/.test(n)) {
    const climb = n.includes('escalada');
    const arm = s => reach([26,(climb?-27:0)+19*s*cos(t),(climb?24:43)+11*s*sin(t)],[.8,1,0]);
    const leg = s => legTo(13,[16,119+13*s*cos(t),8+21*s*sin(t)]);
    return pose(c,{lean:13,arms:arm(1),farArm:arm(-1),legs:leg(1),farLeg:leg(-1),
      yaw:climb?126:63,targets:climb?['lats','forearms']:['quadriceps','glutes']},(m,h)=>{
      for (const s of [-1,1]) {
        const foot = leg(s)[1];
        m.box('pad',[s*foot[0],foot[1]+10,foot[2]+6],[16,5,28]);
        if (climb) handle(m,h[s===1?1:0],9);
        else tube(m,h[s===1?1:0],[s*18,142,58],2.3);
      }
    });
  }
  return running(c);
}

function crawl(c) {
  const { t,n,p } = c;
  const burpee = /burpee/.test(n);
  if (burpee) {
    // De pie, apoyo de manos, extensión de piernas y fondo antes de volver a subir.
    const tuck = Math.min(1,p*2.35), out = Math.min(1,Math.max(0,(p-.43)/.34));
    const push = Math.max(0,(p-.77)/.23);
    const lean = tuck*105-32*out+11*push;
    const y = 144-88*tuck-29*push;
    const jump = Math.max(0,1-7*p);
    const root = [0,-y-17*jump,51*tuck+(n.includes('largo')?53*jump:0)];
    const foot = [14,y-10,-49*tuck-86*out];
    const swing = 155*(1-tuck);
    const bend = Math.acos((54-29*push)/57)*180/Math.PI;
    const arms = armArc(swing-bend,swing+bend,10,7);
    return pose(c,{lean,root,arms,legs:legTo(lean,foot,-32*out),yaw:61,targets:['chest','quadriceps']},(m,h,w)=>{
      if (n.includes('barra')) bar(w,-12,82,70,12);
    });
  }
  const stride = s => legArc(73,-48+47*s*sin(t),-85,-45);
  return pose(c,{lean:73,arms:armArc(17*sin(t),17*sin(t)),farArm:armArc(-17*sin(t),-17*sin(t)),
    legs:stride(-1),farLeg:stride(1),yaw:53,targets:['shoulders','abdominals']});
}

function olympic(c) {
  const { n,p,gear } = c;
  if (n.includes('burpee')) return crawl(c);
  if (n.includes('pino')) return pose(c,{lean:180,arms:armArc(0,0,4,0),
    legs:legArc(180,178+2*p,179,0),yaw:54,targets:['shoulders','abdominals']});
  if (n.includes('rodillas')) {
    return pose(c,{legs:legArc(0,99*p,-6),farLeg:legArc(0,99*(1-p),-6),
      arms:folded,yaw:46,targets:['abdominals','quadriceps']});
  }
  if (n.includes('swing')) {
    const base = squatBase(1-p,54*(1-p),{thigh:48,shin:14});
    const arms = armArc(-29+122*p,-27+117*p,-14,-19);
    return pose(c,{...base,arms,yaw:61,targets:['glutes','hamstrings','shoulders']},
      m=>kettlebell(m,[0,arms[1][1],arms[1][2]]));
  }
  if (n.includes('balon')) {
    const arms = armArc(10+130*p,85+70*p,3,-23);
    return pose(c,{...squatBase(.67*(1-p),37*(1-p)),arms,targets:['quadriceps','shoulders']},
      m=>m.oval('weight',[0,arms[1][1],arms[1][2]],[13,13,13]));
  }
  const split = n.includes('tijera'), thrust = n.includes('thruster');
  const hold = /sentadilla|bajo la barra/.test(n), pull = n.includes('tiron');
  const oneArm = gear === 'kettlebell' || gear === 'dumbbell';
  const low = n.includes('colgante') ? .45 : 1;
  const extension = Math.min(1,p*1.6);
  const catchDepth = p <= .64 || pull ? 0 : (n.includes('potencia') ? .24 : .58)*sin((p-.64)*500);
  const depth = split ? .24+.14*p : hold ? p : thrust ? 1-extension : low*(1-extension)+catchDepth;
  const lean = (thrust||hold?25:55)*depth;
  const base = squatBase(depth,lean,{thigh:thrust||hold?87:74,shin:25});
  if (split) {
    const root = [0,-142+15*p,0];
    base.root = root;
    base.legs = legTo(lean,sub([15,-8,27*p],root));
    base.farLeg = legTo(lean,sub([15,-8-9*p,-47*p],root),-56*p);
  }
  const high = /arrancada|press|envion|thruster/.test(n);
  const wide = !oneArm && n.includes('arrancada');
  const end = hold ? [53,-46,1] : high ? [wide?53:33,wide?-46:-55,1] : pull ? [19,10,19] : [24,1,15];
  const up = Math.min(1,Math.max(0,(p-.46)/.54));
  const bottom = [wide?52:26,wide?48:56,7], rack = [26,0,19];
  const wrist = n.includes('bajo la barra') ? lerp([51,-7,-9],end,p) : hold ? end :
    thrust || split ? lerp(rack,end,split?p:up) :
    n.includes('cargada y') ? (p<.46 ? lerp(bottom,rack,p/.46) : lerp(rack,end,up)) :
    lerp(bottom,end,p);
  wrist[2] += hold || split ? 0 : 9*sin(180*p);
  const arms = reach(wrist,pull ? [1,-.6,0] : [1,-.15,.2]);
  return pose(c,{...base,arms,farArm:oneArm ? hangingArms:null,yaw:34,targets:['shoulders','quadriceps','abdominals']},
    (m,h)=>oneArm ? weights(m,h,gear,X,true) : bar(m,h[1][1],h[1][2],77,16));
}

export function fullBody(c) {
  switch (c.key) {
    case 'cardio_run': return cardio(c);
    case 'olympic_full': return olympic(c);
    case 'carry_full': return c.n.includes('oso') ? crawl(c) : running(c);
  }
}
