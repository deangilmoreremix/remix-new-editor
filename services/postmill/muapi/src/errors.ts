/**
 * Typed errors for the MuAPI adapters. Every error has a stable `code` so callers (UI, SDK, agent tools, MCP) can branch on it
 * without parsing messages. Messages never contain API keys or tokens.
 */

export class MuapiAdapterError extends Error {
  readonly code: string
  readonly issues: ReadonlyArray<string>
  constructor(code: string, message: string, issues: ReadonlyArray<string> = []) {
    super(message)
    this.name = new.target.name
    this.code = code
    this.issues = issues
  }
}

/** Free mode makes no generation calls at all. Thrown by every generation entry point when the mode is `free`. */
export class FreeModeGenerationError extends MuapiAdapterError {
  constructor(what = 'generation call') {
    super(
      'free_mode_generation_blocked',
      `Free mode makes no paid generation calls (blocked: ${what}). Choose Hybrid or Full AI deliberately, with a spend authorization, to generate.`,
    )
  }
}

export class ValidationFailedError extends MuapiAdapterError {
  constructor(issues: ReadonlyArray<string>, subject = 'request') {
    super('validation_failed', `The ${subject} is not valid: ${issues.join(' ')}`, issues)
  }
}

export class SpendAuthorizationError extends MuapiAdapterError {
  constructor(issues: ReadonlyArray<string>) {
    super('spend_authorization_invalid', `Paid generation is not authorized: ${issues.join(' ')}`, issues)
  }
}

export class BudgetExceededError extends MuapiAdapterError {
  constructor(message: string) {
    super('budget_exceeded', message)
  }
}

export class JobStateError extends MuapiAdapterError {
  constructor(code: string, message: string) {
    super(code, message)
  }
}

export class UnsupportedOperationError extends MuapiAdapterError {
  constructor(what: string) {
    super('unsupported_operation', `${what} is not supported by the MuAPI adapter.`)
  }
}

/** A publish was refused before any network call. `reason` is machine readable. */
export type PublishRefusalReason =
  | 'approval_missing'
  | 'approval_invalid'
  | 'approval_expired'
  | 'approval_mismatch'
  | 'approval_not_human'
  | 'approval_not_publish_now'
  | 'approval_signature_invalid'
  | 'scheduled_publish_refused'
  | 'automatic_trigger_refused'
  | 'content_invalid'
  | 'duplicate_blocked'
  | 'reconcile_required'

export class PublishRefusedError extends MuapiAdapterError {
  readonly reason: PublishRefusalReason
  constructor(reason: PublishRefusalReason, message: string, issues: ReadonlyArray<string> = []) {
    super('publish_refused', message, issues)
    this.reason = reason
  }
}

/** The outcome of a publish is unknown (the post may or may not be live). Never retry blindly: reconcile first. */
export class PublishUncertainError extends MuapiAdapterError {
  readonly requestId?: string
  constructor(message: string, requestId?: string) {
    super('publish_uncertain', message)
    this.requestId = requestId
  }
}

export class PublishFailedError extends MuapiAdapterError {
  constructor(message: string) {
    super('publish_failed', message)
  }
}
