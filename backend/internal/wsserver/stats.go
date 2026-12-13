package wsserver

import (
	"context"
	"database/sql"
	"encoding/binary"
	"encoding/json"
	"errors"
	"log"
	"maps"
	"math"
	"slices"
	"time"

	"github.com/axiomhq/hyperloglog"
	"github.com/robalb/morsechat/internal/db"
)

type metStats struct {
	userId    int64
	sketch    *hyperloglog.Sketch
	countries map[string]struct{}
	messages  int64
	wpmSum    int64
}

func newMetStats(userId int64) *metStats {
	return &metStats{
		userId:    userId,
		sketch:    hyperloglog.New(),
		countries: map[string]struct{}{},
	}
}

func (s *metStats) meet(other *Client) {
	if other.userInfo.IsAnonymous {
		s.sketch.Insert([]byte(other.deviceInfo.ClusterId))
	} else {
		s.sketch.Insert(binary.BigEndian.AppendUint64(nil, uint64(other.userInfo.UserId)))
	}
	s.countries[other.userInfo.Callsign[:2]] = struct{}{}
}

func (h *Hub) collectStats() {
	for c := range h.clients {
		if c.stats != nil {
			h.statsPending = append(h.statsPending, c.stats)
			c.stats = newMetStats(c.stats.userId)
		}
	}
}

func (h *Hub) runStatsWriter(logger *log.Logger, dbWritePool *sql.DB) {
	for batch := range h.statsOut {
		if err := flushStats(dbWritePool, batch); err != nil {
			logger.Printf("runStatsWriter: flush failed: %v", err)
		}
	}
	close(h.done)
}

func flushStats(dbWritePool *sql.DB, batch []*metStats) error {
	ctx := context.Background()
	tx, err := dbWritePool.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	queries := db.New(tx)
	now := time.Now().Unix()
	for _, s := range batch {
		row, err := queries.GetStatsFromId(ctx, s.userId)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if err == nil {
			var old hyperloglog.Sketch
			if err := old.UnmarshalBinary(row.MetUsersSketch); err != nil {
				return err
			}
			if err := s.sketch.Merge(&old); err != nil {
				return err
			}
			var oldCountries []string
			if err := json.Unmarshal([]byte(row.MetCountriesList), &oldCountries); err != nil {
				return err
			}
			for _, c := range oldCountries {
				s.countries[c] = struct{}{}
			}
			s.messages += row.Messages
			s.wpmSum += row.Wpm * row.Messages
		}
		sketch, _ := s.sketch.MarshalBinary()
		countries, _ := json.Marshal(append([]string{}, slices.Sorted(maps.Keys(s.countries))...))
		wpm := int64(0)
		if s.messages > 0 {
			wpm = int64(math.Round(float64(s.wpmSum) / float64(s.messages)))
		}
		_, err = queries.UserStatsUpdate(ctx, db.UserStatsUpdateParams{
			UserID:              s.userId,
			MetUsers:            int64(s.sketch.Estimate()),
			MetUsersSketch:      sketch,
			MetCountriesList:    string(countries),
			LastOnlineTimestamp: now,
			Wpm:                 wpm,
			Messages:            s.messages,
		})
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}
