package generation

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const testKey = "sk-test-0123456789abcdefghij"

func TestValidUserKey(t *testing.T) {
	for k, want := range map[string]bool{
		testKey:                          true,
		"sk-short":                       false,
		"pk-0123456789abcdefghijkl":      false,
		"sk-has space 0123456789abcdef":  false,
		"sk-line\n0123456789abcdefghij":  false,
		"sk-" + strings.Repeat("a", 300): false,
		"":                               false,
	} {
		if got := ValidUserKey(k); got != want {
			t.Errorf("ValidUserKey(%q) = %v, want %v", k, got, want)
		}
	}
}

func TestWithUserKeyDropsInvalid(t *testing.T) {
	if _, ok := UserKey(WithUserKey(context.Background(), "nope")); ok {
		t.Fatal("invalid key was kept")
	}
	if k, ok := UserKey(WithUserKey(context.Background(), "  "+testKey+" ")); !ok || k != testKey {
		t.Fatalf("got %q %v", k, ok)
	}
}

// fakeOpenAI records the bearer token of every request.
func fakeOpenAI(t *testing.T, seen *[]string) *httptest.Server {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		*seen = append(*seen, r.Header.Get("Authorization"))
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":1,"total_tokens":2}}`))
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestUserKeyProviderNoKeyNoOperator(t *testing.T) {
	p := NewUserKeyProvider(nil, nil, ProviderConfig{})
	if _, err := p.Complete(context.Background(), CompletionRequest{Prompt: "hi"}); !errors.Is(err, ErrUserKeyRequired) {
		t.Fatalf("Complete err = %v", err)
	}
	if _, err := p.RunAgent(context.Background(), AgentRequest{}); !errors.Is(err, ErrUserKeyRequired) {
		t.Fatalf("RunAgent err = %v", err)
	}
	if _, err := p.(WritingGenerator).GenerateWriting(context.Background(), "", "hi", VoiceContext{}); !errors.Is(err, ErrUserKeyRequired) {
		t.Fatalf("GenerateWriting err = %v", err)
	}
	if p.Name() != "openai" || p.IsLocal() || p.ModelForTier(true) == "" {
		t.Fatalf("defaults: %q %v %q", p.Name(), p.IsLocal(), p.ModelForTier(true))
	}
}

func TestUserKeyProviderUsesOperatorWithoutKey(t *testing.T) {
	var seen []string
	srv := fakeOpenAI(t, &seen)
	base := newOpenAIProvider(ProviderConfig{OpenAIAPIKey: "sk-operator-0123456789abcdef", OpenAIBaseURL: srv.URL})
	p := NewUserKeyProvider(base, nil, ProviderConfig{})
	if _, err := p.Complete(context.Background(), CompletionRequest{Prompt: "hi"}); err != nil {
		t.Fatal(err)
	}
	if len(seen) != 1 || seen[0] != "Bearer sk-operator-0123456789abcdef" {
		t.Fatalf("operator call saw %v", seen)
	}
}

// A user's key must go to the public OpenAI endpoint and never to the operator's own base URL.
func TestUserKeyNeverSentToOperatorEndpoint(t *testing.T) {
	var seen []string
	srv := fakeOpenAI(t, &seen)
	base := newOpenAIProvider(ProviderConfig{OpenAIAPIKey: "sk-operator-0123456789abcdef", OpenAIBaseURL: srv.URL})
	p := NewUserKeyProvider(base, nil, ProviderConfig{OpenAIBaseURL: srv.URL}).(*userKeyProvider)
	got := p.forKey(testKey)
	if got.baseURL != defaultOpenAIBaseURL {
		t.Fatalf("user key would go to %q, want %q", got.baseURL, defaultOpenAIBaseURL)
	}
	if got.apiKey != testKey || got.local {
		t.Fatalf("user provider = %+v", got)
	}
	if len(seen) != 0 {
		t.Fatalf("operator endpoint was called: %v", seen)
	}
}
