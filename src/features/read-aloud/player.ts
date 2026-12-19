// Speaks a list of sentences one by one and reports which one is being read.
//
// Why one utterance per sentence (not one for the whole selection):
// - the current sentence is known exactly, so it can be highlighted even with
//   voices that send no word "boundary" events;
// - Chrome cuts some voices off after ~15 s of one utterance;
// - pause, speed and voice changes take effect at once.
// Pause is done by cancelling and restarting the current sentence on resume,
// because speechSynthesis.pause() is unreliable on some systems, and hearing the
// whole sentence again helps the listener pick up the thread.

/** What the player needs from an utterance (a real SpeechSynthesisUtterance in the browser). */
export interface UtteranceLike {
  text: string;
  rate: number;
  pitch: number;
  lang: string;
  voice: SpeechSynthesisVoice | null;
  onend: ((event: Event) => void) | null;
  onerror: ((event: SpeechSynthesisErrorEvent) => void) | null;
}

/** What the player needs from speechSynthesis (faked in unit tests). */
export interface SpeechPort {
  speak(utterance: UtteranceLike): void;
  cancel(): void;
}

export type PlayerState = 'playing' | 'paused' | 'stopped';

export interface PlayerEvents {
  /** A sentence starts (index from 0). */
  onSentence(index: number, total: number): void;
  onState(state: PlayerState): void;
  /** Speech failed for a reason other than being stopped. */
  onError(message: string): void;
}

export interface PlayerOptions {
  synth: SpeechPort;
  makeUtterance: (text: string) => UtteranceLike;
  events: PlayerEvents;
  rate: number;
  pitch: number;
  voice: SpeechSynthesisVoice | null;
  lang: string;
  /**
   * Runs the next speak() a moment later. Chrome can drop a speak() that comes
   * straight after cancel(), so restarts wait a little. Tests pass a direct call.
   */
  defer?: (run: () => void) => void;
}

/** Errors that only mean "we stopped it ourselves". */
const QUIET_ERRORS = new Set(['interrupted', 'canceled']);

export class ReadAloudPlayer {
  private index = 0;
  private state: PlayerState = 'stopped';
  /** Bumped on every (re)start, so events from a cancelled utterance are ignored. */
  private generation = 0;
  private rate: number;
  private pitch: number;
  private voice: SpeechSynthesisVoice | null;
  private readonly defer: (run: () => void) => void;

  constructor(
    private readonly sentences: readonly string[],
    private readonly options: PlayerOptions,
  ) {
    this.rate = options.rate;
    this.pitch = options.pitch;
    this.voice = options.voice;
    this.defer = options.defer ?? ((run) => window.setTimeout(run, 40));
  }

  get currentState(): PlayerState {
    return this.state;
  }

  get currentIndex(): number {
    return this.index;
  }

  get total(): number {
    return this.sentences.length;
  }

  play(): void {
    if (this.sentences.length === 0) return;
    if (this.state === 'stopped') this.index = 0;
    this.setState('playing');
    this.speakCurrent();
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.generation++;
    this.options.synth.cancel();
    this.setState('paused');
  }

  togglePause(): void {
    if (this.state === 'playing') this.pause();
    else this.play();
  }

  stop(): void {
    if (this.state === 'stopped') return;
    this.generation++;
    this.options.synth.cancel();
    this.setState('stopped');
  }

  /** Moves by `step` sentences (-1 back, +1 forward), keeping the current state. */
  skip(step: number): void {
    const target = Math.min(this.sentences.length - 1, Math.max(0, this.index + step));
    if (target === this.index && this.state !== 'paused') return;
    this.index = target;
    if (this.state === 'playing') this.restart();
    else this.options.events.onSentence(this.index, this.sentences.length);
  }

  setRate(rate: number): void {
    this.rate = rate;
    if (this.state === 'playing') this.restart();
  }

  setPitch(pitch: number): void {
    this.pitch = pitch;
    if (this.state === 'playing') this.restart();
  }

  setVoice(voice: SpeechSynthesisVoice | null): void {
    this.voice = voice;
    if (this.state === 'playing') this.restart();
  }

  /** Re-reads the current sentence with the new settings. */
  private restart(): void {
    this.generation++;
    this.options.synth.cancel();
    this.speakCurrent();
  }

  private setState(state: PlayerState): void {
    if (this.state === state) return;
    this.state = state;
    this.options.events.onState(state);
  }

  private speakCurrent(): void {
    const generation = ++this.generation;
    const text = this.sentences[this.index]!;
    this.options.events.onSentence(this.index, this.sentences.length);

    const utterance = this.options.makeUtterance(text);
    utterance.rate = this.rate;
    utterance.pitch = this.pitch;
    utterance.lang = this.voice?.lang ?? this.options.lang;
    utterance.voice = this.voice;
    utterance.onend = () => {
      if (generation !== this.generation) return;
      this.next();
    };
    utterance.onerror = (event) => {
      if (generation !== this.generation || QUIET_ERRORS.has(event.error)) return;
      this.stop();
      this.options.events.onError(event.error);
    };
    this.defer(() => {
      // Still the latest request? (Stop or another restart may have come in meanwhile.)
      if (generation === this.generation && this.state === 'playing') this.options.synth.speak(utterance);
    });
  }

  private next(): void {
    if (this.index + 1 >= this.sentences.length) {
      this.index = 0;
      this.setState('stopped');
      return;
    }
    this.index++;
    this.speakCurrent();
  }
}
