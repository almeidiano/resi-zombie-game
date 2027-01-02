import { SITES } from './sim/building.ts';
import { FLAT_SITE } from './sim/flats.ts';
import { STORY, type Phase } from './sim/story.ts';

// What Diógenes says: one line at a time, with a breath between two, so that none runs into the next.

/** typing: letters in a second; read: seconds a line stays once it is all there; gap: seconds of silence after it. */
export const SPEECH = { typing: 28, read: 2.2, gap: 2 };
export const secondsOf = (text: string) => text.length / SPEECH.typing + SPEECH.read;

/** What he has to say in a part of the mission. `talk` and `look` last long enough for theirs, see STORY. */
export const LINES: Partial<Record<Phase, string[]>> = {
  call: ['Alô, alguém na escuta? Aqui é o Diógenes, da portaria! Um raio acertou o gerador da quadra!', 'Vem até a entrada do residencial, que eu explico.'],
  talk: ['Ainda bem que você veio! Viu o clarão? O raio caiu bem no gerador da quadra.', 'Sem luz, essas coisas ficam piores. Eu sei consertar, mas a minha perna está ruim.', 'Vou andando até lá, devagar. Não me deixe sozinho no caminho!', `Se eu cair, me levante em até ${STORY.bleed} segundos, senão já era. Vamos!`],
  look: ['Deixa eu ver… Queimou tudo. Os três fusíveis já eram.', `Tem fusível guardado nos apartamentos do Bloco ${SITES[FLAT_SITE].name}, mas escada eu não subo.`, 'Procure nas gavetas, nos armários, até na geladeira. E cuidado com o que tem lá dentro!', 'Eu apago o lampião e fico escondido aqui do lado do gerador. Assim eles não me acham.'],
};
export const THANKS = ['Voltou! Olha as luzes acendendo!', 'Muito obrigado pela ajuda! Sem você eu não teria conseguido.', 'Guardei para quem me ajudasse: um pente de 64 para a submetralhadora.', 'E leva isto aqui também, achei no armário da portaria.', 'Consertei, mas não prometo milagre. Se apagar de novo, corre aqui e aperta o botão!'];
export const PAIN = ['Ouch!!!', 'Tira essa coisa de mim!', 'Me ajuda!', 'Ai, minha perna!', 'Sai de cima de mim!'];

export class Speech {
  /** What is being said, or nothing. */
  text = '';
  #left = 0;
  #rest = 0;
  #queue: string[] = [];

  /** Nothing is being said or waiting to be, and the breath after the last line is over. */
  get free() { return !this.text && this.#rest <= 0 && !this.#queue.length; }

  /** @param first before all else that is waiting */
  say(text: string, first = false) { if (first) this.#queue.unshift(text); else this.#queue.push(text); }
  /** Takes back a line that is still waiting. */
  unsay(text: string) { this.#queue = this.#queue.filter((t) => t !== text); }
  /** Neither what is being said nor what is waiting matters any more. */
  hush() {
    if (this.text) this.#rest = SPEECH.gap;
    this.text = '';
    this.#queue = [];
  }

  update(dt: number) {
    if (this.text) {
      if ((this.#left -= dt) <= 0) { this.text = ''; this.#rest = SPEECH.gap; }
    } else {
      if (this.#rest > 0) this.#rest -= dt;
      if (this.#rest <= 0 && this.#queue.length) { this.text = this.#queue.shift()!; this.#left = secondsOf(this.text); }
    }
    return this.text;
  }
}
