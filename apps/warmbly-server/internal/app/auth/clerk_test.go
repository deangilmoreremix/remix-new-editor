package auth

import (
	"context"
	"errors"
	"net/mail"
	"testing"

	"github.com/google/uuid"
	"github.com/warmbly/warmbly/internal/app/entitlement"
	"github.com/warmbly/warmbly/internal/config"
	"github.com/warmbly/warmbly/internal/errx"
	"github.com/warmbly/warmbly/internal/models"
	"github.com/warmbly/warmbly/internal/pkg/idtoken"
	"github.com/warmbly/warmbly/internal/repository"
)

type refusingVerifier struct{}

func (refusingVerifier) Verify(context.Context, string) (*idtoken.Claims, error) {
	return nil, errors.New("bad token")
}

func TestClerkTokenAuthIsOffUntilConfigured(t *testing.T) {
	s := &authService{}
	if _, err := s.ClerkTokenAuth(context.Background(), "jwt", "1.2.3.4", "ua"); err != errx.ErrExternalProvider {
		t.Fatalf("with no Clerk verifier, err = %v, want ErrExternalProvider", err)
	}
}

func TestClerkTokenAuthRefusesATokenClerkDidNotSign(t *testing.T) {
	s := &authService{}
	s.WireClerk(refusingVerifier{})
	if _, err := s.ClerkTokenAuth(context.Background(), "jwt", "1.2.3.4", "ua"); err != errx.ErrExternalCode {
		t.Fatalf("err = %v, want ErrExternalCode", err)
	}
}

func TestClerkTokenAuthNeedsAVerifiedEmail(t *testing.T) {
	s := &authService{}
	s.WireClerk(tokenVerifierStub{claims: &idtoken.Claims{Subject: "user_1", Issuer: "https://clerk.example", Email: "a@x.test", EmailVerified: false}})
	if _, err := s.ClerkTokenAuth(context.Background(), "valid", "1.2.3.4", "ua"); err != errx.ErrExternalEmail {
		t.Fatalf("err = %v, want ErrExternalEmail", err)
	}
}

// memoryEntitlement records every exchange outcome; fail makes the write fail.
type memoryEntitlement struct {
	rows []recordedAccess
	fail bool
}

type recordedAccess struct {
	subject  string
	userID   *uuid.UUID
	entitled bool
}

func (m *memoryEntitlement) Record(_ context.Context, subject string, userID *uuid.UUID, entitled bool) error {
	m.rows = append(m.rows, recordedAccess{subject: subject, userID: userID, entitled: entitled})
	if m.fail {
		return errors.New("db down")
	}
	return nil
}

// newPersonRepo knows nobody and records the accounts the sign-in creates.
type newPersonRepo struct {
	repository.UserRepository
	created []*models.User
}

func (r *newPersonRepo) GetUserByEmail(context.Context, string) (*models.User, error) {
	return nil, errx.ErrUser
}

func (r *newPersonRepo) CreateUser(_ context.Context, email *mail.Address, _ string) (*models.User, error) {
	u := &models.User{ID: uuid.New(), Email: email.Address}
	r.created = append(r.created, u)
	return u, nil
}

func clerkGateFixture(claims *idtoken.Claims) (*authService, *newPersonRepo, *memoryIdentities, *memoryEntitlement) {
	users := &newPersonRepo{}
	ids := &memoryIdentities{known: map[string]uuid.UUID{}}
	rec := &memoryEntitlement{}
	s := &authService{
		userRepository: users,
		userService:    noopUserService{},
		identities:     ids,
		policy:         &config.AuthPolicy{SSOAutoProvision: true},
	}
	s.WireClerk(tokenVerifierStub{claims: claims})
	s.WireEntitlement(rec)
	return s, users, ids, rec
}

func clerkClaims(entitled bool) *idtoken.Claims {
	return &idtoken.Claims{Subject: "user_1", Issuer: "https://clerk.example", Email: "a@x.test", EmailVerified: true, Entitled: entitled}
}

// A verified Clerk user without SmartVideo full access is refused with
// not_entitled before any account, workspace or trial exists.
func TestClerkTokenAuthRefusesWithoutEntitlementAndCreatesNobody(t *testing.T) {
	s, users, ids, rec := clerkGateFixture(clerkClaims(false))
	_, err := s.ClerkTokenAuth(context.Background(), "valid", "1.2.3.4", "ua")
	if err != entitlement.ErrNotEntitled {
		t.Fatalf("err = %v, want ErrNotEntitled", err)
	}
	if err.ResponseCode() != "not_entitled" || err.Code != errx.Forbidden {
		t.Fatalf("refusal answers %v/%q, want 403 not_entitled", err.Code, err.ResponseCode())
	}
	if len(users.created) != 0 || len(ids.linked) != 0 {
		t.Fatalf("refused sign-in created %d users and linked %d identities", len(users.created), len(ids.linked))
	}
	if len(rec.rows) != 1 || rec.rows[0].entitled || rec.rows[0].userID != nil || rec.rows[0].subject != "user_1" {
		t.Fatalf("recorded %+v, want one refusal for user_1 with no account", rec.rows)
	}
}

// A lapsed buyer's existing account is named in the refusal, so its API
// access ends now rather than when the last grant ages out.
func TestClerkTokenAuthRefusalNamesAnExistingAccount(t *testing.T) {
	s, _, ids, rec := clerkGateFixture(clerkClaims(false))
	existing := uuid.New()
	ids.known["https://clerk.example|user_1"] = existing
	if _, err := s.ClerkTokenAuth(context.Background(), "valid", "1.2.3.4", "ua"); err != entitlement.ErrNotEntitled {
		t.Fatalf("err = %v, want ErrNotEntitled", err)
	}
	if len(rec.rows) != 1 || rec.rows[0].userID == nil || *rec.rows[0].userID != existing || rec.rows[0].entitled {
		t.Fatalf("recorded %+v, want a refusal for %s", rec.rows, existing)
	}
}

// A buyer's grant is written before a session can exist; if it cannot be
// written the sign-in fails rather than minting a session the API would refuse.
func TestClerkTokenAuthRecordsTheGrantBeforeTheSession(t *testing.T) {
	s, users, _, rec := clerkGateFixture(clerkClaims(true))
	rec.fail = true
	_, err := s.ClerkTokenAuth(context.Background(), "valid", "1.2.3.4", "ua")
	if err == nil || err.Code != errx.Internal {
		t.Fatalf("err = %v, want an internal error", err)
	}
	if len(users.created) != 1 {
		t.Fatalf("created %d users, want the buyer's account", len(users.created))
	}
	if len(rec.rows) != 1 || !rec.rows[0].entitled || rec.rows[0].userID == nil || *rec.rows[0].userID != users.created[0].ID {
		t.Fatalf("recorded %+v, want a grant for %s", rec.rows, users.created[0].ID)
	}
}

// failingIdentities answers every lookup with an error.
type failingIdentities struct{ *memoryIdentities }

func (failingIdentities) FindUserByIdentity(context.Context, string, string) (uuid.UUID, error) {
	return uuid.Nil, errors.New("db down")
}

// A failed account lookup must not turn the refusal into anything else: the
// sign-in is still refused with not_entitled and the subject's row revoked.
func TestClerkTokenAuthRefusalSurvivesAFailedAccountLookup(t *testing.T) {
	s, users, ids, rec := clerkGateFixture(clerkClaims(false))
	s.identities = failingIdentities{ids}
	if _, err := s.ClerkTokenAuth(context.Background(), "valid", "1.2.3.4", "ua"); err != entitlement.ErrNotEntitled {
		t.Fatalf("err = %v, want ErrNotEntitled", err)
	}
	if len(users.created) != 0 || len(ids.linked) != 0 {
		t.Fatalf("refused sign-in created %d users and linked %d identities", len(users.created), len(ids.linked))
	}
	if len(rec.rows) != 1 || rec.rows[0].entitled || rec.rows[0].subject != "user_1" {
		t.Fatalf("recorded %+v, want one refusal for user_1", rec.rows)
	}
}
