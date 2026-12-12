export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error)
  }

  if (error.status && error.status < 500) {
    return res.status(error.status).json({ error: error.message })
  }

  if (error.code === 'P2002') {
    return res.status(409).json({ error: 'A record with these unique details already exists' })
  }

  if (error.code === 'P2025') {
    return res.status(404).json({ error: 'Requested record was not found' })
  }

  // Log full details (including stack) outside production; keep production logs
  // limited to the message so internal details are not persisted or leaked.
  if (process.env.NODE_ENV === 'production') {
    console.error('Request failed:', error.message)
  } else {
    console.error('Request failed:', error)
  }
  return res.status(500).json({ error: 'An unexpected server error occurred' })
}
