import { cos } from './geometry.js';
import { upper } from './upper.js';
import { arms } from './arms.js';
import { fullBody } from './full-body.js';
import { variant } from './variants.js';
import { core } from './core.js';
import { lower } from './lower.js';

export function movement({ key, details, material }) {
  const n = details.name.normalize('NFD').replace(/\p{Mark}/gu,'').toLowerCase();
  const single = /un brazo|una pierna|concentrado|una mano/.test(n);
  const gear = material || details.equipment[0];
  const base = { n, key, single, gear, muscle: details.muscle };
  return phase => {
    const t = (phase % 1) * 360;
    const c = { ...base, t, p: (1-cos(t))/2 };
    if (n.includes('escaladores')) c.key = 'plank';
    if (n === 'calentamiento') c.key = 'cardio_run';
    return variant(c) || upper(c) || arms(c) || lower(c) || core(c) || fullBody(c);
  };
}
