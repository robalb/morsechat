import { getSocket, isTrainingChannel, sendMorseMessage } from '$lib/state/chat.svelte';
import { user } from '$lib/state/session.svelte';
import getDialect from '$lib/utils/dialects';

import { dotLength, render } from './decode';
import { isIambic, matchAction } from './keybinds';

const TYPING_GUARD = 3;
const MAX_PRESS = 1500;
const SUBMIT_IDLE = 600;

type Paddle = 'dot' | 'dash';
type Timer = ReturnType<typeof setTimeout> | undefined;

class Keyer {
  buffer = $state<number[]>([]);
  keyDown = $state(false);
  progress = $state(0);
  tone: { on: () => void; off: () => void } | null = null;

  #letterComplete = $state(false);
  #lastTime = 0;
  #paddles: Record<Paddle, boolean> = { dot: false, dash: false };
  #lastElement: Paddle | null = null;
  /** Iambic B paddle memory. A press of the other paddle while an element is
   * sent, from the start of its tone to the end of the space after it, is
   * remembered, and that element is sent next even if the paddle has been
   * released by then. */
  #memory: Record<Paddle, boolean> = { dot: false, dash: false };
  /** the element being sent, tone and space, or null when the keyer is idle */
  #sending: Paddle | null = null;
  #iambicTimer: Timer;
  #letterTimer: Timer;
  #releaseTimer: Timer;
  #submitTimer: Timer;
  #animation: number | undefined;
  #countdownStart = 0;

  text = $derived(
    render(this.buffer, {
      wpm: user.settings.wpm,
      dialect: getDialect(user.settings.dialect),
      readable: user.settings.show_readable,
      complete: this.#letterComplete,
    })
  );

  empty = $derived(this.buffer.length === 0);

  press(isLeft = true) {
    if (!isIambic(user.settings.key_mode)) {
      this.#down();
      return;
    }
    const paddle = this.#paddle(isLeft);
    this.#paddles[paddle] = true;
    if (user.settings.key_mode === 'yambic_b' && this.#sending && this.#sending !== paddle) {
      this.#memory[paddle] = true;
    }
    if (this.#iambicTimer === undefined) this.#iambic();
  }

  release(isLeft = true) {
    if (!isIambic(user.settings.key_mode)) {
      this.#up();
      return;
    }
    this.#paddles[this.#paddle(isLeft)] = false;
  }

  releaseAll() {
    this.#paddles = { dot: false, dash: false };
    this.#memory = { dot: false, dash: false };
    this.#sending = null;
    this.#lastElement = null;
    clearTimeout(this.#iambicTimer);
    this.#iambicTimer = undefined;
    this.#up();
  }

  #paddle(isLeft: boolean): Paddle {
    return isLeft === user.settings.left_is_dot ? 'dot' : 'dash';
  }

  #nextElement(): Paddle | null {
    // a remembered paddle counts the same as a held one (iambic B only)
    const dot = this.#paddles.dot || this.#memory.dot;
    const dash = this.#paddles.dash || this.#memory.dash;
    if (dot && dash) return this.#lastElement === 'dot' ? 'dash' : 'dot';
    if (dot) return 'dot';
    if (dash) return 'dash';
    return null;
  }

  #iambic() {
    const element = this.#nextElement();
    this.#lastElement = element;
    this.#sending = element;
    if (!element) {
      this.#iambicTimer = undefined;
      return;
    }
    this.#memory[element] = false;
    // iambic B: a paddle that is already held when the other element starts
    // counts as pressed during it. This is what sends one more alternating
    // element when both paddles are released during a squeeze.
    const other: Paddle = element === 'dot' ? 'dash' : 'dot';
    if (user.settings.key_mode === 'yambic_b' && this.#paddles[other]) this.#memory[other] = true;
    const dot = dotLength(user.settings.wpm);
    const length = element === 'dot' ? dot : 3 * dot;
    this.#down();
    this.#iambicTimer = setTimeout(() => {
      this.#up(length);
      this.#iambicTimer = setTimeout(() => this.#iambic(), dot);
    }, length);
  }

  #down() {
    if (this.keyDown) return;

    const now = Date.now();
    if (this.#lastTime > 0) this.buffer.push(now - this.#lastTime);
    this.#lastTime = now;
    this.keyDown = true;

    this.#letterComplete = false;
    clearTimeout(this.#letterTimer);
    this.#cancelSubmit();
    this.tone?.on();

    clearTimeout(this.#releaseTimer);
    this.#releaseTimer = setTimeout(() => this.#up(), MAX_PRESS);
  }

  /**
   * @param sent - the length of the element, when the keyer timed it. That is
   * what gets recorded, not the time measured around the timer: in Chrome the
   * two `Date.now()` calls sometimes come out 1 ms short of the timeout, and a
   * dah exactly three dots long that is recorded 1 ms short reads as a dit,
   * since presses split at three dots. The gap after it is measured from the
   * end of the element as sent, so the timer's delay is not lost but lands in
   * the gap.
   */
  #up(sent?: number) {
    if (!this.keyDown) return;

    const shouldAnnounce = this.buffer.length === TYPING_GUARD * 2;
    const now = Date.now();
    if (this.#lastTime > 0) {
      this.buffer.push(sent ?? now - this.#lastTime);
      this.#lastTime = sent === undefined ? now : this.#lastTime + sent;
    }
    this.keyDown = false;

    clearTimeout(this.#releaseTimer);
    this.tone?.off();

    if (shouldAnnounce && !isTrainingChannel()) getSocket()?.sendTyping(true);

    clearTimeout(this.#letterTimer);
    this.#letterTimer = setTimeout(
      () => (this.#letterComplete = true),
      3 * dotLength(user.settings.wpm)
    );

    this.#scheduleSubmit();
  }

  #scheduleSubmit() {
    this.#cancelSubmit();
    if (this.empty) return;
    this.#submitTimer = setTimeout(() => {
      this.#countdownStart = Date.now();
      this.#animation = requestAnimationFrame(() => this.#tick());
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
    const message = [...this.buffer];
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
    this.buffer = [];
    this.#lastTime = 0;
    this.#letterComplete = false;
    clearTimeout(this.#letterTimer);
    this.#cancelSubmit();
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
      this.press(action !== 'right');
    } else {
      this.release(action !== 'right');
    }
  }
}

export const keyer = new Keyer();
