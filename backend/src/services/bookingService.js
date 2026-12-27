const mongoose = require('mongoose');
const env = require('../config/env');
const {
  SLOT_MINUTES,
  ACTIVE_BOOKING_STATUSES,
  STATUS_TRANSITIONS,
} = require('../config/constants');
const Booking = require('../models/Booking');
const BookingSlot = require('../models/BookingSlot');
const BlockedSlot = require('../models/BlockedSlot');
const KitchenConfig = require('../models/KitchenConfig');
const Invoice = require('../models/Invoice');
const { quoteKitchen } = require('./pricingService');
const invoiceService = require('./invoiceService');
const notify = require('./notifications');
const {
  perthToUtc,
  utcToPerth,
  perthToday,
  addDays,
  startOfPerthDay,
  endOfPerthDay,
  minutesIntoPerthDay,
  minutesToHHMM,
} = require('../utils/perthTime');
const { bookingRef, accessCode } = require('../utils/refCode');
const { badRequest, conflict, notFound, forbidden } = require('../utils/httpError');
const { toDollars } = require('../utils/money');

const SLOT_MS = SLOT_MINUTES * 60 * 1000;

const withTxn = (fn) => mongoose.connection.transaction(fn);

const enumerateSlots = (startAt, endAt) => {
  const slots = [];
  for (let t = startAt.getTime(); t < endAt.getTime(); t += SLOT_MS) slots.push(new Date(t));
  return slots;
};

/** Build the absolute interval for a Perth date + time + duration. Handles overnight shifts. */
const buildInterval = (date, time, hours) => {
  const startAt = perthToUtc(date, time);
  if (Number.isNaN(startAt.getTime())) throw badRequest('Invalid booking date or start time.');
  if (startAt.getTime() % SLOT_MS !== 0) throw badRequest(`Start time must be on a ${SLOT_MINUTES}-minute boundary.`);
  const endAt = new Date(startAt.getTime() + hours * 3600000);
  const end = utcToPerth(endAt);
  return { start_at: startAt, end_at: endAt, end_date: end.date, end_time: end.time };
};

const hhmmToMinutes = (s) => {
  const [h, m] = String(s).split(':').map(Number);
  return h * 60 + m;
};

/** Reject past, too-far-ahead and out-of-hours requests. */
const assertBookableWindow = (config, date, time, interval, now = new Date()) => {
  if (interval.start_at.getTime() <= now.getTime()) {
    throw badRequest('That start time has already passed (Perth time). Please choose a future time.');
  }
  if (date > addDays(perthToday(now), env.BOOKING_MAX_ADVANCE_DAYS)) {
    throw badRequest(`Bookings can be made up to ${env.BOOKING_MAX_ADVANCE_DAYS} days ahead.`);
  }
  const open = hhmmToMinutes(config.operating_hours_start || '00:00');
  const close = hhmmToMinutes(config.operating_hours_end || '24:00');
  const is24x7 = open === 0 && close >= 1439;
  if (!is24x7) {
    const startMin = hhmmToMinutes(time);
    const endMin = startMin + Math.round((interval.end_at - interval.start_at) / 60000);
    if (startMin < open || endMin > close) {
      throw badRequest(
        `Bookings must fall within operating hours (${config.operating_hours_start}–${config.operating_hours_end} AWST).`
      );
    }
  }
};

const holdUntil = (startAt, now = new Date()) => {
  if (!env.BOOKING_HOLD_HOURS) return undefined;
  const hold = new Date(now.getTime() + env.BOOKING_HOLD_HOURS * 3600000);
  return hold < startAt ? hold : startAt;
};

const releaseSlots = (bookingId, session) => BookingSlot.deleteMany({ booking: bookingId }, { session });

const isSlotConflict = (err) => err && err.code === 11000 && (err.keyPattern?.slot_start || /slot_start/.test(err.message));

/** Existing occupancy that overlaps [startAt, endAt). Returns merged intervals, no customer data. */
const findConflicts = async (startAt, endAt) => {
  const slots = await BookingSlot.find({ slot_start: { $gte: startAt, $lt: endAt } }).sort({ slot_start: 1 }).lean();
  return mergeSlots(slots);
};

const mergeSlots = (slots) => {
  const out = [];
  for (const s of slots) {
    const owner = String(s.booking || s.blocked_slot || '');
    const last = out[out.length - 1];
    if (last && last.owner === owner && last.end.getTime() === s.slot_start.getTime()) {
      last.end = new Date(s.slot_start.getTime() + SLOT_MS);
    } else {
      out.push({ kind: s.kind, owner, start: s.slot_start, end: new Date(s.slot_start.getTime() + SLOT_MS) });
    }
  }
  return out;
};

const voidPendingInvoice = (booking, reason, session) =>
  booking.invoice
    ? Invoice.updateOne({ _id: booking.invoice, status: 'pending' }, { status: 'void', void_reason: reason, voided_at: new Date() }, { session })
    : null;

/** Expire unpaid holds whose deadline has passed and free their slots. */
const expireHolds = async (now = new Date()) => {
  const due = await Booking.find({
    status: { $in: ['pending', 'approved'] },
    payment_status: 'unpaid',
    hold_expires_at: { $lte: now },
  })
    .select('_id')
    .limit(200)
    .lean();

  let expired = 0;
  for (const { _id } of due) {
    await withTxn(async (session) => {
      const b = await Booking.findById(_id).session(session);
      if (!b || !['pending', 'approved'].includes(b.status) || b.payment_status !== 'unpaid') return;
      if (!b.hold_expires_at || b.hold_expires_at > now) return;
      b.status = 'expired';
      await releaseSlots(b._id, session);
      await voidPendingInvoice(b, 'Unpaid hold expired', session);
      await b.save({ session });
      await notify.booking(b, 'booking_expired', { session });
      expired += 1;
    });
  }
  return expired;
};

/**
 * Recurring series: one normal booking per occurrence (each priced, held and
 * paid separately). Dates that clash are skipped and reported, not forced.
 */
const createRecurringSeries = async (user, input, meta = {}) => {
  const step = input.frequency === 'fortnightly' ? 14 : 7;
  const seriesId = `SER-${require('crypto').randomBytes(5).toString('hex').toUpperCase()}`;
  const created = [];
  const skipped = [];
  for (let i = 0; i < input.occurrences; i++) {
    const date = addDays(input.booking_date, i * step);
    try {
      created.push(await createKitchenBooking(user, { ...input, booking_date: date }, { ...meta, seriesId }));
    } catch (err) {
      if (!err.expose) throw err;
      skipped.push({ booking_date: date, reason: err.message });
    }
  }
  return { series_id: seriesId, created, skipped };
};

const SLOT_TAKEN = 'Sorry — that time overlaps an another booking or a closed time. Please choose another time.';

const claimSlots = (booking, session) =>
  BookingSlot.insertMany(
    enumerateSlots(booking.start_at, booking.end_at).map((slot_start) => ({ slot_start, kind: 'booking', booking: booking._id })),
    { session, ordered: true }
  );

/**
 * Create a booking. `user` is the customer's account, or null when staff book
 * for someone without one (then input.email is used).
 *  - meta.staff: the staff member booking on the customer's behalf
 *  - meta.approve: issue the invoice straight away instead of waiting for review
 */
const createKitchenBooking = async (user, input, meta = {}) => {
  const config = await KitchenConfig.get();
  const quote = quoteKitchen(config, input.duration_hours);
  const interval = buildInterval(input.booking_date, input.start_time, quote.hours);
  assertBookableWindow(config, input.booking_date, input.start_time, interval);

  // Free any overlapping holds that have lapsed before we try to claim the slots.
  await expireHolds();

  const now = new Date();
  if (!meta.staff) {
    const holds = await Booking.countDocuments({ user: user._id, status: { $in: ['pending', 'approved'] }, payment_status: 'unpaid' });
    if (holds >= env.MAX_UNPAID_HOLDS) {
      throw conflict(`You have ${holds} unpaid bookings on hold. Pay for or cancel some of them before booking more.`);
    }
  }
  const email = user ? user.email : input.email;
  try {
    return await withTxn(async (session) => {
      const booking = new Booking({
        reference_code: bookingRef(),
        user: user?._id,
        full_name: input.full_name || user?.full_name,
        business_name: input.business_name ?? user?.business_name ?? '',
        abn: input.abn ?? user?.abn ?? '',
        // With an account, always the account's email, never one typed into the form.
        email,
        phone: input.phone || user?.phone,
        booking_date: input.booking_date,
        start_time: input.start_time,
        end_date: interval.end_date,
        end_time: interval.end_time,
        start_at: interval.start_at,
        end_at: interval.end_at,
        duration_hours: quote.hours,
        package_label: quote.label,
        base_price_cents: quote.base_cents,
        cleaning_fee_cents: quote.cleaning_cents,
        gst_cents: quote.gst_cents,
        total_cents: quote.total_cents,
        security_deposit_cents: quote.deposit_cents,
        intended_use: input.intended_use,
        team_size: input.team_size,
        equipment_requirements: input.equipment_requirements || '',
        additional_notes: input.additional_notes || '',
        status: 'pending',
        payment_status: 'unpaid',
        hold_expires_at: holdUntil(interval.start_at, now),
        terms_version: env.TERMS_VERSION,
        terms_accepted_at: now,
        terms_accepted_via: meta.staff ? 'staff' : 'online',
        created_by: meta.staff?._id,
        admin_notes: (meta.staff && input.admin_notes) || '',
        series_id: meta.seriesId,
      });
      const invoice = meta.approve ? await invoiceService.issueForBooking(booking, { session, issuedBy: meta.staff }) : null;
      if (invoice) booking.status = 'approved';
      await booking.save({ session });
      await claimSlots(booking, session);
      await notify.booking(booking, invoice ? 'booking_approved' : 'booking_received', { session, extra: notify.invoiceData(invoice) });
      if (!meta.staff) {
        await notify.staff(
          'staff_new_booking',
          { ...notify.bookingData(booking), customer: booking.business_name || booking.full_name, link: `${env.APP_URL}/#admin/bookings?ref=${booking.reference_code}` },
          session
        );
      }
      return booking;
    });
  } catch (err) {
    if (isSlotConflict(err)) {
      throw conflict(SLOT_TAKEN);
    }
    throw err;
  }
};

/** Server-side availability check used by the booking form before submitting. */
const checkSlot = async ({ booking_date, start_time, duration_hours }) => {
  const config = await KitchenConfig.get();
  const quote = quoteKitchen(config, duration_hours);
  const interval = buildInterval(booking_date, start_time, quote.hours);
  try {
    assertBookableWindow(config, booking_date, start_time, interval);
  } catch (err) {
    return { available: false, reason: err.message, quote: publicQuote(quote) };
  }
  await expireHolds();
  const conflicts = await findConflicts(interval.start_at, interval.end_at);
  return {
    available: conflicts.length === 0,
    reason: conflicts.length ? 'That time overlaps another booking or a closed time.' : undefined,
    end_date: interval.end_date,
    end_time: interval.end_time,
    conflicts: conflicts.map((c) => ({
      status: c.kind === 'block' ? 'blocked' : 'booked',
      start: utcToPerth(c.start),
      end: utcToPerth(c.end),
    })),
    quote: publicQuote(quote),
  };
};

const publicQuote = (q) => ({
  hours: q.hours,
  label: q.label,
  base_price: toDollars(q.base_cents),
  cleaning_fee: toDollars(q.cleaning_cents),
  gst: toDollars(q.gst_cents),
  total_price: toDollars(q.total_cents),
  security_deposit: toDollars(q.deposit_cents),
  amount_payable: toDollars(q.total_cents + q.deposit_cents),
});

/** Busy intervals inside one Perth day. Contains no names, emails or references. */
const intervalsForDay = async (date) => {
  const dayStart = startOfPerthDay(date);
  const dayEnd = endOfPerthDay(date);
  const slots = await BookingSlot.find({ slot_start: { $gte: dayStart, $lt: dayEnd } }).sort({ slot_start: 1 }).lean();
  const merged = mergeSlots(slots);
  return merged.map((m) => ({
    start_time: minutesToHHMM(minutesIntoPerthDay(m.start, date)),
    end_time: minutesToHHMM(minutesIntoPerthDay(m.end, date)),
    status: m.kind === 'block' ? 'blocked' : 'booked',
    reason: m.kind === 'block' ? 'Closed' : 'Reserved', // the staff-written reason stays private
    minutes: Math.round((m.end - m.start) / 60000),
    owner: m.owner,
  }));
};

const dayAvailability = async (date) => {
  const config = await KitchenConfig.get();
  const intervals = await intervalsForDay(date);
  const bookedMinutes = intervals.filter((i) => i.status === 'booked').reduce((s, i) => s + i.minutes, 0);
  const bookingCount = new Set(intervals.filter((i) => i.status === 'booked').map((i) => i.owner)).size;
  return {
    date,
    available: intervals.length === 0,
    operating_hours: { start: config.operating_hours_start, end: config.operating_hours_end },
    hourly_rate: config.hourly_rental_rate,
    min_hours: config.min_rental_hours,
    slots: intervals.map(({ minutes, owner, ...rest }) => rest),
    existing_bookings_count: bookingCount,
    total_booked_hours: bookedMinutes / 60,
  };
};

const monthAvailability = async (year, month) => {
  const config = await KitchenConfig.get();
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const result = {};
  const slots = await BookingSlot.find({
    slot_start: { $gte: startOfPerthDay(first), $lt: endOfPerthDay(addDays(first, daysInMonth - 1)) },
  })
    .sort({ slot_start: 1 })
    .lean();

  const byDay = new Map();
  for (const s of slots) {
    const d = utcToPerth(s.slot_start).date;
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(s);
  }

  const minFree = (config.min_rental_hours || 2) * 60;

  for (let i = 0; i < daysInMonth; i++) {
    const date = addDays(first, i);
    const merged = mergeSlots(byDay.get(date) || []);
    const bookedMin = merged.filter((m) => m.kind === 'booking').reduce((s, m) => s + (m.end - m.start) / 60000, 0);
    const blockedMin = merged.filter((m) => m.kind === 'block').reduce((s, m) => s + (m.end - m.start) / 60000, 0);
    const occupied = bookedMin + blockedMin;
    let status = 'available';
    if (blockedMin >= 1440) status = 'blocked';
    else if (1440 - occupied < minFree) status = 'fully_booked';
    else if (occupied > 0) status = 'partially_booked';
    result[date] = {
      date,
      total_booked_hours: bookedMin / 60,
      available_hours: Math.max(0, (1440 - occupied) / 60),
      bookings_count: new Set(merged.filter((m) => m.kind === 'booking').map((m) => m.owner)).size,
      status,
      slots: merged.map((m) => ({
        start_time: minutesToHHMM(minutesIntoPerthDay(m.start, date)),
        end_time: minutesToHHMM(minutesIntoPerthDay(m.end, date)),
        status: m.kind === 'block' ? 'blocked' : 'booked',
        reason: m.kind === 'block' ? 'Closed' : 'Reserved', // the staff-written reason stays private
      })),
      equipment_in_use: [],
    };
  }
  return result;
};

const findBookingByIdOrRef = (idOrRef, session) => {
  const q = mongoose.isValidObjectId(idOrRef) ? { _id: idOrRef } : { reference_code: String(idOrRef) };
  return Booking.findOne(q).select('+access_code').session(session || null);
};

/** Record a payment against a booking (and its invoice) inside a transaction. */
const applyPayment = async (booking, { method, reference }, admin, session) => {
  if (!ACTIVE_BOOKING_STATUSES.includes(booking.status)) {
    throw conflict(`Cannot record payment on a ${booking.status} booking.`);
  }
  if (booking.payment_status === 'paid') return null;
  const invoice = await invoiceService.issueForBooking(booking, { session, issuedBy: admin });
  const now = new Date();
  if (invoice.status === 'pending') {
    invoice.status = 'paid';
    invoice.paid_at = now;
    invoice.payments.push({
      amount_cents: invoice.amount_payable_cents,
      method: method || 'Bank transfer / PayID',
      reference: reference || '',
      received_at: now,
      recorded_by: admin?._id,
    });
    await invoice.save({ session });
  }
  booking.payment_status = 'paid';
  booking.paid_at = now;
  booking.payment_method = method || 'Bank transfer / PayID';
  booking.payment_reference = reference || '';
  booking.hold_expires_at = undefined;
  if (booking.status === 'pending' || booking.status === 'approved') booking.status = 'confirmed';
  if (!booking.access_code) booking.access_code = accessCode();
  return invoice;
};

const releaseAndVoid = async (booking, reason, session) => {
  await releaseSlots(booking._id, session);
  await voidPendingInvoice(booking, reason, session);
};

const REFUND_ELSEWHERE = 'Refunds are recorded by a super admin in Finance, which also issues the adjustment note.';

/** Shared rules for a staff change to payment_status. `apply` records the payment. */
const changePaymentStatus = async (doc, target, admin, apply) => {
  if (!target || target === doc.payment_status) return;
  if (target === 'paid') {
    await apply();
  } else if (target === 'refunded') {
    if (doc.payment_status !== 'paid') throw conflict('Only a paid booking can be marked refunded.');
    // Bookings imported from the old system can be paid without an invoice; nothing else may skip Finance.
    if (doc.invoice || admin.role !== 'super_admin') throw conflict(REFUND_ELSEWHERE);
    doc.payment_status = 'refunded';
  } else {
    throw conflict('A recorded payment cannot be reverted to unpaid. Refund it instead.');
  }
};

const STATUS_EMAIL = { approved: 'approved', confirmed: 'confirmed', rejected: 'rejected', cancelled: 'cancelled' };

/** Admin status / payment changes with an explicit state machine. */
const adminUpdateBooking = async (admin, idOrRef, changes) =>
  withTxn(async (session) => {
    const b = await findBookingByIdOrRef(idOrRef, session);
    if (!b) throw notFound('Booking not found.');
    const before = b.status;

    if (changes.admin_notes !== undefined) b.admin_notes = changes.admin_notes;
    if (changes.access_code) b.access_code = changes.access_code;

    await changePaymentStatus(b, changes.payment_status, admin, () =>
      applyPayment(b, { method: changes.payment_method, reference: changes.payment_reference }, admin, session)
    );

    const target = changes.status;
    let invoice = null;
    if (target && target !== b.status) {
      const allowed = STATUS_TRANSITIONS[b.status] || [];
      if (!allowed.includes(target)) throw conflict(`Cannot change a ${b.status} booking to ${target}.`);
      if (target === 'confirmed' && b.payment_status !== 'paid') {
        throw conflict('Record the payment before confirming this booking.');
      }
      if (target === 'completed' && b.start_at > new Date()) throw conflict('This booking has not started yet.');
      if (target === 'approved') {
        invoice = await invoiceService.issueForBooking(b, { session, issuedBy: admin });
        b.hold_expires_at = holdUntil(b.start_at);
      }
      if (target === 'rejected' || target === 'cancelled') {
        await releaseAndVoid(b, `Booking ${target}`, session);
        b.hold_expires_at = undefined;
        b.status_reason = changes.reason || '';
      }
      if (target === 'confirmed' && !b.access_code) b.access_code = accessCode();
      b.status = target;
    }

    await b.save({ session });
    const template = before !== b.status && STATUS_EMAIL[b.status] ? `booking_${STATUS_EMAIL[b.status]}` : null;
    await notify.booking(b, template, { session, extra: { ...notify.invoiceData(invoice), reason: b.status_reason } });
    return b;
  });

const DETAIL_FIELDS = ['full_name', 'business_name', 'abn', 'phone', 'intended_use', 'team_size', 'equipment_requirements', 'additional_notes', 'admin_notes'];
const BUYER_FIELDS = ['full_name', 'business_name', 'abn', 'phone'];

/**
 * Move a booking and/or edit its details. The old slots are released and the
 * new ones claimed in one transaction, so a clash leaves the booking exactly
 * where it was. The price only changes when the length changes.
 */
const modifyBooking = async (admin, idOrRef, changes) => {
  const config = await KitchenConfig.get();
  await expireHolds();
  try {
    return await withTxn(async (session) => {
      const b = await findBookingByIdOrRef(idOrRef, session);
      if (!b) throw notFound('Booking not found.');
      if (!ACTIVE_BOOKING_STATUSES.includes(b.status)) throw conflict(`A ${b.status} booking cannot be changed.`);

      const next = {
        booking_date: changes.booking_date ?? b.booking_date,
        start_time: changes.start_time ?? b.start_time,
        duration_hours: changes.duration_hours ?? b.duration_hours,
      };
      const moved = ['booking_date', 'start_time', 'duration_hours'].some((k) => next[k] !== b[k]);
      const buyerChanged = BUYER_FIELDS.some((k) => changes[k] !== undefined && changes[k] !== b[k]);
      for (const k of DETAIL_FIELDS) if (changes[k] !== undefined) b[k] = changes[k];

      const from = { booking_date: b.booking_date, start_time: b.start_time };
      if (moved) {
        if (b.start_at <= new Date()) throw conflict('This booking has already started, so its time cannot be changed.');
        const interval = buildInterval(next.booking_date, next.start_time, next.duration_hours);
        assertBookableWindow(config, next.booking_date, next.start_time, interval);
        if (next.duration_hours !== b.duration_hours) {
          const quote = quoteKitchen(config, next.duration_hours);
          if (b.payment_status === 'paid' && quote.total_cents !== b.total_cents) {
            throw conflict('This booking is paid and the new length changes its price. Refund and cancel it, then make a new booking.');
          }
          b.set({
            package_label: quote.label,
            base_price_cents: quote.base_cents,
            cleaning_fee_cents: quote.cleaning_cents,
            gst_cents: quote.gst_cents,
            total_cents: quote.total_cents,
          });
        }
        b.set({ ...next, ...interval, rescheduled_at: new Date() });
        if (b.payment_status === 'unpaid') b.hold_expires_at = holdUntil(b.start_at);
        await releaseSlots(b._id, session);
        await claimSlots(b, session);
      }

      let invoice = null;
      if (b.invoice && (moved || buyerChanged)) {
        const current = await Invoice.findById(b.invoice).session(session);
        if (current?.status === 'pending') {
          // An issued invoice is never edited: void it and issue a corrected one.
          await voidPendingInvoice(b, 'Replaced: booking details changed', session);
          b.invoice = undefined;
          invoice = await invoiceService.issueForBooking(b, { session, issuedBy: admin });
        } else if (current && moved) {
          const line = `Moved from ${from.booking_date} ${from.start_time} to ${b.booking_date} ${b.start_time} AWST.`;
          current.notes = `${current.notes ? `${current.notes}\n` : ''}${line}`.slice(-2000);
          await current.save({ session });
        }
      }
      await b.save({ session });
      await notify.booking(b, moved ? 'booking_rescheduled' : null, { session, extra: notify.invoiceData(invoice) });
      return b;
    });
  } catch (err) {
    if (isSlotConflict(err)) throw conflict(SLOT_TAKEN);
    throw err;
  }
};

const cancelByCustomer = async (user, ref) =>
  withTxn(async (session) => {
    const b = await Booking.findOne({ reference_code: ref, user: user._id }).session(session);
    if (!b) throw notFound('Booking not found.');
    if (!['pending', 'approved'].includes(b.status) || b.payment_status !== 'unpaid') {
      throw conflict('This booking can no longer be cancelled online. Please contact Daily Drop.');
    }
    b.status = 'cancelled';
    b.status_reason = 'Cancelled by customer';
    b.hold_expires_at = undefined;
    await releaseAndVoid(b, 'Cancelled by customer', session);
    await b.save({ session });
    await notify.booking(b, 'booking_cancelled', { session });
    return b;
  });

/** The customer says the transfer has been sent. This never marks anything paid. */
const notePaymentSent = async (Model, user, ref, reference) => {
  const doc = await Model.findOne({ reference_code: ref, user: user._id });
  if (!doc) throw notFound('Booking not found.');
  if (!['pending', 'approved'].includes(doc.status) || doc.payment_status !== 'unpaid') {
    throw conflict('This booking is not waiting for a payment.');
  }
  const first = !doc.payment_notified_at;
  doc.payment_notified_at = new Date();
  doc.payment_notified_reference = reference || '';
  await doc.save();
  if (first) {
    await notify.staff('staff_payment_notice', {
      reference_code: doc.reference_code,
      customer: doc.business_name || doc.full_name,
      total: toDollars(doc.total_cents),
      bond: toDollars(doc.security_deposit_cents),
    });
  }
  return doc;
};

/** Mark confirmed bookings completed once they have been over for AUTO_COMPLETE_HOURS. */
const autoComplete = async (now = new Date()) => {
  if (!env.AUTO_COMPLETE_HOURS) return 0;
  const cutoff = new Date(now.getTime() - env.AUTO_COMPLETE_HOURS * 3600000);
  const due = await Booking.find({ status: 'confirmed', payment_status: { $ne: 'unpaid' }, end_at: { $lte: cutoff } }).limit(200);
  let n = 0;
  for (const b of due) {
    const claimed = await Booking.updateOne({ _id: b._id, status: 'confirmed' }, { status: 'completed' });
    if (!claimed.modifiedCount) continue;
    b.status = 'completed';
    await notify.booking(b, null);
    n += 1;
  }
  return n;
};

/** Admin maintenance block: claims the same slots, so it can never overlap a booking. */
const createBlock = async (admin, { block_date, start_time, end_time, reason }) => {
  const startAt = perthToUtc(block_date, start_time);
  const endAt = end_time === '24:00' || end_time === '23:59' ? endOfPerthDay(block_date) : perthToUtc(block_date, end_time);
  // Round outwards to slot boundaries so the whole requested window is covered.
  const s = new Date(Math.floor(startAt.getTime() / SLOT_MS) * SLOT_MS);
  const e = new Date(Math.ceil(endAt.getTime() / SLOT_MS) * SLOT_MS);
  if (e <= s) throw badRequest('End time must be after start time.');

  try {
    return await withTxn(async (session) => {
      const [block] = await BlockedSlot.create(
        [
          {
            block_date,
            start_time,
            end_time: end_time === '23:59' ? '24:00' : end_time,
            start_at: s,
            end_at: e,
            reason: reason || 'Maintenance',
            created_by: admin._id,
          },
        ],
        { session }
      );
      await BookingSlot.insertMany(
        enumerateSlots(s, e).map((slot_start) => ({ slot_start, kind: 'block', blocked_slot: block._id })),
        { session, ordered: true }
      );
      return block;
    });
  } catch (err) {
    if (isSlotConflict(err)) {
      const clashes = await BookingSlot.find({ slot_start: { $gte: s, $lt: e }, kind: 'booking' }).distinct('booking');
      const refs = await Booking.find({ _id: { $in: clashes } }).distinct('reference_code');
      throw conflict(
        refs.length ? `This time overlaps ${refs.join(', ')}. Move or cancel ${refs.length === 1 ? 'it' : 'them'} first.` : 'This time overlaps another closed time.',
        { bookings: refs }
      );
    }
    throw err;
  }
};

const deleteBlock = async (id) =>
  withTxn(async (session) => {
    const block = await BlockedSlot.findById(id).session(session);
    if (!block) throw notFound('Blocked slot not found.');
    await BookingSlot.deleteMany({ blocked_slot: block._id }, { session });
    await block.deleteOne({ session });
  });

const assertOwnerOrAdmin = (user, booking, isAdminUser) => {
  if (isAdminUser) return;
  if (!booking.user || booking.user.toString() !== user._id.toString()) throw notFound('Booking not found.');
};

module.exports = {
  enumerateSlots,
  buildInterval,
  createKitchenBooking,
  createRecurringSeries,
  checkSlot,
  dayAvailability,
  monthAvailability,
  adminUpdateBooking,
  modifyBooking,
  changePaymentStatus,
  notePaymentSent,
  autoComplete,
  applyPayment,
  releaseAndVoid,
  cancelByCustomer,
  createBlock,
  deleteBlock,
  expireHolds,
  findBookingByIdOrRef,
  assertOwnerOrAdmin,
  withTxn,
  forbidden,
};
