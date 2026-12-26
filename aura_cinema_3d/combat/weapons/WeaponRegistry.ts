import {WeaponDNA, WeaponId} from '../types';
import katanaAzureJson from './katana_azure.json';
import royalGreatswordJson from './royal_greatsword.json';
import energyGauntletsJson from './energy_gauntlets.json';
import ironSpearJson from './iron_spear.json';
import celestialJianJson from './celestial_jian.json';
import abyssalCleaverJson from './abyssal_cleaver.json';

const UNARMED_WEAPON: WeaponDNA = {
  id: 'unarmed',
  name: 'Unarmed',
  kind: 'unarmed',
  bladeLength: 0.0,
  bladeWidth: 0.0,
  handleLength: 0.0,
  guardStyle: 'none',
  primaryHex: '#2b2b2b',
  edgeHex: '#ffffff',
  accentHex: '#888888',
  socket: 'handSocketR',
  holsterSocket: 'hipScabbard',
  defaultElement: 'lightning_cyan',
  twoHanded: false,
  offhandMesh: false,
};

export const WEAPON_REGISTRY: Record<WeaponId, WeaponDNA> = {
  katana_azure: katanaAzureJson as unknown as WeaponDNA,
  royal_greatsword: royalGreatswordJson as unknown as WeaponDNA,
  energy_gauntlets: energyGauntletsJson as unknown as WeaponDNA,
  iron_spear: ironSpearJson as unknown as WeaponDNA,
  celestial_jian: celestialJianJson as unknown as WeaponDNA,
  abyssal_cleaver: abyssalCleaverJson as unknown as WeaponDNA,
  unarmed: UNARMED_WEAPON,
};

export function getWeaponById(id: WeaponId): WeaponDNA {
  return WEAPON_REGISTRY[id] ?? UNARMED_WEAPON;
}

export function listWeapons(): WeaponDNA[] {
  return Object.values(WEAPON_REGISTRY);
}
