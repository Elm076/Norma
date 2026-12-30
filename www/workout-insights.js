globalThis.FormaInsights = (() => {
  // Secundarios de las plantillas públicas de Hevy, unidos sin duplicar variantes.
  // Los movimientos personalizados sin plantilla siguen su equivalente en el catálogo.
  const secondary = {
    '29083183': ['biceps', 'forearms', 'upper_back'], // Dominadas supinas
    '67280085': ['chest', 'triceps', 'upper_back'], // Pullover
    '99507114': ['hamstrings', 'lats', 'lower_back', 'quadriceps', 'traps', 'upper_back'], // Peso muerto con banda
    'F8356514': ['forearms'], // Elevación de piernas en barra
    '08590920': ['forearms'], // Elevación de rodillas en barra
    '923874CA': ['biceps', 'chest', 'forearms', 'shoulders', 'traps', 'upper_back'], // Giro landmine de 180°
    '6D54A050': ['triceps'], // L-sit
    'B94E35E1': ['forearms'], // Pies a la barra
    '99B49684': ['triceps'], // Plancha inversa
    'CC55119B': ['chest', 'shoulders', 'triceps'], // Press Pallof en polea
    '123EE239': ['forearms'], // Curl Zottman
    '9283ABD5': ['forearms'], // Curl con disco
    '1FF4097B': ['forearms'], // Curl concentrado invertido
    '72297E8C': ['forearms'], // Curl de camarero
    '234897AB': ['forearms'], // Curl en polea con cuerda
    '112FC6B7': ['forearms'], // Curl invertido
    '9F48F858': ['forearms'], // Curl invertido en polea
    'hammer': ['forearms'], // Curl martillo
    '1D4B3D6B': ['forearms'], // Curl martillo con banda
    '32C4D4A2': ['forearms'], // Curl martillo cruzado
    '36E8F14E': ['forearms'], // Curl martillo en polea
    'C01F58D1': ['forearms'], // Curl martillo inclinado sentado
    '942BAD12': ['forearms'], // Curl pinwheel
    'D4A2FE7E': ['lats', 'shoulders', 'upper_back'], // Alrededor del mundo
    'pushup': ['shoulders', 'triceps'], // Flexiones
    '947DAC23': ['shoulders', 'triceps'], // Flexiones con agarre cerrado
    '19372ABC': ['shoulders', 'triceps'], // Flexiones con lastre
    '10D76E8F': ['shoulders', 'triceps'], // Flexiones con palmada
    'B74A95BB': ['shoulders', 'triceps'], // Flexiones de rodillas
    'C43825EA': ['shoulders', 'triceps'], // Flexiones declinadas
    '31436F5D': ['abdominals', 'shoulders', 'triceps'], // Flexiones en plancha
    '39C99849': ['shoulders', 'triceps'], // Flexiones inclinadas
    'B140095E': ['shoulders', 'triceps'], // Flexión a una mano
    'AEA56BDC': ['shoulders', 'triceps'], // Flexión en anillas
    '51A0EDAA': ['shoulders', 'triceps'], // Fondos en anillas
    'dip': ['shoulders', 'triceps'], // Fondos en paralelas
    'E9E4089F': ['shoulders', 'triceps'], // Fondos en paralelas asistidos
    '29472BE1': ['shoulders', 'triceps'], // Fondos en paralelas con lastre
    '9373FSD1': ['shoulders', 'triceps'], // Press Svend
    '982734D4': ['shoulders', 'triceps'], // Press con disco
    'bench': ['shoulders', 'triceps'], // Press de banca
    'E644F828': ['shoulders', 'triceps'], // Press de banca con agarre abierto
    '867AC3B6': ['shoulders', 'triceps'], // Press de banca con pies elevados
    'convergingPress': ['shoulders', 'triceps'], // Press de banca convergente
    'DA0F0470': ['shoulders', 'triceps'], // Press de banca declinado
    'smith': ['shoulders', 'triceps'], // Press de banca en multipower
    '99C1F2AD': ['shoulders', 'triceps'], // Press de banca en polea
    'incline': ['shoulders', 'triceps'], // Press de banca inclinado
    'F72FA239': ['shoulders', 'triceps'], // Press de compresión
    'EAC7D9C5': ['shoulders', 'triceps'], // Press de pecho con banda
    '7EB3F7C3': ['shoulders', 'triceps'], // Press de pecho en máquina
    'isoPress': ['shoulders', 'triceps'], // Press de pecho isolateral
    'D53F2886': ['shoulders', 'triceps'], // Press de suelo
    'FFC106CB': ['shoulders', 'triceps'], // Press declinado en multipower
    'FAF31231': ['shoulders', 'triceps'], // Press declinado en máquina
    'BE89C631': ['shoulders', 'triceps'], // Press hexagonal
    '3A6FA3D1': ['shoulders', 'triceps'], // Press inclinado en multipower
    'FBF92739': ['shoulders', 'triceps'], // Press inclinado en máquina
    'machinePress': ['shoulders', 'triceps'], // Press plano en máquina de placas
    '0E4523F4': ['shoulders'], // Rodillo de antebrazos
    '9B13BA4B': ['traps'], // Tirón alto con pesa rusa
    'BD0AD077': ['hamstrings', 'shoulders'], // Bird dog
    'EC02979E': ['abductors'], // Caminata lateral con banda elástica
    'DC59D143': ['abductors'], // Elevaciones laterales de pierna
    'F6948F17': ['hamstrings'], // Frog pumps con peso
    'thrust': ['adductors', 'hamstrings', 'quadriceps'], // Hip thrust
    '487B3755': ['hamstrings', 'quadriceps'], // Hip thrust a una pierna
    'D1CD146F': ['hamstrings', 'quadriceps'], // Hip thrust a una pierna con peso
    '291ABA92': ['adductors', 'hamstrings', 'quadriceps'], // Hip thrust en multipower
    '68CE0B9B': ['adductors', 'hamstrings', 'quadriceps'], // Hip thrust en máquina
    '92B8C7E1': ['hamstrings', 'quadriceps'], // Hip thrust sin peso
    '7C0028C3': ['hamstrings', 'lower_back'], // Hiperextensión inversa
    '987234AB': ['hamstrings'], // Patada de burro
    'CBA02382': ['hamstrings'], // Patada de glúteo en máquina
    'ACB2751D': ['hamstrings'], // Patada de glúteo en polea
    '1ADF8723': ['hamstrings'], // Patada trasera en máquina
    'deadlift': ['hamstrings', 'lats', 'lower_back', 'quadriceps', 'traps', 'upper_back'], // Peso muerto
    'B923B230': ['hamstrings', 'lats', 'lower_back', 'quadriceps', 'traps', 'upper_back'], // Peso muerto con barra hexagonal
    '20870ED5': ['hamstrings', 'lats', 'lower_back', 'quadriceps', 'traps', 'upper_back'], // Peso muerto en multipower
    'D20D7BBE': ['adductors', 'hamstrings', 'lats', 'lower_back', 'quadriceps', 'traps', 'upper_back'], // Peso muerto sumo
    'CDA23948': ['hamstrings', 'quadriceps'], // Puente de glúteos
    '49C922A1': ['adductors', 'hamstrings', 'quadriceps'], // Puente de glúteos con peso
    'CBC0D834': ['hamstrings', 'quadriceps'], // Puente de glúteos con una pierna
    'FBEE8279': ['adductors', 'hamstrings'], // Puente de glúteos parcial
    '8C331CD8': ['hamstrings', 'lower_back'], // Pull through en polea
    '4180C405': ['glutes', 'lats', 'lower_back', 'upper_back'], // Buenos días
    '6120CAAB': ['calves'], // Curl femoral de pie
    'legCurl': ['calves'], // Curl femoral sentado
    'B8127AD1': ['calves'], // Curl femoral tumbado
    '108D7A14': ['glutes'], // Curl nórdico
    '68B83EE0': ['glutes'], // Elevación de glúteos y femorales
    '2A48E443': ['glutes', 'lats', 'lower_back', 'traps', 'upper_back'], // Peso muerto con piernas estiradas
    'romanian': ['glutes', 'lats', 'lower_back', 'upper_back'], // Peso muerto rumano
    '93472AC1': ['glutes', 'lats', 'lower_back', 'upper_back'], // Peso muerto rumano a una pierna
    '0B9B92BA': ['glutes', 'lats', 'lower_back', 'upper_back'], // Peso muerto rumano en multipower
    'pullup': ['biceps', 'forearms', 'upper_back'], // Dominadas
    'EE2938D1': ['biceps', 'forearms', 'upper_back'], // Dominadas Gironda
    '7C50F118': ['biceps', 'forearms', 'upper_back'], // Dominadas abiertas
    '2C37EC5E': ['biceps', 'forearms', 'upper_back'], // Dominadas asistidas
    'neutralPullup': ['biceps', 'upper_back'], // Dominadas con agarre neutro
    '56808FD2': ['biceps', 'forearms', 'upper_back'], // Dominadas con banda
    'A91838C0': ['biceps', 'forearms', 'upper_back'], // Dominadas con kipping
    '729237D1': ['biceps', 'forearms', 'upper_back'], // Dominadas con lastre
    '5F09F0FC': ['biceps', 'forearms', 'upper_back'], // Dominadas en anillas
    'F60BDDF8': ['biceps', 'forearms', 'upper_back'], // Dominadas negativas
    'D23C609B': ['biceps', 'forearms', 'upper_back'], // Dominadas supinas asistidas
    '023943F1': ['biceps', 'forearms', 'upper_back'], // Dominadas supinas con lastre
    'pulldown': ['biceps', 'forearms', 'upper_back'], // Jalón al pecho
    '2EE45F81': ['biceps', 'forearms', 'upper_back'], // Jalón al pecho a un brazo
    '4E5257DE': ['biceps', 'forearms', 'upper_back'], // Jalón al pecho con agarre cerrado
    'D2FE7B2E': ['biceps', 'forearms', 'upper_back'], // Jalón al pecho con banda
    '6A6C31A5': ['biceps', 'forearms', 'upper_back'], // Jalón al pecho en polea
    '9273BA17': ['triceps'], // Jalón de brazos rectos con cuerda
    'D2387AB1': ['triceps'], // Jalón de brazos rectos en polea
    'D82EA543': ['biceps', 'forearms', 'upper_back'], // Jalón de rodillas con banda
    'supinePulldown': ['biceps', 'upper_back'], // Jalón supino en máquina
    '046E25A2': ['biceps', 'upper_back'], // Jalón supino en polea
    'B123DD01': ['chest', 'triceps', 'upper_back'], // Pullover en máquina
    'F1E57334': ['biceps', 'forearms', 'upper_back'], // Remo a un brazo
    'BC3492DA': ['biceps', 'forearms', 'upper_back'], // Remo alto isolateral
    '72880C57': ['biceps', 'forearms', 'upper_back'], // Tracción vertical en máquina
    '4F5866F8': ['glutes', 'hamstrings'], // Hiperextensión lumbar
    '091737FA': ['glutes', 'hamstrings'], // Hiperextensión lumbar con lastre
    '218DA87C': ['glutes', 'hamstrings'], // Superman
    '3FD83744': ['glutes', 'hamstrings'], // Prensa a una pierna
    'press': ['glutes', 'hamstrings'], // Prensa de piernas
    '0EB695C9': ['glutes', 'hamstrings'], // Prensa horizontal
    'pendulum': ['glutes', 'hamstrings'], // Prensa pendular
    '56092DD1': ['calves', 'glutes', 'hamstrings'], // Salto al cajón
    '07EBC4DC': ['calves', 'glutes', 'hamstrings'], // Salto al cajón lateral
    '207DC636': ['calves', 'glutes', 'hamstrings'], // Saltos de rana
    'squat': ['glutes', 'hamstrings'], // Sentadilla
    '40C6A9FC': ['biceps', 'glutes', 'hamstrings'], // Sentadilla Zercher
    '38FC1AB9': ['glutes', 'hamstrings'], // Sentadilla al cajón
    'splitSquat': ['glutes', 'hamstrings'], // Sentadilla búlgara
    'F1258206': ['glutes', 'hamstrings'], // Sentadilla con banda
    '3D1CDC75': ['glutes', 'hamstrings'], // Sentadilla con cinturón
    'CE1054CE': ['glutes', 'hamstrings'], // Sentadilla con pausa
    '70D4EBBF': ['calves', 'glutes', 'hamstrings'], // Sentadilla con salto
    'DDCC3821': ['glutes', 'hamstrings'], // Sentadilla en multipower
    'CC35A01F': ['glutes', 'hamstrings'], // Sentadilla en máquina
    'C8706C80': ['abdominals'], // Sentadilla en pared
    'B82D6418': ['glutes', 'hamstrings'], // Sentadilla en suspensión
    '5046D0A9': ['glutes', 'hamstrings'], // Sentadilla frontal
    '3D0C7C75': ['glutes', 'hamstrings'], // Sentadilla goblet
    'A127DA73': ['glutes', 'hamstrings'], // Sentadilla goblet con pesa rusa
    '1E42FD5F': ['glutes', 'hamstrings'], // Sentadilla hack en máquina
    'AC5A4C58': ['glutes', 'hamstrings'], // Sentadilla hack libre
    'D731CCA8': ['abductors', 'glutes', 'hamstrings'], // Sentadilla lateral
    '30E293E3': ['glutes', 'hamstrings'], // Sentadilla pendular en máquina
    '3FF6A22E': ['glutes', 'hamstrings'], // Sentadilla pistol
    '5BFF35BA': ['glutes', 'hamstrings'], // Sentadilla pistol asistida
    '1283BBA6': ['glutes', 'hamstrings'], // Sentadilla profunda
    '9694DA61': ['glutes', 'hamstrings'], // Sentadilla sin peso
    '20C1A3CB': ['glutes', 'hamstrings'], // Sentadilla split
    '6622E5A0': ['adductors', 'glutes', 'hamstrings'], // Sentadilla sumo
    '5E10D0E6': ['adductors', 'glutes', 'hamstrings'], // Sentadilla sumo con pesa rusa
    '3F5F8D40': ['adductors', 'glutes', 'hamstrings'], // Sentadilla sumo sin peso
    '128A2381': ['glutes', 'hamstrings'], // Subida al cajón
    'BF6ECE89': ['glutes', 'hamstrings'], // Subida al cajón con peso
    '818BA121': ['glutes', 'hamstrings'], // Zancada atrás
    'C284D923': ['glutes', 'hamstrings'], // Zancada atrás sin peso
    '4C6721B9': ['glutes', 'hamstrings', 'shoulders', 'triceps', 'upper_back'], // Zancada con peso sobre la cabeza
    '5CC07A1F': ['calves', 'glutes', 'hamstrings'], // Zancada con salto
    'D39EC9EB': ['adductors', 'glutes', 'hamstrings'], // Zancada cruzada
    'F2A37357': ['abductors', 'glutes', 'hamstrings'], // Zancada lateral
    'lunge': ['glutes', 'hamstrings'], // Zancadas
    '32HKJ34K': ['glutes', 'hamstrings'], // Zancadas caminando
    'A733CC5B': ['glutes', 'hamstrings'], // Zancadas caminando con peso
    'F30A4F01': ['glutes', 'hamstrings'], // Zancadas caminando con saco de arena
    '5E1A7777': ['glutes', 'hamstrings'], // Zancadas sin peso
    '55BA475A': ['abdominals', 'chest', 'traps'], // Alrededor del mundo con pesa rusa
    '9264ADA1': ['upper_back'], // Apertura inversa a un brazo en polea
    'E5988A0A': ['upper_back'], // Aperturas inversas
    'B582299E': ['upper_back'], // Aperturas inversas con apoyo de pecho
    'E8D86EE8': ['upper_back'], // Aperturas inversas con banda
    'reverseFly': ['upper_back'], // Aperturas inversas en máquina
    'C315DC2A': ['upper_back'], // Aperturas inversas en polea
    '54E60954': ['traps'], // Elevación de disco por encima de la cabeza
    'F21D5693': ['upper_back'], // Elevación en Y con apoyo de pecho
    '28927A36': ['upper_back'], // Elevación en Y en polea
    'BE640BA0': ['biceps'], // Face pull
    '90B04F96': ['chest', 'triceps'], // Flexiones de pino
    '0EFE8162': ['chest', 'triceps'], // Flexión en pica
    '4288G454': ['traps', 'upper_back'], // Halo con pesa rusa
    'A69FF221': ['triceps'], // Press Arnold
    'shoulderPress': ['abdominals', 'triceps'], // Press de hombros
    '6433CD93': ['triceps'], // Press de hombros con pesa rusa
    'B09A1304': ['triceps'], // Press de hombros en multipower
    '059E835D': ['triceps'], // Press de hombros en máquina de discos
    '91AF29E0': ['triceps'], // Press de hombros sentado
    '9237BAD1': ['triceps'], // Press de hombros sentado en máquina
    '1837BA23': ['chest', 'triceps'], // Press landmine a un brazo
    '073032BB': ['triceps'], // Press militar de pie
    '542F3CD5': ['quadriceps', 'triceps'], // Push press
    '7AB9A362': ['biceps', 'forearms', 'traps', 'upper_back'], // Remo vertical
    '286C1D0B': ['biceps', 'forearms', 'traps', 'upper_back'], // Remo vertical en polea
    '502FCE31': ['chest', 'triceps'], // Toques de hombro en plancha
    'ABEC557F': ['neck'], // Encogimiento de hombros
    '742E5BD5': ['neck'], // Encogimiento de hombros en multipower
    '19A38071': ['neck'], // Encogimiento de hombros en máquina
    'FFABC123': ['neck'], // Encogimiento de hombros en polea
    'kelsoShrugs': ['upper_back'], // Encogimientos Kelso
    '6575F52D': ['chest', 'shoulders'], // Flexiones diamante
    '28BB4A95': ['chest', 'shoulders'], // Fondos de tríceps
    '4B4BF8C2': ['chest', 'shoulders'], // Fondos de tríceps asistidos
    '10347BAC': ['chest', 'shoulders'], // Fondos de tríceps con lastre
    'A57D38D5': ['shoulders'], // Fondos de tríceps en el suelo
    'CD6DC8E5': ['chest', 'shoulders'], // Fondos en banco
    '5122E7D9': ['chest', 'shoulders'], // Fondos en máquina sentado
    '74103F24': ['chest', 'shoulders'], // Press JM
    '35B51B87': ['chest', 'shoulders'], // Press de banca con agarre cerrado
    'B31EB524': ['chest', 'shoulders'], // Press de tríceps con codos abiertos
    'C7AE420A': ['forearms', 'lats'], // Dominadas escapulares
    'FE389074': ['glutes', 'hamstrings', 'lats', 'lower_back', 'traps'], // Peso muerto parcial en rack
    'C732C341': ['biceps', 'forearms', 'lats'], // Remo Meadows
    '018ADC12': ['biceps', 'forearms', 'lats'], // Remo Pendlay
    'tRow': ['biceps', 'forearms', 'lats'], // Remo T
    '6A8D3193': ['biceps', 'forearms', 'lats'], // Remo T con apoyo de pecho
    'guidedTRow': ['biceps', 'lats'], // Remo T guiado
    'D0C4A899': ['biceps', 'forearms', 'lats'], // Remo a un brazo en polea
    '8A2E6481': ['biceps', 'forearms', 'lats'], // Remo bajo en suspensión
    '91FAFBA3': ['biceps', 'forearms', 'lats'], // Remo bajo isolateral
    '05487216': ['biceps', 'forearms', 'lats'], // Remo gorila con pesa rusa
    'row': ['biceps', 'forearms', 'lats'], // Remo inclinado
    '914F3A96': ['biceps', 'forearms', 'lats'], // Remo inclinado con apoyo de pecho
    'EA820646': ['biceps', 'forearms', 'lats'], // Remo inclinado con banda
    'EB813C91': ['biceps', 'forearms', 'lats'], // Remo inclinado en multipower
    '425805F4': ['biceps', 'forearms', 'lats'], // Remo invertido
    'isoRow': ['biceps', 'forearms', 'lats'], // Remo isolateral
    'D7D7FCCE': ['biceps', 'forearms', 'lats'], // Remo landmine
    '1B89CA1B': ['biceps', 'forearms', 'lats'], // Remo renegado
    'DF3BDB9C': ['biceps', 'forearms', 'lats'], // Remo seal
    'seatedRow': ['biceps', 'forearms', 'lats'], // Remo sentado
    'C3BCABB3': ['biceps', 'forearms', 'lats', 'traps'], // Remo sentado en polea con agarre abierto
    '0393F233': ['biceps', 'forearms', 'lats'], // Remo sentado en polea con agarre en V
    'F1D60854': ['biceps', 'forearms', 'lats'], // Remo sentado en polea con agarre recto
    'B9380898': ['forearms', 'lats'], // Suspensión en barra
  };

  function groups(exercise, goal) {
    const details = FormaExercises[exercise];
    const main = details?.muscle ?? 'other';
    const target = goal === 1 && ({ bench: 'triceps', squat: 'glutes' })[exercise];
    const extras = Array.isArray(details?.secondaryMuscles) ? details.secondaryMuscles : (secondary[exercise] ?? []);
    const muscles = new Set([main, ...extras]);
    const primary = target || main;
    muscles.delete(primary);
    return [primary, ...muscles];
  }

  function distribution(workouts) {
    const counts = new Map();
    let total = 0;
    for (const workout of workouts) {
      for (const item of workout.items) {
        for (const set of item.sets) {
          groups(item.exercise, set.goal).forEach((key, index) => {
            const amount = index === 0 ? 1 : 0.5;
            counts.set(key, (counts.get(key) || 0) + amount);
            total += amount;
          });
        }
      }
    }
    const parts = Array.from(counts, ([key, count]) => {
      const exact = count * 1000 / total;
      return { key, count, tenths: Math.floor(exact), fraction: exact % 1 };
    });
    // Reparte la última décima por resto mayor para mostrar exactamente el 100 %.
    const extra = 1000 - parts.reduce((sum, part) => sum + part.tenths, 0);
    parts.sort((a, b) => b.fraction - a.fraction);
    parts.slice(0, extra).forEach(part => part.tenths++);
    return parts.sort((a, b) => b.count - a.count)
      .map(({ key, count, tenths }) => ({ key, count, percent: tenths / 10 }));
  }

  function period(workouts, range, now = Date.now()) {
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const first = new Date(today);
    if (range === 'year') first.setMonth(0, 1);
    else if (range === 'month') first.setDate(1);
    else if (range === 'all') first.setTime(0);
    else first.setDate(today.getDate() - 6);
    const recent = workouts.filter(row => row.at >= first && row.at <= now);
    const timed = recent.filter(row => Number.isFinite(row.durationMs));
    return {
      recent, first, today, muscles: distribution(recent),
      duration: timed.length || !recent.length ? timed.reduce((n, row) => n + row.durationMs, 0) : null,
      untimed: recent.length - timed.length,
    };
  }

  return { groups, distribution, period };
})();
