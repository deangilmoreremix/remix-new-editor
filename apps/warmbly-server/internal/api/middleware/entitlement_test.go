package middleware

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/warmbly/warmbly/internal/app/apikey"
	"github.com/warmbly/warmbly/internal/app/entitlement"
	"github.com/warmbly/warmbly/internal/errx"
	"github.com/warmbly/warmbly/internal/models"
)

// accessRows is an in-memory entitlement.Store.
type accessRows struct {
	rows map[uuid.UUID]*entitlement.Access
	err  error
}

func (a accessRows) Record(context.Context, string, *uuid.UUID, bool) error { return nil }

func (a accessRows) UserAccess(_ context.Context, userID uuid.UUID) (*entitlement.Access, error) {
	return a.rows[userID], a.err
}

func (a accessRows) MailboxOwnerAccess(context.Context, uuid.UUID) (*entitlement.Access, bool, error) {
	return nil, false, nil
}

func gateWith(userID uuid.UUID, access *entitlement.Access, err error) *entitlement.Gate {
	rows := map[uuid.UUID]*entitlement.Access{}
	if access != nil {
		rows[userID] = access
	}
	return entitlement.NewGate(accessRows{rows: rows, err: err}, 0, 0)
}

func serveBody(t *testing.T, h gin.HandlerFunc, header string) (int, string) {
	t.Helper()
	r := gin.New()
	r.Use(RequestIDMiddleware())
	r.GET("/x", h, func(c *gin.Context) { c.Status(http.StatusOK) })
	req := httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/x", nil)
	req.Header.Set("Authorization", header)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	var body struct {
		Code string `json:"code"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &body)
	return rec.Code, body.Code
}

var accessCases = []struct {
	name     string
	access   *entitlement.Access
	err      error
	wantCode int
	wantBody string
}{
	{"fresh grant", &entitlement.Access{Entitled: true, CheckedAt: time.Now().Add(-time.Hour)}, nil, http.StatusOK, ""},
	{"no row (never exchanged)", nil, nil, http.StatusForbidden, "not_entitled"},
	{"refused at the last exchange", &entitlement.Access{Entitled: false, CheckedAt: time.Now()}, nil, http.StatusForbidden, "not_entitled"},
	{"grant older than the max age", &entitlement.Access{Entitled: true, CheckedAt: time.Now().Add(-25 * time.Hour)}, nil, http.StatusForbidden, "not_entitled"},
	{"store unavailable", nil, errors.New("db down"), http.StatusInternalServerError, ""},
}

func TestAuthMiddlewareRequiresAFreshEntitlement(t *testing.T) {
	userID := uuid.New()
	for _, tc := range accessCases {
		h := &Handler{
			TokenService: sessionTokens{session: &models.Session{ID: uuid.New(), UserID: userID}},
			Entitlement:  gateWith(userID, tc.access, tc.err),
		}
		for name, auth := range map[string]gin.HandlerFunc{"session": h.AuthMiddleware(), "combined (JWT)": h.CombinedAuthMiddleware()} {
			code, body := serveBody(t, auth, "Bearer t")
			if code != tc.wantCode || (tc.wantBody != "" && body != tc.wantBody) {
				t.Errorf("%s, %s: got %d %q, want %d %q", name, tc.name, code, body, tc.wantCode, tc.wantBody)
			}
		}
	}
}

// keyByHolder authenticates every key as one created by holder.
type keyByHolder struct {
	apikey.APIKeyService
	holder uuid.UUID
	used   int
}

func (k *keyByHolder) ValidateKey(context.Context, string) (*models.APIKey, *errx.Error) {
	return &models.APIKey{ID: uuid.New(), UserID: k.holder, OrganizationID: uuid.New()}, nil
}
func (k *keyByHolder) ValidateKeyIP(*models.APIKey, string) bool { return true }
func (k *keyByHolder) CheckAndIncrementRateLimit(context.Context, *models.APIKey) (int, int, bool) {
	return 59, 0, true
}
func (k *keyByHolder) UpdateLastUsed(context.Context, uuid.UUID, string) { k.used++ }

// An API key acts for the person who created it, so it stops with their access.
func TestAPIKeyRequiresItsHoldersEntitlement(t *testing.T) {
	holder := uuid.New()
	for _, tc := range accessCases {
		keys := &keyByHolder{holder: holder}
		h := &Handler{APIKeyService: keys, Entitlement: gateWith(holder, tc.access, tc.err)}
		for name, auth := range map[string]gin.HandlerFunc{"REST": h.CombinedAuthMiddleware(), "MCP": h.MCPAuthMiddleware()} {
			code, body := serveBody(t, auth, "Bearer "+apikey.KeyPrefix+"abc")
			if code != tc.wantCode || (tc.wantBody != "" && body != tc.wantBody) {
				t.Errorf("%s, %s: got %d %q, want %d %q", name, tc.name, code, body, tc.wantCode, tc.wantBody)
			}
		}
		if tc.wantCode != http.StatusOK && keys.used != 0 {
			t.Errorf("%s: a refused key was recorded as used", tc.name)
		}
	}
}

// Without a gate (development with SMARTVIDEO_ENTITLEMENT=off) nothing changes.
func TestAuthMiddlewareWithoutAGateAdmits(t *testing.T) {
	h := &Handler{TokenService: sessionTokens{session: &models.Session{ID: uuid.New(), UserID: uuid.New()}}}
	if code, _ := serveBody(t, h.AuthMiddleware(), "Bearer t"); code != http.StatusOK {
		t.Fatalf("code = %d, want 200", code)
	}
}
