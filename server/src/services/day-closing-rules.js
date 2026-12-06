import { HttpError } from '../utils/http-error.js'

export function validateClosingOverride(endedUnpaidGamingSessions, overrideReason) {
  if (endedUnpaidGamingSessions.length && !overrideReason?.trim()) {
    throw new HttpError(409, 'Ended gaming sessions have unpaid balances. Provide an admin override reason to close this day.')
  }
}
