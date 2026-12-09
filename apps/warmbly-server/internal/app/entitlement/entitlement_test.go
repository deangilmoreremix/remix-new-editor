package entitlement

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
)

// The gate cannot be switched off outside development, and an unset or
// unknown value means required.
func TestModeFromEnvOnlyLoosensInDevelopment(t *testing.T) {
	for _, tc := range []struct {
		value, appEnv string
		want          Mode
		wantErr       bool
	}{
		{"", "prod", ModeRequired, false},
		{"", "", ModeRequired, false},
		{"required", "prod", ModeRequired, false},
		{"off", "prod", ModeRequired, true},
		{"off", "", ModeRequired, true},
		{"OFF", "dev", ModeOff, false},
		{"disabled", "dev", ModeRequired, true},
	} {
		t.Setenv("SMARTVIDEO_ENTITLEMENT", tc.value)
		got, err := ModeFromEnv(tc.appEnv)
		if got != tc.want || (err != nil) != tc.wantErr {
			t.Errorf("SMARTVIDEO_ENTITLEMENT=%q APP_ENV=%q: got %q, %v", tc.value, tc.appEnv, got, err)
		}
	}
}

func TestMaxAgesCanOnlyBeShortened(t *testing.T) {
	for _, tc := range []struct {
		raw  string
		want time.Duration
	}{
		{"", DefaultMaxAge},
		{"6h", 6 * time.Hour},
		{"72h", DefaultMaxAge},
		{"nonsense", DefaultMaxAge},
		{"-1h", DefaultMaxAge},
		{"1s", time.Minute},
	} {
		t.Setenv("SMARTVIDEO_ACCESS_MAX_AGE", tc.raw)
		t.Setenv("SMARTVIDEO_BACKGROUND_MAX_AGE", "720h")
		got, bg := MaxAgesFromEnv()
		if got != tc.want || bg != DefaultBackgroundMaxAge {
			t.Errorf("%q: got %v / %v", tc.raw, got, bg)
		}
	}
}

type mailboxRows struct {
	access *Access
	exists bool
}

func (m mailboxRows) Record(context.Context, string, *uuid.UUID, bool) error { return nil }
func (m mailboxRows) UserAccess(context.Context, uuid.UUID) (*Access, error) { return nil, nil }
func (m mailboxRows) MailboxOwnerAccess(context.Context, uuid.UUID) (*Access, bool, error) {
	return m.access, m.exists, nil
}

func TestMailboxAllowedUsesTheBackgroundWindow(t *testing.T) {
	now := time.Now()
	for name, tc := range map[string]struct {
		rows mailboxRows
		want bool
	}{
		"owner granted 3 days ago":                {mailboxRows{&Access{Entitled: true, CheckedAt: now.Add(-72 * time.Hour)}, true}, true},
		"owner granted 8 days ago":                {mailboxRows{&Access{Entitled: true, CheckedAt: now.Add(-8 * 24 * time.Hour)}, true}, false},
		"owner refused":                           {mailboxRows{&Access{Entitled: false, CheckedAt: now}, true}, false},
		"owner never exchanged":                   {mailboxRows{nil, true}, false},
		"mailbox gone (handler retires the work)": {mailboxRows{nil, false}, true},
	} {
		got, err := NewGate(tc.rows, 0, 0).MailboxAllowed(context.Background(), uuid.New())
		if err != nil || got != tc.want {
			t.Errorf("%s: got %v, %v; want %v", name, got, err, tc.want)
		}
	}
}
