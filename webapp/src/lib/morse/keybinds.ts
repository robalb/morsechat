import type { KeyMode, Keybinds } from '$lib/api/types';

export type KeyAction = 'straight' | 'left' | 'right' | 'transmit' | 'cancel';

/** The two ctrl keys, told apart by side: USB paddle adapters made for other
 * morse sites send left ctrl for one paddle and right ctrl for the other, and
 * `key` is "Control" for both. The names fit the server's 5 characters. */
const SIDED_KEYS: Record<string, string> = { ControlLeft: 'lctrl', ControlRight: 'rctrl' };

export function eventKey(e: KeyboardEvent): string {
  if (Object.hasOwn(SIDED_KEYS, e.code)) return SIDED_KEYS[e.code];
  return e.key === ' ' ? 'space' : e.key.toLowerCase();
}

export function isEditable(target: EventTarget | null): boolean {
  const element = target as Partial<HTMLElement> | null;
  if (!element || typeof element.tagName !== 'string') return false;
  if (element.isContentEditable) return true;
  const tag = element.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function bound(keys: string[] | undefined, key: string): boolean {
  return !!keys?.some((k) => k.toLowerCase() === key);
}

/** both iambic modes key with the paddles; they differ only in the keyer */
export function isIambic(mode: KeyMode): boolean {
  return mode === 'yambic' || mode === 'yambic_b';
}

export function matchAction(e: KeyboardEvent, keybinds: Keybinds, mode: KeyMode): KeyAction | null {
  if (!e.isTrusted || e.repeat || isEditable(e.target)) return null;

  const key = eventKey(e);
  if (bound(keybinds.cancel_message, key)) return 'cancel';
  if (bound(keybinds.transmit, key)) return 'transmit';

  if (isIambic(mode)) {
    if (bound(keybinds.yambic_left, key)) return 'left';
    if (bound(keybinds.yambic_right, key)) return 'right';
    return null;
  }

  const keys = [...keybinds.straight, ...keybinds.yambic_left, ...keybinds.yambic_right];
  return bound(keys, key) ? 'straight' : null;
}
