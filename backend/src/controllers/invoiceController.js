const Invoice = require('../models/Invoice');
const AdjustmentNote = require('../models/AdjustmentNote');
const refundService = require('../services/refundService');
const reconcileService = require('../services/reconcileService');
const Booking = require('../models/Booking');
const StorageBooking = require('../models/StorageBooking');
const invoiceService = require('../services/invoiceService');
const bookingService = require('../services/bookingService');
const storageService = require('../services/storageService');
const gemini = require('../services/geminiService');
const outbox = require('../services/outboxService');
const env = require('../config/env');
const audit = require('../services/auditService');
const notify = require('../services/notifications');
const { email } = require('../services/syncPayloads');
const { paginate, searchFilter } = require('../utils/paginate');
const { perthToUtc, perthToday, startOfPerthDay } = require('../utils/perthTime');
const { toDollars } = require('../utils/money');
const { asyncHandler, notFound, conflict, badRequest } = require('../utils/httpError');

const money = (cents) => `$${toDollars(cents).toFixed(2)}`;

const serviceStart = (inv, bookingMap, storageMap) => {
  if (inv.booking && bookingMap.has(String(inv.booking))) return bookingMap.get(String(inv.booking)).start_at;
  if (inv.storage_booking && storageMap.has(String(inv.storage_booking))) {
    return perthToUtc(storageMap.get(String(inv.storage_booking)).start_date, '00:00');
  }
  return null;
};

const withRisk = async (invoices) => {
  const bookingIds = invoices.filter((i) => i.booking).map((i) => i.booking);
  const storageIds = invoices.filter((i) => i.storage_booking).map((i) => i.storage_booking);
  const [bookings, storages] = await Promise.all([
    Booking.find({ _id: { $in: bookingIds } }).select('start_at').lean(),
    StorageBooking.find({ _id: { $in: storageIds } }).select('start_date').lean(),
  ]);
  const bMap = new Map(bookings.map((b) => [String(b._id), b]));
  const sMap = new Map(storages.map((s) => [String(s._id), s]));
  const notes = await AdjustmentNote.find({ invoice: { $in: invoices.map((i) => i._id) } }).sort({ createdAt: 1 });
  return invoices.map((inv) => {
    const risk = invoiceService.assessRisk(inv, serviceStart(inv, bMap, sMap));
    return inv.toPublicShape({
      ai_risk_level: risk.level,
      ai_risk_reason: risk.reason,
      ai_recommended_action: risk.action,
      risk_source: 'rules',
      adjustments: notes.filter((n) => String(n.invoice) === String(inv._id)).map((n) => n.toPublicShape()),
    });
  });
};

const getInvoices = asyncHandler(async (req, res) => {
  const { page, limit, status, kind, search, bond, ref } = req.validatedQuery;
  const today = perthToday();
  const filter = searchFilter(search, ['invoice_number', 'booking_reference', 'buyer.name', 'buyer.business_name', 'buyer.email']);
  if (status === 'overdue') Object.assign(filter, { status: 'pending', due_date: { $lt: today } });
  else if (status) filter.status = status;
  if (kind) filter.kind = kind;
  if (ref) filter.booking_reference = ref;
  if (bond === 'held') Object.assign(filter, { status: 'paid', security_deposit_cents: { $gt: 0 }, $and: [{ $or: [{ 'bond.status': 'held' }, { 'bond.status': null }] }] });
  if (bond === 'settled') filter['bond.status'] = { $in: ['refunded', 'partly_forfeited', 'forfeited'] };
  res.json(await paginate(Invoice, filter, { sort: { createdAt: -1 }, page, limit, legacyLimit: 1000, shape: withRisk }));
});

const getInvoice = asyncHandler(async (req, res) => {
  const inv = await Invoice.findOne({ invoice_number: req.params.invoiceId });
  if (!inv) throw notFound('Invoice not found.');
  const [shaped] = await withRisk([inv]);
  res.json(shaped);
});

/** Mark paid (records the payment on the linked booking too) or void an unpaid invoice. */
const updateInvoiceStatus = asyncHandler(async (req, res) => {
  const { status, payment_method, payment_reference, notes } = req.body;
  const result = await bookingService.withTxn(async (session) => {
    const inv = await Invoice.findOne({ invoice_number: req.params.invoiceId }).session(session);
    if (!inv) throw notFound('Invoice not found.');

    if (status === 'paid') {
      if (inv.status === 'void') throw conflict('A void invoice cannot be paid. Issue a new invoice.');
      if (inv.status === 'paid') return inv;
      if (inv.booking) {
        const b = await Booking.findById(inv.booking).select('+access_code').session(session);
        await bookingService.applyPayment(b, { method: payment_method, reference: payment_reference }, req.user, session);
        await b.save({ session });
        await notify.booking(b, 'booking_confirmed', { session });
      } else if (inv.storage_booking) {
        const s = await StorageBooking.findById(inv.storage_booking).select('+access_code').session(session);
        await storageService.applyStoragePayment(s, { method: payment_method, reference: payment_reference }, req.user, session);
        await s.save({ session });
        await notify.storage(s, 'storage_confirmed', { session });
      } else {
        inv.status = 'paid';
        inv.paid_at = new Date();
        inv.payments.push({ amount_cents: inv.amount_payable_cents, method: payment_method || 'Bank transfer / PayID', reference: payment_reference || '', recorded_by: req.user._id });
        await inv.save({ session });
      }
      if (notes) await Invoice.updateOne({ _id: inv._id }, { notes }, { session });
      return Invoice.findById(inv._id).session(session);
    }

    // void
    if (inv.status === 'paid') {
      throw conflict('This invoice is paid. Record a refund and issue an adjustment note instead of voiding it.');
    }
    if (inv.status === 'void') return inv;
    inv.status = 'void';
    inv.void_reason = notes || 'Voided by admin';
    inv.voided_at = new Date();
    await inv.save({ session });
    if (inv.booking) {
      const b = await Booking.findById(inv.booking).session(session);
      if (b && ['pending', 'approved', 'confirmed'].includes(b.status)) {
        b.status = 'cancelled';
        b.status_reason = notes || '';
        b.hold_expires_at = undefined;
        await bookingService.releaseAndVoid(b, inv.void_reason, session);
        await b.save({ session });
        await notify.booking(b, 'booking_cancelled', { session, extra: { reason: b.status_reason } });
      }
    } else if (inv.storage_booking) {
      const s = await StorageBooking.findById(inv.storage_booking).session(session);
      if (s && ['pending', 'approved', 'confirmed'].includes(s.status)) {
        s.status = 'cancelled';
        s.status_reason = notes || '';
        s.hold_expires_at = undefined;
        await s.save({ session });
        await notify.storage(s, 'storage_cancelled', { session, extra: { reason: s.status_reason } });
      }
    }
    return inv;
  });
  const [shaped] = await withRisk([result]);
  await audit.record(req, {
    action: `invoice.${status}`,
    entity_type: 'invoice',
    entity_id: result.invoice_number,
    summary: status === 'paid' ? `Recorded payment of ${money(result.amount_payable_cents)} for ${result.invoice_number}` : `Voided ${result.invoice_number}: ${result.void_reason}`,
  });
  res.json({ success: true, invoice: shaped });
});

const createCustomInvoice = asyncHandler(async (req, res) => {
  const inv = await bookingService.withTxn((session) => invoiceService.issueCustom(req.body, { session, issuedBy: req.user }));
  const [shaped] = await withRisk([inv]);
  await audit.record(req, { action: 'invoice.created', entity_type: 'invoice', entity_id: inv.invoice_number, summary: `Issued custom invoice ${inv.invoice_number} to ${inv.buyer.name} for ${money(inv.amount_payable_cents)}` });
  res.status(201).json(shaped);
});

const askAssistant = asyncHandler(async (req, res) => {
  const invoices = await Invoice.find({ status: { $in: ['pending', 'paid'] } }).lean();
  const today = perthToday();
  const pending = invoices.filter((i) => i.status === 'pending');
  const paid = invoices.filter((i) => i.status === 'paid');
  const sum = (arr, f) => toDollars(arr.reduce((s, i) => s + (i[f] || 0), 0));
  const ctx = {
    today_perth: today,
    totals: {
      invoiced_inc_gst_aud: sum(invoices, 'total_inc_gst_cents'),
      paid_inc_gst_aud: sum(paid, 'total_inc_gst_cents'),
      gst_paid_aud: sum(paid, 'gst_cents'),
      outstanding_aud: sum(pending, 'amount_payable_cents'),
      bonds_received_aud: sum(paid, 'security_deposit_cents'),
    },
    outstanding: pending
      .sort((a, b) => a.due_date.localeCompare(b.due_date))
      .slice(0, 25)
      .map((i) => ({
        invoice_number: i.invoice_number,
        customer: i.buyer?.name,
        business: i.buyer?.business_name,
        amount_payable: toDollars(i.amount_payable_cents),
        due_date: i.due_date,
        overdue: i.due_date < today,
      })),
  };
  res.json(await gemini.ask(req.body.query, ctx));
});

const refund = asyncHandler(async (req, res) => {
  const { note, invoice } = await refundService.refundInvoice(req.user, req.params.invoiceId, req.body);
  const [shaped] = await withRisk([invoice]);
  await audit.record(req, { action: 'invoice.refunded', entity_type: 'invoice', entity_id: invoice.invoice_number, summary: `Refunded ${money(note.amount_inc_gst_cents)} on ${invoice.invoice_number} (${note.note_number}): ${note.reason}` });
  res.status(201).json({ adjustment_note: note.toPublicShape(), invoice: shaped });
});

const settleBond = asyncHandler(async (req, res) => {
  const inv = await refundService.settleBond(req.user, req.params.invoiceId, req.body);
  const [shaped] = await withRisk([inv]);
  await audit.record(req, {
    action: 'bond.settled',
    entity_type: 'invoice',
    entity_id: inv.invoice_number,
    summary: `Settled the bond on ${inv.invoice_number}: ${money(inv.bond.refunded_cents)} returned, ${money(inv.bond.forfeited_cents)} kept${inv.bond.reason ? ` (${inv.bond.reason})` : ''}`,
  });
  res.json({ success: true, invoice: shaped });
});

const listAdjustmentNotes = asyncHandler(async (req, res) => {
  const notes = await AdjustmentNote.find().sort({ createdAt: -1 }).limit(1000);
  res.json(notes.map((n) => n.toPublicShape()));
});

const reconcileBankCsv = asyncHandler(async (req, res) => {
  const out = await reconcileService.reconcile(req.user, req.body);
  if (out.applied) {
    await audit.record(req, { action: 'bank.imported', entity_type: 'finance', summary: `Imported a bank statement: ${out.summary.recorded} of ${out.summary.credits} payments recorded` });
  }
  res.json(out);
});

/** Totals for the finance pages, worked out in the database so they cover every invoice. */
const getSummary = asyncHandler(async (req, res) => {
  const today = perthToday();
  const monthStart = startOfPerthDay(`${today.slice(0, 7)}-01`);
  const net = { $subtract: ['$total_inc_gst_cents', { $ifNull: ['$refunded_cents', 0] }] };
  const netGst = { $subtract: ['$gst_cents', { $ifNull: ['$refunded_gst_cents', 0] }] };
  const kept = { $ifNull: ['$bond.forfeited_cents', 0] };
  const keptGst = { $ifNull: ['$bond.forfeit_gst_cents', 0] };
  const bondHeld = { $and: [{ $gt: ['$security_deposit_cents', 0] }, { $eq: [{ $ifNull: ['$bond.status', 'held'] }, 'held'] }] };
  const sumPaid = { _id: null, n: { $sum: 1 }, inc: { $sum: { $add: [net, kept] } }, gst: { $sum: { $add: [netGst, keptGst] } } };
  const [open, paidAll, paidMonth, bonds, refundsDueB, refundsDueS] = await Promise.all([
    Invoice.aggregate([
      { $match: { status: 'pending' } },
      { $group: { _id: { $lt: ['$due_date', today] }, n: { $sum: 1 }, c: { $sum: '$amount_payable_cents' } } },
    ]),
    Invoice.aggregate([{ $match: { status: 'paid' } }, { $group: sumPaid }]),
    Invoice.aggregate([{ $match: { status: 'paid', paid_at: { $gte: monthStart } } }, { $group: sumPaid }]),
    Invoice.aggregate([{ $match: { status: 'paid', $expr: bondHeld } }, { $group: { _id: null, n: { $sum: 1 }, c: { $sum: '$security_deposit_cents' } } }]),
    Booking.countDocuments({ payment_status: 'paid', status: { $in: ['cancelled', 'rejected'] } }),
    StorageBooking.countDocuments({ payment_status: 'paid', status: { $in: ['cancelled', 'rejected'] } }),
  ]);
  const overdue = open.find((x) => x._id === true);
  const notDue = open.find((x) => x._id === false);
  res.json({
    outstanding_amount: toDollars((overdue?.c || 0) + (notDue?.c || 0)),
    outstanding_count: (overdue?.n || 0) + (notDue?.n || 0),
    overdue_amount: toDollars(overdue?.c || 0),
    overdue_count: overdue?.n || 0,
    revenue_total: toDollars(paidAll[0]?.inc || 0),
    gst_total: toDollars(paidAll[0]?.gst || 0),
    revenue_this_month: toDollars(paidMonth[0]?.inc || 0),
    gst_this_month: toDollars(paidMonth[0]?.gst || 0),
    bonds_held: toDollars(bonds[0]?.c || 0),
    bonds_held_count: bonds[0]?.n || 0,
    refunds_due_count: refundsDueB + refundsDueS,
  });
});

/** Email the customer about an unpaid invoice. Refuses instead of pretending when no email service is set up. */
const remind = asyncHandler(async (req, res) => {
  const inv = await Invoice.findOne({ invoice_number: req.params.invoiceId });
  if (!inv) throw notFound('Invoice not found.');
  if (inv.status !== 'pending') throw conflict('Only unpaid invoices can be reminded.');
  if (!inv.buyer.email) throw badRequest('This invoice has no customer email address.');
  if (!env.hasEmailChannel) throw conflict('Email is not set up on this server, so no reminder can be sent. Contact the customer directly.');
  const hourAgo = new Date(Date.now() - 3600000);
  const claimed = await Invoice.findOneAndUpdate(
    { _id: inv._id, status: 'pending', $or: [{ last_reminder_at: null }, { last_reminder_at: { $lt: hourAgo } }] },
    { $set: { last_reminder_at: new Date() }, $inc: { reminder_count: 1 } },
    { returnDocument: 'after' }
  );
  if (!claimed) throw conflict('A reminder was already sent in the last hour.');
  await outbox.enqueue(
    'send_email',
    email(inv.buyer.email, 'payment_reminder', { full_name: inv.buyer.name, reference_code: inv.booking_reference, ...notify.invoiceData(inv) })
  );
  await audit.record(req, { action: 'invoice.reminded', entity_type: 'invoice', entity_id: inv.invoice_number, summary: `Sent a payment reminder for ${inv.invoice_number}` });
  const [shaped] = await withRisk([claimed]);
  res.json({ success: true, invoice: shaped });
});

module.exports = { getInvoices, getInvoice, getSummary, remind, updateInvoiceStatus, createCustomInvoice, askAssistant, refund, settleBond, listAdjustmentNotes, reconcileBankCsv, withRisk };
