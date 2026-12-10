package tasks

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
	"github.com/warmbly/warmbly/internal/errx"
	"github.com/warmbly/warmbly/internal/observability/errs"
	"github.com/warmbly/warmbly/internal/repository"
	"github.com/warmbly/warmbly/internal/tasks/proto"
)

// HandleTask routes a Cloud Tasks callback to the handler matching the task
// row's task_type. All enqueues share the single CLOUD_TASKS_WEBHOOK_URL, so
// without this dispatch a campaign task landing on the email webhook would be
// run through the warmup handler.
func (s *tasksService) HandleTask(task *proto.ProcessTask) *errx.Error {
	taskID, err := uuid.Parse(task.TaskId)
	if err != nil {
		errs.CaptureException(err)
		return errx.New(errx.BadRequest, "invalid task ID")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	rec, err := s.taskRepo.GetTask(ctx, taskID)
	cancel()
	if err != nil {
		errs.CaptureException(err)
		return errx.InternalError()
	}
	if rec == nil {
		return errx.ErrNotFound
	}
	if rec.Status != "pending" || (rec.ScheduledAt != nil && rec.ScheduledAt.After(time.Now())) {
		return nil
	}
	if deferred, xerr := s.deferUnentitled(rec); deferred || xerr != nil {
		return xerr
	}

	switch rec.TaskType {
	case "campaign":
		return s.HandleCampaignTask(task)
	case "warmup":
		return s.HandleEmailTask(task)
	// "email" is the task_type enum value emailsend writes for a one-off send
	// (compose, reply, agent-draft approval). It is not spelled "user_email"
	// anywhere in the database.
	case "email":
		return s.HandleUserEmailTask(task)
	case "placement":
		return s.HandlePlacementTask(task)
	default:
		log.Warn().Str("task_id", taskID.String()).Str("task_type", rec.TaskType).Msg("task dispatch: unknown task type")
		return errx.New(errx.BadRequest, "unknown task type")
	}
}

// MailboxGate is the SmartVideo paid-access gate for background work
// (*entitlement.Gate), local to this deployment; see UPSTREAM.md.
type MailboxGate interface {
	MailboxAllowed(ctx context.Context, mailboxID uuid.UUID) (bool, error)
}

// SetEntitlement makes HandleTask hold the tasks of workspaces whose owner
// no longer has SmartVideo full access.
func (s *tasksService) SetEntitlement(g MailboxGate) {
	s.entitlement = g
}

// deferUnentitled holds a due task whose mailbox's workspace owner lacks paid
// access. The task stays pending: the local dispatcher records the attempt
// and offers it again after its retry delay, so it runs once access is back
// and never runs while it is not. An unknown answer is a failed attempt, so
// nothing is sent on a guess.
func (s *tasksService) deferUnentitled(rec *repository.Task) (bool, *errx.Error) {
	if s.entitlement == nil {
		return false, nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	allowed, err := s.entitlement.MailboxAllowed(ctx, rec.EmailAccountID)
	if err != nil {
		errs.CaptureException(err)
		return true, errx.InternalError()
	}
	if !allowed {
		log.Debug().Str("task_id", rec.ID.String()).Str("email_account_id", rec.EmailAccountID.String()).
			Msg("task dispatch: held, the workspace owner has no SmartVideo full access")
		return true, nil
	}
	return false, nil
}
