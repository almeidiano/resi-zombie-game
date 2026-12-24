import * as THREE from 'three';
import type { Game } from './main.ts';
import type { Player } from './player.ts';
import type { GameEvent } from './sim/host.ts';
import type { ZombieType } from './sim/types.ts';
import { clamp, type Triple } from './sim/util.ts';
import { GRENADE, describeGrenades, describeSupply } from './sim/weapons.ts';

export const BLOOD: Record<ZombieType, string> = { walker: '#7a1512', runner: '#a3201a', bloater: '#8fb52a', flyer: '#7d1f48', brute: '#7a1512' };
const HINTS: Partial<Record<number, string>> = { 1: 'Walkers: slow, and they claw up close', 2: 'Leapers: they crouch, then pounce', 3: 'Bloaters: dodge the acid, jump the slam', 5: 'Harpies: when one shrieks above you, move' };

const _p = new THREE.Vector3(), _d = new THREE.Vector3();
const at = (a: Triple, up = 0) => _p.set(a[0], a[1] + up, a[2]);

const jolt = (player: Player, p: Triple, most: number, reach: number) => { player.shakeAmt = Math.max(player.shakeAmt, clamp(most * (1.2 - Math.hypot(player.pos.x - p[0], player.pos.z - p[2]) / reach), 0, most)); };

/** Turns what happened in the simulation, here or on the server, into sights and sounds. */
export function playEvent(game: Game, ev: GameEvent) {
  const { fx, audio, hud, player } = game;
  switch (ev.e) {
    case 'spawn': fx.burst(at(ev.p, 0.1), { n: 14, color: '#8d7b62', speed: 2.6, size: 0.1, life: 0.8 }); break;
    case 'hit':
      game.zombieView.struck(ev.z, ev.p, ev.d);
      if (game.online && ev.by === game.online.id) break; // already shown when the trigger was pulled
      game.zombieView.flash(ev.z);
      fx.burst(at(ev.p), { n: ev.h ? 9 : 5, color: BLOOD[ev.k], speed: 2.6, size: 0.055, dir: _d.fromArray(ev.d) });
      break;
    case 'die':
      audio.groan(ev.k, at(ev.p), true);
      fx.burst(at(ev.at), { n: 16, color: BLOOD[ev.k], speed: 3.4, size: 0.08, life: 0.9 });
      if (ev.k === 'bloater') {
        fx.burst(at(ev.p, 1), { n: 40, color: '#a4e02c', speed: 5, size: 0.13, life: 1 });
        audio.splash(_p);
      }
      break;
    case 'groan': audio.groan(ev.k, at(ev.p)); break;
    case 'shriek': audio.shriek(at(ev.p)); break;
    case 'swipe': audio.swipe(at(ev.p)); break;
    case 'slam':
      fx.shockwave(ev.p[0], ev.p[2], 4.4);
      audio.slam(at(ev.p));
      player.shakeAmt = Math.max(player.shakeAmt, clamp(1.1 - Math.hypot(player.pos.x - ev.p[0], player.pos.z - ev.p[2]) / 14, 0, 0.8));
      break;
    case 'spit':
      fx.burst(at(ev.p), { n: 10, color: '#b7f23c', speed: 2.5, size: 0.06 });
      audio.spit(_p);
      fx.throwAcid(ev.id, _p, _d.fromArray(ev.v), ev.g);
      break;
    case 'splat':
      fx.splat(ev.id);
      fx.burst(at(ev.p), { n: 22, color: '#a4e02c', speed: 4, size: 0.09 });
      audio.splash(_p);
      break;
    case 'puddle': fx.puddle(ev.p[0], ev.p[2], ev.r, ev.life); break;
    case 'roar': audio.roar(at(ev.p)); jolt(player, ev.p, 0.5, 30); break;
    case 'punch':
      fx.burst(at(ev.p), { n: 14, color: '#b9ab92', speed: 4, size: 0.09 });
      audio.slam(_p);
      jolt(player, ev.p, 0.7, 12);
      break;
    case 'rock':
      fx.throwRock(ev.id, at(ev.p), _d.fromArray(ev.v), ev.g);
      audio.swipe(_p);
      break;
    case 'crash':
      fx.crash(ev.id);
      fx.burst(at(ev.p), { n: 26, color: '#77716a', speed: 5, size: 0.14, life: 0.9 });
      audio.crash(_p);
      jolt(player, ev.p, 0.6, 12);
      break;
    case 'boom':
      fx.explosion(at(ev.p));
      audio.boom(at(ev.p));
      jolt(player, ev.p, 0.9, 20);
      break;
    case 'wave':
      if (ev.bosses) hud.banner('Boss fight', `${ev.bosses > 1 ? `${ev.bosses} Brutes` : 'A Brute'}: dodge the rocks, stay out of arm's reach`);
      else hud.banner(`Wave ${ev.n}`, HINTS[ev.n] ?? (ev.n % 5 === 0 ? 'Heavy horde' : `${ev.count} infected`));
      audio.wave(true);
      break;
    case 'clear':
      hud.banner(`Wave ${ev.n} cleared`, `+25 health, ${describeSupply('wave')}, ${describeGrenades(GRENADE.wave)}`);
      audio.wave(false);
      break;
  }
}
