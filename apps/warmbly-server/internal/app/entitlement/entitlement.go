// Package entitlement is the SmartVideo paid-access gate for this deployment
// (SmartWarmupAI, served inside the SmartVideo app). Not part of upstream
// Warmbly; see UPSTREAM.md.
//
// People never register here: they arrive through their SmartVideo (Clerk)
// login. The rule is the same as the host app's (src/lib/clerkEntitlements.js
// and netlify/functions/website-builder-session.js): the Clerk Billing feature
// `smartvideo_full_access` in the verified session token, or
// public_metadata.legacy_access === true on the Clerk user.
//
// The result of every Clerk exchange is written to smartvideo_access. Every
// authenticated request (session, API key, OAuth token, agency key) then
// needs a fresh entitled row for the calling user, and background work
// (sends, mailbox loading, warmup engagement) needs one for the owner of the
// mailbox's workspace. Revocation therefore applies at the next exchange, and
// at the latest when the row ages out.
package entitlement

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/warmbly/warmbly/internal/errx"
)

// Mode is how the gate runs. There is deliberately no way to loosen it in a
// deployed instance: an unset or unknown value is Required, and Off is only
// accepted in local development.
type Mode string

const (
	ModeRequired Mode = "required"
	ModeOff      Mode = "off"
)

const (
	// DefaultMaxAge is how long an exchange keeps a person's interactive access
	// (dashboard, API keys, OAuth apps). The dashboard re-exchanges on every
	// load, so an active buyer's row stays fresh. Also the longest allowed.
	DefaultMaxAge = 24 * time.Hour
	// DefaultBackgroundMaxAge is how long the last exchange keeps a workspace's
	// background work (sends, warmup, mailbox sync) running while nobody opens
	// the app. Also the longest allowed.
	DefaultBackgroundMaxAge = 7 * 24 * time.Hour
	// minAge keeps a typo such as "1s" from locking everybody out between two page loads.
	minAge = time.Minute
)

// ErrNotEntitled is the refusal the dashboard and the studio recognise (code
// "not_entitled"), shown as the upgrade screen rather than a sign-in failure.
var ErrNotEntitled = errx.NewWithIdentifier(errx.Forbidden, "not_entitled",
	"SmartWarmupAI is included with SmartVideo full access. Upgrade your SmartVideo plan to use it.")

// ModeFromEnv reads SMARTVIDEO_ENTITLEMENT. It returns an error for "off"
// outside development, so a deployment cannot run without the gate.
func ModeFromEnv(appEnv string) (Mode, error) {
	raw := strings.ToLower(strings.TrimSpace(os.Getenv("SMARTVIDEO_ENTITLEMENT")))
	switch raw {
	case "", string(ModeRequired):
		return ModeRequired, nil
	case string(ModeOff):
		if isDev(appEnv) {
			return ModeOff, nil
		}
		return ModeRequired, fmt.Errorf("SMARTVIDEO_ENTITLEMENT=off is only allowed with APP_ENV=dev")
	default:
		return ModeRequired, fmt.Errorf("SMARTVIDEO_ENTITLEMENT=%q is not recognised (use \"required\")", raw)
	}
}

func isDev(appEnv string) bool {
	switch strings.ToLower(strings.TrimSpace(appEnv)) {
	case "dev", "development", "local":
		return true
	}
	return false
}

// MaxAgesFromEnv reads SMARTVIDEO_ACCESS_MAX_AGE and
// SMARTVIDEO_BACKGROUND_MAX_AGE (Go durations, e.g. "12h"). Each can only be
// made shorter than its default: a longer, unparsable or empty value keeps the
// default.
func MaxAgesFromEnv() (interactive, background time.Duration) {
	return shorterOnly(os.Getenv("SMARTVIDEO_ACCESS_MAX_AGE"), DefaultMaxAge),
		shorterOnly(os.Getenv("SMARTVIDEO_BACKGROUND_MAX_AGE"), DefaultBackgroundMaxAge)
}

func shorterOnly(raw string, def time.Duration) time.Duration {
	d, err := time.ParseDuration(strings.TrimSpace(raw))
	if err != nil || d <= 0 || d > def {
		return def
	}
	if d < minAge {
		return minAge
	}
	return d
}

// Access is one smartvideo_access row as the gate needs it.
type Access struct {
	Entitled  bool
	CheckedAt time.Time
}

// Store persists exchange results. Lookups return nil when there is no row.
type Store interface {
	Record(ctx context.Context, clerkSubject string, userID *uuid.UUID, entitled bool) error
	// UserAccess is the newest row for the user.
	UserAccess(ctx context.Context, userID uuid.UUID) (*Access, error)
	// MailboxOwnerAccess is the newest row for the owner of the mailbox's
	// workspace (the mailbox's own user when it has no workspace). exists is
	// false when the mailbox is gone.
	MailboxOwnerAccess(ctx context.Context, mailboxID uuid.UUID) (access *Access, exists bool, err error)
}

// Gate answers the entitlement questions. A nil *Gate allows everything; the
// backend refuses to start with a nil gate unless the mode is Off.
type Gate struct {
	store         Store
	maxAge        time.Duration
	backgroundAge time.Duration
	now           func() time.Time
}

// NewGate builds the gate. Ages outside (0, default] fall back to the defaults.
func NewGate(store Store, maxAge, backgroundAge time.Duration) *Gate {
	if maxAge <= 0 || maxAge > DefaultMaxAge {
		maxAge = DefaultMaxAge
	}
	if backgroundAge <= 0 || backgroundAge > DefaultBackgroundMaxAge {
		backgroundAge = DefaultBackgroundMaxAge
	}
	return &Gate{store: store, maxAge: maxAge, backgroundAge: backgroundAge, now: time.Now}
}

func (g *Gate) fresh(a *Access, age time.Duration) bool {
	return a != nil && a.Entitled && g.now().Sub(a.CheckedAt) <= age
}

// Record writes the outcome of one Clerk exchange.
func (g *Gate) Record(ctx context.Context, clerkSubject string, userID *uuid.UUID, entitled bool) error {
	if g == nil {
		return nil
	}
	return g.store.Record(ctx, clerkSubject, userID, entitled)
}

// UserAllowed reports whether the user may use the API now. An error means
// the answer is unknown and the caller must refuse.
func (g *Gate) UserAllowed(ctx context.Context, userID uuid.UUID) (bool, error) {
	if g == nil {
		return true, nil
	}
	a, err := g.store.UserAccess(ctx, userID)
	if err != nil {
		return false, err
	}
	return g.fresh(a, g.maxAge), nil
}

// MailboxAllowed reports whether background work for the mailbox may run now.
// A mailbox that no longer exists is allowed through, so the handler that
// owns the work retires it as it always has. An error means unknown: the
// caller must not run the work.
func (g *Gate) MailboxAllowed(ctx context.Context, mailboxID uuid.UUID) (bool, error) {
	if g == nil {
		return true, nil
	}
	a, exists, err := g.store.MailboxOwnerAccess(ctx, mailboxID)
	if err != nil {
		return false, err
	}
	if !exists {
		return true, nil
	}
	return g.fresh(a, g.backgroundAge), nil
}
