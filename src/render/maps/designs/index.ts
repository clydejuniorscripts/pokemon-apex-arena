import type { Design } from '../core';
import { CAVES } from './caves';
import { GYMS } from './gyms';
import { OUTDOOR } from './outdoor';
import { INTERIORS } from './interiors';
import { NEWGEN } from './newgen';
import { JOHTO } from './johto';
import { ORIGINALS } from './originals';
import { OUTDOOR2 } from './outdoor2';

/** arena id -> map design */
export const DESIGNS: Record<string, Design> = {
  ...CAVES,
  ...GYMS,
  ...OUTDOOR,
  ...INTERIORS,
  ...NEWGEN,
  ...JOHTO,
  ...ORIGINALS,
  ...OUTDOOR2,
};
