import { athlete, relaxed } from './body.mjs';
import { X, Y, Z, add, mul, pitch } from './geometry.mjs';

const back = new Set(['triceps','traps','upper_back','lats','lower_back','hamstrings','glutes','calves']);
const angles = { all:12, neck:32, triceps:154, forearms:8, abductors:39, lats:173, glutes:164, cardio:10, other:160 };
export function figure(key) {
  const { model } = athlete(relaxed);
  const yaw = angles[key] ?? (back.has(key) ? 180 : 0);
  if (key === 'cardio') {
    const heart = model.group([0,7,16]);
    for (const s of [-1,1]) {
      heart.oval('red',[s*3.35,-1,0],[4.6,4.8,2.15],.4);
      heart.muscle('red',[s*6.9,-2.5,0],[0,7.8,0],3.2,2.15,1.35);
    }
  }
  if (key === 'other') {
    model.box('shorts',[0,6,-17],[25,10,3],1.45);
    for(const x of [-7,0,7]) model.oval('skin',[x,6,-19],[1.65,1.65,1],.05);
  }
  return { model, yaw, elevation:1, targets:[key], margin:.018 };
}

// Equipo. Los agarres se sitúan en las mismas coordenadas que las manos.
function plate(m,p,radius,thickness) {
  const at = dx => add(p,[dx,0,0]);
  const disc = (material,r,h) => m.cylinder(material,at(-h/2),at(h/2),r,.55);
  disc('weight',radius,thickness);
  disc('pad',radius*.78,thickness+.45);
  disc('weight',radius*.69,thickness+.8);
  disc('steel',radius*.27,thickness+1.25);
}
function bar(m,y,z,half=73,r=18) {
  m.cylinder('steel',[-half-12,y,z],[half+12,y,z],1.55);
  for(const s of [-1,1]) {
    plate(m,[s*half,y,z],r,6);
    plate(m,[s*(half+5.25),y,z],r*.83,4.5);
    m.cylinder('steel',[s*(half-4),y,z],[s*(half+13),y,z],2.65);
  }
}
function dumbbell(m,p,axis=X) {
  const g = m.bone(p,add(p,axis));
  g.cylinder('steel',[0,-16,0],[0,16,0],1.45);
  for(const s of [-1,1]) {
    g.cylinder('weight',[0,s*7,0],[0,s*16,0],8.3,1);
    g.cylinder('pad',[0,s*15,0],[0,s*16.5,0],6.1,.38);
    g.cylinder('steel',[0,s*16,0],[0,s*17,0],2.25);
  }
}
const tube = (m,a,b,r=2) => m.cylinder('steel',a,b,r);
const cable = (m,a,b) => m.cylinder('weight',a,b,.82);
const handle = (m,p,w=10) => m.rod('pad',add(p,[-w,0,0]),add(p,[w,0,0]),1.85);
function bench(m,top,start,end,floor,angle=0) {
  const b = m.group([0,top,start],pitch(angle));
  b.box('pad',[0,3,(end-start)/2],[27,6,end-start],1.7);
  b.box('steel',[0,8,(end-start)/2],[6,5,end-start-5]);
  for(const d of [9,end-start-10]) {
    const base = b.point([0,9,d]);
    if(base[1]<floor) tube(m,base,[0,floor,base[2]],2.8);
    tube(m,[-18,floor,base[2]],[18,floor,base[2]],2.3);
  }
}
function seat(m,top=66,floor=109) {
  bench(m,top,-17,30,floor);
  m.box('pad',[0,20,-16.5],[30,85,6],1.7);
}
function pullStation(m,y,bottom) {
  tube(m,[-69,y,0],[69,y,0],1.75);
  for(const s of [-1,1]) {
    tube(m,[s*65,y,0],[s*65,bottom,0],2.1);
    tube(m,[s*65,bottom,-19],[s*65,bottom,19]);
  }
}
function pulley(m,p,top,bottom) {
  const [x,y,z] = p;
  tube(m,[x,top,z],[x,bottom,z],2.65);
  tube(m,[x,bottom,z-15],[x,bottom,z+15]);
  plate(m,p,6,4.8);
}

// Las articulaciones se dan como [lateral, altura desde el hombro, avance].
// La posición de cámara y los objetivos son propios de cada postura.
export function exercise(key) {
  function pose(targets,yaw,options,equipment,elevation=11) {
    const {model,hands,torso} = athlete(options);
    if (equipment) equipment(model,hands,torso);
    return {model,targets:targets.split(' '),yaw,elevation};
  }
  const weights = (m,hands) => hands.forEach(p => dumbbell(m,p));
  const neutral = (m,hands) => hands.forEach(p => dumbbell(m,p,Z));
  const flat = {lean:-90,legs:[[20,6,93],[25,50,91],0,18]};
  const flatBench = m => bench(m,13,-34,66,56);
  const seated = {legs:[[15,59,42],[17,102,43]]};
  const seatedPress = {lean:-42,legs:[[15,56,75],[18,97,79]]};
  const inclineBench = m => {
    bench(m,51,33,63,103);
    m.group([0,14,-6],pitch(42)).box('pad',[0,-4,0],[27,91,6],1.4);
    tube(m,[0,8,-17],[0,100,39],3);
  };
  const raised = [[43,-17,0],[45,-44,0]];
  const hinge = {lean:65,legs:[[12,64,-37],[13,105,-43]]};
  const dips = m => {
    for(const x of [-30,30]) {
      tube(m,[x,44,-30],[x,44,28],2.35);
      tube(m,[x,44,-28],[x,129,-28],2.4);
      tube(m,[x,129,-42],[x,129,28],2.7);
    }
  };
  switch (key) {
    case 'bench_barbell':
    case 'bench_dumbbell':
    case 'bench_close_triceps': {
      const narrow = key === 'bench_close_triceps', db = key === 'bench_dumbbell';
      const arms = narrow ? [[25,-9,27],[21,-36,12]] : [[45,-13,10],[40,-41,8]];
      return pose(narrow?'triceps':'chest',narrow?66:48,{...flat,arms},(m,hands)=>{
        flatBench(m);
        if (db) weights(m,hands);
        else bar(m,arms[1][1],arms[1][2],67,16);
      },22);
    }
    case 'incline_press':
      return pose('chest',46,{...seatedPress,arms:[[45,12,16],[39,-16,20]]},(m,hands)=>{
        inclineBench(m); weights(m,hands);
      },14);
    case 'decline_press':
      return pose('chest',52,{lean:-106,legs:[[14,-21,92],[15,17,110]],arms:[[44,-15,6],[41,-43,5]]},m=>{
        bench(m,23,-34,68,54,16); bar(m,-43,5,66,15);
        tube(m,[0,3,56],[0,13,113],3); handle(m,[0,16,111],20);
      },24);
    case 'chest_machine':
      return pose('chest',44,{...seated,arms:[[38,8,19],[32,-2,46]]},(m,hands)=>{
        seat(m);
        for (const [x,y,z] of hands) {
          tube(m,[x,106,-26],[x,-35,-26],2.7);
          tube(m,[x,-35,-26],[x,-35,z],2.7);
          tube(m,[x,-36,z],[x,6,z]);
          m.rod('pad',[x,-10,z],[x,6,z],2.7);
        }
      });
    case 'chest_fly':
      return pose('chest',21,{arms:[[47,4,14],[57,4,39]]},(m,hands)=>{
        for(const p of hands) {
          const anchor = [Math.sign(p[0])*87,-34,-11];
          pulley(m,anchor,-39,145);
          cable(m,anchor,p);
        }
      });
    case 'pushup':
      return pose('chest',43,{lean:78,nod:-6,arms:[[37,12,-21],[34,36,-4]],
        legs:[[11,20,-94],[12,30,-133],-26]},m=>{
        for(const x of [-33,33]) m.oval('skin',[x,39,-1],[4.6,2.1,9],1);
      },1);
    case 'dip_chest':
    case 'dip_triceps': {
      const chest = key === 'dip_chest';
      return pose(chest?'chest':'triceps',chest?40:126,{lean:chest?29:6,arms:[[33,21,-18],[30,44,-1]],
        legs:[[10,88,-12],[10,115,-43],-32]},dips);
    }
    case 'pullup':
      return pose('lats',157,{arms:raised,legs:[[10,96,7],[-2,124,-27],-22],
        farLeg:[[9,97,5],[-4,123,-21],-22]},m=>pullStation(m,-44,144),7);
    case 'pulldown':
      return pose('lats',146,{...seated,lean:-9,arms:[[49,5,7],[42,-23,14]]},m=>{
        bench(m,66,-5,50,108);
        tube(m,[-55,-23,14],[55,-23,14],1.8);
        cable(m,[0,-23,14],[0,-64,21]);
        m.cylinder('pad',[-26,48,38],[26,48,38],5.5);
      });
    case 'seated_row':
      return pose('upper_back lats',144,{lean:-6,legs:[[14,36,45],[16,57,79],40],arms:[[30,20,-21],[17,22,6]]},m=>{
        bench(m,66,-14,31,86); handle(m,[0,22,6],21);
        cable(m,[0,22,6],[0,40,113]);
        m.group([0,61,89],pitch(35)).box('pad',[0,0,0],[45,37,5]);
      },15);
    case 'bent_row':
      return pose('upper_back lats',132,{...hinge,arms:[[28,-4,-27],[31,22,-18]]},m=>bar(m,22,-18,68,16),21);
    case 'straight_arm':
      return pose('lats',125,{lean:24,arms:[[24,26,12],[23,53,24]],legs:[[13,93,-10],[12,135,-16]]},m=>{
        handle(m,[0,53,24],28); pulley(m,[0,-38,91],-50,141); cable(m,[0,53,24],[0,-38,91]);
      });
    case 'pullover':
      return pose('lats',-123,{...flat,arms:[[19,-19,-22],[5,-41,-35]]},m=>{
        flatBench(m); dumbbell(m,[0,-41,-35],Y);
      },21);
    case 'face_pull':
      return pose('upper_back shoulders',149,{arms:[[48,-4,13],[28,-20,24]]},(m,hands)=>{
        for(const p of hands) cable(m,p,[0,-22,50]);
        cable(m,[0,-22,50],[0,-28,96]); pulley(m,[0,-28,96],-33,145);
      });
    case 'shrug':
      return pose('traps',156,{arms:[[32,26,1],[33,54,5]]},neutral);
    case 'overhead_press':
      return pose('shoulders',26,{arms:[[46,-16,1],[40,-43,5]]},weights);
    case 'lateral_raise':
      return pose('shoulders',25,{arms:[[50,1,7],[75,2,19]]},neutral,18);
    case 'front_raise':
      return pose('shoulders',55,{arms:[[23,2,29],[21,-5,56]]},weights,15);
    case 'reverse_fly':
      return pose('shoulders upper_back',147,{...hinge,arms:[[50,-1,1],[76,9,10]]},neutral,32);
    case 'upright_row':
      return pose('shoulders traps',22,{arms:[[46,-1,15],[19,12,20]]},m=>bar(m,12,20,65,13));
    case 'bicep_curl':
      return pose('biceps',-24,{arms:[[25,28,5],[26,9,26]],farArm:[[26,29,0],[29,55,9]]},weights);
    case 'scott_curl':
      return pose('biceps',58,{...seated,lean:14,arms:[[19,23,20],[18,0,35]]},m=>{
        bench(m,66,-27,12,108);
        m.group([0,19,10],pitch(47)).box('pad',[0,0,0],[54,41,7]);
        tube(m,[0,26,10],[0,107,10],2.6); bar(m,0,35,38,10);
      },14);
    case 'incline_curl':
      return pose('biceps',48,{...seatedPress,arms:[[26,28,2],[27,22,29]]},(m,hands)=>{
        inclineBench(m); weights(m,hands);
      });
    case 'tricep_pushdown':
      return pose('triceps',114,{lean:10,arms:[[24,29,-5],[13,49,13]]},m=>{
        handle(m,[0,49,13],18); pulley(m,[0,-41,52],-46,145); cable(m,[0,49,13],[0,-41,52]);
      });
    case 'tricep_overhead':
      return pose('triceps',138,{arms:[[20,-28,-5],[6,-17,-25]]},m=>dumbbell(m,[0,-17,-25],Y),22);
    case 'skullcrusher':
      return pose('triceps',63,{...flat,arms:[[21,-28,-5],[19,-27,-32]]},m=>{
        flatBench(m); bar(m,-27,-32,41,10);
      },17);
    case 'tricep_kickback':
      return pose('triceps',119,{...hinge,arms:[[22,6,-29],[22,9,-56]],
        farArm:[[23,29,1],[20,55,3]],farLeg:[[12,55,-12],[14,57,-54],-48]},(m,hands)=>{
        bench(m,61,-56,30,111); dumbbell(m,hands[1]);
      },24);
    case 'wrist_curl':
      return pose('forearms',46,{...seated,lean:16,legs:[[15,64,26],[16,104,28]],arms:[[19,30,1],[18,47,24]]},m=>{
        bench(m,66,-37,3,110); bar(m,47,24,36,10);
      },22);
    case 'lower_back_ext':
      return pose('lower_back',126,{lean:50,arms:[[25,27,9],[7,11,26]],legs:[[12,64,-72],[12,90,-105],-33]},m=>{
        tube(m,[0,53,-50],[0,118,-89],3);
        tube(m,[0,118,-127],[0,118,-29],3);
        m.group([0,53,-44],pitch(-50)).box('pad',[0,0,0],[44,26,10]);
        tube(m,[0,118,-88],[0,100,-108],3);
        m.cylinder('pad',[-24,83,-106],[24,83,-106],5);
      },20);
    case 'neck_curl':
      return pose('neck',56,{...seated,nod:34,arms:[[23,28,8],[16,48,24]]},m=>bench(m,67,-16,30,108),5);

    case 'squat':
      return pose('quadriceps',59,{lean:33,nod:-18,arms:[[41,17,-13],[45,-5,-9]],
        legs:[[22,51,10],[24,91,-2],0,18]},m=>bar(m,-5,-9,73,18),13);
    case 'lunge':
      return pose('quadriceps',-54,{lean:6,arms:[[28,29,0],[30,56,1]],legs:[[13,59,36],[14,100,34]],
        farLeg:[[13,93,-24],[13,103,-63],-62]},neutral);
    case 'step_up':
      return pose('quadriceps',58,{lean:9,arms:[[28,29,0],[31,55,1]],legs:[[14,56,33],[14,98,31]],
        farLeg:[[13,96,-12],[14,137,-17]]},(m,hands)=>{
        m.box('weight',[0,125,41],[51,38,43],2); neutral(m,hands);
      });
    case 'leg_press':
      return pose('quadriceps',74,{lean:-45,nod:12,legs:[[17,2,58],[17,-16,94],52],arms:[[26,29,1],[25,44,26]]},m=>{
        m.group([0,24,3],pitch(45)).box('pad',[0,0,0],[39,97,9]);
        m.group([0,-19,101],pitch(53)).box('weight',[0,0,0],[62,56,6]);
        for(const x of [-35,35]) {
          tube(m,[x,70,6],[x,-50,125],2.65);
          tube(m,[x,72,5],[x,72,115],3);
          plate(m,[x,-20,98],15,6);
        }
        m.box('pad',[0,51,44],[44,8,36]);
      },15);
    case 'leg_extension':
    case 'leg_curl': {
      const ext = key === 'leg_extension';
      const ankle = ext?[15,41,79]:[15,98,27];
      const y = ext?39:93, z = ext?70:21;
      return pose(ext?'quadriceps':'hamstrings',ext?43:103,
        {legs:[[14,60,41],ankle,ext?57:-12],arms:[[23,29,-5],[26,55,1]]},m=>{
          seat(m); handle(m,[0,55,1],29);
          tube(m,[-26,62,43],[-26,y,z],3);
          m.cylinder('pad',[-26,y,z],[26,y,z],6.1);
        },ext?22:14);
    }
    case 'prone_curl':
      return pose('hamstrings',122,{lean:90,arms:[[22,27,1],[18,30,29]],legs:[[13,0,-96],[14,-36,-114],-112]},m=>{
        bench(m,14,-99,7,60);
        m.cylinder('pad',[-23,-33,-103],[23,-33,-103],5);
        tube(m,[-23,13,-95],[-23,-33,-103],2);
      },22);
    case 'calf_raise':
      return pose('calves',144,{arms:[[30,29,1],[30,56,3]],legs:[[11,97,-2],[12,138,-4],-21]},(m,hands)=>{
        neutral(m,hands); m.box('pad',[0,154,12],[51,10,20]);
      },8);
    case 'deadlift':
    case 'rdl': {
      const rdl = key === 'rdl';
      const z=rdl?2:6;
      return pose(rdl?'hamstrings':'glutes lower_back',rdl?116:129,
        {lean:rdl?61:49,arms:[[24,29,0],[25,56,z]],
          legs:rdl?[[12,68,-39],[13,110,-40]]:[[14,63,-7],[14,102,-21]]},
        m=>bar(m,56,z,66,19),14);
    }
    case 'hip_thrust':
      return pose('glutes abductors',115,{lean:-88,nod:30,arms:[[24,-4,28],[26,-12,53]],
        legs:[[15,3,95],[16,45,91]]},m=>{
        bench(m,13,-19,10,52); bar(m,-12,53,56,14);
      },4);
    case 'glute_bridge':
      return pose('glutes abductors',110,{lean:-118,nod:24,arms:[[29,9,24],[33,10,50]],
        legs:[[15,-31,90],[16,6,104],12]},m=>m.box('weight',[0,15,37],[59,2,157],.48),6);
    case 'hip_abduction':
    case 'hip_adduction': {
      const outer=key==='hip_abduction';
      const x=outer?45:26;
      return pose(outer?'abductors glutes':'adductors',outer?122:12,
        {arms:outer?[[31,23,11],[20,28,34]]:[[27,29,-9],[29,55,-7]],legs:[[x,59,outer?22:37],[x,101,outer?25:38],0,24]},m=>{
          if (outer) bench(m,66,-17,30,109);
          else seat(m);
          for(const s of [-1,1]) {
            const padX=s*(x+(outer?7:-10));
            tube(m,[0,95,13],[padX,80,30],2.7);
            m.cylinder('pad',[padX,51,30],[padX,80,30],4.7);
          }
        },outer?15:25);
    }
    case 'crunch':
      return pose('abdominals',58,{lean:-54,nod:26,arms:[[33,5,24],[11,-8,14]],
        legs:[[16,-7,63],[19,31,81],15]},m=>m.box('weight',[0,41,29],[59,2,148],.48),20);
    case 'hang_raise':
      return pose('abdominals',46,{arms:[[32,-27,1],[34,-55,0]],legs:[[11,50,42],[13,50,84],62]},
        m=>pullStation(m,-55,92));
    case 'plank':
      return pose('abdominals obliques',61,{lean:83,arms:[[24,30,2],[20,31,30]],
        legs:[[13,14,-96],[12,23,-137],-33]},m=>m.box('weight',[0,36,-52],[59,2,189],.55),2);
    case 'cardio_run':
      return pose('quadriceps calves',58,{lean:13,nod:-13,arms:[[24,20,-21],[24,43,-5]],
        farArm:[[23,21,21],[14,1,39]],legs:[[13,64,28],[14,103,10],-18],
        farLeg:[[11,92,-30],[12,93,-71],-68]});
    case 'olympic_full':
      return pose('shoulders chest abdominals quadriceps',21,{arms:[[39,-25,0],[56,-47,0]],
        legs:[[27,83,27],[24,123,14],0,22]},m=>bar(m,-47,0,82,18));
    case 'carry_full':
      return pose('forearms abdominals',29,{arms:[[29,29,4],[32,56,7]],farArm:[[29,29,-4],[32,56,-8]],
        legs:[[12,95,12],[12,135,22]],farLeg:[[12,96,-8],[13,131,-31],-26]},neutral);
    case 'pallof':
      return pose('abdominals',32,{arms:[[19,6,26],[4,2,49]],legs:[[17,97,0],[27,138,1]]},m=>{
        pulley(m,[-86,2,27],-29,143); cable(m,[0,2,49],[-86,2,27]);
      });
    case 'cable_curl':
      return pose('biceps',46,{arms:[[24,29,4],[17,18,29]]},m=>{
        handle(m,[0,18,29],23); cable(m,[0,18,29],[0,139,62]); pulley(m,[0,139,62],71,145);
      });
    case 'glute_kickback':
      return pose('glutes',122,{lean:27,arms:[[22,21,21],[23,18,47]],
        legs:[[12,71,-61],[12,94,-96],-54],farLeg:[[11,89,-18],[11,130,-24]]},m=>{
          pulley(m,[0,127,51],-17,137); handle(m,[0,18,48],26); cable(m,[0,127,51],[12,94,-96]);
        },12);
    default: throw Error('Postura desconocida ' + key);
  }
}
