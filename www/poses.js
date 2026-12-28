// Esquemas de la demo en el plano de la cámara. Ángulos desde la horizontal, Y hacia abajo.
globalThis.FormaPoses = (() => {
  const point = (x, y) => ({ x, y, z: 0, visibility: 1 });
  function step(origin, degrees, distance) {
    const radians = degrees * Math.PI / 180;
    return point(origin.x + distance * Math.cos(radians), origin.y + distance * Math.sin(radians));
  }

  function torso(body, hip, angle) {
    body[23] = hip;
    body[11] = step(hip, angle, 0.52);
    body[0] = step(body[11], angle + 12, 0.16);
  }

  function leg(body, thigh, shin, foot = 0) {
    body[25] = step(body[23], thigh, 0.42);
    body[27] = step(body[25], shin, 0.42);
    body[31] = step(body[27], foot, 0.17);
  }

  function arm(body, upper, forearm) {
    body[13] = step(body[11], upper, 0.3);
    body[15] = step(body[13], forearm, 0.28);
  }

  function front(body, pose, value, sitting) {
    let upper, lower;
    let y = -0.35;
    if (pose === 'pullup' || pose === 'pulldown') {
      // Dos segmentos de 29 cm. Mantén el agarre fijo mientras sube el cuerpo.
      const bend = (180 - value) / 2;
      const reach = 0.58 * Math.cos(bend * Math.PI / 180);
      const height = Math.sqrt(reach ** 2 - 0.30 ** 2);
      const direction = -Math.atan2(height, 0.30) * 180 / Math.PI;
      upper = direction + bend;
      lower = direction - bend;
      if (pose === 'pullup') y = -0.72 + height;
    } else if (pose === 'lateral') {
      upper = Math.atan2(0.52, -0.05) * 180 / Math.PI - value;
      lower = upper - 12;
    } else if (pose === 'overhead') {
      upper = 90 - value;
      lower = -90;
    } else if (pose === 'upright') {
      upper = value / 2 - 12;
      lower = upper + 180 - value;
    }
    body[0] = point(0, y - 0.17);
    for (const side of [0, 1]) {
      const sign = side ? 1 : -1;
      const shoulder = point(sign * 0.2, y);
      body[11 + side] = shoulder;
      body[23 + side] = point(sign * 0.15, y + 0.52);
      const seated = sitting || pose === 'pulldown' || pose === 'adduction';
      const kneeX = pose === 'adduction' ? 0.15 * value : 0.18;
      body[25 + side] = point(sign * kneeX, y + (seated ? 0.7 : 0.94));
      body[27 + side] = point(sign * kneeX, y + (seated ? 1.09 : 1.35));
      if (pose === 'adduction') continue;
      if (pose === 'fly' || pose === 'reverse') {
        const height = pose === 'fly' ? (2.8 - value) * 0.13 : 0;
        body[13 + side] = point(sign * (0.25 + 0.09 * value), y + height / 2 + 0.06);
        body[15 + side] = point(sign * 0.2 * value, y + height);
      } else {
        const elbow = step(shoulder, side ? upper : 180 - upper, 0.29);
        body[13 + side] = elbow;
        body[15 + side] = step(elbow, side ? lower : 180 - lower, 0.29);
      }
    }
  }

  function profile(body, pose, value, progress) {
    const bend = 180 - value;
    const hip = point(0, 0);
    switch (pose) {
      case 'flat':
      case 'decline':
      case 'incline':
      case 'chest': {
        const direction = { flat: -180, decline: -196, incline: -135, chest: -90 }[pose];
        torso(body, hip, direction);
        leg(body, pose === 'flat' ? 10 : 0, 90);
        const push = pose === 'chest' ? 0 : -90;
        arm(body, push + bend, push);
        break;
      }
      case 'frontRaise':
      case 'straightArm':
        torso(body, hip, -90);
        leg(body, 90, 90);
        arm(body, 90 - value, 84 - value);
        break;
      case 'pullover':
      case 'skull':
        torso(body, hip, 180);
        leg(body, 0, 90);
        if (pose === 'skull') arm(body, -104, -104 - bend);
        else arm(body, -value, -value - 10);
        break;
      case 'kickback':
        torso(body, hip, -30);
        leg(body, 72, 100);
        arm(body, 170, 170 - bend);
        break;
      case 'facePull':
      case 'pallof':
        torso(body, hip, -90);
        leg(body, 90, 90);
        arm(body, bend / 2, -bend / 2);
        break;
      case 'pushup': {
        const wrist = point(0.52, 0.32);
        body[15] = wrist;
        body[13] = step(wrist, -90, 0.28);
        body[11] = step(body[13], -90 - bend, 0.3);
        body[0] = step(body[11], 12, 0.16);
        const back = 158 + 16 * progress;
        body[23] = step(body[11], back, 0.52);
        leg(body, back, back, 75);
        break;
      }
      case 'dip':
        body[15] = point(0, -0.1);
        body[13] = step(body[15], -90 - bend * 0.18, 0.28);
        body[11] = step(body[13], -90 + bend * 0.82, 0.3);
        body[0] = step(body[11], -66, 0.16);
        body[23] = step(body[11], 100 + 12 * progress, 0.52);
        leg(body, 95, 155, 65);
        break;
      case 'row':
      case 'bentRow': {
        const seated = pose === 'row';
        torso(body, hip, seated ? -90 : -32);
        leg(body, seated ? 0 : 75, seated ? 22 : 98);
        const forearm = seated ? -5 : 76;
        arm(body, forearm + bend, forearm);
        break;
      }
      case 'curl':
      case 'scott':
      case 'inclineCurl':
      case 'cableCurl':
      case 'pushdown':
      case 'overheadExtension': {
        const upper = { scott: 48, inclineCurl: 98, cableCurl: 110, overheadExtension: -80 }[pose] ?? 90;
        torso(body, hip, pose === 'inclineCurl' ? -115 : -90);
        leg(body, pose === 'inclineCurl' || pose === 'scott' ? 0 : 90, 90);
        arm(body, upper, upper - bend);
        break;
      }
      case 'wrist':
      case 'wristCurl': {
        const direction = pose === 'wrist' ? 0 : 90;
        body[13] = point(-0.15, -0.1);
        body[15] = step(body[13], direction, 0.3);
        body[19] = step(body[15], direction - bend, 0.13);
        break;
      }
      case 'deadlift':
      case 'hinge': {
        const thigh = 88 - progress * (pose === 'deadlift' ? 34 : 12);
        const ankle = point(0.07, 0.82);
        const knee = step(ankle, -85, 0.42);
        torso(body, step(knee, thigh - 180, 0.42), thigh - value);
        leg(body, thigh, 95);
        arm(body, 90, 90);
        break;
      }
      case 'thrust': {
        const thigh = -38 + progress * 35;
        const support = point(-0.38, -0.18);
        torso(body, step(support, thigh - value + 180, 0.52), thigh - value);
        leg(body, thigh, 90);
        break;
      }
      case 'bridge': {
        const thigh = -50 + 25 * progress;
        const support = point(-0.45, 0);
        torso(body, step(support, thigh - value + 180, 0.52), thigh - value);
        leg(body, thigh, 105);
        break;
      }
      case 'floorCrunch':
      case 'situp':
        torso(body, hip, -55 - value);
        leg(body, -55, 125);
        arm(body, -60, -165);
        break;
      case 'legRaise':
        torso(body, hip, 180);
        leg(body, value - 180, value - 180, value - 260);
        break;
      case 'hangRaise':
        torso(body, hip, -90);
        leg(body, value - 90, value - 90, value - 175);
        arm(body, -78, -87);
        break;
      case 'crunch':
        torso(body, hip, 72 - value);
        leg(body, 72, 180, 180);
        arm(body, 0, -125);
        break;
      case 'lunge':
      case 'stepUp':
      case 'pendulum': {
        const shin = 90 + 0.27 * bend;
        const knee = step(point(0.22, 0.79), shin - 180, 0.42);
        torso(body, step(knee, shin - bend - 180, 0.42), -78);
        leg(body, shin - bend, shin);
        if (pose === 'lunge') {
          body[24] = body[23];
          body[26] = step(body[24], 114 - progress * 35, 0.42);
          body[28] = point(-0.46, 0.8);
          body[32] = point(-0.32, 0.84);
        }
        break;
      }
      case 'proneCurl':
        torso(body, hip, 180);
        leg(body, 0, -bend);
        break;
      case 'standingCurl':
        torso(body, hip, -90);
        leg(body, 90, 90 + bend);
        break;
      case 'legPress':
        torso(body, hip, -148);
        leg(body, -35 - bend / 2, -35 + bend / 2);
        break;
      case 'legExtension':
      case 'legCurl':
        torso(body, hip, -100);
        leg(body, 0, bend);
        break;
      case 'calf':
      case 'donkey':
        body[31] = point(0.1, 0.28);
        body[27] = step(body[31], 90 + value, 0.17);
        body[25] = step(body[27], -90, 0.42);
        break;
    }
  }

  function frame(body, details, progress) {
    const [start, end] = details.range;
    const value = start + progress * (end - start);
    if (['lateral', 'overhead', 'upright', 'pullup', 'pulldown', 'fly', 'reverse', 'adduction'].includes(details.pose)) {
      front(body, details.pose, value, details.seated);
    } else {
      profile(body, details.pose, value, progress);
    }
    const closeUp = details.pose === 'wrist' || details.pose === 'wristCurl';
    const feet = details.pose === 'calf' || details.pose === 'donkey';
    return closeUp ? 0.72 : feet ? 0.88 : 2.45;
  }

  return { frame };
})();
