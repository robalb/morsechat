package e2e

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/robalb/morsechat/internal/db"
	"github.com/robalb/morsechat/internal/server"
)

func TestSessInitDeletedUser(t *testing.T) {
	t.Parallel()
	if testing.Short() {
		t.Skip("Skipping E2E tests in short mode.")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	t.Cleanup(cancel)

	tempdb, cleandb, err := NewVolatileSqliteFile()
	if err != nil {
		t.Fatalf("Could not generate temporary db file")
	}
	t.Cleanup(cleandb)

	port, err := RandomPort()
	if err != nil {
		t.Fatalf("Could not generate random port")
	}
	baseUrl := fmt.Sprintf("http://localhost:%d", port)

	args := []string{
		"morsechat",
		"--port", fmt.Sprintf("%d", port),
		"--sqlite_path", tempdb,
		"--metrics_enabled", "false",
	}
	go func() {
		if err := server.Run(ctx, os.Stdout, os.Stderr, args, func(string) string { return "" }); err != nil {
			cancel()
			t.Errorf("Failed to start server: %v", err)
		}
	}()
	if err := WaitForReady(ctx, 2*time.Second, baseUrl+"/health"); err != nil {
		t.Fatalf("Readiness probe failed: %v", err)
	}

	registerData, _ := json.Marshal(map[string]string{
		"username": "deleteduser",
		"password": "securepassword123",
		"callsign": "US00ABC",
	})
	resp, err := http.Post(baseUrl+"/api/v1/register", "application/json", bytes.NewBuffer(registerData))
	if err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("Registration failed: %v %v", err, resp)
	}
	var cookie *http.Cookie
	for _, c := range resp.Cookies() {
		if c.Name == "jwt" {
			cookie = c
		}
	}
	if cookie == nil {
		t.Fatalf("Expected 'jwt' cookie after registration")
	}

	dbWritePool, err := db.NewWritePool(tempdb, ctx)
	if err != nil {
		t.Fatalf("Failed to open database: %v", err)
	}
	if _, err := dbWritePool.ExecContext(ctx, "DELETE FROM users WHERE username = ?", "deleteduser"); err != nil {
		t.Fatalf("Failed to delete user: %v", err)
	}

	req, _ := http.NewRequest("POST", baseUrl+"/api/v1/sess_init", nil)
	req.AddCookie(cookie)
	resp, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("sess_init request failed: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("Expected status code 200, got %d", resp.StatusCode)
	}
	var session struct {
		IsAnonymous bool `json:"is_anonymous"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&session); err != nil {
		t.Fatalf("Failed to decode response: %v", err)
	}
	if !session.IsAnonymous {
		t.Errorf("Expected an anonymous session")
	}
	newCookie := false
	for _, c := range resp.Cookies() {
		if c.Name == "jwt" && c.Value != cookie.Value {
			newCookie = true
		}
	}
	if !newCookie {
		t.Errorf("Expected a new 'jwt' cookie")
	}
}
