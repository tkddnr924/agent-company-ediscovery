// Le bouton du son coupe les bruitages.
import { setMuted } from './sfx.ts';

export function applySound(on: boolean) {
  setMuted(!on);
}
