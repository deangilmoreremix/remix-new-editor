package jobs

import (
	"context"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
	"github.com/warmbly/warmbly/internal/models"
)

// warmupActionWorker is the worker a mailbox's warmup actions are published to; false when it has none.
func (s *JobsService) warmupActionWorker(_ context.Context, account *models.Email) (uuid.UUID, bool) {
	if account == nil || account.WorkerID == nil {
		return uuid.Nil, false
	}
	return *account.WorkerID, true
}

// warmupEngagementAllowed is the SmartVideo paid-access gate (local to this
// deployment) every warmup engagement passes before it is published: filing,
// spam rescue and the read/important/star signals, whether sent at once on
// arrival, after the dwell, or as a filing retry. A workspace whose owner lost
// access, or whose access cannot be read, gets none of them.
func (s *JobsService) warmupEngagementAllowed(ctx context.Context, mailboxID uuid.UUID) bool {
	if s.Entitlement == nil {
		return true
	}
	allowed, err := s.Entitlement.MailboxAllowed(ctx, mailboxID)
	if err != nil {
		log.Warn().Err(err).Str("email_id", mailboxID.String()).Msg("warmup engagement held: paid access could not be checked")
		return false
	}
	return allowed
}
