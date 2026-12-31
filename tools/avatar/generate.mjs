// Regenera los dos atlas a partir de la geometría 3D. No requiere dependencias
// de la app ni de terceros. Ejecutar con Node 22.2+ y un compilador C++17.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import '../../www/catalog.js';
import '../../www/exercises.js';
import '../../www/search.js';
import { figure, exercise } from './poses.mjs';
import { scene } from './geometry.mjs';

function chunk(name, buffer) {
  const block = Buffer.alloc(12+buffer.length);
  block.writeUInt32BE(buffer.length);
  block.write(name,4);
  buffer.copy(block,8);
  block.writeUInt32BE(crc32(block.subarray(4,-4)),block.length-4);
  return block;
}

function png(width, height, rgba, keys) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height,4);
  header.set([8,6],8); // RGBA de 8 bits
  const stride = 4*width;
  const rows = Buffer.alloc((stride+1)*height);
  for (let y=0; y<height; y++) {
    // Filtro Sub del formato PNG para comprimir los degradados.
    rows[y*(stride+1)] = 1;
    for (let i=0; i<stride; i++) {
      const p = y*stride+i;
      rows[p+y+1] = rgba[p] - (i<4 ? 0 : rgba[p-4]);
    }
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('tEXt',Buffer.from('Forma\0'+keys.join(','))), chunk('IDAT',deflateSync(rows,{level:9})),
    chunk('IEND',Buffer.alloc(0))]);
}

const dir = mkdtempSync(join(tmpdir(),'forma-3d-'));
const renderer = join(dir,'render');
function atlas(name, keys, draw, columns, width, height) {
  const w = columns*width, h = Math.ceil(keys.length/columns)*height;
  const pixels = Buffer.alloc(w*h*4);
  for (const [i,key] of keys.entries()) {
    const pose = draw(key);
    const input = scene(pose.model,{...pose,width,height,samples:2});
    if (/NaN|Infinity/.test(input)) throw Error('Coordenadas inválidas en '+key);
    const cell = execFileSync(renderer,[],{input});
    if (cell.length !== width*height*4) throw Error('Render incompleto en '+key);
    // Detecta también vistas donde el material o una extremidad ocultan el objetivo.
    let red = 0;
    for (let p=0; p<cell.length; p+=4) {
      if (cell[p+3] && cell[p]-cell[p+1]>75 && cell[p]-cell[p+2]>55) red++;
    }
    if (red < 20 && key !== 'all' && key !== 'other') throw Error('Revisar el resaltado en '+key);
    const x = i%columns*width, y = Math.floor(i/columns)*height;
    for (let row=0; row<height; row++) {
      cell.copy(pixels,4*((y+row)*w+x),row*width*4,(row+1)*width*4);
    }
  }
  writeFileSync(new URL('../../www/assets/'+name+'.png',import.meta.url),png(w,h,pixels,keys));
  console.log(name, keys.length, 'figuras');
}

try {
  const cpp = fileURLToPath(new URL('render.cpp',import.meta.url));
  execFileSync(process.env.CXX || 'c++',['-std=c++17','-O3',cpp,'-o',renderer]);
  atlas('muscles-x',FormaSearch.figureKeys,figure,6,192,360);
  atlas('exercises-x',FormaSearch.thumbKeys,exercise,8,192,192);
} finally {
  rmSync(dir,{recursive:true,force:true});
}
