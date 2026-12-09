package idtoken

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const clerkAPIBase = "https://api.clerk.com"

// ClerkVerifier verifies a Clerk session token, so a person already signed in
// to the host app (SmartVideo) is signed in here with no second login.
//
// A Clerk session token is signed with the instance's JWKS and carries the
// user id (sub) but, by default, no email or name and no aud. So the token
// proves who the person is, and the Clerk Backend API (secret key) says what
// their verified email is. The secret key is optional only when the session
// token has been customized to carry email and email_verified.
type ClerkVerifier struct {
	tokens    *Verifier
	secretKey string
	apiBase   string
	client    *http.Client
}

// NewClerkVerifier trusts tokens issued by the Clerk Frontend API at issuer
// (e.g. https://clerk.example.com), minted for one of authorizedParties (the
// origins of the sites that sign people in; empty accepts any).
func NewClerkVerifier(issuer, secretKey string, authorizedParties ...string) *ClerkVerifier {
	issuer = strings.TrimRight(issuer, "/")
	v := NewVerifier(issuer+"/.well-known/jwks.json", []string{issuer}, nil)
	v.noAudience = true
	v.authorizedParties = authorizedParties
	return &ClerkVerifier{
		tokens:    v,
		secretKey: secretKey,
		apiBase:   clerkAPIBase,
		client:    &http.Client{Timeout: 10 * time.Second},
	}
}

// SmartVideoFeature is the Clerk Billing feature that unlocks SmartVideo,
// SmartWarmupAI included (src/lib/clerkEntitlements.js PAID_FEATURE).
const SmartVideoFeature = "smartvideo_full_access"

// clerkUserLookupTimeout bounds the Backend API call every exchange makes, so
// a slow Clerk fails the sign-in quickly instead of holding it open.
const clerkUserLookupTimeout = 5 * time.Second

// HasFeature reports whether a `fea` list grants feature. Same rule as the
// host app's claimsHaveFeature (netlify/functions/website-builder-session.js):
// each entry, trimmed, with any lower-case scope prefix ("u:", "o:") removed,
// must equal the feature exactly.
func HasFeature(features []string, feature string) bool {
	for _, entry := range features {
		e := strings.TrimSpace(entry)
		if i := strings.IndexByte(e, ':'); i > 0 && isLowerAlpha(e[:i]) {
			e = e[i+1:]
		}
		if e == feature {
			return true
		}
	}
	return false
}

func isLowerAlpha(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if r < 'a' || r > 'z' {
			return false
		}
	}
	return true
}

// Verify checks the Clerk session token and returns the identity it asserts,
// with Entitled set by the host app's rule: the SmartVideo feature in the
// token's `fea` claim, or public_metadata.legacy_access on the Clerk user.
//
// With a secret key the Clerk user is always read, so legacy access is always
// known; a failed read fails the whole sign-in (closed). Without one only a
// token customized to carry the email is accepted, and legacy access counts
// as absent.
func (c *ClerkVerifier) Verify(ctx context.Context, raw string) (*Claims, error) {
	claims, err := c.tokens.Verify(ctx, raw)
	if err != nil {
		return nil, err
	}
	if claims.Subject == "" {
		return nil, errors.New("idtoken: clerk token has no subject")
	}
	if c.secretKey == "" {
		if claims.Email == "" {
			return nil, errors.New("idtoken: clerk token has no email and CLERK_SECRET_KEY is not set")
		}
	} else if err := c.fillProfile(ctx, claims); err != nil {
		return nil, err
	}
	claims.Entitled = HasFeature(claims.Features, SmartVideoFeature) || claims.LegacyAccess
	return claims, nil
}

// fillProfile reads legacy access and, unless the token already carried an
// email, the person's primary email (and whether Clerk verified it) and name
// from the Clerk Backend API.
func (c *ClerkVerifier) fillProfile(ctx context.Context, claims *Claims) error {
	ctx, cancel := context.WithTimeout(ctx, clerkUserLookupTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.apiBase+"/v1/users/"+url.PathEscape(claims.Subject), nil)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.secretKey)
	resp, err := c.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("idtoken: clerk user lookup returned %d", resp.StatusCode)
	}

	var user struct {
		FirstName      string         `json:"first_name"`
		LastName       string         `json:"last_name"`
		PrimaryEmailID string         `json:"primary_email_address_id"`
		PublicMetadata map[string]any `json:"public_metadata"`
		Emails         []struct {
			ID           string `json:"id"`
			Address      string `json:"email_address"`
			Verification struct {
				Status string `json:"status"`
			} `json:"verification"`
		} `json:"email_addresses"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&user); err != nil {
		return err
	}
	// Strictly the JSON value true, as the host app checks it (=== true).
	legacy, _ := user.PublicMetadata["legacy_access"].(bool)
	claims.LegacyAccess = legacy
	if claims.Email != "" {
		return nil
	}
	for _, e := range user.Emails {
		if e.ID == user.PrimaryEmailID {
			claims.Email = e.Address
			claims.EmailVerified = e.Verification.Status == "verified"
			claims.GivenName = user.FirstName
			claims.FamilyName = user.LastName
			return nil
		}
	}
	return errors.New("idtoken: clerk user has no primary email")
}
