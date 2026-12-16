package middleware

import (
	"context"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/warmbly/warmbly/internal/app/entitlement"
	"github.com/warmbly/warmbly/internal/errx"
	"github.com/warmbly/warmbly/internal/observability/errs"
)

// EntitlementChecker answers whether a user currently holds SmartVideo paid
// access (*entitlement.Gate). Local to this deployment; see UPSTREAM.md.
type EntitlementChecker interface {
	UserAllowed(ctx context.Context, userID uuid.UUID) (bool, error)
}

// refuseUnentitled stops the request unless the calling user has a fresh
// entitled row. Every way of authenticating a person (session, API key, OAuth
// app token, agency key) passes through it, so a key minted while someone
// had access stops working with that access. It reports whether it aborted.
func (h *Handler) refuseUnentitled(c *gin.Context, userID uuid.UUID) bool {
	if h.Entitlement == nil {
		return false
	}
	ok, err := h.Entitlement.UserAllowed(c.Request.Context(), userID)
	if err != nil {
		// Unknown is a refusal: the gate fails closed.
		errs.CaptureException(err)
		errx.JSON(c, errx.InternalError())
		c.Abort()
		return true
	}
	if !ok {
		errx.JSON(c, entitlement.ErrNotEntitled)
		c.Abort()
		return true
	}
	return false
}
