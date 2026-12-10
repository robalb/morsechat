package morse

import (
	"maps"
	"strings"
)

// Morse code mapping
var morseCodeMap = map[string]string{
	".-":     "a",
	"-...":   "b",
	"-.-.":   "c",
	"-..":    "d",
	".":      "e",
	"..-.":   "f",
	"--.":    "g",
	"....":   "h",
	"..":     "i",
	".---":   "j",
	"-.-":    "k",
	".-..":   "l",
	"--":     "m",
	"-.":     "n",
	"---":    "o",
	".--.":   "p",
	"--.-":   "q",
	".-.":    "r",
	"...":    "s",
	"-":      "t",
	"..-":    "u",
	"...-":   "v",
	".--":    "w",
	"-..-":   "x",
	"-.--":   "y",
	"--..":   "z",
	".-.-.-": ".",
	"--..--": ",",
	"..--..": "?",
	".----.": "'",
	".-..-.": "\"",
	"-.-.--": "!",
	"-..-.":  "/",
	"---...": ":",
	"-.-.-.": ";",
	"-.--.":  "(",
	"-.--.-": ")",
	"-...-":  "=",
	"-....-": "-",
	"..--.-": "_",
	".-.-.":  "+",
	".--.-.": "@",
	".----":  "1",
	"..---":  "2",
	"...--":  "3",
	"....-":  "4",
	".....":  "5",
	"-....":  "6",
	"--...":  "7",
	"---..":  "8",
	"----.":  "9",
	"-----":  "0",
	"..-..-": "$",
	".-...":  "&",
}

// The european extended dialect. Receivers show its extra letters with
// accents (see webapp/src/lib/utils/dialects.ts); here they are the plain
// letters they look like, so that the bad language filter sees them.
var extendedCodeMap = func() map[string]string {
	table := maps.Clone(morseCodeMap)
	maps.Copy(table, map[string]string{
		".--.-":   "a",
		".-.-":    "a",
		"-.-..":   "c",
		"----":    "s",
		"..-..":   "e",
		"..--.":   "d",
		".-..-":   "e",
		"--.-.":   "g",
		".---.":   "j",
		"--.--":   "n",
		"---.":    "o",
		"...-...": "s",
		"...-.":   "s",
		".--..":   "p",
		"..--":    "u",
		"--..-.":  "z",
		"--..-":   "z",
	})
	return table
}()

// Measure checks the timings of a message, and returns how long it lasts
// and how many of its timings fit in the max duration of a message
func Measure(keyTimes []int) (timeLength int, end int, malformed bool) {
	//the max duration (in milliseconds) of a message, after which it gets truncated
	//an estimate of message length is this:
	//  ----------- ----------- ----------- ----------- 10s segments
	// "the quick brown fox jumps over the lazy dog"    40s
	maxTime := 60 * 1000

	for i, time := range keyTimes {
		if time <= 0 || time > 6000 {
			//The message is malformed, no reason to keep parsing
			return timeLength, 0, true
		}
		timeLength += time
		if i%2 == 0 && timeLength > maxTime {
			return timeLength, i - 1, false
		}
	}
	return timeLength, len(keyTimes), false
}

// Translate decodes Morse code timings into text
func Translate(keyTimes []int, dialect string) string {
	_, end, _ := Measure(keyTimes)
	d := NewDecoder(dialect)
	t := 0.0
	d.Down(t)
	for i, time := range keyTimes[:end] {
		t += float64(time)
		if i%2 == 0 {
			d.Up(t)
		} else {
			d.Down(t)
		}
	}
	for deadline, ok := d.NextDeadline(); ok; deadline, ok = d.NextDeadline() {
		d.Tick(deadline)
	}

	var decoded strings.Builder
	for _, letter := range d.Letters() {
		decoded.WriteString(letter.Char)
	}
	return strings.Join(strings.Fields(decoded.String()), " ")
}
