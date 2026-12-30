// Tres repeticiones sintéticas que recorren la misma ruta de análisis que la cámara.
globalThis.FormaDemo = (() => {
  const period = 4200;
  const radians = Math.PI / 180;
  const point = (x, y, z = 0) => ({ x, y, z, visibility: 1 });

  function press(world, flex, narrow) {
    const halfGrip = narrow ? 0.21 : 0.31;
    const dx = halfGrip - 0.2;
    const halfAngle = (174 - 85 * flex) * radians / 2;
    const distance = 0.6 * Math.sin(halfAngle);
    const height = Math.sqrt(distance ** 2 - dx ** 2);
    const offset = 0.3 * Math.cos(halfAngle);
    const flare = narrow ? 0.53 : 0.92;
    for (const side of [0, 1]) {
      const sign = side ? 1 : -1;
      world[11 + side] = point(sign * 0.2, 0.15);
      world[13 + side] = point(
        sign * (0.2 + dx / 2 + offset * flare * height / distance),
        0.15 - height / 2 + offset * flare * dx / distance,
        offset * Math.sqrt(1 - flare ** 2),
      );
      world[15 + side] = point(sign * halfGrip, 0.15 - height);
      world[23 + side] = point(sign * 0.15, 0.32, 0.46);
      world[25 + side] = point(sign * 0.25, 0.36, 0.78);
      world[27 + side] = point(sign * 0.28, 0.55, 0.86);
    }
    world[0] = point(0, 0.06, -0.2);
  }

  function squat(world, flex, hipBias) {
    const shin = (3 + (hipBias ? 17 : 28) * flex) * radians;
    const thigh = (4 + (hipBias ? 77 : 66) * flex) * radians;
    const trunk = (6 + (hipBias ? 39 : 18) * flex) * radians;
    const ankle = point(0.04, 0.81);
    const knee = point(ankle.x + 0.43 * Math.sin(shin), ankle.y - 0.43 * Math.cos(shin));
    const hip = point(knee.x - 0.45 * Math.sin(thigh), knee.y - 0.45 * Math.cos(thigh));
    const shoulder = point(hip.x + 0.54 * Math.sin(trunk), hip.y - 0.54 * Math.cos(trunk));
    world[0] = point(shoulder.x + 0.07, shoulder.y - 0.15);
    world[11] = shoulder;
    world[13] = point(shoulder.x - 0.21, shoulder.y + 0.13);
    world[15] = point(shoulder.x - 0.06, shoulder.y - 0.03);
    world[23] = hip;
    world[25] = knee;
    world[27] = ankle;
    world[31] = point(ankle.x + 0.16, ankle.y + 0.035);
  }

  function frame(exercise, goal, time) {
    const cycle = Math.floor(time / period);
    const progress = Math.max(0, Math.min(1, (time % period - 500) / 3200));
    const flex = (1 - Math.cos(progress * Math.PI * 2)) / 2;
    const world = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
    const alternate = cycle === 1 ? goal === 0 : goal === 1;
    const details = FormaMotion.exercises[exercise];
    let span;
    if (details.observe) {
      // Ejemplo de lectura del ángulo libre, sin simular una técnica de referencia.
      const [a, b, c] = details.joints[goal].landmarks;
      const angle = (145 - 60 * flex) * radians;
      world[a] = point(0, -0.3);
      world[b] = point(0, 0);
      world[c] = point(0.3 * Math.sin(angle), -0.3 * Math.cos(angle));
      span = 1;
    } else if (exercise === 'bench') {
      press(world, flex, alternate);
      span = 1.38;
    } else if (exercise === 'squat') {
      squat(world, flex, alternate);
      span = 2.2;
    } else {
      const localTime = time % period;
      const fast = goal === 1 && cycle === 1;
      const duration = fast ? 1900 : 3750;
      const t = Math.max(0, Math.min(1, (localTime - 200) / duration));
      let movement = Math.sin(t * Math.PI) ** 2;
      if (details.hold) {
        const target = goal === 1 ? 60 : 90;
        const lift = Math.min(1, localTime / 650, (period - localTime) / 650);
        movement = lift * ((cycle === 1 ? 32 : target) - 12) / 78;
      } else if (cycle === 1 && !fast) {
        movement *= 0.72;
      }
      span = FormaPoses.frame(world, details, movement);
    }
    const points = world.map(p => ({ ...p, x: 0.5 + p.x / span, y: 0.5 + p.y / span }));
    return { points, world, width: 720, height: 720 };
  }

  return { frame, duration: period * 3 };
})();
