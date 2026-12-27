/** Reports for a Perth date range. Everything is calculated from bookings and invoices; nothing is estimated. */
const Booking = require('../models/Booking');
const StorageBooking = require('../models/StorageBooking');
const Invoice = require('../models/Invoice');
const KitchenConfig = require('../models/KitchenConfig');
const audit = require('../services/auditService');
const { toDollars } = require('../utils/money');
const { startOfPerthDay, endOfPerthDay, diffDays, addDays } = require('../utils/perthTime');
const { asyncHandler } = require('../utils/httpError');

const TZ = '+08:00';
const USED = ['confirmed', 'completed'];

const minutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};

const getReport = asyncHandler(async (req, res) => {
  const { from, to } = req.validatedQuery;
  const start = startOfPerthDay(from);
  const end = endOfPerthDay(to);
  const days = diffDays(from, to) + 1;
  const byMonth = days > 62;
  const bucket = (field) => ({ $dateToString: { date: field, format: byMonth ? '%Y-%m' : '%Y-%m-%d', timezone: TZ } });
  const started = { start_at: { $gte: start, $lt: end } };

  const [config, statuses, series, weekdays, customers, income, incomeSeries, storage] = await Promise.all([
    KitchenConfig.get(),
    Booking.aggregate([{ $match: started }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Booking.aggregate([{ $match: { ...started, status: { $in: USED } } }, { $group: { _id: bucket('$start_at'), n: { $sum: 1 }, h: { $sum: '$duration_hours' } } }]),
    Booking.aggregate([
      { $match: { ...started, status: { $in: USED } } },
      { $group: { _id: { $isoDayOfWeek: { date: '$start_at', timezone: TZ } }, n: { $sum: 1 }, h: { $sum: '$duration_hours' } } },
    ]),
    Booking.aggregate([
      { $match: { ...started, status: { $in: USED } } },
      { $sort: { start_at: -1 } },
      { $group: { _id: '$email', name: { $first: '$full_name' }, business: { $first: '$business_name' }, n: { $sum: 1 }, h: { $sum: '$duration_hours' }, c: { $sum: '$total_cents' } } },
      { $sort: { c: -1 } },
      { $limit: 10 },
    ]),
    Invoice.aggregate([
      { $match: { status: 'paid', paid_at: { $gte: start, $lt: end } } },
      { $group: { _id: '$kind', n: { $sum: 1 }, inc: { $sum: '$total_inc_gst_cents' }, gst: { $sum: '$gst_cents' }, refunded: { $sum: { $ifNull: ['$refunded_cents', 0] } }, refunded_gst: { $sum: { $ifNull: ['$refunded_gst_cents', 0] } } } },
    ]),
    Invoice.aggregate([
      { $match: { status: 'paid', paid_at: { $gte: start, $lt: end } } },
      { $group: { _id: bucket('$paid_at'), c: { $sum: { $subtract: ['$total_inc_gst_cents', { $ifNull: ['$refunded_cents', 0] }] } } } },
    ]),
    StorageBooking.countDocuments({ status: { $in: USED }, start_date: { $lte: to }, occupied_until: { $gt: from } }),
  ]);

  const count = (s) => statuses.find((x) => x._id === s)?.n || 0;
  const used = series.reduce((a, x) => ({ n: a.n + x.n, h: a.h + x.h }), { n: 0, h: 0 });
  const openHours = ((minutes(config.operating_hours_end === '00:00' ? '24:00' : config.operating_hours_end) - minutes(config.operating_hours_start)) / 60) * days;
  const sum = (k) => income.reduce((a, x) => a + x[k], 0);

  // One point per day or month, including the empty ones.
  const keys = [];
  for (let i = 0; i < days; i++) {
    const k = addDays(from, i).slice(0, byMonth ? 7 : 10);
    if (keys[keys.length - 1] !== k) keys.push(k);
  }
  res.json({
    from,
    to,
    interval: byMonth ? 'month' : 'day',
    bookings: {
      total: statuses.reduce((a, x) => a + x.n, 0),
      used: used.n,
      hours: used.h,
      average_hours: used.n ? Math.round((used.h / used.n) * 10) / 10 : 0,
      open_hours: openHours,
      utilisation_percent: openHours ? Math.round((used.h / openHours) * 1000) / 10 : 0,
      by_status: Object.fromEntries(['pending', 'approved', 'confirmed', 'completed', 'cancelled', 'rejected', 'expired'].map((s) => [s, count(s)])),
    },
    income: {
      received: toDollars(sum('inc')),
      refunded: toDollars(sum('refunded')),
      net: toDollars(sum('inc') - sum('refunded')),
      net_gst: toDollars(sum('gst') - sum('refunded_gst')),
      by_kind: income.map((x) => ({ kind: x._id, invoices: x.n, net: toDollars(x.inc - x.refunded) })),
    },
    storage_leases: storage,
    series: keys.map((k) => {
      const s = series.find((x) => x._id === k);
      return { period: k, bookings: s?.n || 0, hours: s?.h || 0, income: toDollars(incomeSeries.find((x) => x._id === k)?.c || 0) };
    }),
    weekdays: [1, 2, 3, 4, 5, 6, 7].map((d) => {
      const w = weekdays.find((x) => x._id === d);
      return { weekday: d, bookings: w?.n || 0, hours: w?.h || 0 };
    }),
    top_customers: customers.map((c) => ({ name: c.business || c.name, bookings: c.n, hours: c.h, total: toDollars(c.c) })),
  });
});

/** Quote every cell and stop spreadsheets treating customer text as a formula. */
const cell = (v) => {
  let s = v === undefined || v === null ? '' : String(v);
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
const toCsv = (columns, rows) => `\ufeff${[columns, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

const exportBookings = asyncHandler(async (req, res) => {
  const { from, to } = req.validatedQuery;
  const list = await Booking.find({ start_at: { $gte: startOfPerthDay(from), $lt: endOfPerthDay(to) } }).sort({ start_at: 1 }).lean();
  const csv = toCsv(
    ['Reference', 'Date', 'Start', 'End date', 'End', 'Hours', 'Customer', 'Business', 'Email', 'Phone', 'Status', 'Payment', 'Ex GST', 'GST', 'Total inc GST', 'Bond'],
    list.map((b) => [
      b.reference_code, b.booking_date, b.start_time, b.end_date, b.end_time, b.duration_hours, b.full_name, b.business_name, b.email, b.phone,
      b.status, b.payment_status, toDollars(b.base_price_cents + (b.cleaning_fee_cents || 0)), toDollars(b.gst_cents), toDollars(b.total_cents), toDollars(b.security_deposit_cents),
    ])
  );
  await audit.record(req, { action: 'report.exported', entity_type: 'report', summary: `Exported ${list.length} bookings from ${from} to ${to}` });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="bookings-${from}-to-${to}.csv"`);
  res.send(csv);
});

module.exports = { getReport, exportBookings, toCsv };
