package idtoken

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type clerkFixture struct {
	key    *rsa.PrivateKey
	issuer string
	api    *httptest.Server
	v      *ClerkVerifier
	// user is the Backend API's answer for user_1; status overrides 200.
	user   string
	status int
	calls  int
}

const clerkUserJSON = `{"first_name":"Ada","last_name":"L","primary_email_address_id":"e2","email_addresses":[` +
	`{"id":"e1","email_address":"old@x.test","verification":{"status":"verified"}},` +
	`{"id":"e2","email_address":"ada@x.test","verification":{"status":"verified"}}]}`

func newClerkFixture(t *testing.T, secret string, parties ...string) *clerkFixture {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	f := &clerkFixture{key: key, user: clerkUserJSON}
	idp := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{
			"kty": "RSA", "kid": "k1",
			"n": base64.RawURLEncoding.EncodeToString(key.N.Bytes()),
			"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.E)).Bytes()),
		}}})
	}))
	t.Cleanup(idp.Close)
	f.issuer = idp.URL
	f.api = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.calls++
		if r.Header.Get("Authorization") != "Bearer "+secret || r.URL.Path != "/v1/users/user_1" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if f.status != 0 {
			w.WriteHeader(f.status)
			return
		}
		_, _ = w.Write([]byte(f.user))
	}))
	t.Cleanup(f.api.Close)
	f.v = NewClerkVerifier(f.issuer+"/", secret, parties...)
	f.v.apiBase = f.api.URL
	return f
}

func (f *clerkFixture) token(t *testing.T, mod func(jwt.MapClaims)) string {
	t.Helper()
	c := jwt.MapClaims{"iss": f.issuer, "sub": "user_1", "exp": time.Now().Add(time.Minute).Unix(), "azp": "https://app.example.com"}
	if mod != nil {
		mod(c)
	}
	tok := jwt.NewWithClaims(jwt.SigningMethodRS256, c)
	tok.Header["kid"] = "k1"
	s, err := tok.SignedString(f.key)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestClerkVerifierReadsEmailFromTheBackendAPI(t *testing.T) {
	f := newClerkFixture(t, "sk_test", "https://app.example.com")
	c, err := f.v.Verify(context.Background(), f.token(t, nil))
	if err != nil {
		t.Fatal(err)
	}
	if c.Subject != "user_1" || c.Email != "ada@x.test" || !c.EmailVerified || c.GivenName != "Ada" || c.Issuer != f.issuer {
		t.Fatalf("claims = %+v", c)
	}
}

func TestClerkVerifierTakesEmailFromACustomizedToken(t *testing.T) {
	f := newClerkFixture(t, "") // no secret: the token must carry the email
	c, err := f.v.Verify(context.Background(), f.token(t, func(m jwt.MapClaims) { m["email"] = "me@x.test"; m["email_verified"] = true }))
	if err != nil || c.Email != "me@x.test" || !c.EmailVerified {
		t.Fatalf("claims = %+v, err = %v", c, err)
	}
	if _, err := f.v.Verify(context.Background(), f.token(t, nil)); err == nil {
		t.Fatal("a token with no email and no secret key must be refused")
	}
}

func TestClerkVerifierRefusesWhatItShouldNot(t *testing.T) {
	f := newClerkFixture(t, "sk_test", "https://app.example.com")
	for name, mod := range map[string]func(jwt.MapClaims){
		"wrong issuer":    func(m jwt.MapClaims) { m["iss"] = "https://evil.example" },
		"expired":         func(m jwt.MapClaims) { m["exp"] = time.Now().Add(-time.Minute).Unix() },
		"unlisted origin": func(m jwt.MapClaims) { m["azp"] = "https://evil.example" },
		"no subject":      func(m jwt.MapClaims) { delete(m, "sub") },
		"no expiry":       func(m jwt.MapClaims) { delete(m, "exp") },
	} {
		if _, err := f.v.Verify(context.Background(), f.token(t, mod)); err == nil {
			t.Errorf("%s: token accepted", name)
		}
	}
	other, _ := rsa.GenerateKey(rand.Reader, 2048)
	forged := jwt.NewWithClaims(jwt.SigningMethodRS256, jwt.MapClaims{"iss": f.issuer, "sub": "user_1", "exp": time.Now().Add(time.Minute).Unix()})
	forged.Header["kid"] = "k1"
	raw, _ := forged.SignedString(other)
	if _, err := f.v.Verify(context.Background(), raw); err == nil {
		t.Error("token signed with another key accepted")
	}
}

// The rule must match the host app's claimsHaveFeature exactly
// (netlify/functions/website-builder-session.js): trim, drop one lower-case
// scope prefix, compare exactly.
func TestHasFeatureMatchesTheHostAppRule(t *testing.T) {
	for _, tc := range []struct {
		fea  []string
		want bool
	}{
		{[]string{"u:smartvideo_full_access"}, true},
		{[]string{"o:smartvideo_full_access"}, true},
		{[]string{"smartvideo_full_access"}, true},
		{[]string{"u:pro", " u:smartvideo_full_access "}, true},
		{[]string{"u:smartvideo_full_access_lite"}, false},
		{[]string{"U:smartvideo_full_access"}, false},
		{[]string{"u1:smartvideo_full_access"}, false},
		{[]string{":smartvideo_full_access"}, false},
		{[]string{"u:pro", "o:team"}, false},
		{nil, false},
	} {
		if got := HasFeature(tc.fea, SmartVideoFeature); got != tc.want {
			t.Errorf("HasFeature(%q) = %v, want %v", tc.fea, got, tc.want)
		}
	}
}

func TestClerkVerifierEntitlement(t *testing.T) {
	withMeta := func(meta string) string {
		return clerkUserJSON[:len(clerkUserJSON)-1] + `,"public_metadata":` + meta + `}`
	}
	for name, tc := range map[string]struct {
		fea  any
		user string
		want bool
	}{
		"billing feature (comma list)": {fea: "u:other,u:smartvideo_full_access", user: clerkUserJSON, want: true},
		"billing feature (array)":      {fea: []string{"o:smartvideo_full_access"}, user: clerkUserJSON, want: true},
		"legacy access":                {user: withMeta(`{"legacy_access":true}`), want: true},
		"legacy access as a string":    {user: withMeta(`{"legacy_access":"true"}`), want: false},
		"legacy access false":          {user: withMeta(`{"legacy_access":false}`), want: false},
		"another feature, no legacy":   {fea: "u:pro", user: withMeta(`{}`), want: false},
		"nothing":                      {user: clerkUserJSON, want: false},
	} {
		f := newClerkFixture(t, "sk_test", "https://app.example.com")
		f.user = tc.user
		c, err := f.v.Verify(context.Background(), f.token(t, func(m jwt.MapClaims) {
			if tc.fea != nil {
				m["fea"] = tc.fea
			}
		}))
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if c.Entitled != tc.want {
			t.Errorf("%s: Entitled = %v, want %v (claims %+v)", name, c.Entitled, tc.want, c)
		}
	}
}

// Legacy access lives only on the Clerk user, so the user is read on every
// exchange, even when the token already carries the email.
func TestClerkVerifierReadsLegacyAccessEvenWithAnEmailInTheToken(t *testing.T) {
	f := newClerkFixture(t, "sk_test")
	f.user = `{"primary_email_address_id":"e1","email_addresses":[],"public_metadata":{"legacy_access":true}}`
	c, err := f.v.Verify(context.Background(), f.token(t, func(m jwt.MapClaims) { m["email"] = "me@x.test"; m["email_verified"] = true }))
	if err != nil {
		t.Fatal(err)
	}
	if f.calls != 1 || !c.Entitled || c.Email != "me@x.test" {
		t.Fatalf("calls = %d, claims = %+v", f.calls, c)
	}
}

// A Clerk Backend API failure fails the sign-in: entitlement is never assumed.
func TestClerkVerifierFailsClosedWhenTheUserLookupFails(t *testing.T) {
	f := newClerkFixture(t, "sk_test")
	f.status = http.StatusServiceUnavailable
	_, err := f.v.Verify(context.Background(), f.token(t, func(m jwt.MapClaims) {
		m["email"] = "me@x.test"
		m["email_verified"] = true
		m["fea"] = "u:smartvideo_full_access"
	}))
	if err == nil {
		t.Fatal("a failed Clerk user lookup must fail the exchange")
	}
}

// Without a secret key nothing can confirm legacy access: only the token's feature counts.
func TestClerkVerifierWithoutASecretKeyTrustsOnlyTheTokenFeature(t *testing.T) {
	f := newClerkFixture(t, "")
	tok := func(fea string) string {
		return f.token(t, func(m jwt.MapClaims) {
			m["email"] = "me@x.test"
			m["email_verified"] = true
			if fea != "" {
				m["fea"] = fea
			}
		})
	}
	if c, err := f.v.Verify(context.Background(), tok("u:smartvideo_full_access")); err != nil || !c.Entitled {
		t.Fatalf("with the feature: claims = %+v, err = %v", c, err)
	}
	if c, err := f.v.Verify(context.Background(), tok("")); err != nil || c.Entitled {
		t.Fatalf("without the feature: claims = %+v, err = %v", c, err)
	}
	if f.calls != 0 {
		t.Fatalf("no secret key, yet the Backend API was called %d times", f.calls)
	}
}

func TestIsLowerAlphaRefusesEmpty(t *testing.T) {
	if isLowerAlpha("") {
		t.Fatal(`isLowerAlpha("") = true, want false`)
	}
	if !isLowerAlpha("u") || isLowerAlpha("U") || isLowerAlpha("u1") {
		t.Fatal("isLowerAlpha misjudges a scope prefix")
	}
}
