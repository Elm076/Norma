// Índice local. La puntuación distingue el nombre visible, los títulos de Hevy
// y las coincidencias que necesitan el grupo muscular para completar la consulta.
globalThis.FormaSearch = (() => {
  const muscles = {
    chest: 'Pectorales', lats: 'Dorsales', traps: 'Trapecios', lower_back: 'Lumbares',
    upper_back: 'Espalda alta', biceps: 'Bíceps', forearms: 'Antebrazos',
    quadriceps: 'Cuádriceps', hamstrings: 'Isquiotibiales femorales', calves: 'Gemelos pantorrillas',
    glutes: 'Glúteos', abductors: 'Abductores', adductors: 'Aductores', abdominals: 'Abdomen core',
  };
  const synonyms = {
    romanian: 'RDL', shoulderPress: 'OHP', pushup: 'lagartijas', reverseFly: 'pájaros en máquina',
    splitSquat: 'búlgaras', thrust: 'empuje de cadera', deadlift: 'peso muerto convencional',
  };
  const omit = new Set('a al de del el la los las en con por the of'.split(' '));
  const terms = {
    mancuernas: 'mancuerna', dumbbells: 'dumbbell', barras: 'barra', poleas: 'polea',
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
  const index = Object.entries(FormaExercises).map(([id, details]) => {
    const name = normalize(details.name);
    const titles = [name, ...details.aliases.map(normalize)];
    if (synonyms[id]) titles.push(normalize(synonyms[id]));
    const area = normalize(details.group);
    const zone = details.muscle === 'forearms' ? '' : area.split(' y ')[0];
    const tags = normalize([zone, details.muscle, muscles[details.muscle]].join(' ')).split(' ');
    const words = [...new Set([...titles.join(' ').split(' '), ...tags])];
    return { id, details, name, titles, words, area, tags };
  }).sort((a, b) => collator.compare(a.details.name, b.details.name));

  function find(query = '', group = '', analysis = false) {
    const text = normalize(query);
    const tokens = text.split(' ');
    const matches = [];
    for (const { id, details, name, titles, words, area, tags } of index) {
      if ((group && details.group !== group) || (analysis && details.observe)) continue;
      if (text && text !== area && !tokens.every(t => words.some(word => word.startsWith(t)))) continue;
      const rank = !text || name === text ? 0 : titles.includes(text) ? 1 :
        area === text || tags.includes(text) ? 2 : name.startsWith(text) ? 3 :
        tokens.every(t => name.includes(t)) ? 4 : titles.some(title => title.includes(text)) ? 5 : 6;
      matches.push({ id, rank });
    }
    return matches.sort((a, b) => a.rank - b.rank).map(match => match.id);
  }

  return { find };
})();
