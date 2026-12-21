const PAIRS: Record<string, string> = {
  ㄱㄱ: 'ㄲ',
  ㄷㄷ: 'ㄸ',
  ㅂㅂ: 'ㅃ',
  ㅅㅅ: 'ㅆ',
  ㅈㅈ: 'ㅉ',
  ㅗㅏ: 'ㅘ',
  ㅗㅐ: 'ㅙ',
  ㅗㅣ: 'ㅚ',
  ㅜㅓ: 'ㅝ',
  ㅜㅔ: 'ㅞ',
  ㅜㅣ: 'ㅟ',
  ㅡㅣ: 'ㅢ',
  ㅑㅣ: 'ㅒ',
  ㅕㅣ: 'ㅖ',
};
const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const FINALS = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

const PAIR = new RegExp(Object.keys(PAIRS).join('|'), 'g');
const SYLLABLE = new RegExp(
  `([${INITIALS}])([ㅏ-ㅣ])(?:(${FINALS.slice(1).sort((a, b) => b.length - a.length).join('|')})(?![ㅏ-ㅣ]))?`,
  'g',
);

function hangul(word: string): string {
  return word
    .replace(PAIR, (pair) => PAIRS[pair])
    .replace(SYLLABLE, (_, initial: string, vowel: string, final = '') =>
      String.fromCharCode(0xac00 + (INITIALS.indexOf(initial) * 21 + vowel.charCodeAt(0) - 0x314f) * 28 + FINALS.indexOf(final)),
    );
}

export function compose(text: string, done: boolean): string {
  const tokens = text.split(/(\s+)/);
  const closed = done ? tokens.length : tokens.length - 1;
  return tokens.map((token, i) => (i < closed ? hangul(token) : token)).join('');
}
