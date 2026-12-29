import type { EventDef } from '../types.js';
import { FESTIVALS } from './festivals.js';
import { HEALTH } from './health.js';
import { NATIONAL } from './national.js';
import { WORLD } from './world.js';

/** Every event MADP knows. Admins switch, move or add events in the console; those changes live in the database. */
export const CATALOG: readonly EventDef[] = [...FESTIVALS, ...NATIONAL, ...WORLD, ...HEALTH];
