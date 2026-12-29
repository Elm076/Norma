import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../www/hevy.js';
import '../www/exercises.js';
import '../www/search.js';
import '../www/performance.js';
import '../www/motion.js';
import '../www/poses.js';
import '../www/demo.js';

const { find } = FormaSearch;
const entries = Object.entries(FormaExercises);

test('cada plantilla del catálogo de Hevy tiene una única ficha y se encuentra por sus títulos', () => {
  const ids = new Set();
  const names = new Set();
  let custom = 0;
  for (const { key, name, templates = [], aliases = [] } of FormaHevy) {
    const id = key ?? templates[0][0];
    assert.ok(!names.has(name), name);
    names.add(name);
    assert.equal(find(name)[0], id, name);
    assert.ok(FormaExercises[id].group && FormaExercises[id].setup, name);
    for (const [template, english, spanish] of templates) {
      assert.ok(!ids.has(template), template);
      ids.add(template);
      for (const title of [english, spanish]) assert.ok(find(title).includes(id), title);
    }
    for (const alias of aliases) assert.ok(find(alias).includes(id), alias);
    custom += aliases.length;
  }
  assert.equal(ids.size, 451);
  assert.equal(custom, 26);
  assert.equal(names.size, 431);
  assert.equal(entries.length, names.size);
  assert.equal(find().length, names.size);
});

test('barra y mancuernas comparten ficha, mientras que los agarres y las máquinas se conservan', () => {
  const byTitle = new Map();
  for (const [id, e] of entries) for (const alias of e.aliases) byTitle.set(alias, id);
  for (const [title, id] of byTitle) {
    if (!title.endsWith('(Barbell)')) continue;
    const pair = title.replace('(Barbell)', '(Dumbbell)');
    if (byTitle.has(pair)) assert.equal(byTitle.get(pair), id, title);
  }
  assert.equal(find('press banca mancuernas')[0], 'bench');
  assert.equal(find('barbell bench press')[0], 'bench');
  assert.equal(find('Press de Banca (Máquina Smith)')[0], 'smith');
  assert.notEqual(find('press banca agarre cerrado')[0], 'bench');
  assert.equal(find('snatch')[0], find('dumbbell snatch')[0]);
  assert.equal(find('peso muerto rumano barra')[0], find('peso muerto rumano mancuerna')[0]);
});

test('el buscador admite acentos, términos desordenados, grupos y filtros combinados', () => {
  assert.deepEqual(find('  JALÓN   AL pecho  '), find('jalon pecho'));
  assert.equal(find('  bulgaras   sentadillas ')[0], 'splitSquat');
  assert.equal(find('press de hombro')[0], 'shoulderPress');
  assert.equal(find('rdl')[0], 'romanian');
  assert.equal(find('press banco')[0], 'bench');
  assert.equal(FormaExercises[find('espalda')[0]].group, 'Espalda');
  assert.equal(find('pull-ups')[0], 'pullup');
  assert.equal(find('EMOM fondos')[0], 'dip');
  assert.equal(find('lateral isometrico')[0], 'lateralHold');
  assert.ok(find('dorsales').includes('pullup'));
  assert.ok(find('femorales').includes('romanian'));
  assert.deepEqual(find('correr', 'Cardio', true), []);
  assert.equal(find('running', 'Cardio').length, 1);
  assert.deepEqual(find('sin coincidencia xyz'), []);
  assert.equal(find('  ', '', true).length, 271);
  const rows = find('remo', 'Espalda', true);
  assert.ok(rows.includes('tRow'));
  assert.ok(rows.every(id => FormaExercises[id].group === 'Espalda' && !FormaExercises[id].observe));
});

test('los filtros de Hevy cubren el catálogo y conservan los materiales de cada variante agrupada', () => {
  const { muscles, muscleSections, equipment } = FormaSearch;
  assert.equal(Object.keys(muscles).length, 20);
  assert.equal(Object.keys(equipment).length, 9);
  assert.deepEqual(muscleSections.map(s => s.name), ['Tren Superior', 'Tren inferior', 'Otros']);
  const sectioned = muscleSections.flatMap(s => s.keys);
  assert.equal(sectioned.length, Object.keys(muscles).length);
  assert.equal(new Set(sectioned).size, Object.keys(muscles).length);
  for (const key of sectioned) assert.ok(muscles[key], key);
  for (const [id, exercise] of entries) {
    assert.ok(exercise.equipment.length && exercise.muscles.length, id);
    for (const key of exercise.equipment) assert.ok(equipment[key], id);
    for (const key of exercise.muscles) assert.ok(muscles[key], id);
  }
  for (const material of Object.keys(equipment)) {
    const matches = find('', '', false, material);
    assert.ok(matches.length > 0, material);
    assert.equal(matches.length, new Set(matches).size);
    assert.deepEqual(matches, find().filter(id => FormaExercises[id].equipment.includes(material)));
  }
  for (const material of ['barbell', 'dumbbell']) {
    assert.equal(find('press banca', 'chest', true, material)[0], 'bench');
  }
  assert.ok(!find('press banca', 'chest', false, 'machine').includes('bench'));
  assert.ok(find('jalón supino', 'lats', true, 'machine').includes('supinePulldown'));
  assert.deepEqual(find('press', 'calves', false, 'barbell'), []);
  assert.ok(find('dead hang', 'forearms', false, 'none').includes('B9380898'));
  assert.ok(find('dead hang', 'upper_back', false, 'none').includes('B9380898'));
  assert.deepEqual(find('running', 'cardio', true, 'none'), []);
  assert.equal(find('running', 'cardio', false, 'none').length, 1);
});

test('las celdas SVG coinciden con todos los grupos y las posturas del catálogo', () => {
  const { muscles, muscleSections, figureKeys, musclePosition, thumbKeys } = FormaSearch;
  const figures = new Set(['all', ...muscleSections.map(section => section.figure), ...Object.keys(muscles)]);
  assert.deepEqual(new Set(figureKeys), figures);
  assert.equal(figureKeys.length, figures.size);
  assert.equal(musclePosition(''), musclePosition('all'));
  assert.equal(new Set(figureKeys.map(musclePosition)).size, figures.size);

  for (const [file, keys, columns, width, height] of [
    ['muscles.svg', figureKeys, 6, 120, 225],
    ['exercises.svg', thumbKeys, 8, 240, 240],
  ]) {
    const svg = readFileSync(new URL('../www/assets/' + file, import.meta.url), 'utf8');
    const cells = [...svg.split('</defs>')[1].matchAll(/<g id="([^"]+)" transform="translate\((\d+) (\d+)\)/g)];
    assert.equal(cells.length, keys.length, file);
    for (const [, id, x, y] of cells) {
      const index = Math.floor(y / height) * columns + Math.floor(x / width);
      assert.equal(keys[index], id, file + ' · ' + id);
    }
    const names = [...svg.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    const ids = new Set(names);
    assert.equal(ids.size, names.length, file + ' contiene identificadores repetidos');
    for (const [, reference] of svg.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(reference), reference);
  }
});

test('cada ejercicio del catálogo tiene una miniatura vectorial válida y coherente con el movimiento', () => {
  const { thumbKeys, exerciseThumb } = FormaSearch;
  assert.equal(thumbKeys.length, 56);
  const used = new Set();
  for (const [id] of entries) {
    const thumb = exerciseThumb(id);
    assert.ok(thumbKeys.includes(thumb.key), id);
    assert.ok(thumb.col >= 0 && thumb.col < 8, id);
    assert.ok(thumb.row >= 0 && thumb.row < 7, id);
    assert.match(thumb.position, /^[\d.]+% [\d.]+%$/);
    used.add(thumb.key);
  }
  assert.ok(used.size >= 48, 'se usan la mayoría de arquetipos: ' + used.size);
  assert.equal(exerciseThumb('bench').key, 'bench_barbell');
  assert.equal(exerciseThumb('bench', 'dumbbell').key, 'bench_dumbbell');
  assert.equal(exerciseThumb('incline').key, 'incline_press');
  assert.equal(exerciseThumb('squat').key, 'squat');
  assert.equal(exerciseThumb('romanian').key, 'rdl');
  assert.equal(exerciseThumb('deadlift').key, 'deadlift');
  assert.equal(exerciseThumb('pulldown').key, 'pulldown');
  assert.equal(exerciseThumb('pullup').key, 'pullup');
  assert.equal(exerciseThumb('curl').key, 'bicep_curl');
  assert.equal(exerciseThumb('cableCurl').key, 'cable_curl');
  assert.equal(exerciseThumb('dip').key, 'dip_chest');
  assert.equal(exerciseThumb('28BB4A95').key, 'dip_triceps');
  assert.equal(exerciseThumb('thrust').key, 'hip_thrust');
  assert.equal(exerciseThumb('calf').key, 'calf_raise');
  assert.equal(exerciseThumb(find('plancha')[0]).key, 'plank');
  assert.equal(exerciseThumb(find('encogimiento de hombros')[0]).key, 'shrug');
  assert.equal(exerciseThumb(find('running', 'cardio')[0]).key, 'cardio_run');
});

test('la medición libre registra extremos por articulación sin contar ni puntuar ciclos', () => {
  for (const [id, exercise] of entries) {
    if (!exercise.observe) continue;
    for (const goal of [0, 1]) {
      const coach = new FormaMotion.Analyzer(id, goal, 15);
      assert.equal(coach.update(null, 0).sample, undefined);
      assert.equal(coach.minAngle, null);
      for (let time = 0; time <= 4200; time += 100) {
        const pose = FormaDemo.frame(id, goal, time);
        const { sample } = coach.update(pose, time);
        assert.ok(Number.isFinite(sample?.angle), exercise.name);
        assert.equal(sample.moments, undefined);
        assert.equal(sample.metric, undefined);
      }
      assert.equal(coach.reps.length, 0);
      assert.ok(coach.minAngle >= 84 && coach.minAngle <= 86);
      assert.equal(Math.round(coach.maxAngle), 145);
      const lost = FormaDemo.frame(id, goal, 0);
      lost.points[exercise.joints[goal].landmarks[1]].visibility = 0;
      assert.equal(coach.update(lost, 5000).sample, undefined);
      assert.equal(Math.round(coach.maxAngle), 145);
    }
  }
});
