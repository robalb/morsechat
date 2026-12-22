import { getSocket, isTrainingChannel, sendMorseMessage } from '$lib/state/chat.svelte';
import { user } from '$lib/state/session.svelte';
import getDialect from '$lib/utils/dialects';

import { BeamDecoder } from './beam';
import type { Segment } from './abbreviations';
import { type Decoder, dotLength, highlight, render } from './decode';
import { isIambic, matchAction } from './keybinds';

const TYPING_GUARD = 3;
const MAX_PRESS = 1500;
const MAX_ELEMENTS = 8;
const SUBMIT_IDLE = 600;

const now = () => Math.round(performance.now());

type Paddle = 'dot' | 'dash';
type Timer = ReturnType<typeof setTimeout> | undefined;

class Keyer {
  decoder: Decoder = new BeamDecoder(getDialect(user.settings.dialect));
  keyDown = $state(false);
  progress = $state(0);
  empty = $state(true);
  tone: {
    sync: () => void;
    on: (at?: number) => void;
    off: (at?: number) => void;
    cancel: (at: number) => boolean;
  } | null = null;

  #morse = $state('');
  #readable = $state<Segment[]>([]);
  #paddles: Record<Paddle, boolean> = { dot: false, dash: false };
  #lastElement: Paddle | null = null;
  /** Iambic B paddle memory. A press of the other paddle while an element is
   * sent, from the start of its tone to the end of the space after it, is
   * remembered, and that element is sent next even if the paddle has been
   * released by then. */
  #memory: Record<Paddle, boolean> = { dot: false, dash: false };
  /** the element being sent, tone and space, or null when the keyer is idle */
  #sending: Paddle | null = null;
  /** when the paddles are read for the next element: the end of the space */
  #decision = 0;
  /** the next element, as the paddles stand; its tone is already scheduled */
  #planned: Paddle | null = null;
  #run = 0;
  #iambicTimer: Timer;
  #deadlineTimer: Timer;
  #releaseTimer: Timer;
  #submitTimer: Timer;
  #animation: number | undefined;
  #countdownStart = 0;
  #clock = 0;

  text = $derived(user.settings.show_readable ? this.#readable : [{ text: this.#morse }]);

  press(isLeft = true, t = now()) {
    if (!isIambic(user.settings.key_mode)) {
      this.#down(Math.round(t));
      return;
    }
    const paddle = this.#paddle(isLeft);
    this.#paddles[paddle] = true;
    this.#run = this.#sending ? 1 : 0;
    if (user.settings.key_mode === 'yambic_b' && this.#sending && this.#sending !== paddle) {
      this.#memory[paddle] = true;
    }
    if (this.#iambicTimer === undefined) this.#iambic();
    else this.#plan(t);
  }

  release(isLeft = true, t = now()) {
    if (!isIambic(user.settings.key_mode)) {
      this.#up(Math.round(t));
      return;
    }
    this.#paddles[this.#paddle(isLeft)] = false;
    this.#plan(t);
  }

  releaseAll() {
    this.#paddles = { dot: false, dash: false };
    this.#memory = { dot: false, dash: false };
    this.#sending = null;
    this.#planned = null;
    this.#lastElement = null;
    clearTimeout(this.#iambicTimer);
    this.#iambicTimer = undefined;
    this.#up();
    this.tone?.off();
  }

  #paddle(isLeft: boolean): Paddle {
    return isLeft === user.settings.left_is_dot ? 'dot' : 'dash';
  }

  #nextElement(): Paddle | null {
    if (this.#run >= MAX_ELEMENTS) return null;
    // a remembered paddle counts the same as a held one (iambic B only)
    const dot = this.#paddles.dot || this.#memory.dot;
    const dash = this.#paddles.dash || this.#memory.dash;
    if (dot && dash) return this.#lastElement === 'dot' ? 'dash' : 'dot';
    if (dot) return 'dot';
    if (dash) return 'dash';
    return null;
  }

  #length(element: Paddle) {
    const dot = dotLength(user.settings.wpm);
    return element === 'dot' ? dot : 3 * dot;
  }

  /**
   * Schedules the tone of the element the paddles now ask for next, in place
   * of the one scheduled before, so it sounds on time even if the timer that
   * starts it runs late. A paddle change made after the decision point, whose
   * event only arrived late, is left for the element after; so is one that
   * comes after the planned tone started sounding, which is then sent.
   */
  #plan(t = this.#decision) {
    if (!this.#sending || t > this.#decision) return;
    const next = this.#nextElement();
    if (next === this.#planned) return;
    if (this.#planned && this.tone?.cancel(this.#decision) === false) return;
    this.#planned = next;
    if (next) {
      this.tone?.on(this.#decision);
      this.tone?.off(this.#decision + this.#length(next));
    }
  }

  #iambic(start?: number) {
    const scheduled = this.#planned;
    const element = scheduled ?? this.#nextElement();
    this.#planned = null;
    this.#lastElement = element;
    this.#sending = element;
    if (!element) {
      this.#memory = { dot: false, dash: false };
      this.#iambicTimer = undefined;
      return;
    }
    this.#run++;
    this.#memory[element] = false;
    // iambic B: a paddle that is already held when the other element starts
    // counts as pressed during it. This is what sends one more alternating
    // element when both paddles are released during a squeeze.
    const other: Paddle = element === 'dot' ? 'dash' : 'dot';
    if (user.settings.key_mode === 'yambic_b' && this.#paddles[other]) this.#memory[other] = true;
    const t = start ?? now();
    const end = t + this.#length(element);
    const decision = end + dotLength(user.settings.wpm);
    if (start === undefined) this.tone?.sync();
    if (!scheduled) {
      this.tone?.on(t);
      this.tone?.off(end);
    }
    this.#down(t, false);
    this.#decision = decision;
    this.#plan();
    this.#iambicTimer = setTimeout(() => {
      this.#up(end, false);
      this.#iambicTimer = setTimeout(() => this.#iambic(decision), decision - performance.now());
    }, end - performance.now());
  }

  #down(t = now(), sound = true) {
    if (this.keyDown) return;
    if (this.empty) this.reset();

    this.#clock = Math.max(t, this.#clock);
    this.keyDown = true;
    this.decoder.down(this.#clock);
    this.#cancelSubmit();
    if (sound) this.tone?.on();

    clearTimeout(this.#releaseTimer);
    this.#releaseTimer = setTimeout(() => this.#up(this.#clock + MAX_PRESS), MAX_PRESS);
    this.#update();
  }

  #up(t = now(), sound = true) {
    if (!this.keyDown) return;

    const shouldAnnounce = this.decoder.timings.length === TYPING_GUARD * 2;
    this.#clock = Math.max(t, this.#clock);
    this.keyDown = false;
    this.decoder.up(this.#clock);

    clearTimeout(this.#releaseTimer);
    if (sound) this.tone?.off();

    if (shouldAnnounce && !isTrainingChannel()) getSocket()?.sendTyping(true);

    this.#update();
    this.#scheduleSubmit();
  }

  #update() {
    clearTimeout(this.#deadlineTimer);
    const deadline = this.decoder.nextDeadline();
    if (deadline !== null) {
      this.#deadlineTimer = setTimeout(() => {
        this.#clock = now();
        this.decoder.tick(this.#clock);
        this.#update();
      }, deadline - performance.now());
    }
    this.#morse = render(this.decoder, false);
    this.#readable = highlight(this.decoder, this.#animation !== undefined);
    this.empty = this.decoder.timings.length === 0;
  }

  #scheduleSubmit() {
    this.#cancelSubmit();
    if (this.empty) return;
    this.#submitTimer = setTimeout(() => {
      this.#countdownStart = Date.now();
      this.#animation = requestAnimationFrame(() => this.#tick());
      this.#update();
    }, SUBMIT_IDLE);
  }

  #tick() {
    const progress = (Date.now() - this.#countdownStart) / user.settings.submit_delay;
    if (progress < 100) {
      this.progress = progress;
      this.#animation = requestAnimationFrame(() => this.#tick());
      return;
    }
    this.progress = 0;
    void this.#send();
  }

  #cancelSubmit() {
    clearTimeout(this.#submitTimer);
    if (this.#animation !== undefined) cancelAnimationFrame(this.#animation);
    this.#animation = undefined;
    this.progress = 0;
  }

  async send() {
    if (this.empty) return;
    this.#cancelSubmit();
    await this.#send();
  }

  async #send() {
    const message = this.decoder.timings;
    if (message.length === 0) return;
    this.reset();
    await sendMorseMessage(message);
  }

  clear() {
    if (this.empty) return;
    this.reset();
    getSocket()?.sendTyping(false);
  }

  reset() {
    this.decoder = new BeamDecoder(getDialect(user.settings.dialect));
    this.#cancelSubmit();
    this.#update();
  }

  listen(): () => void {
    const down = (e: KeyboardEvent) => this.#handleKey(e, true);
    const up = (e: KeyboardEvent) => this.#handleKey(e, false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      this.releaseAll();
    };
  }

  #handleKey(e: KeyboardEvent, isDown: boolean) {
    const action = matchAction(e, user.settings.keybinds, user.settings.key_mode);
    if (!action) return;

    if (action === 'cancel') {
      if (isDown) this.clear();
    } else if (action === 'transmit') {
      if (isDown) void this.send();
    } else if (isDown) {
      this.press(action !== 'right', e.timeStamp);
    } else {
      this.release(action !== 'right', e.timeStamp);
    }
  }
}

export const keyer = new Keyer();
