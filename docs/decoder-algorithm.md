THis is an overview of the dynamic decoder algorithm implemented in `webapp/src/lib/morse/decode.ts`

### 1. Learning timing ratios without a WPM setting

The decoder does not require a predefined WPM setting. Instead, it learns the relative timing of the signals. In Morse code, a dah is three times the length of a dit, while the gaps inside a letter, between letters, and between words have relative lengths of 1, 3, and 7 dits, respectively.

The decoder waits until it observes two gaps whose durations differ by more than a factor of two. This provides evidence that it has encountered both an intra-letter gap and an inter-letter gap. It can then separate the observed presses and gaps into short and long groups and calculate an average for each.

### 2. Initial timing estimates

Before it has enough information to determine the timing ratios, the decoder uses a provisional estimate that treats the average gap as one dit, or assumes a 100 ms dit before any gap is observed. It also starts distinguishing dits from dahs once it observes presses that differ in length by more than a factor of two.

These initial classifications are displayed as pending dits and dahs, since they may change as more timing information becomes available. If the decoder cannot establish better timing estimates, it commits the initial guess after a silence twice as long as the shortest gap, and at most one second. Unless the one-second limit was reached, it then keeps the guess as its timing estimate.

### 3. Adapting to changes in sending speed

The decoder maintains four independent running averages:
- Dit duration.
- Dah duration.
- Intra-letter gap duration.
- Inter-letter gap duration.

Each new element is classified by comparing its duration against the midpoint between the two averages of its corresponding type.

After classification, the decoder updates only the relevant average, moving it one quarter of the way toward the newly observed duration. This allows it to follow gradual changes in sending speed without requiring a complete recalibration.

A word boundary is detected when a gap reaches at least 5/3 of the average inter-letter gap. This corresponds to five timing units, halfway between the expected three-unit letter gap and seven-unit word gap.

### 4. Committing decoded letters

Once a letter has been displayed, it is never changed. A letter is committed when the silence following it exceeds the midpoint between the intra-letter and inter-letter gap averages.

Only the letter currently being decoded can be revised. This means that new timing information can affect the pending letter, but cannot alter previously committed text.

### 5. Excluding unusual timings from the averages

Not every observed duration is suitable for updating the timing estimates.

Gaps lasting one second or longer are excluded from learning, since they are more likely to represent thinking pauses than intentional Morse timing. Similarly, a dah lasting more than 1.5 times the current average dah duration does not update that average. This prevents an unusually long key press from distorting the estimate.

### 6. Recovering from sudden increases in sending speed

When the sender increases their speed, the new inter-letter gaps can become similar in duration to the intra-letter gaps observed at the previous speed. As a result, the decoder may interpret multiple letters as a single, longer sequence of Morse elements.

To recover, the decoder checks whether the code it is about to display corresponds to a valid Morse letter. If it does not, the decoder uses the timings of that sequence to learn the new ratios and splits the sequence accordingly.

Because the sequence has not yet been committed, this recalibration does not require changing any text already displayed.

### 7. Recovering from sudden decreases in sending speed

When the sender slows down, the opposite problem occurs. Previously valid letters may be interpreted as sequences of individual dits and dahs, often producing runs of `e` and `t`. The dah durations may also become significantly longer than the current average.

The decoder cannot rely on gap durations alone to detect this situation. Genuine sequences such as `ee` or `tt`, as well as thinking pauses, can produce timing patterns that resemble a slowdown.

Instead, it looks for two over-long dahs within a run of letters resembling `e` and `t`. Once this condition is met, it uses the timings of the entire run to relearn the timing ratios. This only affects letters that have not yet been committed.

A normally decoded letter (one containing more than one element and no over-long dah) resets the current run.

---

## Irregularities handled by the decoder

The following results come from testing the decoder against simulated Morse input.

- **Different sending speeds:** The decoder works without a predefined speed setting. Tests cover dit durations from 20 to 600 ms (approximately 60 to 2 WPM). Simulated sending with ±10–20% timing variation decoded with 100% accuracy.
- **Gradual speed changes:** The decoder can follow changes spread over a sentence, adapting to speeds approximately three times faster or slower than the initial speed.
- **Uneven timing:** With timing variations of up to approximately ±30%, the decoder produces an average of around two incorrect characters per message.
- **Switching paddles:** Longer gaps caused by switching between paddles were tested successfully, including gaps 1.85 times longer than normal.
- **Unusually long key presses:** A single dah held for 1.4 seconds resulted in 98% of messages being decoded exactly.
- **Thinking pauses:** Pauses of arbitrary duration between words do not interfere with decoding.
- **Text containing many `e` and `t` letters:** Sequences such as `ee`, `tt`, `street tee`, and `r u … ok`, including pauses, did not cause incorrect recalibration in any test.
- **Sudden speed increases:** When the sender increases speed by a factor of 1.5–3, the decoder typically produces one or two incorrect characters before recovering.
- **Sudden slowdowns:** When both presses and gaps become two to six times longer, the decoder typically garbles approximately one word before recovering.

## Known limitations

There are several situations in which the current approach cannot reliably recover.

- **Slowing down only the gaps:** If the sender keeps press durations unchanged but increases the spacing between elements, letters may be split into sequences of `e` and `t`. Since the dah durations do not increase, the decoder never detects the condition needed to trigger recalibration.
- **Farnsworth timing:** When letters are spaced widely from the beginning, only approximately 5% of messages are decoded exactly. This is a separate issue related to how the initial inter-letter gap average is learned.
- **Letters immediately following a sudden speed change:** Recovery is not instantaneous, so some text around the transition may be decoded incorrectly.
  - During a slowdown, the decoder needs two over-long dahs to trigger recalibration. At a 2.5–3× slowdown, this can result in one or two garbled words. For example, `the` contains only one dah and cannot trigger recalibration on its own.
  - During a speed increase, recalibration only occurs when merged letters produce an invalid Morse sequence. If the merged sequence happens to correspond to a valid letter, the decoder will display the wrong character instead. For example, testing `et tu brute` with a 2× speed increase produced `ihbrute`.
  - The word boundary at the moment of a speed increase is lost. The gap is judged against the previous speed before the increase is detected, and at that speed it may be indistinguishable from an ordinary inter-letter gap.
- **Long sequences of `e` and `t` spanning multiple words:** Two over-long dahs within such a sequence can resemble a slowdown. The decoder may therefore recalibrate incorrectly, typically producing around three incorrect characters before recovering.
- **Insufficient timing information:** Some inputs do not contain enough variation to distinguish between dits, dahs, and different types of gaps. A single press, for example, provides no relative timing information and must be classified using the initial 100 ms estimate. In testing, a lone 250 ms press was decoded as `t`, while both `ee` and `tt` sent in isolation were decoded as `i`. Without additional timing evidence, these sequences are genuinely indistinguishable to the decoder.
- **Highly inconsistent timing:** When timing variations exceed approximately ±30%, classification errors increase. This is partly a consequence of using a single midpoint between the two running averages to classify each element.
