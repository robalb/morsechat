This is an overview of the Morse code decoder algorithm used for both keyed messages and received messages. The algorithm is defined in `webapp/src/lib/morse/beam.ts`.
Note that this project also contains a fixed-speed decoder in `webapp/src/lib/morse/decode.ts`. The fixed speed decoder is not being used, and simply acts as baseline reference for decoder implementations.
The backend decodes sent messages with a Go port of the same algorithm, in `backend/internal/morse/beam.go`. Running `npm run compare-go` in `webapp` replays the test corpus through both implementations and fails if any decoder state differs.
The backend's text is what the bad language filter checks, so it must match what receivers see. The backend decodes with the sender's dialect when it is european extended, and with international otherwise; it reads the extended letters as the plain letters they look like (`ü` as `u`), so the filter sees them.

The Decoder algorythm is Machine-generated, and could be summarized as a mix of a classical Bayesian Beam Search Decoder, and a Student descent decoder (the student here is an LLM tirelessly tweaking parameters.)
If you are a human, And you want to gain some understanding of this, I recomment the following write up for a similar algorithm: https://101-things.readthedocs.io/en/latest/ham_fist.html

The rest of this document is Machine-generated.

### 1. Competing readings instead of one

Morse timing is ambiguous until the decoder knows the sender's speed: a gap can be inside a letter or between letters, and a press can be a dit or a dah. Instead of deciding each timing as it arrives, the decoder keeps up to 35 competing readings of the message (a beam search). Each reading has:
- the letters read so far, and the dits and dahs of the letter being keyed;
- its own estimates of four durations: dit, dah, gap inside a letter, and gap between letters;
- a score: how likely the reading makes the timings so far (a log-probability).

Every new press or gap extends each reading in every way it could be read, and the 35 best are kept. Two readings that agree on the letter being keyed, and whose four estimates are within 10% of each other, count as the same, and only the better one is kept.

### 2. Reading a timing

A press is a dit or a dah. A press longer than 250 ms is always a dah: nobody keys dits that slowly (250 ms is about 5 WPM).

A gap is inside a letter (only possible while a letter is open), between letters, or between words. Before its duration is considered, a gap between letters is taken to be 70% likely and a gap between words 30%.

Each reading scores a duration by how far it is from its estimate on a log scale (a log-normal distribution). The allowed spread depends on what the reading has seen: about ±25% once it has seen that kind of duration, ±50% if it has only seen its counterpart (for example a dah but no dit yet), and ±70% before either.

A gap between words is expected at 7/3 of the gap between letters. Any longer gap fits just as well, so thinking pauses between words cost nothing.

Each finished letter costs a factor of 1/26, the chance of any one letter; without it, splitting everything into `e` and `t` would be free. A code that can no longer become a letter, or a finished code that isn't one, costs a further penalty. Such a code is shown as raw dits and dahs.

### 3. Learning the speed

There is no WPM setting. The first press sets all four estimates using the textbook ratios: a dah is 3 dits, a gap inside a letter 1 dit, and a gap between letters 3 dits. A prior favours a 100 ms dit.

Each observation moves its own estimate toward the observed duration. The first few observations are averaged, and after that each one moves the estimate a quarter of the way. Estimates not yet observed follow the others: a dah stays three dits until a dah is seen, and the gap between letters stays three times the gap inside a letter until one is seen. The gap inside a letter equals the dit until one is seen. The long kinds are kept at least twice the short ones.

### 4. Sudden changes

- **Speed changes:** when a duration is more than 1.5 times off its estimate, an extra reading rescales all four estimates by that factor. It starts about 3000 times less likely, and takes over when the following timings confirm the new speed.
- **A dah held far too long:** a dah more than 1.5 times its estimate also gets a reading that doesn't learn from it, with the same penalty.

### 5. Showing letters

A letter is shown once every plausible reading agrees on it. Plausible means at most 20 times less likely than the best reading. Readings that disagree with a shown letter are dropped.

Spaces are not part of that agreement. They follow the best reading and can still appear or disappear while the message is keyed. Shown letters don't change, except in the case described in section 6.

Letters the readings don't agree on yet, and the letter being keyed, are shown as dits and dahs.

While the key is silent, the open letter is closed at the midpoint between the two gap estimates if all plausible readings agree on it, and otherwise after one second. After one second of silence, the letters of the best reading are shown even if the readings still disagree, and readings with other letters are dropped. From then on, only the rewrite described in section 6 can change them.

### 6. Rewriting a misread start

Early in a message, letters can be shown on weak evidence, and dropping the readings that disagree can leave none that explains the rest of the message. This happens in two cases:
- a first word whose gaps all look alike, such as `eee` read as `s`;
- fumbled first presses that set a wrong speed.

To recover, the decoder keeps a second set of readings. This set is never trimmed to match the shown letters, and it only closes a letter after one second of silence. When its best reading becomes about 400 times more likely than the best reading that matches the shown text, the shown text is replaced entirely and decoding continues from that reading.

The two readings are compared with their open letters closed. A rewrite is only considered once the free reading has seen all four kinds of duration.

---

## Tests performed

`webapp/test/corpus` holds 62 phrases (call signs, Q codes, abbreviations, and chat), simulated operators who send them, and recordings of real keying. `webapp/test/corpus/bench.ts` measures the decoder on them. Results are given for the development half and the held-out half of the simulated operators:

- **Textbook timing at 8–25 WPM:** every message is decoded exactly.
- **Simulated human operators:** 90% and 85% of messages have every letter right (spaces ignored), and 45% and 41% are exact including spaces. 3.4% and 4.3% of letters are wrong.
- **Real recordings:** all 11 have every letter right, and 7 are exact.
- **Display delay:** letters appear on average 0.5 s after their last element, and 90% of them within 1.0–1.5 s.

The following behaviour is covered by `webapp/test/decode.test.ts`:

- **Any speed:** dits from 20 to 240 ms read the same.
- **Gradual speed changes:** a pangram whose speed drifts 0.5% per element, ending about 2.7 times faster or slower.
- **Sudden slowdowns:** speeds 3 and 6 times slower are read exactly.
- **Sudden speed increases:** after keying becomes twice as fast, decoding recovers within a few letters.
- **Switching paddles:** gaps 1.7 times longer than normal between a dit and a dah.
- **Heavy fist:** presses 45 ms longer and gaps 45 ms shorter at a 100 ms dit.
- **A dah held for 1.4 seconds.**
- **Letters spaced far apart (Farnsworth timing).**
- **Thinking pauses** of 1.5–2 s between words.
- **Words of `e` and `t`:** the first words `e`, `t`, `ee`, `tt`, `et`, `te`, `e e`, `eee`, `eeee`, and `ttt`, and runs of them later in a message.
- **Fumbled starts:** fast taps before the message.

## Known limitations

- **Word spaces:** in about half of the simulated messages a word space is missing or extra, even when every letter is right. Spaces can also change while the message is keyed.
- **Uneven timing:**
  - With gaps varying more than ±20%, 79–84% of messages have every letter right, against 97% below that.
  - Straight-key operators score 82–85%, against 96–100% for iambic keying.
  - Very short gaps between two dits (key bounce) bring it to 75–82%.
- **A visible correction:** when the start was misread, the wrong text stays on screen until enough of the message has been keyed. In `eee de k1abc`, `sot` was shown from 1.6 s to 3.7 s before being replaced.
- **Sudden speed increases:** a few letters around the change may be wrong.
- **Insufficient timing information:** a lone press is classified using the 100 ms prior, so a 100 ms press is `e` and a 300 ms press is `t`.
- **Not a goal:** long runs of `e` and `t` that aren't real phrases.
