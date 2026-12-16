// Package idtoken verifies provider-issued OpenID Connect ID tokens (Apple,
// Google) against the provider's published JWKS. Native apps authenticate with
// the provider on device and hand the backend an ID token; nothing about that
// token can be trusted until its signature, issuer, audience, and expiry are
// checked here.
package idtoken

import (
	"context"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// jwksRefreshInterval bounds how often an unknown key id triggers a refetch,
// so a flood of forged tokens can't turn into a flood of JWKS requests.
const jwksRefreshInterval = 5 * time.Minute

// Claims are the identity assertions extracted from a verified ID token.
type Claims struct {
	Subject       string
	Email         string
	EmailVerified bool
	GivenName     string
	FamilyName    string
	// Issuer is carried through so a generic OIDC caller can key the account
	// on (issuer, subject) rather than on the email address alone.
	Issuer string
	// Nonce binds the token to one authorization request. This package does
	// not compare it: only the caller knows which nonce it minted, so the
	// caller must check it and reject a mismatch.
	Nonce string
	// Groups carries the group or role claim when the provider sends one.
	Groups []string
	// Features are Clerk Billing's enabled features (session token v2 `fea`
	// claim, e.g. "u:smartvideo_full_access"), one entry each.
	Features []string
	// LegacyAccess is the Clerk user's public_metadata.legacy_access === true,
	// read from the Clerk Backend API (ClerkVerifier only).
	LegacyAccess bool
	// Entitled is the host app's paid-access rule (ClerkVerifier only): the
	// SmartVideo full-access feature or legacy access. Always false for other
	// providers.
	Entitled bool
}

// Verifier validates RS256 ID tokens for one provider: signature via the
// provider's JWKS (cached, refreshed on rotation), then issuer and audience
// against the configured allow-lists. Safe for concurrent use.
type Verifier struct {
	jwksURL   string
	issuers   []string
	audiences []string
	client    *http.Client
	// canonical collapses a provider that signs with more than one spelling of
	// its issuer onto one value. Identities are keyed on (issuer, subject), so
	// without it the same person becomes two accounts depending on which form
	// the token happened to carry.
	canonical string
	// noAudience is for a provider whose tokens carry no aud claim (Clerk
	// session tokens). The issuer is then the only trust anchor, so the
	// authorized parties below are the audience check.
	noAudience bool
	// authorizedParties, when set, limits which origins may have minted the
	// token: the azp claim must be one of them when the token carries one.
	authorizedParties []string

	mu      sync.Mutex
	keys    map[string]*rsa.PublicKey
	fetched time.Time
}

// AppleVerifier verifies Sign in with Apple identity tokens for the given
// app/bundle IDs.
func AppleVerifier(bundleIDs ...string) *Verifier {
	return NewVerifier(
		"https://appleid.apple.com/auth/keys",
		[]string{"https://appleid.apple.com"},
		bundleIDs,
	)
}

// GoogleVerifier verifies Google Sign-In ID tokens for the given OAuth client IDs.
//
// Google signs with either spelling of its issuer, so both are accepted and the
// claims report the https form whichever arrived.
func GoogleVerifier(clientIDs ...string) *Verifier {
	v := NewVerifier(
		"https://www.googleapis.com/oauth2/v3/certs",
		[]string{"https://accounts.google.com", "accounts.google.com"},
		clientIDs,
	)
	v.canonical = "https://accounts.google.com"
	return v
}

func NewVerifier(jwksURL string, issuers, audiences []string) *Verifier {
	return &Verifier{
		jwksURL:   jwksURL,
		issuers:   issuers,
		audiences: audiences,
		client:    &http.Client{Timeout: 10 * time.Second},
		keys:      map[string]*rsa.PublicKey{},
	}
}

// Verify checks the raw token end to end and returns its identity claims.
func (v *Verifier) Verify(ctx context.Context, raw string) (*Claims, error) {
	tok, err := jwt.Parse(raw,
		func(t *jwt.Token) (any, error) {
			kid, _ := t.Header["kid"].(string)
			if kid == "" {
				return nil, errors.New("idtoken: missing kid header")
			}
			return v.key(ctx, kid)
		},
		jwt.WithValidMethods([]string{"RS256"}),
		jwt.WithExpirationRequired(),
	)
	if err != nil {
		return nil, err
	}

	mc, ok := tok.Claims.(jwt.MapClaims)
	if !ok {
		return nil, errors.New("idtoken: unexpected claims type")
	}

	iss, _ := mc["iss"].(string)
	if !contains(v.issuers, iss) {
		return nil, fmt.Errorf("idtoken: issuer %q not allowed", iss)
	}
	if !v.noAudience && !v.audienceAllowed(mc["aud"]) {
		return nil, errors.New("idtoken: audience not allowed")
	}
	if azp, _ := mc["azp"].(string); azp != "" && len(v.authorizedParties) > 0 && !contains(v.authorizedParties, azp) {
		return nil, fmt.Errorf("idtoken: authorized party %q not allowed", azp)
	}

	if v.canonical != "" {
		iss = v.canonical
	}

	sub, _ := mc["sub"].(string)
	email, _ := mc["email"].(string)
	given, _ := mc["given_name"].(string)
	family, _ := mc["family_name"].(string)
	nonce, _ := mc["nonce"].(string)

	return &Claims{
		Subject:       sub,
		Email:         email,
		EmailVerified: boolClaim(mc["email_verified"]),
		GivenName:     given,
		FamilyName:    family,
		Issuer:        iss,
		Nonce:         nonce,
		Groups:        stringsClaim(mc["groups"]),
		Features:      featuresClaim(mc["fea"]),
	}, nil
}

// featuresClaim reads Clerk's `fea` claim: a comma-separated string, or an
// array when a token is customized.
func featuresClaim(v any) []string {
	var raw []string
	switch value := v.(type) {
	case string:
		raw = strings.Split(value, ",")
	case []any:
		for _, entry := range value {
			if s, ok := entry.(string); ok {
				raw = append(raw, s)
			}
		}
	}
	out := make([]string, 0, len(raw))
	for _, entry := range raw {
		if e := strings.TrimSpace(entry); e != "" {
			out = append(out, e)
		}
	}
	return out
}

// stringsClaim reads a claim that providers send as either a single string or
// an array of them.
func stringsClaim(v any) []string {
	switch value := v.(type) {
	case string:
		if value == "" {
			return nil
		}
		return []string{value}
	case []any:
		out := make([]string, 0, len(value))
		for _, entry := range value {
			if s, ok := entry.(string); ok && s != "" {
				out = append(out, s)
			}
		}
		return out
	}
	return nil
}

// audienceAllowed accepts the JWT aud claim as either a string or an array.
func (v *Verifier) audienceAllowed(aud any) bool {
	switch a := aud.(type) {
	case string:
		return contains(v.audiences, a)
	case []any:
		for _, entry := range a {
			if s, ok := entry.(string); ok && contains(v.audiences, s) {
				return true
			}
		}
	}
	return false
}

// key returns the cached public key for kid, refetching the JWKS at most once
// per refresh interval when the kid is unknown (provider key rotation).
func (v *Verifier) key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	v.mu.Lock()
	defer v.mu.Unlock()

	if k, ok := v.keys[kid]; ok {
		return k, nil
	}
	if time.Since(v.fetched) < jwksRefreshInterval {
		return nil, fmt.Errorf("idtoken: unknown key id %q", kid)
	}
	if err := v.fetchLocked(ctx); err != nil {
		return nil, err
	}
	if k, ok := v.keys[kid]; ok {
		return k, nil
	}
	return nil, fmt.Errorf("idtoken: unknown key id %q", kid)
}

func (v *Verifier) fetchLocked(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.jwksURL, nil)
	if err != nil {
		return err
	}
	resp, err := v.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("idtoken: jwks fetch returned %d", resp.StatusCode)
	}

	var doc struct {
		Keys []struct {
			Kty string `json:"kty"`
			Kid string `json:"kid"`
			N   string `json:"n"`
			E   string `json:"e"`
		} `json:"keys"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&doc); err != nil {
		return err
	}

	keys := map[string]*rsa.PublicKey{}
	for _, k := range doc.Keys {
		if k.Kty != "RSA" || k.Kid == "" {
			continue
		}
		nb, err := base64.RawURLEncoding.DecodeString(k.N)
		if err != nil {
			continue
		}
		eb, err := base64.RawURLEncoding.DecodeString(k.E)
		if err != nil {
			continue
		}
		keys[k.Kid] = &rsa.PublicKey{
			N: new(big.Int).SetBytes(nb),
			E: int(new(big.Int).SetBytes(eb).Int64()),
		}
	}
	if len(keys) == 0 {
		return errors.New("idtoken: jwks contained no usable keys")
	}

	v.keys = keys
	v.fetched = time.Now()
	return nil
}

// boolClaim reads a boolean claim that Apple sometimes encodes as the strings
// "true"/"false" instead of JSON booleans.
func boolClaim(val any) bool {
	switch b := val.(type) {
	case bool:
		return b
	case string:
		return b == "true"
	}
	return false
}

func contains(list []string, s string) bool {
	for _, entry := range list {
		if entry != "" && entry == s {
			return true
		}
	}
	return false
}
