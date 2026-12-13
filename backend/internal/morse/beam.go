package morse

import (
	"cmp"
	"math"
	"slices"
	"strings"
)

const (
	beamWidth  = 35
	margin     = 3.0
	rewrite    = 6.0
	sameWithin = 0.1
	unlikely   = -8.0
	jump       = -8.0
	guessedDot = 100.0
	longestDit = 250.0
	forceAfter = 1000.0
)

const (
	dit = iota
	dah
	gap
	letterGap
)

var (
	wordPrior = 0.3
	anyLetter = -math.Log(26)
	ratios    = [4]float64{1, 3, 1, 3}
	marks     = [2]string{".", "-"}
)

type Letter struct {
	Code string
	Char string
}

type node struct {
	Letter
	plain int
	prev  *node
}

type reading struct {
	letters *node
	code    string
	means   [4]float64
	seen    [4]int
	score   float64
}

type Decoder struct {
	Pending   string
	table     map[string]string
	prefixes  map[string]bool
	beam      []*reading
	free      []*reading
	shown     *node
	timings   int
	committed int
	last      float64
	pressed   bool
}

func NewDecoder(dialect string) *Decoder {
	table := morseCodeMap
	if dialect == "extended" {
		table = extendedCodeMap
	}
	d := &Decoder{table: table, prefixes: map[string]bool{}, beam: []*reading{{}}}
	d.free = d.beam
	for code := range table {
		for i := range code {
			d.prefixes[code[:i+1]] = true
		}
	}
	return d
}

func (d *Decoder) Letters() []Letter {
	var letters []Letter
	for n := d.shown; n != nil; n = n.prev {
		letters = append(letters, n.Letter)
	}
	slices.Reverse(letters)
	return letters
}

func fit(ms, mean, sigma float64) float64 {
	z := math.Log(ms/mean) / sigma
	return -math.Log(sigma) - z*z/2
}

func spread(r *reading, c int) float64 {
	if r.seen[c] > 0 {
		return 0.25
	}
	if r.seen[c^1] > 0 {
		return 0.5
	}
	return 0.7
}

func count(r *reading) int {
	if r.letters == nil {
		return 0
	}
	return r.letters.plain
}

func after(r *reading, from int) []*node {
	var tail []*node
	for n := r.letters; n != nil && n.plain > from; n = n.prev {
		if n.Code != " " {
			tail = append(tail, n)
		}
	}
	slices.Reverse(tail)
	return tail
}

func sameLetters(a, b *reading) bool {
	x, y := a.letters, b.letters
	for {
		for x != nil && x.Code == " " {
			x = x.prev
		}
		for y != nil && y.Code == " " {
			y = y.prev
		}
		if x == y {
			return true
		}
		if x == nil || y == nil || x.plain != y.plain || x.Code != y.Code {
			return false
		}
		x, y = x.prev, y.prev
	}
}

func same(a, b *reading) bool {
	if a.code != b.code {
		return false
	}
	for i, mean := range a.means {
		if math.Abs(mean/b.means[i]-1) >= sameWithin {
			return false
		}
	}
	return true
}

func keep(beam []*reading, ok func(*reading) bool) []*reading {
	var kept []*reading
	for _, r := range beam {
		if ok(r) {
			kept = append(kept, r)
		}
	}
	return kept
}

func byScore(beam []*reading) {
	slices.SortStableFunc(beam, func(a, b *reading) int { return cmp.Compare(b.score, a.score) })
}

func (d *Decoder) Down(t float64) {
	d.Tick(t)
	if d.timings > 0 {
		d.push(t - d.last)
	}
	d.last = t
	d.pressed = true
}

func (d *Decoder) Up(t float64) {
	if !d.pressed {
		return
	}
	d.pressed = false
	d.push(t - d.last)
	d.last = t
}

func (d *Decoder) Tick(t float64) {
	deadline, ok := d.NextDeadline()
	if !ok || t < deadline {
		return
	}
	d.beam = d.closeAll(d.beam)
	if t-d.last >= forceAfter {
		d.free = d.closeAll(d.free)
		best := d.beam[0]
		d.beam = keep(d.beam, func(r *reading) bool { return sameLetters(r, best) })
	}
	d.settle()
}

func (d *Decoder) NextDeadline() (float64, bool) {
	if d.pressed || d.Pending == "" {
		return 0, false
	}
	best := d.beam[0]
	sure := true
	for _, r := range d.plausible() {
		if r.code != best.code || count(r) != d.committed {
			sure = false
		}
	}
	if sure && best.code != "" {
		midpoint := (best.means[gap] + best.means[letterGap]) / 2
		return d.last + math.Min(midpoint, forceAfter), true
	}
	return d.last + forceAfter, true
}

func (d *Decoder) plausible() []*reading {
	best := d.beam[0].score
	return keep(d.beam, func(r *reading) bool { return r.score >= best-margin })
}

func (d *Decoder) closeAll(beam []*reading) []*reading {
	closed := make([]*reading, len(beam))
	for i, r := range beam {
		closed[i] = d.close(r)
	}
	byScore(closed)
	return closed
}

func (d *Decoder) push(ms float64) {
	isGap := d.timings%2 == 1
	d.timings++
	d.beam = d.extend(d.beam, ms, isGap)
	d.free = d.extend(d.free, ms, isGap)
	d.settle()
}

func (d *Decoder) extend(beam []*reading, ms float64, isGap bool) []*reading {
	next := make([]*reading, 0, 3*len(beam))
	for _, r := range beam {
		if isGap {
			next = append(next, d.gap(r, ms)...)
		} else {
			next = append(next, d.press(r, ms)...)
		}
	}
	byScore(next)
	kept := make([]*reading, 0, beamWidth)
	for _, r := range next {
		if len(kept) == beamWidth {
			break
		}
		if !slices.ContainsFunc(kept, func(k *reading) bool { return same(k, r) }) {
			kept = append(kept, r)
		}
	}
	return kept
}

func (d *Decoder) press(r *reading, ms float64) []*reading {
	kinds := []int{dit, dah}
	if ms > longestDit {
		kinds = []int{dah}
	}
	var readings []*reading
	for _, c := range kinds {
		next := *r
		next.code = r.code + marks[c]
		if d.prefixes[r.code] && !d.prefixes[next.code] {
			next.score += unlikely
		}
		readings = append(readings, d.observe(&next, ms, c)...)
	}
	return readings
}

func (d *Decoder) gap(r *reading, ms float64) []*reading {
	closed := d.close(r)
	word := 7.0 / 3 * r.means[letterGap]
	var readings []*reading
	if r.code != "" {
		readings = append(readings, d.observe(r, ms, gap)...)
	}
	between := *closed
	between.score = closed.score + math.Log(1-wordPrior)
	readings = append(readings, d.observe(&between, ms, letterGap)...)
	spaced := *closed
	spaced.letters = &node{Letter{Code: " ", Char: "  "}, count(closed), closed.letters}
	spaced.score = closed.score + math.Log(wordPrior) + fit(math.Min(ms, word), word, spread(r, letterGap))
	return append(readings, &spaced)
}

func (d *Decoder) observe(r *reading, ms float64, c int) []*reading {
	means := r.means
	score := r.score
	if means == [4]float64{} {
		for i, ratio := range ratios {
			means[i] = ratio * ms / ratios[c]
		}
		q := math.Log(means[dit]/guessedDot) / 0.7
		score = r.score - q*q/2
	}
	fits := fit(ms, means[c], spread(r, c))
	factor := ms / means[c]
	readings := []*reading{d.learn(r, means, score+fits, ms, c)}
	if c == dah && factor > 1.5 {
		held := *r
		held.means = means
		held.score = score + unlikely
		readings = append(readings, &held)
	}
	if math.Abs(math.Log(factor)) > 0.4 {
		scaled := means
		for i := range scaled {
			scaled[i] *= factor
		}
		readings = append(readings, d.learn(r, scaled, score+jump+fit(ms, ms, spread(r, c)), ms, c))
	}
	return readings
}

func (d *Decoder) learn(r *reading, means [4]float64, score, ms float64, c int) *reading {
	n := r.seen[c] + 1
	if r.seen[c^1] > 0 {
		n++
	}
	means[c] += (ms - means[c]) / float64(min(n, 4))
	if r.seen[c^1] == 0 {
		means[c^1] = means[c] * ratios[c^1] / ratios[c]
	}
	if r.seen[gap] == 0 && c != gap {
		means[gap] = means[dit]
	}
	means[c|1] = math.Max(means[c|1], 2*means[c&2])
	next := *r
	next.means = means
	next.seen[c]++
	next.score = score
	return &next
}

func (d *Decoder) close(r *reading) *reading {
	if r.code == "" {
		return r
	}
	char, known := d.table[r.code]
	if !known {
		char = " " + r.code + " "
	}
	next := *r
	next.letters = &node{Letter{Code: r.code, Char: char}, count(r) + 1, r.letters}
	next.score += anyLetter
	if !known && d.prefixes[r.code] {
		next.score += unlikely
	}
	next.code = ""
	return &next
}

func (d *Decoder) settle() {
	fresh := d.free[0]
	if !slices.Contains(fresh.seen[:], 0) && d.close(fresh).score > d.close(d.beam[0]).score+rewrite {
		d.beam = d.free
		d.committed = 0
	}
	best := d.beam[0]
	from := d.committed
	sure := after(best, from)
	var plausible [][]*node
	for _, r := range d.plausible() {
		plausible = append(plausible, after(r, from))
	}
	agree := func(letters []*node, i int) bool { return i < len(letters) && letters[i].Code == sure[i].Code }
	n := from
	for n-from < len(sure) && !slices.ContainsFunc(plausible, func(letters []*node) bool { return !agree(letters, n-from) }) {
		n++
	}
	if n > from {
		d.beam = keep(d.beam, func(r *reading) bool {
			letters := after(r, from)
			for i := range n - from {
				if !agree(letters, i) {
					return false
				}
			}
			return true
		})
		d.committed = n
	}
	var pending []string
	d.shown = best.letters
	for ; d.shown != nil && (d.shown.plain > n || d.shown.Code == " " && d.shown.plain == n); d.shown = d.shown.prev {
		pending = append(pending, d.shown.Code)
	}
	slices.Reverse(pending)
	d.Pending = strings.TrimSpace(strings.Join(append(pending, best.code), " "))
}
