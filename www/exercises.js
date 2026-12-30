// Referencias visuales para el PoC. Cada recorrido va desde la posición inicial
// hasta el extremo de la repetición. La fase de regreso completa el ciclo.
globalThis.FormaExercises = (() => {
  const elbow = { joint: 'Codo', landmarks: [11, 13, 15], trace: [15, 16] };
  const knee = { joint: 'Rodilla', landmarks: [23, 25, 27], trace: [23, 24] };
  const hip = { joint: 'Cadera', landmarks: [11, 23, 25], trace: [11, 12] };
  const shoulder = { joint: 'Hombro', landmarks: [23, 11, 13], trace: [13, 14] };
  const ankle = { joint: 'Tobillo', landmarks: [25, 27, 31], trace: [27, 28] };
  const wrist = { joint: 'Muñeca', landmarks: [13, 15, 19], trace: [19, 20] };
  const neck = { joint: 'Cuello', landmarks: [7, 11, 23], trace: [7, 8] };
  const arms = { joint: 'Apertura', span: [15, 16, 11, 12], trace: [15, 16] };
  const legs = { joint: 'Apertura', span: [25, 26, 23, 24], trace: [25, 26] };

  const patterns = {
    chest: { ...elbow, range: [160, 85], view: 'De perfil, a la altura del pecho',
      setup: 'Deja visibles el hombro, el codo y la muñeca del mismo lado. Sitúa el móvil fuera del recorrido de la máquina.',
      start: 'Empieza con los brazos extendidos y acerca las manos al pecho.' },
    incline: { ...elbow, range: [160, 85], view: 'De perfil, junto al banco',
      setup: 'Encuadra el respaldo inclinado y el brazo más cercano, desde el hombro hasta la mano.',
      start: 'Empieza con los brazos extendidos sobre el pecho.' },
    fly: { ...arms, range: [2.8, 0.55], view: 'De frente, a la altura del pecho',
      setup: 'Encuadra ambos hombros y las dos manos durante todo el cruce.',
      start: 'Empieza con los brazos abiertos y acerca las manos.' },
    pushup: { ...elbow, range: [160, 85], trace: [11, 12], view: 'De perfil, cerca del suelo',
      setup: 'Coloca el móvil a un lado y encuadra hombro, codo, muñeca y tronco.',
      start: 'Empieza en plancha con los brazos extendidos.' },
    dip: { ...elbow, range: [160, 90], trace: [11, 12], view: 'De perfil, junto a las paralelas',
      setup: 'Mantén visibles el hombro, el codo y la muñeca por encima de la paralela más cercana.',
      start: 'Empieza arriba con los brazos extendidos.' },
    overhead: { ...elbow, range: [85, 165], view: 'De frente, a la altura del pecho',
      setup: 'Deja espacio encima de la cabeza para ver hombros, codos y manos al extender los brazos.',
      start: 'Empieza con las manos a la altura de los hombros y empuja hacia arriba.' },
    lateral: { ...shoulder, range: [12, 90], view: 'De frente, a la altura del pecho',
      setup: 'Incluye caderas, hombros y codos. Deja espacio a ambos lados para abrir los brazos.',
      start: 'Empieza con los brazos junto al cuerpo y elévalos a los lados.' },
    reverse: { ...arms, range: [0.8, 2.8], view: 'Desde atrás, a la altura del pecho',
      setup: 'Centra los hombros. Las dos muñecas deben verse al abrir y al cerrar los brazos.',
      start: 'Empieza con las manos próximas y abre los brazos.' },
    pullup: { ...elbow, range: [160, 70], trace: [11, 12], view: 'De frente, con la barra visible',
      setup: 'Encuadra la barra, las manos, los codos y los hombros desde la suspensión hasta la subida.',
      start: 'Empieza colgado con los brazos extendidos.' },
    pulldown: { ...elbow, range: [160, 75], view: 'De frente, con el agarre visible',
      setup: 'Incluye las manos en la posición alta, los codos y el torso. Evita que la polea tape los brazos.',
      start: 'Empieza con los brazos arriba y lleva el agarre al pecho.' },
    row: { ...elbow, range: [160, 75], view: 'De perfil, junto al asiento',
      setup: 'Encuadra el brazo que trabaja. Deja visibles hombro, codo y muñeca incluso al llevar el codo atrás.',
      start: 'Empieza con el brazo extendido y tira hacia el torso.' },
    bentRow: { ...elbow, range: [160, 75], view: 'De perfil, a la altura de la cadera',
      setup: 'Encuadra el tronco inclinado y el brazo más cercano. Deja el codo visible al tirar.',
      start: 'Empieza con los brazos extendidos hacia el suelo.' },
    curl: { ...elbow, range: [155, 60], view: 'De perfil, a la altura del codo',
      setup: 'Sitúa de lado el brazo que trabaja. Encuadra hombro, codo y muñeca durante la flexión.',
      start: 'Empieza con el codo extendido y acerca la mano al hombro.' },
    pushdown: { ...elbow, range: [85, 165], view: 'De perfil, junto a la polea',
      setup: 'Deja el brazo más cercano entre el móvil y el cable. Mantén visibles hombro, codo y muñeca.',
      start: 'Empieza con los codos flexionados y extiéndelos hacia abajo.' },
    overheadExtension: { ...elbow, range: [80, 165], view: 'De perfil, con las manos visibles',
      setup: 'Incluye el hombro, el codo elevado y la mano detrás de la cabeza y en la extensión.',
      start: 'Empieza con los codos flexionados sobre la cabeza.' },
    wrist: { ...wrist, range: [170, 135], view: 'De perfil, cerca de la mano',
      setup: 'Acerca la cámara hasta ver el codo, la muñeca y el índice de perfil. El agarre puede ocultar los dedos y reducir la precisión.',
      start: 'Alinea la mano con el antebrazo antes de mover la muñeca.' },
    hinge: { ...hip, range: [165, 85], view: 'De perfil, a la altura de la cadera',
      setup: 'Incluye el cuerpo entero y deja visibles el hombro, la cadera y la rodilla del mismo lado.',
      start: 'Empieza de pie y flexiona la cadera.' },
    thrust: { ...hip, range: [95, 165], trace: [23, 24], view: 'De perfil, junto al banco',
      setup: 'Encuadra el hombro apoyado, la cadera y la rodilla. Evita que los discos oculten la cadera.',
      start: 'Empieza con la cadera abajo y elévala.' },
    legPress: { ...knee, range: [155, 85], trace: [25, 26], view: 'De perfil, junto a la prensa',
      setup: 'Encuadra la cadera, la rodilla y el tobillo del mismo lado, sin que la estructura los tape.',
      start: 'Empieza con las piernas extendidas y acerca las rodillas.' },
    lunge: { ...knee, range: [160, 90], view: 'De perfil, junto a la pierna adelantada',
      setup: 'Deja la pierna adelantada cerca de la cámara. Usa la misma pierna durante la serie.',
      start: 'Empieza arriba con los pies separados en posición de zancada.' },
    pendulum: { ...knee, range: [160, 90], view: 'De perfil, junto a la plataforma',
      setup: 'Encuadra cadera, rodilla y tobillo de una pierna durante todo el arco de la máquina.',
      start: 'Empieza en la posición alta de la prensa.' },
    legExtension: { ...knee, range: [90, 165], trace: [27, 28], view: 'De perfil, a la altura de la rodilla',
      setup: 'Incluye cadera, rodilla y tobillo de una pierna. Deja espacio delante del asiento.',
      start: 'Empieza con las rodillas flexionadas y extiende las piernas.' },
    legCurl: { ...knee, range: [160, 85], trace: [27, 28], view: 'De perfil, a la altura de la rodilla',
      setup: 'Encuadra cadera, rodilla y tobillo. Comprueba que el rodillo deja visible el tobillo.',
      start: 'Empieza con las piernas extendidas y flexiona las rodillas.' },
    calf: { ...ankle, range: [95, 120], view: 'De perfil, cerca de los pies',
      setup: 'Encuadra la rodilla, el tobillo y la punta del pie. Coloca el móvil cerca del suelo.',
      start: 'Empieza con los talones abajo y elévalos.' },
    adduction: { ...legs, range: [1.9, 0.8], view: 'De frente, a la altura del asiento',
      setup: 'Incluye las dos caderas y las dos rodillas, con el móvil centrado frente al asiento.',
      start: 'Empieza con las piernas separadas y acerca las rodillas.' },
    crunch: { ...hip, range: [135, 75], view: 'De perfil, junto a la polea',
      setup: 'Incluye hombro, cadera y rodilla. Se observa el cierre del torso respecto al muslo.',
      start: 'Empieza con el torso elevado y acerca el pecho a las rodillas.' },
  };

  Object.assign(patterns, {
    bench: {
      goals: ['Pectoral', 'Tríceps'], variants: ['Agarre medio', 'Agarre cerrado'],
      icons: ['chest', 'triceps'], view: 'Desde los pies del banco',
      setup: 'Centra el móvil a los pies del banco, ligeramente elevado. Deja visibles ambos hombros, codos y muñecas durante todo el recorrido.',
      start: 'Empieza con las manos arriba.', metric: 'Agarre / hombros', joint: 'Codo',
      moments: ['Hombro', 'Codo'], trace: [15, 16],
    },
    squat: {
      goals: ['Cuádriceps', 'Glúteos'], variants: ['Énfasis en rodilla', 'Énfasis en cadera'],
      icons: ['quads', 'glutes'], view: 'De perfil, a la altura de la cadera',
      setup: 'Coloca el móvil de perfil y nivelado, a la altura de la cadera. Encuadra el cuerpo entero, desde los hombros hasta los pies.',
      start: 'Empieza de pie, de perfil.', metric: 'Tronco − tibia', joint: 'Rodilla',
      moments: ['Rodilla', 'Cadera'], trace: [23, 24],
    },
    flat: { ...patterns.chest, view: 'De perfil, junto al banco',
      setup: 'Encuadra el hombro, el codo y la muñeca del mismo lado durante el press.' },
    decline: { ...patterns.incline, setup: 'Encuadra el banco declinado y el brazo más cercano durante todo el press.' },
    seatedOverhead: { ...patterns.overhead, pose: 'overhead', seated: true },
    seatedLateral: { ...patterns.lateral, pose: 'lateral', seated: true },
    lateralHold: { ...patterns.lateral, pose: 'lateral', hold: true, goals: ['A 90°', 'A 60°'],
      variants: ['75° a 105°', '45° a 75°'], metric: 'Tiempo',
      start: 'Eleva los brazos y mantén el ángulo elegido.' },
    scott: patterns.curl,
    inclineCurl: patterns.curl,
    cableCurl: patterns.curl,
    wristCurl: patterns.wrist,
    donkey: patterns.calf,
    deadlift: patterns.hinge,
    rack: { ...patterns.hinge, pose: 'deadlift', range: [165, 115] },
    squatRange: { ...patterns.legPress, pose: 'pendulum', range: [160, 90], trace: [23, 24],
      view: 'De perfil, a la altura de la cadera',
      setup: 'Incluye la cadera, la rodilla y el tobillo del lado visible durante toda la sentadilla.',
      start: 'Empieza de pie. Baja y vuelve a la posición inicial.' },
    stepUp: { ...knee, range: [90, 160], view: 'De perfil, junto al cajón',
      setup: 'Encuadra la pierna apoyada en el cajón. Mantén el mismo lado hacia el móvil durante la serie.',
      start: 'Empieza con el pie en el cajón y la rodilla flexionada.' },
    proneCurl: { ...patterns.legCurl, view: 'De perfil, junto al banco' },
    standingCurl: { ...patterns.legCurl, view: 'De perfil, junto a la pierna activa' },
    abduction: { ...patterns.adduction, pose: 'adduction', range: [0.8, 1.9],
      start: 'Empieza con las rodillas juntas y sepáralas.' },
    bridge: { ...patterns.thrust, range: [125, 170], view: 'De perfil, cerca del suelo',
      setup: 'Mantén visibles hombro, cadera y rodilla desde el suelo hasta la posición alta.' },
    frontRaise: { ...shoulder, range: [10, 90], view: 'De perfil, a la altura del hombro',
      setup: 'Encuadra cadera, hombro y codo del brazo más cercano.',
      start: 'Empieza con los brazos abajo y elévalos por delante.' },
    straightArm: { ...shoulder, range: [145, 15], view: 'De perfil, junto a la máquina',
      setup: 'Deja visibles la cadera, el hombro y el codo durante todo el arco.',
      start: 'Empieza con los brazos elevados y bájalos hacia el cuerpo.' },
    pullover: { ...shoulder, range: [90, 155], view: 'De perfil, junto al banco',
      setup: 'Encuadra el hombro, la cadera y el codo al llevar el brazo hacia atrás.',
      start: 'Empieza con los brazos sobre el pecho.' },
    skull: { ...elbow, range: [160, 85], view: 'De perfil, junto al banco',
      setup: 'Encuadra hombro, codo y mano durante la flexión del codo.',
      start: 'Empieza con los brazos extendidos sobre el pecho.' },
    kickback: { ...elbow, range: [90, 165], view: 'De perfil, junto al brazo activo',
      setup: 'Incluye el hombro, el codo y la mano durante la extensión hacia atrás.',
      start: 'Empieza con el codo flexionado.' },
    upright: { ...elbow, range: [160, 60], view: 'De frente, con el torso visible',
      setup: 'Deja espacio para que los codos se vean durante la subida.',
      start: 'Empieza con las manos abajo y eleva los codos.' },
    facePull: { ...elbow, range: [160, 80], view: 'De perfil, junto a la polea',
      setup: 'Mantén el codo visible al acercar el agarre a la cara.',
      start: 'Empieza con los brazos extendidos hacia la polea.' },
    pallof: { ...elbow, range: [80, 165], view: 'De perfil, junto al brazo activo',
      setup: 'Deja visibles el hombro, el codo y la muñeca durante el empuje.',
      start: 'Empieza con el codo flexionado y extiende el brazo.' },
    floorCrunch: { ...hip, range: [125, 95], view: 'De perfil, junto al tronco',
      setup: 'Incluye el hombro, la cadera y la rodilla del mismo lado.',
      start: 'Empieza con la espalda apoyada y eleva el torso.' },
    situp: { ...hip, range: [125, 50], view: 'De perfil, cerca del suelo',
      setup: 'Incluye el hombro, la cadera y la rodilla durante la incorporación.',
      start: 'Empieza tumbado y eleva el tronco.' },
    legRaise: { ...hip, range: [165, 90], trace: [25, 26], view: 'De perfil, cerca del suelo',
      setup: 'Encuadra hombro, cadera y rodilla durante toda la elevación.',
      start: 'Empieza tumbado con las piernas abajo.' },
    hangRaise: { ...hip, range: [165, 90], trace: [25, 26], view: 'De perfil, a la altura de la cadera',
      setup: 'Incluye el torso y los muslos al elevar las piernas.',
      start: 'Empieza con los muslos en vertical.' },
  });
  patterns.highRaise = { ...patterns.frontRaise, pose: 'frontRaise', range: [10, 155] };

  const groups = {
    chest: 'Pecho', shoulders: 'Hombros', upper_back: 'Espalda', lower_back: 'Espalda',
    lats: 'Espalda', traps: 'Espalda', biceps: 'Bíceps y antebrazos', forearms: 'Bíceps y antebrazos',
    triceps: 'Tríceps', abdominals: 'Abdominales', neck: 'Cuello', full_body: 'Cuerpo completo',
    cardio: 'Cardio', other: 'Otros', quadriceps: 'Piernas y glúteos', hamstrings: 'Piernas y glúteos',
    calves: 'Piernas y glúteos', glutes: 'Piernas y glúteos', abductors: 'Piernas y glúteos',
    adductors: 'Piernas y glúteos',
  };

  // Para actividades sin un ciclo de referencia se observa una articulación,
  // sin inferir repeticiones ni asignar una puntuación al movimiento.
  function observe(group) {
    const joints = group === 'Cuello' ? [neck, shoulder] :
      group === 'Piernas y glúteos' || group === 'Cardio' ? [knee, hip] :
      group === 'Bíceps y antebrazos' ? [elbow, wrist] :
      ['Abdominales', 'Cuerpo completo', 'Otros'].includes(group) ? [hip, shoulder] : [shoulder, elbow];
    return {
      observe: true, joints, trace: [...new Set(joints.flatMap(j => j.trace))],
      goals: joints.map(j => j.joint), variants: ['Ángulo libre', 'Ángulo libre'],
      icons: ['focus', 'focus'], view: 'De perfil, con la articulación visible',
      setup: group === 'Cuello' ? 'Encuadra de perfil la oreja, el hombro y la cadera. El ángulo de cuello usa esos tres puntos como referencia.' :
        'Coloca el móvil de lado. Encuadra el cuerpo y deja visible la articulación que quieres observar.',
      start: 'Elige una articulación para ver el ángulo y sus valores mínimo y máximo.',
    };
  }

  // Desde la posición inicial indicada, estos patrones vencen la carga al volver.
  // El sentido vertical del punto seguido varía según el ejercicio y la cámara.
  const eccentricFirst = new Set([
    'bench', 'flat', 'incline', 'decline', 'chest', 'skull', 'pullover', 'pushup', 'dip',
    'squat', 'pendulum', 'lunge', 'legPress', 'hinge', 'deadlift',
  ]);

  globalThis.FormaExerciseHelpers = {
    groupForMuscle: muscle => groups[muscle] || 'Otros',
    observeForGroup: group => observe(group),
  };

  return Object.fromEntries(FormaHevy.map(({ key, name, muscle, alternateMuscles = [], equipment, pattern, load, templates, aliases }) => {
    const id = key ?? templates[0][0];
    const group = groups[muscle];
    const config = pattern === 'observe' ? observe(group) : patterns[pattern];
    const details = {
      name, group, muscle, muscles: [muscle, ...alternateMuscles], equipment, load, pose: pattern, metric: 'Recorrido',
      goals: ['Recorrido', 'Ritmo'], variants: ['Al menos 90 %', 'Mín. 2,5 s'],
      aliases: [...(aliases ?? []), ...(templates ?? []).flatMap(([, en, es]) => [en, es])],
      ...config,
    };
    if (!details.observe && !details.hold) details.eccentricFirst = eccentricFirst.has(details.pose);
    return [id, details];
  }));
})();
