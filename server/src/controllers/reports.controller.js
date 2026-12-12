import { generateReport, getLedgerData } from '../services/reports.service.js'
import { listAuditLogs } from '../services/audit.service.js'
import { asyncHandler } from '../utils/money.js'

export const downloadReport = asyncHandler(async (req, res) => {
  const report = await generateReport({
    category: req.params.category,
    period: req.query.period,
    from: req.query.from,
    to: req.query.to,
    method: req.query.method,
    status: req.query.status,
    tableId: req.query.tableId,
    search: req.query.search,
    expenseCategory: req.query.expenseCategory,
  })
  res.setHeader('Content-Disposition', `attachment; filename="${report.filename}"`)
  res.setHeader('Content-Type', report.mimeType)
  res.send(report.buffer)
})

export const getLedger = asyncHandler(async (req, res) => {
  const ledger = await getLedgerData({
    period: req.query.period,
    from: req.query.from,
    to: req.query.to,
    method: req.query.method,
    status: req.query.status,
    tableId: req.query.tableId,
    search: req.query.search,
  })
  res.json({ ledger })
})

export const getAuditLogs = asyncHandler(async (req, res) => {
  const logs = await listAuditLogs({ entityType: req.query.entityType })
  res.json({ logs })
})
