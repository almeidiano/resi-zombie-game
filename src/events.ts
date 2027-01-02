import * as THREE from 'three';
import type { Game } from './main.ts';
import type { Player } from './player.ts';
import { BLOOD } from './blood.ts';
import { lookOf } from './doors.ts';
import { BULL } from './sim/bull.ts';
import { BROKEN, SHUT } from './sim/doors.ts';
import { isGate } from './sim/flats.ts';
import type { GameEvent } from './sim/host.ts';
import { TYPES, type ZombieType } from './sim/types.ts';
import { clamp, type Triple } from './sim/util.ts';
import { Waves } from './sim/waves.ts';
import { GRENADE, describeGrenades, describeSupply } from './sim/weapons.ts';

/** The same once it lies on something. */
const DRIED = Object.fromEntries(Object.entries(BLOOD).map(([k, c]) => [k, `#${new THREE.Color(c).multiplyScalar(0.42).getHexString()}`])) as typeof BLOOD;
const HINTS: Partial<Record<number, string>> = { 1: 'Andarilhos: lentos, mas arranham de perto', 2: 'Saltadores: agacham e depois pulam em você', 3: 'Inchados: desvie do ácido e pule o tremor', 6: 'Harpias: quando uma gritar acima de você, saia do lugar' };
/** How to survive each boss. */
const BOSS_HINTS: Partial<Record<ZombieType, string>> = { brute: 'desvie das pedras e fique longe dos braços dele', bull: 'desvie da investida, pule o pisão, não fique embaixo dele nem entre nos prédios' };
/** 'Touro: desvie da investida, ...' With several kinds only their number: two hints are more than anyone reads. */
export function describeBosses(list: ZombieType[]) {
  const kinds = [...new Set(list)], names = kinds.map((k) => { const n = list.filter((t) => t === k).length; return n > 1 ? `${n} ${TYPES[k].plural}` : TYPES[k].name; });
  return kinds.length > 1 ? `${names.join(' e ')}. Nenhum prédio é seguro` : `${names[0]}: ${BOSS_HINTS[kinds[0]]}`;
}

const _p = new THREE.Vector3(), _d = new THREE.Vector3();
const at = (a: Triple, up = 0) => _p.set(a[0], a[1] + up, a[2]);

const jolt = (player: Player, p: Triple, most: number, reach: number) => { player.shakeAmt = Math.max(player.shakeAmt, clamp(most * (1.2 - Math.hypot(player.pos.x - p[0], player.pos.z - p[2]) / reach), 0, most)); };

/** A column of dust where something heavy comes down, and a wall of it that rolls outwards. */
function dustCloud(air: Game['air'], p: Triple) {
  for (let i = 0; i < 12; i++) air.puff(at(p, 0.4), { dark: 0.45, thick: 0.7, size: 1.3, grow: 2.2, life: 2.6, up: 1.8, spread: 2 });
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), out = 5 + Math.random() * 5;
    air.puff(_p.set(p[0] + x, p[1] + 0.35, p[2] + z), { dark: 0.4, thick: 0.65, size: 1, grow: 1.9, life: 2.2, up: 0.25, out: [x * out, z * out] });
  }
}

/** Turns what happened in the simulation, here or on the server, into sights and sounds. */
export function playEvent(game: Game, ev: GameEvent) {
  const { fx, audio, hud, player } = game;
  switch (ev.e) {
    case 'spawn': fx.burst(at(ev.p, 0.1), { n: 14, color: '#8d7b62', speed: 2.6, size: 0.1, life: 0.8 }); break;
    case 'hit':
      game.zombieView.struck(ev.z, ev.p, ev.d);
      if (game.online && ev.by === game.online.id) break; // already shown when the trigger was pulled
      game.zombieView.flash(ev.z);
      game.stains.splash(ev.p, ev.d, DRIED[ev.k]);
      fx.burst(at(ev.p), { n: ev.h ? 9 : 5, color: BLOOD[ev.k], speed: 2.6, size: 0.055, dir: _d.fromArray(ev.d) });
      break;
    case 'die':
      audio.groan(ev.k, at(ev.p), true);
      fx.burst(at(ev.at), { n: 16, color: BLOOD[ev.k], speed: 3.4, size: 0.08, life: 0.9 });
      game.stains.drop('blood', at(ev.p), (ev.k === 'brute' || ev.k === 'bull' ? 3.4 : 1.5) * (0.8 + Math.random() * 0.6), DRIED[ev.k]);
      game.stains.splash(ev.at, null, DRIED[ev.k]);
      if (ev.k === 'bloater') {
        fx.burst(at(ev.p, 1), { n: 40, color: '#a4e02c', speed: 5, size: 0.13, life: 1 });
        audio.splash(_p);
      }
      break;
    case 'groan': audio.groan(ev.k, at(ev.p)); break;
    case 'shriek': audio.shriek(at(ev.p), ev.k); break;
    case 'swipe': audio.swipe(at(ev.p)); break;
    case 'slam':
      fx.shockwave(at(ev.p), 4.4);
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
    case 'static': // sparks rise around whoever is about to be struck
      game.storyView.crackle(at(ev.p));
      break;
    case 'bolt':
      game.storyView.strike(at(ev.p));
      jolt(player, ev.p, 1.2, 25);
      break;
    case 'puddle': fx.puddle(at(ev.p), ev.r, ev.life); break;
    case 'roar': audio.roar(at(ev.p), ev.k); jolt(player, ev.p, 0.5, 30); break;
    case 'bellow':
      audio.bellow(at(ev.p));
      jolt(player, ev.p, 0.35, 30);
      if (ev.b >= 0 && ev.b === game.world.nav.buildingAt(player.pos)) { hud.banner('Covardia é morte!', 'Saia do prédio'); audio.title('coward'); }
      break;
    case 'stomp':
      fx.slam(at(ev.p), BULL.stomp.reach);
      dustCloud(game.air, ev.p);
      audio.slam(_p);
      audio.crash(_p);
      jolt(player, ev.p, 1.6, 30);
      break;
    case 'ram': {
      const { nav } = game.world;
      fx.burst(at(ev.p, 2), { n: 44, color: '#cdbf9f', speed: 7, size: 0.18, life: 1.1 });
      audio.crash(_p);
      audio.slam(_p);
      jolt(player, ev.p, 0.8, 25);
      if (nav.buildingAt(player.pos) !== ev.b) break;
      player.shakeAmt = 1.8; // plaster falls on those inside
      _p.copy(player.pos).setY(player.pos.y + 2.4);
      fx.burst(_p, { n: 40, color: '#d8d0bc', speed: 2.2, size: 0.07, life: 1.2, gravity: 7 });
      break;
    }
    case 'punch':
      fx.burst(at(ev.p), { n: 14, color: '#b9ab92', speed: 4, size: 0.09 });
      if (ev.both) audio.fists(_p); else audio.slam(_p);
      if (ev.k) audio.punch(_p);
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
    case 'toss': if (ev.k === 'launcher') game.grenadeView.leaves(ev.id, game.weapons.mouth(_p)); else game.grenadeView.thrown(ev.id, game.weapons.held); break;
    case 'boom':
      fx.explosion(at(ev.p), GRENADE.reach);
      game.stains.drop('dirt', at(ev.p), 4, '#0c0b0a');
      for (let i = 0; i < 9; i++) game.air.puff(at(ev.p, 0.5), { dark: 0.8, thick: 0.5, size: 1.3, grow: 1.6, life: 2.6, up: 1.3, spread: 2 });
      audio.boom(at(ev.p));
      jolt(player, ev.p, 0.9, 20);
      break;
    case 'ball': audio.ball(at(ev.p), ev.s); break;
    case 'goal': {
      audio.goal(at(ev.p));
      fx.burst(at(ev.p, 0.5), { n: 30, color: '#e8e6df', speed: 4, size: 0.07, life: 0.9 });
      if (Math.hypot(player.pos.x - ev.p[0], player.pos.z - ev.p[2]) > 45) break; // those who are fighting elsewhere have other worries
      const who = game.online?.roster.find((r) => r.id === ev.by)?.name;
      hud.toast(who ? `Gol de ${who}!` : 'Gol!');
      break;
    }
    case 'door': {
      const what = ev.s === BROKEN ? 'broken' : ev.s === SHUT ? 'shut' : 'open';
      const iron = isGate(ev.n);
      if (iron) audio.gate(what, at(ev.p, 1)); else audio.door(what, at(ev.p, 1));
      if (ev.s !== BROKEN) break;
      if (iron) {
        fx.burst(at(ev.p, 1.1), { n: 34, color: '#ffc46a', shine: 5, speed: 5.5, size: 0.04, life: 0.6 });
        fx.burst(at(ev.p, 0.9), { n: 14, color: '#55585a', speed: 3.6, size: 0.08, life: 0.9 });
        jolt(player, ev.p, 0.55, 12);
        break;
      }
      fx.burst(at(ev.p, 1.1), { n: 30, color: lookOf(ev.n).leaf, speed: 4.5, size: 0.1, life: 0.9 });
      fx.burst(at(ev.p, 0.8), { n: 12, color: '#3f2f22', speed: 3.4, size: 0.07, life: 0.8 });
      jolt(player, ev.p, 0.35, 9);
      break;
    }
    case 'bang':
      if (isGate(ev.n)) {
        game.world.halls.gates.bang(ev.n);
        audio.clang(at(ev.p, 1), ev.d);
        if (Math.hypot(player.pos.x - ev.p[0], player.pos.z - ev.p[2]) < 25) fx.burst(at(ev.p, 1.2), { n: 5, color: '#ffc46a', shine: 5, speed: 2.6, size: 0.03, life: 0.35 });
        break;
      }
      game.world.halls.doors.bang(ev.n, ev.d);
      audio.knock(at(ev.p, 1), ev.d);
      if (Math.hypot(player.pos.x - ev.p[0], player.pos.z - ev.p[2]) < 25) fx.burst(at(ev.p, 1.2), { n: 4, color: lookOf(ev.n).leaf, speed: 2, size: 0.045, life: 0.6 });
      break;
    case 'fog': hud.banner('Uma névoa está se aproximando.'); audio.title('fog'); break;
    case 'wave':
      if (ev.bosses) hud.banner('Luta contra chefe', describeBosses(Waves.bosses(ev.n)));
      else hud.banner(`Onda ${ev.n}`, HINTS[ev.n] ?? (ev.n % 5 === 0 ? 'Horda pesada' : `${ev.count} infectados`));
      audio.title(ev.bosses ? 'bossTitle' : 'wave');
      break;
    case 'clear':
      hud.banner(`Onda ${ev.n} vencida`, `+25 de vida, ${describeSupply('wave', player.guns)}, ${describeGrenades(GRENADE.wave)}`);
      audio.title('won');
      break;
  }
}
