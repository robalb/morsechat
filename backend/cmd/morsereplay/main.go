package main

import (
	"bufio"
	"encoding/json"
	"os"
	"strings"

	"github.com/robalb/morsechat/internal/morse"
)

type message struct {
	Timings []int    `json:"timings"`
	Dialect string   `json:"dialect"`
	Events  [][2]any `json:"events"`
}

type result struct {
	States [][4]any `json:"states"`
	Text   string   `json:"text"`
}

func main() {
	in := bufio.NewScanner(os.Stdin)
	in.Buffer(nil, 1<<24)
	out := json.NewEncoder(os.Stdout)
	for in.Scan() {
		var m message
		if err := json.Unmarshal(in.Bytes(), &m); err != nil {
			panic(err)
		}
		d := morse.NewDecoder(m.Dialect)
		var r result
		for _, event := range m.Events {
			t := event[1].(float64)
			switch event[0] {
			case "down":
				d.Down(t)
			case "up":
				d.Up(t)
			case "tick":
				d.Tick(t)
			}
			var codes []string
			var chars strings.Builder
			for _, letter := range d.Letters() {
				codes = append(codes, letter.Code)
				chars.WriteString(letter.Char)
			}
			var deadline any
			if at, ok := d.NextDeadline(); ok {
				deadline = at
			}
			r.States = append(r.States, [4]any{strings.Join(codes, " "), chars.String(), d.Pending, deadline})
		}
		r.Text, _ = morse.Translate(m.Timings, m.Dialect)
		if err := out.Encode(r); err != nil {
			panic(err)
		}
	}
}
