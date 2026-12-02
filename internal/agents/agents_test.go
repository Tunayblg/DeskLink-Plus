package agents

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func envFile(t *testing.T, key string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), ".env")
	if err := os.WriteFile(p, []byte("OTHER=1\n"+keyName+"="+key+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestCleanText(t *testing.T) {
	if got := CleanText("  a\x00b\nc\t d  "); got != "a b c  d" {
		t.Fatalf("got %q", got)
	}
	if got := CleanText(strings.Repeat("x", MaxText+500)); len([]rune(got)) != MaxText {
		t.Fatalf("not capped: %d", len([]rune(got)))
	}
	if CleanText(" \n\t ") != "" {
		t.Fatal("blank text must be empty")
	}
}

func TestNewRefusesRemoteURL(t *testing.T) {
	env := envFile(t, "k")
	for _, u := range []string{"http://192.168.1.5:8797", "http://example.com", "https://127.0.0.1:1", "ftp://localhost"} {
		if _, err := New(Config{Enabled: true, URL: u, EnvFile: env}); err == nil {
			t.Fatalf("%s must be refused", u)
		}
	}
	if _, err := New(Config{Enabled: true, URL: "http://127.0.0.1:8797", EnvFile: env}); err != nil {
		t.Fatal(err)
	}
}

func TestLoadMissingOrDisabled(t *testing.T) {
	dir := t.TempDir()
	if c, err := Load(dir); c != nil || err != nil {
		t.Fatalf("missing file: %v %v", c, err)
	}
	os.WriteFile(filepath.Join(dir, "agents.json"), []byte(`{"enabled":false}`), 0o600)
	if c, err := Load(dir); c != nil || err != nil {
		t.Fatalf("disabled: %v %v", c, err)
	}
}

func TestKeyNotInConfigAndSentAsHeader(t *testing.T) {
	var gotKey, gotPath string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotKey, gotPath = r.Header.Get(keyHeader), r.URL.Path
		w.Write([]byte(`{"ajanlar":[]}`))
	}))
	defer srv.Close()
	c, err := New(Config{Enabled: true, URL: srv.URL, EnvFile: envFile(t, "secret-key")})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.Overview(context.Background()); err != nil {
		t.Fatal(err)
	}
	if gotKey != "secret-key" || gotPath != "/api/ajanlar" {
		t.Fatalf("key=%q path=%q", gotKey, gotPath)
	}
}

func TestSendAndReply(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/komut":
			w.WriteHeader(http.StatusAccepted)
			w.Write([]byte(`{"id":"abc"}`))
		case "/api/yanit":
			w.Write([]byte(`{"mesajlar":["merhaba"],"bitti":true}`))
		}
	}))
	defer srv.Close()
	c, _ := New(Config{Enabled: true, URL: srv.URL, EnvFile: envFile(t, "k")})
	id, err := c.Send(context.Background(), "/maliyet")
	if err != nil || id != "abc" {
		t.Fatalf("send: %q %v", id, err)
	}
	r, err := c.Reply(context.Background(), id)
	if err != nil || !r.Done || len(r.Messages) != 1 {
		t.Fatalf("reply: %+v %v", r, err)
	}
	if _, err := c.Reply(context.Background(), "../x"); err == nil {
		t.Fatal("a path in the id must be refused")
	}
	if _, err := c.Send(context.Background(), " \n "); err == nil {
		t.Fatal("blank command must be refused")
	}
}

func TestRetriesOnceWithFreshKey(t *testing.T) {
	env := envFile(t, "old")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get(keyHeader) != "new" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		w.Write([]byte(`[]`))
	}))
	defer srv.Close()
	c, _ := New(Config{Enabled: true, URL: srv.URL, EnvFile: env})
	os.WriteFile(env, []byte(keyName+"=new\n"), 0o600)
	if _, err := c.Events(context.Background(), 5); err != nil {
		t.Fatalf("should recover with the new key: %v", err)
	}
}

func TestSnapshotOfflineIsNotOK(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	url := srv.URL
	srv.Close() // nothing listens any more
	c, _ := New(Config{Enabled: true, URL: url, EnvFile: envFile(t, "k")})
	if c.Snapshot(context.Background()).OK {
		t.Fatal("an unreachable company must not be reported as OK")
	}
}

func TestStopCallsKapatWithKey(t *testing.T) {
	var gotPath, gotKey, gotMethod string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath, gotKey, gotMethod = r.URL.Path, r.Header.Get(keyHeader), r.Method
		w.WriteHeader(http.StatusAccepted)
	}))
	defer srv.Close()
	c, err := New(Config{Enabled: true, URL: srv.URL, EnvFile: envFile(t, "secret")})
	if err != nil {
		t.Fatal(err)
	}
	if err := c.Stop(context.Background()); err != nil {
		t.Fatal(err)
	}
	if gotPath != "/api/kapat" || gotKey != "secret" || gotMethod != http.MethodPost {
		t.Fatalf("got %s %s key=%q", gotMethod, gotPath, gotKey)
	}
}

func TestStopRefusedIsAnError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusForbidden) }))
	defer srv.Close()
	c, _ := New(Config{Enabled: true, URL: srv.URL, EnvFile: envFile(t, "k")})
	if c.Stop(context.Background()) == nil {
		t.Fatal("a refused stop must be an error")
	}
}

func TestStartNeedsAValidDir(t *testing.T) {
	env := envFile(t, "k")
	c, _ := New(Config{Enabled: true, URL: "http://127.0.0.1:1", EnvFile: env})
	if c.CanStart() || c.Start(context.Background()) == nil {
		t.Fatal("no dir: cannot start")
	}
	c, _ = New(Config{Enabled: true, URL: "http://127.0.0.1:1", EnvFile: env, Dir: t.TempDir()})
	if !c.CanStart() || c.Start(context.Background()) == nil {
		t.Fatal("a dir without ana.py must be refused")
	}
}

func TestOfflineSnapshotOffersPowerOnlyWithDir(t *testing.T) {
	env := envFile(t, "k")
	a, _ := New(Config{Enabled: true, URL: "http://127.0.0.1:1", EnvFile: env})
	b, _ := New(Config{Enabled: true, URL: "http://127.0.0.1:1", EnvFile: env, Dir: "x"})
	if a.Snapshot(context.Background()).Power || !b.Snapshot(context.Background()).Power {
		t.Fatal("power must show only when dir is set")
	}
}

func TestOwnedNeedsAutostartAndDir(t *testing.T) {
	env := envFile(t, "k")
	for _, tc := range []struct {
		auto bool
		dir  string
		want bool
	}{{true, "x", true}, {true, "", false}, {false, "x", false}} {
		c, err := New(Config{Enabled: true, URL: "http://127.0.0.1:1", EnvFile: env, Dir: tc.dir, AutoStart: tc.auto})
		if err != nil {
			t.Fatal(err)
		}
		if c.Owned() != tc.want {
			t.Fatalf("autostart=%v dir=%q: Owned=%v", tc.auto, tc.dir, c.Owned())
		}
	}
}
