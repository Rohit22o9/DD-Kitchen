const Booking = require('../models/Booking');
const BlockedSlot = require('../models/BlockedSlot');
const KitchenConfig = require('../models/KitchenConfig');
const Enquiry = require('../models/Enquiry');
const StorageBooking = require('../models/StorageBooking');
const Invoice = require('../models/Invoice');
const User = require('../models/User');
const bookingService = require('../services/bookingService');
const audit = require('../services/auditService');
const { ACTIVE_BOOKING_STATUSES } = require('../config/constants');
const { hasPermission } = require('../config/permissions');
const { paginate, searchFilter } = require('../utils/paginate');
const { toDollars } = require('../utils/money');
const { perthToday, addDays, startOfPerthDay, endOfPerthDay } = require('../utils/perthTime');
const { asyncHandler, badRequest, forbidden, notFound, conflict } = require('../utils/httpError');

/** Real numbers from the database (the old dashboard added a hard-coded $400). */
const getDashboardStats = asyncHandler(async (req, res) => {
  const today = perthToday();
  const [byStatus, revenue, hours, todayCount, enquiries, newEnquiries, storageActive, outstanding] = await Promise.all([
    Booking.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Invoice.aggregate([
      { $match: { status: 'paid' } },
      {
        $group: {
          _id: null,
          // Net of refunds (adjustment notes), plus retained bonds, which become taxable when forfeited.
          inc: { $sum: { $add: [{ $subtract: ['$total_inc_gst_cents', { $ifNull: ['$refunded_cents', 0] }] }, { $ifNull: ['$bond.forfeited_cents', 0] }] } },
          gst: { $sum: { $add: [{ $subtract: ['$gst_cents', { $ifNull: ['$refunded_gst_cents', 0] }] }, { $ifNull: ['$bond.forfeit_gst_cents', 0] }] } },
          bonds_held: {
            $sum: { $cond: [{ $eq: [{ $ifNull: ['$bond.status', 'held'] }, 'held'] }, '$security_deposit_cents', 0] },
          },
        },
      },
    ]),
    Booking.aggregate([
      { $match: { status: { $in: ['pending', 'approved', 'confirmed', 'completed'] } } },
      { $group: { _id: null, h: { $sum: '$duration_hours' }, pipeline: { $sum: '$total_cents' } } },
    ]),
    Booking.countDocuments({
      status: { $in: ['pending', 'approved', 'confirmed'] },
      start_at: { $lt: endOfPerthDay(today) },
      end_at: { $gt: startOfPerthDay(today) },
    }),
    Enquiry.countDocuments(),
    Enquiry.countDocuments({ status: 'new' }),
    StorageBooking.countDocuments({ status: { $in: ['pending', 'approved', 'confirmed'] }, start_date: { $lte: today }, occupied_until: { $gt: today } }),
    Invoice.aggregate([{ $match: { status: 'pending' } }, { $group: { _id: null, c: { $sum: '$amount_payable_cents' } } }]),
  ]);
  const count = (s) => byStatus.find((x) => x._id === s)?.n || 0;
  const total = byStatus.reduce((s, x) => s + x.n, 0);
  const paid = toDollars(revenue[0]?.inc || 0);
  res.json({
    total_bookings: total,
    pending_requests: count('pending'),
    pending_bookings: count('pending'),
    pending_approvals: count('pending'),
    approved_count: count('approved'),
    confirmed_count: count('confirmed'),
    confirmed_bookings: count('confirmed'),
    completed_count: count('completed'),
    cancelled_count: count('cancelled') + count('rejected') + count('expired'),
    total_confirmed_revenue: paid,
    total_revenue: paid,
    total_revenue_aud: paid,
    gst_collected: toDollars(revenue[0]?.gst || 0),
    bonds_held: toDollars(revenue[0]?.bonds_held || 0),
    pipeline_revenue: toDollars(hours[0]?.pipeline || 0),
    total_hours_booked: hours[0]?.h || 0,
    outstanding_amount: toDollars(outstanding[0]?.c || 0),
    today_shifts: todayCount,
    total_enquiries: enquiries,
    new_enquiries: newEnquiries,
    active_enquiries: newEnquiries,
    storage_bays_occupied: storageActive,
  });
});

const forStaff = (b) => b.toPublicShape({ admin: true, includeAccessCode: true });
const REFUND_DUE = { payment_status: 'paid', status: { $in: ['cancelled', 'rejected'] } };

/** Recording money needs the payments permission as well as the page's own one. */
const requirePaymentsPermission = (req) => {
  if (req.body.payment_status && !hasPermission(req.user, 'payments')) throw forbidden('You do not have permission to record payments.');
};

/**
 * The staff home page: today and tomorrow in the kitchen, and what is waiting
 * for someone. Each section is only filled for people allowed to act on it.
 */
const getDashboard = asyncHandler(async (req, res) => {
  const can = (p) => hasPermission(req.user, p);
  const today = perthToday();
  const tomorrow = addDays(today, 1);
  const none = Promise.resolve([]);
  const list = (Model, filter, sort, max = 25) => Model.find(filter).select('+access_code').sort(sort).limit(max);
  const isSuper = req.user.role === 'super_admin';

  const [schedule, blocks, pending, awaiting, refunds, storagePending, storageAwaiting, storageRefunds, enquiries, bondInvoices] = await Promise.all([
    can('bookings')
      ? list(Booking, { status: { $in: [...ACTIVE_BOOKING_STATUSES, 'completed'] }, start_at: { $lt: endOfPerthDay(tomorrow) }, end_at: { $gt: startOfPerthDay(today) } }, { start_at: 1 }, 100)
      : none,
    can('bookings') || can('availability') ? BlockedSlot.find({ start_at: { $lt: endOfPerthDay(tomorrow) }, end_at: { $gt: startOfPerthDay(today) } }).sort({ start_at: 1 }) : none,
    can('bookings') ? list(Booking, { status: 'pending' }, { start_at: 1 }) : none,
    can('bookings') ? list(Booking, { status: 'approved', payment_status: 'unpaid' }, { start_at: 1 }) : none,
    can('bookings') ? list(Booking, REFUND_DUE, { updatedAt: -1 }) : none,
    can('storage') ? list(StorageBooking, { status: 'pending' }, { start_date: 1 }) : none,
    can('storage') ? list(StorageBooking, { status: 'approved', payment_status: 'unpaid' }, { start_date: 1 }) : none,
    can('storage') ? list(StorageBooking, REFUND_DUE, { updatedAt: -1 }) : none,
    can('enquiries') ? Enquiry.find({ status: 'new' }).sort({ createdAt: 1 }).limit(25) : none,
    isSuper
      ? Invoice.aggregate([
          { $match: { status: 'paid', security_deposit_cents: { $gt: 0 }, booking: { $exists: true }, $or: [{ 'bond.status': 'held' }, { 'bond.status': null }] } },
          { $lookup: { from: Booking.collection.name, localField: 'booking', foreignField: '_id', as: 'b' } },
          { $match: { 'b.status': { $in: ['completed', 'cancelled', 'rejected'] } } },
          { $sort: { paid_at: 1 } },
          { $limit: 25 },
          { $project: { invoice_number: 1, booking_reference: 1, security_deposit_cents: 1, name: '$buyer.name', business_name: '$buyer.business_name' } },
        ])
      : none,
  ]);

  const onDay = (d) => (x) => x.start_at < endOfPerthDay(d) && x.end_at > startOfPerthDay(d);
  const day = (d) => ({ date: d, bookings: schedule.filter(onDay(d)).map(forStaff), blocks: blocks.filter(onDay(d)).map((b) => b.toPublicShape()) });
  res.json({
    today: day(today),
    tomorrow: day(tomorrow),
    queue: {
      pending_bookings: pending.map(forStaff),
      awaiting_payment: awaiting.map(forStaff),
      refunds_due: refunds.map(forStaff),
      storage_pending: storagePending.map(forStaff),
      storage_awaiting_payment: storageAwaiting.map(forStaff),
      storage_refunds_due: storageRefunds.map(forStaff),
      new_enquiries: enquiries.map((e) => e.toPublicShape({ admin: true })),
      bonds_to_settle: bondInvoices.map((i) => ({
        invoice_number: i.invoice_number,
        booking_reference: i.booking_reference,
        customer_name: i.business_name || i.name,
        amount: toDollars(i.security_deposit_cents),
      })),
    },
  });
});

const getCalendar = asyncHandler(async (req, res) => {
  const { from, to } = req.validatedQuery;
  const window = { start_at: { $lt: endOfPerthDay(to) }, end_at: { $gt: startOfPerthDay(from) } };
  const [bookings, blocks] = await Promise.all([
    Booking.find({ ...window, status: { $in: [...ACTIVE_BOOKING_STATUSES, 'completed'] } }).select('+access_code').sort({ start_at: 1 }).limit(2000),
    BlockedSlot.find(window).sort({ start_at: 1 }).limit(2000),
  ]);
  res.json({ from, to, bookings: bookings.map(forStaff), blocks: blocks.map((b) => b.toPublicShape()) });
});

const getAdminBookings = asyncHandler(async (req, res) => {
  const { status, search, limit, page, payment, from, to, sort } = req.validatedQuery;
  const filter = searchFilter(search, ['full_name', 'email', 'reference_code', 'business_name', 'phone']);
  if (status === 'active') filter.status = { $in: ACTIVE_BOOKING_STATUSES };
  else if (status === 'refund_due') Object.assign(filter, REFUND_DUE);
  else if (status && status !== 'all') filter.status = status === 'pending_approval' ? 'pending' : status;
  if (payment) filter.payment_status = payment;
  if (from) filter.end_at = { $gt: startOfPerthDay(from) };
  if (to) filter.start_at = { $lt: endOfPerthDay(to) };
  const order = { newest: { start_at: -1 }, oldest: { start_at: 1 }, created: { createdAt: -1 } }[sort];
  res.json(await paginate(Booking, filter, { sort: order, page, limit, legacyLimit: limit, select: '+access_code', shape: (l) => l.map(forStaff) }));
});

const createBookingForCustomer = asyncHandler(async (req, res) => {
  const { user_id, customer, approve, ...input } = req.body;
  let user = null;
  if (user_id) {
    user = await User.findOne({ _id: user_id, role: 'hirer' });
    if (!user) throw notFound('Customer not found.');
    if (!user.phone && !input.phone) throw badRequest('This customer has no phone number on file. Enter one for this booking.', [{ field: 'phone', message: 'Enter a phone number.' }]);
  } else {
    // If the email already has a customer account, the booking belongs in it.
    user = await User.findOne({ email: customer.email });
    if (user && user.role !== 'hirer') throw conflict('That email belongs to a staff account.');
  }
  if (user?.disabled_at) throw conflict('This customer account is disabled.');
  const b = await bookingService.createKitchenBooking(user, { ...input, ...customer }, { staff: req.user, approve, ip: req.ip });
  await audit.record(req, {
    action: 'booking.created',
    entity_type: 'booking',
    entity_id: b.reference_code,
    summary: `Booked ${b.booking_date} ${b.start_time} (${b.duration_hours} h) for ${b.full_name}${approve ? ' and approved it' : ''}`,
  });
  res.status(201).json(forStaff(b));
});

const modifyBooking = asyncHandler(async (req, res) => {
  const before = await bookingService.findBookingByIdOrRef(req.params.id);
  const b = await bookingService.modifyBooking(req.user, req.params.id, req.body);
  const changes = audit.diff(before, b, ['booking_date', 'start_time', 'duration_hours', 'total_cents', 'full_name', 'business_name', 'abn', 'phone', 'intended_use', 'team_size', 'equipment_requirements', 'additional_notes', 'admin_notes']);
  if (changes) {
    const moved = changes.booking_date || changes.start_time || changes.duration_hours;
    await audit.record(req, {
      action: moved ? 'booking.rescheduled' : 'booking.updated',
      entity_type: 'booking',
      entity_id: b.reference_code,
      summary: moved ? `Moved ${b.reference_code} to ${b.booking_date} ${b.start_time} (${b.duration_hours} h)` : `Edited the details of ${b.reference_code}`,
      changes,
    });
  }
  res.json(forStaff(b));
});

const updateBookingStatus = asyncHandler(async (req, res) => {
  requirePaymentsPermission(req);
  const before = await bookingService.findBookingByIdOrRef(req.params.id);
  const b = await bookingService.adminUpdateBooking(req.user, req.params.id, req.body);
  const changes = audit.diff(before, b, ['status', 'payment_status', 'admin_notes', 'access_code', 'status_reason']);
  if (changes) {
    const what = changes.payment_status ? (b.payment_status === 'paid' ? 'payment recorded' : `payment ${b.payment_status}`) : changes.status ? b.status : 'details updated';
    await audit.record(req, {
      action: changes.payment_status ? `booking.${b.payment_status}` : changes.status ? `booking.${b.status}` : 'booking.updated',
      entity_type: 'booking',
      entity_id: b.reference_code,
      summary: `Booking ${b.reference_code} (${b.full_name}): ${what}`,
      changes,
    });
  }
  res.json(forStaff(b));
});

/**
 * "Delete" cancels an active booking and frees its slots. Records are never
 * hard-deleted once an invoice exists.
 */
const deleteBooking = asyncHandler(async (req, res) => {
  const b = await bookingService.findBookingByIdOrRef(req.params.id);
  if (!b) throw notFound('Booking not found.');
  if (ACTIVE_BOOKING_STATUSES.includes(b.status)) {
    const updated = await bookingService.adminUpdateBooking(req.user, req.params.id, { status: 'cancelled' });
    await audit.record(req, { action: 'booking.cancelled', entity_type: 'booking', entity_id: b.reference_code, summary: `Booking ${b.reference_code} (${b.full_name}): cancelled` });
    return res.json({ success: true, cancelled: true, booking: updated.toPublicShape({ admin: true }) });
  }
  if (b.invoice || b.payment_status !== 'unpaid') throw conflict('This booking has financial records and is kept for tax purposes.');
  await bookingService.withTxn(async (session) => {
    await bookingService.releaseAndVoid(b, 'Deleted', session);
    await Booking.deleteOne({ _id: b._id }, { session });
  });
  await audit.record(req, { action: 'booking.deleted', entity_type: 'booking', entity_id: b.reference_code, summary: `Deleted the ${b.status} booking ${b.reference_code} (${b.full_name}, ${b.booking_date})` });
  return res.json({ success: true, deleted: true });
});

const getBlockedSlots = asyncHandler(async (req, res) => {
  const list = await BlockedSlot.find({ end_at: { $gte: new Date(Date.now() - 90 * 86400000) } }).sort({ start_at: 1 });
  res.json(list.map((b) => b.toPublicShape()));
});

const createBlockedSlot = asyncHandler(async (req, res) => {
  const block = await bookingService.createBlock(req.user, req.body);
  await audit.record(req, { action: 'availability.blocked', entity_type: 'block', entity_id: block._id, summary: `Blocked ${block.block_date} ${block.start_time} to ${block.end_time}: ${block.reason}` });
  res.status(201).json(block.toPublicShape());
});

const deleteBlockedSlot = asyncHandler(async (req, res) => {
  const block = await BlockedSlot.findById(req.params.id);
  await bookingService.deleteBlock(req.params.id);
  await audit.record(req, { action: 'availability.unblocked', entity_type: 'block', entity_id: req.params.id, summary: `Reopened ${block?.block_date} ${block?.start_time} to ${block?.end_time}` });
  res.json({ success: true });
});

const updateConfig = asyncHandler(async (req, res) => {
  const config = await KitchenConfig.get();
  const before = config.toObject();
  // req.body has already been reduced to a whitelist by the validator.
  config.set(req.body);
  const end = config.operating_hours_end === '00:00' ? '24:00' : config.operating_hours_end;
  if (config.operating_hours_start >= end) throw badRequest('Closing time must be after opening time.');
  await config.save();
  const changes = audit.diff(before, config.toObject(), Object.keys(req.body));
  if (changes) {
    await audit.record(req, { action: 'settings.updated', entity_type: 'settings', entity_id: 'kitchen', summary: `Changed ${Object.keys(changes).join(', ').replace(/_/g, ' ')}`, changes });
  }
  res.json(config.toObject({ versionKey: false }));
});

/** Customer accounts with compliance-document status, for the staff directory. */
const getUsers = asyncHandler(async (req, res) => {
  const { page, limit, search, documents } = req.validatedQuery;
  const and = [{ role: 'hirer' }, searchFilter(search, ['full_name', 'email', 'business_name', 'phone'])];
  if (documents === 'complete') and.push({ 'documents.food_safety_cert': { $exists: true }, 'documents.liability_insurance': { $exists: true } });
  if (documents === 'missing') and.push({ $or: [{ 'documents.food_safety_cert': { $exists: false } }, { 'documents.liability_insurance': { $exists: false } }] });
  res.json(await paginate(User, { $and: and }, { sort: { createdAt: -1 }, page, limit, shape: (l) => l.map((u) => u.toSafeJSON()) }));
});

const findCustomer = async (id) => {
  const user = await User.findOne({ _id: id, role: 'hirer' });
  if (!user) throw notFound('Customer not found.');
  return user;
};

const getUser = asyncHandler(async (req, res) => {
  const user = await findCustomer(req.params.userId);
  const [bookings, storage] = await Promise.all([
    hasPermission(req.user, 'bookings') ? Booking.find({ user: user._id }).select('+access_code').sort({ start_at: -1 }).limit(50) : [],
    hasPermission(req.user, 'storage') ? StorageBooking.find({ user: user._id }).select('+access_code').sort({ start_date: -1 }).limit(50) : [],
  ]);
  res.json({ user: { ...user.toSafeJSON(), disabled_reason: user.disabled_reason || undefined }, bookings: bookings.map(forStaff), storage: storage.map(forStaff) });
});

const updateUser = asyncHandler(async (req, res) => {
  const user = await findCustomer(req.params.userId);
  const { disabled, reason } = req.body;
  user.disabled_at = disabled ? user.disabled_at || new Date() : undefined;
  user.disabled_reason = disabled ? reason || '' : '';
  await user.save();
  await audit.record(req, {
    action: disabled ? 'customer.disabled' : 'customer.enabled',
    entity_type: 'customer',
    entity_id: user._id,
    summary: `${disabled ? 'Disabled' : 'Re-enabled'} the account of ${user.full_name}${disabled && reason ? `: ${reason}` : ''}`,
  });
  res.json(user.toSafeJSON());
});

const getEnquiries = asyncHandler(async (req, res) => {
  const { page, limit, search, status } = req.validatedQuery;
  const filter = searchFilter(search, ['reference_code', 'full_name', 'business_name', 'email', 'message']);
  if (status === 'open') filter.status = { $ne: 'closed' };
  else if (status) filter.status = status;
  res.json(await paginate(Enquiry, filter, { sort: { createdAt: -1 }, page, limit, shape: (l) => l.map((e) => e.toPublicShape({ admin: true })) }));
});

const updateEnquiryStatus = asyncHandler(async (req, res) => {
  const enquiry = await Enquiry.findById(req.params.id);
  if (!enquiry) throw notFound('Enquiry not found.');
  const before = enquiry.toObject();
  enquiry.set({ ...req.body, handled_by: req.user.full_name, handled_at: new Date() });
  await enquiry.save();
  const changes = audit.diff(before, enquiry, ['status', 'staff_notes']);
  if (changes) {
    await audit.record(req, { action: 'enquiry.updated', entity_type: 'enquiry', entity_id: enquiry.reference_code, summary: `Enquiry ${enquiry.reference_code}: ${changes.status ? enquiry.status : 'notes updated'}`, changes });
  }
  res.json({ success: true, enquiry: enquiry.toPublicShape({ admin: true }) });
});

module.exports = {
  requirePaymentsPermission,
  getDashboard,
  getDashboardStats,
  getCalendar,
  getAdminBookings,
  createBookingForCustomer,
  modifyBooking,
  updateBookingStatus,
  deleteBooking,
  getBlockedSlots,
  createBlockedSlot,
  deleteBlockedSlot,
  updateConfig,
  getEnquiries,
  updateEnquiryStatus,
  getUsers,
  getUser,
  updateUser,
};
