package entitlement

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// PGStore is the Postgres Store over public.smartvideo_access.
type PGStore struct {
	db *pgxpool.Pool
}

func NewPGStore(db *pgxpool.Pool) *PGStore { return &PGStore{db: db} }

// Record upserts the row for the Clerk subject. A refusal for someone who
// never had an account here has no user id; a later grant fills it in, and a
// later refusal keeps the one already known.
func (s *PGStore) Record(ctx context.Context, clerkSubject string, userID *uuid.UUID, entitled bool) error {
	_, err := s.db.Exec(ctx, `
		INSERT INTO public.smartvideo_access (clerk_subject, user_id, entitled, checked_at)
		VALUES ($1, $2, $3, now())
		ON CONFLICT (clerk_subject) DO UPDATE
		SET user_id = COALESCE(EXCLUDED.user_id, public.smartvideo_access.user_id),
		    entitled = EXCLUDED.entitled,
		    checked_at = EXCLUDED.checked_at`, clerkSubject, userID, entitled)
	return err
}

// UserAccess and MailboxOwnerAccess read the newest row for an account. Two
// rows (one account under two Clerk subjects) stamped the same instant are
// ordered refusal first, so the answer is fixed and fails closed.
func (s *PGStore) UserAccess(ctx context.Context, userID uuid.UUID) (*Access, error) {
	var a Access
	err := s.db.QueryRow(ctx, `
		SELECT entitled, checked_at FROM public.smartvideo_access
		WHERE user_id = $1 ORDER BY checked_at DESC, entitled ASC LIMIT 1`, userID).Scan(&a.Entitled, &a.CheckedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &a, nil
}

func (s *PGStore) MailboxOwnerAccess(ctx context.Context, mailboxID uuid.UUID) (*Access, bool, error) {
	var entitled *bool
	var checkedAt *time.Time
	err := s.db.QueryRow(ctx, `
		SELECT sa.entitled, sa.checked_at
		FROM public.email_accounts ea
		LEFT JOIN public.organizations o ON o.id = ea.organization_id
		LEFT JOIN LATERAL (
			SELECT s.entitled, s.checked_at FROM public.smartvideo_access s
			WHERE s.user_id = COALESCE(o.owner_user_id, ea.user_id)
			ORDER BY s.checked_at DESC, s.entitled ASC LIMIT 1
		) sa ON true
		WHERE ea.id = $1`, mailboxID).Scan(&entitled, &checkedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	if entitled == nil || checkedAt == nil {
		return nil, true, nil
	}
	return &Access{Entitled: *entitled, CheckedAt: *checkedAt}, true, nil
}
