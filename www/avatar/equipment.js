import { X, add, pitch } from './geometry.js';

// Equipo. Los agarres se sitúan en las mismas coordenadas que las manos.
export function plate(m,p,radius,thickness) {
  const at = dx => add(p,[dx,0,0]);
  const disc = (material,r,h) => m.cylinder(material,at(-h/2),at(h/2),r,.55);
  disc('weight',radius,thickness);
  disc('pad',radius*.78,thickness+.45);
  disc('weight',radius*.69,thickness+.8);
  disc('steel',radius*.27,thickness+1.25);
}
export function bar(m,y,z,half=73,r=18) {
  m.cylinder('steel',[-half-12,y,z],[half+12,y,z],1.55);
  for(const s of [-1,1]) {
    plate(m,[s*half,y,z],r,6);
    plate(m,[s*(half+5.25),y,z],r*.83,4.5);
    m.cylinder('steel',[s*(half-4),y,z],[s*(half+13),y,z],2.65);
  }
}
export function dumbbell(m,p,axis=X) {
  const g = m.bone(p,add(p,axis));
  g.cylinder('steel',[0,-16,0],[0,16,0],1.45);
  for(const s of [-1,1]) {
    g.cylinder('weight',[0,s*7,0],[0,s*16,0],8.3,1);
    g.cylinder('pad',[0,s*15,0],[0,s*16.5,0],6.1,.38);
    g.cylinder('steel',[0,s*16,0],[0,s*17,0],2.25);
  }
}
export function ezBar(m,[x,y,z]) {
  tube(m,[-11,y,z+2],[11,y,z+2],1.45);
  for (const s of [-1,1]) {
    const a = [s*11,y,z+2], b = [s*(2*x-11),y,z-2], c = [s*(2*x-5),y,z+2];
    tube(m,a,b,1.45);
    tube(m,b,c,1.45);
    tube(m,c,[c[0]+s*18,y,z+2],1.65);
    plate(m,[c[0]+s*8,y,z+2],12,5);
  }
}
export const tube = (m,a,b,r=2) => m.cylinder('steel',a,b,r);
export const cable = (m,a,b) => m.cylinder('weight',a,b,.82);
export const handle = (m,p,w=10) => m.rod('pad',add(p,[-w,0,0]),add(p,[w,0,0]),1.85);
export function bench(m,top,start,end,floor,angle=0) {
  const b = m.group([0,top,start],pitch(angle));
  b.box('pad',[0,3,(end-start)/2],[27,6,end-start],1.7);
  b.box('steel',[0,8,(end-start)/2],[6,5,end-start-5]);
  for(const d of [9,end-start-10]) {
    const base = b.point([0,9,d]);
    if(base[1]<floor) tube(m,base,[0,floor,base[2]],2.8);
    tube(m,[-18,floor,base[2]],[18,floor,base[2]],2.3);
  }
}
export function seat(m,top=66,floor=109) {
  bench(m,top,-17,30,floor);
  m.box('pad',[0,20,-16.5],[30,85,6],1.7);
}
export function pullStation(m,y,bottom) {
  tube(m,[-69,y,0],[69,y,0],1.75);
  for(const s of [-1,1]) {
    tube(m,[s*65,y,0],[s*65,bottom,0],2.1);
    tube(m,[s*65,bottom,-19],[s*65,bottom,19]);
  }
}
export function pulley(m,p,top,bottom) {
  const [x,,z] = p;
  tube(m,[x,top,z],[x,bottom,z],2.65);
  tube(m,[x,bottom,z-15],[x,bottom,z+15]);
  plate(m,p,6,4.8);
}

export function guides(m,x,top,bottom,z) {
  for (const s of [-1,1]) {
    tube(m,[s*x,top,z],[s*x,bottom,z],2.1);
    tube(m,[s*x,bottom,z-29],[s*x,bottom,z+29],2.6);
  }
}

export function chestSupport(m, lean, floor) {
  const support = m.group([0,0,0],pitch(-lean));
  support.box('pad',[0,26,15],[26,47,6],1.3);
  const p = support.point([0,27,19]);
  tube(m,p,[0,floor,p[2]],2.9);
  tube(m,[-23,floor,p[2]],[23,floor,p[2]],2.8);
}
