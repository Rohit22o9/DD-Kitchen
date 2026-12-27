const env = require('../config/env');
const { ACTIVE_BOOKING_STATUSES } = require('../config/constants');
const StorageBooking = require('../models/StorageBooking');
const storageService = require('../services/storageService');
const bookingService = require('../services/bookingService');
const audit = require('../services/auditService');
const { requirePaymentsPermission } = require('./adminController');
const { paginate, searchFilter } = require('../utils/paginate');
const { perthToday } = require('../utils/perthTime');
const { asyncHandler } = require('../utils/httpError');

const forStaff = (s) => s.toPublicShape({ admin: true, includeAccessCode: true });

const availability = asyncHandler(async (req, res) => res.json(await storageService.availability(req.validatedQuery)));

const create = asyncHandler(async (req, res) => {
  const s = await storageService.createStorageBooking(req.user, req.body);
  res.status(201).json(s.toPublicShape());
});

const cancel = asyncHandler(async (req, res) => {
  const s = await storageService.cancelByCustomer(req.user, req.params.refCode);
  res.json(s.toPublicShape());
});

const paymentNotice = asyncHandler(async (req, res) => {
  const s = await bookingService.notePaymentSent(StorageBooking, req.user, req.params.refCode, req.body.reference);
  res.json(s.toPublicShape());
});

const listAll = asyncHandler(async (req, res) => {
  const { page, limit, search, status } = req.validatedQuery;
  const filter = searchFilter(search, ['reference_code', 'full_name', 'business_name', 'email']);
  if (status === 'active') filter.status = { $in: ACTIVE_BOOKING_STATUSES };
  else if (status === 'refund_due') Object.assign(filter, { payment_status: 'paid', status: { $in: ['cancelled', 'rejected'] } });
  else if (status) filter.status = status;
  res.json(await paginate(StorageBooking, filter, { sort: { start_date: -1 }, page, limit, select: '+access_code', shape: (l) => l.map(forStaff) }));
});

/** Each bay with who is in it now and who is next. */
const bays = asyncHandler(async (req, res) => {
  const today = perthToday();
  const list = await StorageBooking.find({ status: { $in: ACTIVE_BOOKING_STATUSES }, occupied_until: { $gt: today } })
    .select('+access_code')
    .sort({ start_date: 1 });
  res.json(
    Array.from({ length: env.STORAGE_BAY_COUNT }, (_, i) => i + 1).map((bay_number) => {
      const mine = list.filter((s) => s.bay_number === bay_number);
      const current = mine.find((s) => s.start_date <= today);
      return { bay_number, current: current ? forStaff(current) : null, upcoming: mine.filter((s) => s !== current).map(forStaff) };
    })
  );
});

const updateStatus = asyncHandler(async (req, res) => {
  requirePaymentsPermission(req);
  const before = await storageService.findStorage(req.params.refCode);
  const s = await storageService.adminUpdateStorage(req.user, req.params.refCode, req.body);
  const changes = audit.diff(before, s, ['status', 'payment_status', 'admin_notes', 'access_code', 'status_reason']);
  if (changes) {
    await audit.record(req, {
      action: changes.payment_status ? `storage.${s.payment_status}` : changes.status ? `storage.${s.status}` : 'storage.updated',
      entity_type: 'storage',
      entity_id: s.reference_code,
      summary: `Storage ${s.reference_code} (${s.full_name}): ${changes.payment_status ? 'payment recorded' : changes.status ? s.status : 'details updated'}`,
      changes,
    });
  }
  res.json(forStaff(s));
});

module.exports = { availability, create, cancel, paymentNotice, listAll, bays, updateStatus };
