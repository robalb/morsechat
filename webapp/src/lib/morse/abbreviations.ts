export interface Abbreviation {
  word: string;
  meaning: string;
  prosign?: string;
  overline?: boolean;
  where?: 'last' | 'end' | 'alone';
}

export interface Segment {
  text: string;
  abbreviation?: Abbreviation;
}

export const prosigns: Abbreviation[] = [
  { word: 'SK', meaning: 'end of contact', overline: true },
  { word: '........', prosign: 'HH', meaning: 'error, correction follows' },
  { word: 'SOS', meaning: 'distress call', overline: true },
  { word: '+', prosign: 'AR', meaning: 'end of message', where: 'end', overline: true },
  { word: '(', prosign: 'KN', meaning: 'over to you only', where: 'last', overline: true },
  { word: '=', prosign: 'BT', meaning: 'new paragraph' },
  { word: '&', prosign: 'AS', meaning: 'wait', where: 'end', overline: true },
  { word: 'BK', meaning: 'back to you', overline: true },
  { word: 'CL', meaning: 'closing my station', overline: true },
  { word: 'K', meaning: 'go ahead, anyone', where: 'last' },
  { word: 'R', meaning: 'received', where: 'alone' },
  { word: 'C', meaning: 'correct, yes', where: 'alone' },
  { word: '?', meaning: 'please repeat', where: 'alone' },
];

export const abbreviations: Abbreviation[] = [
  { word: 'CQ', meaning: 'calling anyone' },
  { word: 'DE', meaning: 'this is' },
  { word: 'BK', meaning: 'back to you' },
  { word: 'CS', meaning: 'calling station' },
  { word: 'CL', meaning: 'closing my station' },
  { word: '? AA', meaning: 'repeat all after' },
  { word: '? AB', meaning: 'repeat all before' },
  { word: '? WA', meaning: 'repeat the word after' },
  { word: '? WB', meaning: 'repeat the word before' },
  { word: 'NIL', meaning: 'nothing for you' },
  { word: 'AGN', meaning: 'again' },
  { word: 'CFM', meaning: 'confirm' },
  { word: 'ES', meaning: 'and' },
  { word: 'FB', meaning: 'great (fine business)' },
  { word: 'TU', meaning: 'thank you' },
  { word: 'TNX', meaning: 'thanks' },
  { word: 'THX', meaning: 'thanks' },
  { word: 'PSE', meaning: 'please' },
  { word: 'PLS', meaning: 'please' },
  { word: 'UR', meaning: 'your, you are' },
  { word: 'HR', meaning: 'here' },
  { word: 'FER', meaning: 'for' },
  { word: 'OP', meaning: 'operator' },
  { word: 'RST', meaning: 'signal report' },
  { word: 'RPT', meaning: 'repeat' },
  { word: 'HW?', meaning: 'how do you copy?' },
  { word: 'CPY', meaning: 'copy' },
  { word: 'SRI', meaning: 'sorry' },
  { word: 'ABT', meaning: 'about' },
  { word: 'BTU', meaning: 'back to you' },
  { word: 'GM', meaning: 'good morning' },
  { word: 'GA', meaning: 'good afternoon, go ahead' },
  { word: 'GE', meaning: 'good evening' },
  { word: 'GN', meaning: 'good night' },
  { word: 'GL', meaning: 'good luck' },
  { word: 'CU', meaning: 'see you' },
  { word: 'CUL', meaning: 'see you later' },
  { word: 'OM', meaning: 'fellow operator (old man)' },
  { word: 'OG', meaning: 'fellow operator (old girl)' },
  { word: 'WX', meaning: 'weather' },
  { word: 'RIG', meaning: 'radio' },
  { word: 'ANT', meaning: 'antenna' },
  { word: 'PWR', meaning: 'power' },
  { word: 'DX', meaning: 'long distance' },
  { word: 'NR', meaning: 'number' },
  { word: 'VY', meaning: 'very' },
  { word: 'GUD', meaning: 'good' },
  { word: 'MNI', meaning: 'many' },
  { word: '72', meaning: 'best regards (low power)' },
  { word: '73', meaning: 'best regards' },
  { word: '77', meaning: 'long live CW' },
  { word: '88', meaning: 'love and kisses' },
];

export const qcodes: Abbreviation[] = [
  { word: 'QRA', meaning: 'the name of my station is' },
  { word: 'QRA?', meaning: 'what is the name of your station?' },
  { word: 'QRL', meaning: 'this frequency is busy' },
  { word: 'QRL?', meaning: 'is this frequency in use?' },
  { word: 'QRM', meaning: 'I have interference' },
  { word: 'QRM?', meaning: 'do you have interference?' },
  { word: 'QRQ', meaning: 'send faster' },
  { word: 'QRQ?', meaning: 'shall I send faster?' },
  { word: 'QRS', meaning: 'send slower' },
  { word: 'QRS?', meaning: 'shall I send slower?' },
  { word: 'QRT', meaning: 'I am stopping' },
  { word: 'QRT?', meaning: 'shall I stop sending?' },
  { word: 'QRU', meaning: 'I have nothing for you' },
  { word: 'QRU?', meaning: 'do you have anything for me?' },
  { word: 'QRV', meaning: 'I am ready' },
  { word: 'QRV?', meaning: 'are you ready?' },
  { word: 'QRX', meaning: 'wait, I will call you again' },
  { word: 'QRX?', meaning: 'when will you call again?' },
  { word: 'QRZ', meaning: 'you are being called by' },
  { word: 'QRZ?', meaning: 'who is calling me?' },
  { word: 'QSL', meaning: 'I confirm receipt' },
  { word: 'QSL?', meaning: 'can you confirm receipt?' },
  { word: 'QSO', meaning: 'contact, conversation' },
  { word: 'QST', meaning: 'general call to all amateurs' },
  { word: 'QSY', meaning: 'change frequency' },
  { word: 'QSY?', meaning: 'shall I change frequency?' },
  { word: 'QTH', meaning: 'my location is' },
  { word: 'QTH?', meaning: 'what is your location?' },
  { word: 'QTR', meaning: 'the correct time is' },
  { word: 'QTR?', meaning: 'what is the correct time?' },
];

export const examples = [
  { text: 'CQ CQ DE IT0ABC K', meaning: 'calling anyone, this is IT0ABC, go ahead' },
  { text: 'IT0ABC DE US1XYZ GM TNX FER CALL = UR RST 599 = QTH PARIS = HW? (', meaning: 'IT0ABC, this is US1XYZ: good morning, thanks for the call. Your signal report is 599. My location is Paris. How do you copy me? Over to you only.' },
  { text: 'PSE QRS', meaning: 'please send slower' },
  { text: '? AA QTH', meaning: 'please repeat everything after QTH' },
  { text: 'TU FER QSO 73 SK', meaning: 'thanks for the contact, best regards, end of contact' },
];

const all = [...prosigns, ...abbreviations, ...qcodes];
const lookup = new Map(all.map((entry) => [entry.word.toLowerCase(), entry]));
const exact = new Map(prosigns.map((entry) => [entry.word, entry]));

export function describe({ prosign, meaning }: Abbreviation): string {
  return prosign ? `${prosign}: ${meaning}` : meaning;
}

const tones = 8;

export function shade(abbreviation: Abbreviation): string {
  return `var(--abbr-tone-${all.indexOf(abbreviation) % tones})`;
}

export function label(text: string, { word, prosign, overline }: Abbreviation): string {
  return overline ? (prosign ?? word) : text;
}

export function annotate(text: string, done: boolean): Segment[] {
  const tokens = text.split(/(\s+)/);
  const closed = done ? tokens.length : tokens.length - 1;
  const words = tokens.filter((token, i) => i % 2 === 0 && token);
  const segments: Segment[] = [];
  const add = (segment: Segment) => {
    const last = segments.at(-1);
    if (!segment.text) return;
    if (last && !last.abbreviation && !segment.abbreviation) last.text += segment.text;
    else segments.push(segment);
  };
  for (let i = 0; i < tokens.length; i += 2) {
    const pair = i + 2 < closed ? lookup.get(`${tokens[i]} ${tokens[i + 2]}`.toLowerCase()) : undefined;
    if (pair) {
      add({ text: tokens.slice(i, i + 3).join(''), abbreviation: pair });
      add({ text: tokens[i + 3] ?? '' });
      i += 2;
      continue;
    }
    const one = i < closed ? (exact.get(tokens[i]) ?? lookup.get(tokens[i].toLowerCase())) : undefined;
    const rest = tokens.slice(i + 1).filter((token) => token.trim()).length;
    const fits = one && (!one.where || (done && { last: !rest, end: rest <= 1, alone: words.length === 1 }[one.where]));
    add(fits ? { text: tokens[i], abbreviation: one } : { text: tokens[i] });
    add({ text: tokens[i + 1] ?? '' });
  }
  return segments;
}
