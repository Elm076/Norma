// Índice local. La puntuación distingue el nombre visible, los títulos de Hevy
// y las coincidencias que necesitan el grupo muscular para completar la consulta.
globalThis.FormaSearch = (() => {
  const muscles = {
    abdominals: 'Abdominales', abductors: 'Abductores', adductors: 'Aductores',
    forearms: 'Antebrazos', biceps: 'Bíceps', quadriceps: 'Cuádriceps', neck: 'Cuello',
    lats: 'Dorsales', upper_back: 'Espalda alta', calves: 'Gemelos', glutes: 'Glúteos',
    shoulders: 'Hombros', hamstrings: 'Isquiotibiales', lower_back: 'Lumbares',
    chest: 'Pecho', traps: 'Trapecios', triceps: 'Tríceps',
    full_body: 'Cuerpo completo', cardio: 'Cardio', other: 'Otros',
  };
  const muscleAliases = {
    chest: 'Pectorales', hamstrings: 'Femorales', calves: 'Pantorrillas', abdominals: 'Abdomen core',
  };
  const muscleSections = [
    {
      id: 'upper',
      name: 'Tren Superior',
      figure: 'upper_region',
      hint: 'Pecho, espalda, hombros, brazos, abdomen',
      keys: ['chest', 'lats', 'upper_back', 'shoulders', 'biceps', 'triceps', 'forearms', 'abdominals', 'traps', 'lower_back', 'neck'],
    },
    {
      id: 'lower',
      name: 'Tren inferior',
      figure: 'lower_region',
      hint: 'Cuádriceps, glúteos, isquios, gemelos',
      keys: ['quadriceps', 'glutes', 'hamstrings', 'adductors', 'abductors', 'calves'],
    },
    {
      id: 'other',
      name: 'Otros',
      figure: 'full_body',
      hint: 'Cuerpo completo, cardio y otros',
      keys: ['full_body', 'cardio', 'other'],
    },
  ];
  const equipment = {
    barbell: 'Barra', dumbbell: 'Mancuerna', machine: 'Máquina', none: 'Libre',
    suspension: 'Banda de suspensión', plate: 'Disco', kettlebell: 'Pesa Rusa',
    resistance_band: 'Bandas de Resistencia', other: 'Otro',
  };
  const synonyms = {
    romanian: 'RDL', shoulderPress: 'OHP', pushup: 'lagartijas', reverseFly: 'pájaros en máquina',
    splitSquat: 'búlgaras', thrust: 'empuje de cadera', deadlift: 'peso muerto convencional',
  };
  const omit = new Set('a al de del el la los las en con por the of'.split(' '));
  const terms = {
    mancuernas: 'mancuerna', dumbbells: 'dumbbell', barras: 'barra', poleas: 'polea',
    pesas: 'pesa', rusas: 'rusa', bandas: 'banda', discos: 'disco', maquinas: 'maquina',
    flexiones: 'flexion', extensiones: 'extension', dominadas: 'dominada', elevaciones: 'elevacion',
    piernas: 'pierna', brazos: 'brazo', hombros: 'hombro', sentadillas: 'sentadilla',
    zancadas: 'zancada', abdominales: 'abdominal', jalones: 'jalon', bulgaras: 'bulgara',
    remos: 'remo', fondos: 'fondo', curls: 'curl', aperturas: 'apertura', laterales: 'lateral', banco: 'banca',
  };

  function normalize(value) {
    const words = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\b(pull|chin|push)[ -]?ups?\b/g, '$1 up')
      .replace(/\b(pull|push)[ -]down\b/g, '$1down')
      .split(/[^a-z0-9]+/).filter(Boolean);
    return words.filter(t => words.length === 1 || !omit.has(t))
      .map(t => Object.hasOwn(terms, t) ? terms[t] : t).join(' ');
  }

  const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
  let index = [];

  function rebuildIndex() {
    index = Object.entries(FormaExercises).map(([id, details]) => {
      const name = normalize(details.name);
      const titles = [name, ...(details.aliases ?? []).map(normalize)];
      if (synonyms[id]) titles.push(normalize(synonyms[id]));
      const area = normalize(details.group);
      const zone = details.muscle === 'forearms' ? '' : area.split(' y ')[0];
      const groups = (details.muscles ?? [details.muscle]).flatMap(key => [key, muscles[key], muscleAliases[key]]);
      const tags = normalize([zone, ...groups, ...(details.equipment ?? []).map(key => equipment[key])].join(' ')).split(' ');
      const words = [...new Set([...titles.join(' ').split(' '), ...tags])];
      return { id, details, name, titles, words, area, tags };
    }).sort((a, b) => collator.compare(a.details.name, b.details.name));
  }
  rebuildIndex();

  function find(query = '', group = '', analysis = false, material = '') {
    const text = normalize(query);
    const tokens = text.split(' ');
    const matches = [];
    for (const { id, details, name, titles, words, area, tags } of index) {
      if (group && details.group !== group && !details.muscles.includes(group)) continue;
      if (material && !details.equipment.includes(material)) continue;
      if (analysis && details.observe) continue;
      if (text && text !== area && !tokens.every(t => words.some(word => word.startsWith(t)))) continue;
      const rank = !text || name === text ? 0 : titles.includes(text) ? 1 :
        area === text || tags.includes(text) ? 2 : name.startsWith(text) ? 3 :
        tokens.every(t => name.includes(t)) ? 4 : titles.some(title => title.includes(text)) ? 5 : 6;
      matches.push({ id, rank });
    }
    return matches.sort((a, b) => a.rank - b.rank).map(match => match.id);
  }

  // Orden de las figuras en assets/muscles-x.png (6 columnas y 4 filas).
  const figureKeys = [
    'all', 'upper_region', 'lower_region', 'chest', 'shoulders', 'biceps',
    'triceps', 'forearms', 'abdominals', 'traps', 'upper_back', 'lats',
    'lower_back', 'neck', 'quadriceps', 'hamstrings', 'glutes', 'adductors',
    'abductors', 'calves', 'full_body', 'cardio', 'other',
  ];

  function musclePosition(key) {
    const index = Math.max(0, figureKeys.indexOf(key));
    return `${(index % 6) * 20}% ${(Math.floor(index / 6) * 100) / 3}%`;
  }

  // Cuadrícula 8 × 7 de miniaturas en assets/exercises-x.png (56 arquetipos).
  const thumbCols = 8;
  const thumbRows = 7;
  const thumbKeys = [
    'bench_barbell', 'bench_dumbbell', 'incline_press', 'decline_press', 'chest_machine', 'chest_fly', 'pushup', 'dip_chest',
    'pullup', 'pulldown', 'seated_row', 'bent_row', 'straight_arm', 'pullover', 'face_pull', 'shrug',
    'overhead_press', 'lateral_raise', 'front_raise', 'reverse_fly', 'upright_row', 'bicep_curl', 'scott_curl', 'incline_curl',
    'tricep_pushdown', 'tricep_overhead', 'skullcrusher', 'tricep_kickback', 'dip_triceps', 'wrist_curl', 'lower_back_ext', 'neck_curl',
    'squat', 'lunge', 'step_up', 'leg_press', 'leg_extension', 'leg_curl', 'prone_curl', 'calf_raise',
    'deadlift', 'rdl', 'hip_thrust', 'glute_bridge', 'hip_abduction', 'hip_adduction', 'crunch', 'hang_raise',
    'plank', 'cardio_run', 'olympic_full', 'carry_full', 'bench_close_triceps', 'pallof', 'cable_curl', 'glute_kickback',
  ];
  const thumbIndex = new Map(thumbKeys.map((key, i) => [key, i]));

  function thumbKeyFor(details, preferredMaterial = '') {
    if (!details) return 'olympic_full';
    const name = normalize(details.name);
    const { pose, muscle, equipment: gear = [] } = details;
    const onlyDumbbell = gear.length === 1 && gear[0] === 'dumbbell';
    const preferDumbbell = preferredMaterial === 'dumbbell' || onlyDumbbell;

    switch (pose) {
      case 'bench': return preferDumbbell ? 'bench_dumbbell' : 'bench_barbell';
      case 'flat':
        if (muscle === 'triceps') return 'bench_close_triceps';
        return preferDumbbell ? 'bench_dumbbell' : 'bench_barbell';
      case 'incline': return 'incline_press';
      case 'decline': return 'decline_press';
      case 'chest': return 'chest_machine';
      case 'fly': return 'chest_fly';
      case 'pushup': return 'pushup';
      case 'dip': return muscle === 'triceps' ? 'dip_triceps' : 'dip_chest';
      case 'pullup': return 'pullup';
      case 'pulldown': return 'pulldown';
      case 'row': return 'seated_row';
      case 'bentRow': return 'bent_row';
      case 'straightArm': return 'straight_arm';
      case 'pullover': return 'pullover';
      case 'facePull': return 'face_pull';
      case 'overhead': return 'overhead_press';
      case 'lateral': return 'lateral_raise';
      case 'frontRaise': return 'front_raise';
      case 'reverse': return 'reverse_fly';
      case 'upright': return 'upright_row';
      case 'curl':
        return name.includes('polea') || gear.includes('machine') ? 'cable_curl' : 'bicep_curl';
      case 'cableCurl': return 'cable_curl';
      case 'scott': return 'scott_curl';
      case 'inclineCurl': return 'incline_curl';
      case 'pushdown': return 'tricep_pushdown';
      case 'overheadExtension': return 'tricep_overhead';
      case 'skull': return 'skullcrusher';
      case 'kickback': return 'tricep_kickback';
      case 'wrist':
      case 'wristCurl': return 'wrist_curl';
      case 'squat': return 'squat';
      case 'pendulum':
        if (muscle === 'full_body') return 'olympic_full';
        return name.includes('prensa') ? 'leg_press' : 'squat';
      case 'lunge': return 'lunge';
      case 'stepUp': return 'step_up';
      case 'legPress': return 'leg_press';
      case 'legExtension': return 'leg_extension';
      case 'legCurl':
      case 'standingCurl': return 'leg_curl';
      case 'proneCurl': return 'prone_curl';
      case 'calf':
      case 'donkey': return 'calf_raise';
      case 'deadlift': return 'deadlift';
      case 'hinge': return muscle === 'lower_back' ? 'lower_back_ext' : 'rdl';
      case 'thrust': return 'hip_thrust';
      case 'bridge': return 'glute_bridge';
      case 'adduction': return muscle === 'abductors' ? 'hip_abduction' : 'hip_adduction';
      case 'crunch':
      case 'floorCrunch':
      case 'situp':
      case 'legRaise': return 'crunch';
      case 'hangRaise': return 'hang_raise';
      case 'pallof': return muscle === 'shoulders' ? 'overhead_press' : 'pallof';
      default: break;
    }

    // Ejercicios en medición libre ('observe'): clasificación por movimiento y músculo objetivo.
    switch (muscle) {
      case 'cardio': return 'cardio_run';
      case 'traps': return 'shrug';
      case 'neck': return 'neck_curl';
      case 'forearms': return 'wrist_curl';
      case 'lower_back': return 'lower_back_ext';
      case 'abductors': return 'hip_abduction';
      case 'adductors': return 'hip_adduction';
      case 'biceps': return name.includes('polea') ? 'cable_curl' : 'bicep_curl';
      case 'triceps': return 'tricep_overhead';
      case 'chest': return name.includes('flexion') ? 'pushup' : 'chest_fly';
      case 'lats': return 'pullup';
      case 'upper_back':
        return name.includes('dominada') || name.includes('suspension barra') ? 'pullup' : 'bent_row';
      case 'shoulders':
        if (name.includes('inversa') || name.includes(' y ')) return 'reverse_fly';
        if (name.includes('frontal')) return 'front_raise';
        if (name.includes('plancha')) return 'pushup';
        return 'overhead_press';
      case 'quadriceps':
        if (name.includes('zancada')) return 'lunge';
        if (name.includes('cajon')) return 'step_up';
        return 'squat';
      case 'hamstrings': return 'prone_curl';
      case 'glutes':
        if (name.includes('puente')) return 'glute_bridge';
        if (name.includes('abduccion') || name.includes('almeja') || name.includes('lateral')) return 'hip_abduction';
        if (name.includes('hiperextension')) return 'lower_back_ext';
        return 'glute_kickback';
      case 'abdominals':
        if (name.includes('plancha') || name.includes('rueda') || name.includes('spiderman')) return 'plank';
        if (name.includes('barra') || name.includes('rodillas codos') || name.includes('l sit')) return 'hang_raise';
        if (name.includes('giro') || name.includes('rotacion') || name.includes('flexion lateral')) return 'pallof';
        return 'crunch';
      case 'full_body':
        if (name.includes('paseo') || name.includes('trineo') || name.includes('oso')) return 'carry_full';
        if (name.includes('encogimiento')) return 'shrug';
        if (name.includes('muscle up') || name.includes('front lever')) return 'pullup';
        if (name.includes('escaladores') || name.includes('skipping') || name.includes('saltos tijera')) return 'cardio_run';
        if (name.includes('peso muerto')) return 'deadlift';
        if (name.includes('sentadilla')) return 'squat';
        if (name.includes('yoga') || name.includes('pilates') || name.includes('perro') || name.includes('calentamiento')) return 'plank';
        return 'olympic_full';
      default:
        return 'lunge';
    }
  }

  function exerciseThumb(id, preferredMaterial = '') {
    const details = FormaExercises[id];
    if (details?.custom) {
      return {
        key: details.photo ? 'custom-photo-' + id : 'custom-default',
        image: details.photo || globalThis.FormaCustomExercises?.defaultImage || 'assets/custom-exercise-default.svg',
        position: 'center',
      };
    }
    const key = thumbKeyFor(details, preferredMaterial);
    const idx = thumbIndex.get(key) ?? 0;
    const col = idx % thumbCols;
    const row = Math.floor(idx / thumbCols);
    return {
      key,
      col,
      row,
      position: `${(col * 100) / (thumbCols - 1)}% ${(row * 100) / (thumbRows - 1)}%`,
    };
  }

  function applyThumb(el, id, preferredMaterial = '') {
    if (!el) return null;
    const thumb = exerciseThumb(id, preferredMaterial);
    if (thumb.image) {
      el.classList.add('custom-thumb');
      el.dataset.thumb = thumb.key;
      el.style.backgroundImage = 'url("' + thumb.image.replace(/"/g, '%22') + '")';
      el.style.backgroundPosition = 'center';
    } else {
      el.classList.remove('custom-thumb');
      el.dataset.thumb = thumb.key;
      el.style.backgroundImage = '';
      el.style.backgroundPosition = thumb.position;
    }
    return thumb;
  }

  return { find, rebuildIndex, muscles, muscleSections, equipment, figureKeys, musclePosition, thumbKeys, exerciseThumb, applyThumb };
})();
