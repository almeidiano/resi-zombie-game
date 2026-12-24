/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** What invite links point to; the page's own address when left out. */
  readonly VITE_SITE_URL?: string;
  readonly VITE_SERVER_URL?: string;
}

interface Window {
  /** Older versions of Safari. */
  webkitAudioContext?: typeof AudioContext;
  /** The running game, to look around in from the console during development. */
  __game?: import('./main.ts').Game;
}
