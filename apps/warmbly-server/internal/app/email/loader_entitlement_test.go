package email

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/warmbly/warmbly/internal/errx"
	"github.com/warmbly/warmbly/internal/models"
)

type refusingGate struct{ allowed bool }

func (g refusingGate) MailboxAllowed(context.Context, uuid.UUID) (bool, error) {
	return g.allowed, nil
}

// placedLoaderRepo is a stubLoaderRepo whose mailbox already sits on a worker.
type placedLoaderRepo struct {
	*stubLoaderRepo
}

func (r placedLoaderRepo) GetWorkerID(context.Context, uuid.UUID) (*uuid.UUID, *errx.Error) {
	return r.account.WorkerID, nil
}

type removingPublisher struct {
	countingPublisher

	removed []*models.RemoveWorkerEmail
	to      []uuid.UUID
}

func (p *removingPublisher) PublishRemoveEmail(ctx context.Context, workerID uuid.UUID, remove *models.RemoveWorkerEmail) error {
	p.removed = append(p.removed, remove)
	p.to = append(p.to, workerID)
	return nil
}

func placedLoader(allowed bool, onWorker bool) (*emailService, *removingPublisher, *models.Email) {
	org := uuid.New()
	acc := &models.Email{
		ID:             uuid.New(),
		UserID:         uuid.New().String(),
		OrganizationID: &org,
		Email:          "sender@example.com",
		Status:         "active",
	}
	if onWorker {
		w := uuid.New()
		acc.WorkerID = &w
	}
	pub := &removingPublisher{}
	s := &emailService{
		emailRepository:  placedLoaderRepo{&stubLoaderRepo{account: acc}},
		workerAssignment: &countingAssignment{},
		publisher:        pub,
		entitlement:      refusingGate{allowed: allowed},
	}
	return s, pub, acc
}

// A workspace that lost paid access must not keep a session it already had:
// skipping the re-ship alone would leave the worker syncing it until restart.
func TestLoadAccountOntoWorkerDropsALoadedMailboxWhenRefused(t *testing.T) {
	s, pub, acc := placedLoader(false, true)

	if err := s.LoadAccountOntoWorker(context.Background(), acc.ID); err != nil {
		t.Fatalf("LoadAccountOntoWorker: %v", err)
	}
	if pub.added != 0 {
		t.Errorf("shipped a refused mailbox (%d publishes)", pub.added)
	}
	if len(pub.removed) != 1 {
		t.Fatalf("removals = %d, want 1", len(pub.removed))
	}
	if pub.to[0] != *acc.WorkerID || pub.removed[0].EmailID != acc.ID.String() {
		t.Errorf("removal went to %s for %s, want %s for %s", pub.to[0], pub.removed[0].EmailID, acc.WorkerID, acc.ID)
	}
}

func TestLoadAccountOntoWorkerRefusedUnplacedMailboxSendsNothing(t *testing.T) {
	s, pub, acc := placedLoader(false, false)

	if err := s.LoadAccountOntoWorker(context.Background(), acc.ID); err != nil {
		t.Fatalf("LoadAccountOntoWorker: %v", err)
	}
	if pub.added != 0 || len(pub.removed) != 0 {
		t.Errorf("publishes = %d adds, %d removals; want none", pub.added, len(pub.removed))
	}
}

func TestLoadAccountOntoWorkerAllowedMailboxIsNotDropped(t *testing.T) {
	s, pub, acc := placedLoader(true, true)

	_ = s.LoadAccountOntoWorker(context.Background(), acc.ID)
	if len(pub.removed) != 0 {
		t.Errorf("dropped an entitled mailbox (%d removals)", len(pub.removed))
	}
}
