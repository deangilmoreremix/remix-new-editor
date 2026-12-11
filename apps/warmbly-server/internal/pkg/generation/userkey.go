package generation

import (
	"context"
	"errors"
	"strings"
)

// Per-request, bring-your-own OpenAI key. A user who has saved their own OpenAI
// key in the dashboard sends it with each request; the AI features that run
// inside that request then bill that user's OpenAI account instead of the
// operator's AI_API_KEY. The key lives only in the request context: it is never
// stored, logged or sent anywhere except api.openai.com.

// ErrUserKeyRequired is returned by a user-key provider when a request carries
// no key and the operator has not configured one either.
var ErrUserKeyRequired = errors.New("add your OpenAI key in the API keys settings to use AI features")

type userKeyCtx struct{}

const maxUserKeyLen = 256

// ValidUserKey reports whether s looks like an OpenAI secret key. It is a
// sanity check (shape and length), not a verification with OpenAI.
func ValidUserKey(s string) bool {
	if len(s) < 20 || len(s) > maxUserKeyLen || !strings.HasPrefix(s, "sk-") {
		return false
	}
	for _, r := range s {
		if r <= ' ' || r > '~' {
			return false
		}
	}
	return true
}

// WithUserKey returns ctx carrying key for the AI calls made under it. A key
// that is not valid is dropped, so the call falls back to the operator's.
func WithUserKey(ctx context.Context, key string) context.Context {
	key = strings.TrimSpace(key)
	if !ValidUserKey(key) {
		return ctx
	}
	return context.WithValue(ctx, userKeyCtx{}, key)
}

// UserKey returns the key carried by ctx, if any.
func UserKey(ctx context.Context) (string, bool) {
	k, ok := ctx.Value(userKeyCtx{}).(string)
	return k, ok && k != ""
}

// userKeyProvider serves a request with the caller's own OpenAI key when ctx
// carries one, and with the operator's provider otherwise. A user key is only
// ever sent to the public OpenAI API (never to the operator's AI_BASE_URL,
// which may be another vendor or a private endpoint).
type userKeyProvider struct {
	base   Provider         // operator provider; nil when AI_API_KEY is unset
	writer WritingGenerator // operator writing generator; may be nil
	tmpl   ProviderConfig   // OpenAI settings applied to a user key (no key, public endpoint)
}

// NewUserKeyProvider wraps base so that requests carrying a user key (see
// WithUserKey) run on that key. base and writer may be nil. tmpl supplies the
// model and search settings; its key and base URL are ignored.
func NewUserKeyProvider(base Provider, writer WritingGenerator, tmpl ProviderConfig) Provider {
	tmpl.OpenAIAPIKey = ""
	tmpl.OpenAIBaseURL = defaultOpenAIBaseURL
	tmpl.AnthropicAPIKey = ""
	tmpl.Local = false
	return &userKeyProvider{base: base, writer: writer, tmpl: tmpl}
}

// NewUserKeyWriter is the writing-assistant counterpart of NewUserKeyProvider.
func NewUserKeyWriter(base Provider, writer WritingGenerator, tmpl ProviderConfig) WritingGenerator {
	return NewUserKeyProvider(base, writer, tmpl).(*userKeyProvider)
}

func (p *userKeyProvider) forKey(key string) *openAIProvider {
	cfg := p.tmpl
	cfg.OpenAIAPIKey = key
	return newOpenAIProvider(cfg)
}

// pick returns the provider for ctx: the user's, else the operator's.
func (p *userKeyProvider) pick(ctx context.Context) (Provider, error) {
	if key, ok := UserKey(ctx); ok {
		return p.forKey(key), nil
	}
	if p.base != nil {
		return p.base, nil
	}
	return nil, ErrUserKeyRequired
}

func (p *userKeyProvider) RunAgent(ctx context.Context, req AgentRequest) (*AgentResult, error) {
	pr, err := p.pick(ctx)
	if err != nil {
		return nil, err
	}
	return pr.RunAgent(ctx, req)
}

func (p *userKeyProvider) Complete(ctx context.Context, req CompletionRequest) (*WritingResult, error) {
	pr, err := p.pick(ctx)
	if err != nil {
		return nil, err
	}
	return pr.Complete(ctx, req)
}

// CompleteStream implements StreamCompleter; a backend that cannot stream falls back to one Complete.
func (p *userKeyProvider) CompleteStream(ctx context.Context, req CompletionRequest, onDelta func(string)) (*WritingResult, error) {
	pr, err := p.pick(ctx)
	if err != nil {
		return nil, err
	}
	if s, ok := pr.(StreamCompleter); ok {
		return s.CompleteStream(ctx, req, onDelta)
	}
	res, err := pr.Complete(ctx, req)
	if err == nil && res != nil && onDelta != nil {
		onDelta(res.Text)
	}
	return res, err
}

func (p *userKeyProvider) GenerateWriting(ctx context.Context, model, prompt string, voice VoiceContext) (*WritingResult, error) {
	if key, ok := UserKey(ctx); ok {
		return p.forKey(key).GenerateWriting(ctx, model, prompt, voice)
	}
	if p.writer != nil {
		return p.writer.GenerateWriting(ctx, model, prompt, voice)
	}
	return nil, ErrUserKeyRequired
}

// ModelForTier and IsLocal have no request, so they describe the operator
// provider when there is one and the OpenAI defaults otherwise.
func (p *userKeyProvider) ModelForTier(paid bool) string {
	if p.base != nil {
		return p.base.ModelForTier(paid)
	}
	return p.forKey("").ModelForTier(paid)
}

func (p *userKeyProvider) Name() string {
	if p.base != nil {
		return p.base.Name()
	}
	return "openai"
}

func (p *userKeyProvider) IsLocal() bool { return p.base != nil && p.base.IsLocal() }

var (
	_ Provider         = (*userKeyProvider)(nil)
	_ WritingGenerator = (*userKeyProvider)(nil)
	_ StreamCompleter  = (*userKeyProvider)(nil)
)
