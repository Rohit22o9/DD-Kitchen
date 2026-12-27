/**
 * Every route declares its guard explicitly. Public routes are listed first;
 * anything under /admin, /superadmin, /invoices and storage management
 * requires an authenticated staff role, and each /admin route names the
 * permission it needs. test/rbac.test.js calls every route as every role and
 * fails if one is ever mounted without a guard.
 */
const express = require('express');
const multer = require('multer');
const schemas = require('../utils/schemas');
const validate = require('../middlewares/validate');
const { requireAuth, requireAdmin, requireSuperAdmin, requirePermission, requireVerifiedEmail } = require('../middlewares/auth');
const limit = require('../middlewares/rateLimiters');
const { isDbUp } = require('../config/db');
const documents = require('../services/documentService');

const auth = require('../controllers/authController');
const booking = require('../controllers/bookingController');
const admin = require('../controllers/adminController');
const storage = require('../controllers/storageController');
const enquiry = require('../controllers/enquiryController');
const invoice = require('../controllers/invoiceController');
const report = require('../controllers/reportController');
const superAdmin = require('../controllers/superAdminController');

const router = express.Router();
const can = requirePermission;
const logins = [limit.loginLimiter, limit.accountLimiter];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: documents.MAX_BYTES, files: 1, fields: 5, parts: 6 } });

// ---------- Health ----------
router.get('/health', (req, res) => {
  const up = isDbUp();
  res.status(up ? 200 : 503).json({ status: up ? 'healthy' : 'degraded', db: up ? 'up' : 'down', time: new Date().toISOString() });
});

// ---------- Public ----------
router.get('/config', booking.getConfig);
router.get('/availability', validate(schemas.dayQuery, 'query'), booking.getAvailability);
router.get('/availability/check', validate(schemas.slotCheck, 'query'), booking.checkSlot);
router.get('/month-availability', validate(schemas.monthQuery, 'query'), booking.getMonthAvailability);
router.get('/storage/availability', validate(schemas.storageQuery, 'query'), storage.availability);
router.post('/enquiries', limit.enquiryLimiter, validate(schemas.enquiryCreate), enquiry.createEnquiry);

// ---------- Customer auth ----------
router.post('/auth/signup', limit.signupLimiter, validate(schemas.signup), auth.signup);
router.post('/auth/login', ...logins, validate(schemas.login), auth.login);
router.post('/auth/logout', requireAuth, auth.logout);
router.post('/auth/logout-all', requireAuth, auth.logoutEverywhere);
router.post('/auth/forgot-password', limit.emailLimiter, validate(schemas.forgotPassword), auth.forgotPassword);
router.post('/auth/reset-password', limit.loginLimiter, validate(schemas.resetPassword), auth.resetPassword);
router.post('/auth/verify-email', limit.loginLimiter, validate(schemas.verifyEmail), auth.verifyEmail);
router.post('/auth/resend-verification', requireAuth, limit.emailLimiter, auth.resendVerification);
router.post('/auth/2fa/setup', requireAuth, auth.setup2fa);
router.post('/auth/2fa/enable', requireAuth, limit.sensitiveLimiter, validate(schemas.otpCode), auth.enable2fa);
router.post('/auth/2fa/disable', requireAuth, limit.sensitiveLimiter, validate(schemas.disable2fa), auth.disable2fa);
router.get('/auth/me', requireAuth, auth.me);
router.put('/auth/profile', requireAuth, validate(schemas.profile), auth.updateProfile);
router.post('/auth/password', requireAuth, limit.sensitiveLimiter, validate(schemas.changePassword), auth.changePassword);
router.get('/auth/bookings', requireAuth, auth.myBookings);
router.get('/auth/storage-bookings', requireAuth, auth.myStorageBookings);
router.get('/auth/invoices', requireAuth, auth.myInvoices);
router.get('/auth/export', requireAuth, auth.exportMyData);
router.post('/auth/documents/:kind', requireAuth, limit.uploadLimiter, upload.single('file'), auth.uploadDocument);
router.get('/auth/documents/:kind', requireAuth, auth.downloadMyDocument);

// ---------- Customer bookings ----------
router.post('/bookings', requireAuth, requireVerifiedEmail, limit.bookingLimiter, validate(schemas.bookingCreate), booking.createBooking);
router.post('/bookings/recurring', requireAuth, requireVerifiedEmail, limit.bookingLimiter, validate(schemas.recurring), booking.createRecurring);
router.get('/bookings/:referenceCode', requireAuth, booking.getBookingByRef);
router.post('/bookings/:referenceCode/cancel', requireAuth, booking.cancelBooking);
router.post('/bookings/:referenceCode/payment-notice', requireAuth, validate(schemas.paymentNotice), booking.paymentNotice);
router.post('/storage-bookings', requireAuth, requireVerifiedEmail, limit.bookingLimiter, validate(schemas.storageCreate), storage.create);
router.post('/storage-bookings/:refCode/cancel', requireAuth, storage.cancel);
router.post('/storage-bookings/:refCode/payment-notice', requireAuth, validate(schemas.paymentNotice), storage.paymentNotice);

// ---------- Staff logins ----------
router.post('/admin/login', ...logins, validate(schemas.adminLogin), auth.adminLogin);
router.post('/superadmin/login', ...logins, validate(schemas.adminLogin), auth.superAdminLogin);

// ---------- Staff (staff_admin with the named permission, or super_admin) ----------
router.get('/admin/dashboard', requireAdmin, admin.getDashboard);
router.get('/admin/dashboard-stats', can('reports'), admin.getDashboardStats);
router.get('/admin/calendar', can('bookings'), validate(schemas.calendarQuery, 'query'), admin.getCalendar);
router.get('/admin/bookings', can('bookings'), validate(schemas.adminBookingList, 'query'), admin.getAdminBookings);
router.post('/admin/bookings', can('bookings'), validate(schemas.staffBooking), admin.createBookingForCustomer);
router.patch('/admin/bookings/:id', can('bookings'), validate(schemas.bookingModify), admin.modifyBooking);
router.patch('/admin/bookings/:id/status', can('bookings'), validate(schemas.adminBookingUpdate), admin.updateBookingStatus);
router.delete('/admin/bookings/:id', can('bookings'), admin.deleteBooking);
router.get('/admin/blocked-slots', can('availability'), admin.getBlockedSlots);
router.post('/admin/blocked-slots', can('availability'), validate(schemas.blockCreate), admin.createBlockedSlot);
router.delete('/admin/blocked-slots/:id', can('availability'), admin.deleteBlockedSlot);
router.put('/admin/config', can('settings'), validate(schemas.configUpdate), admin.updateConfig);
router.get('/admin/enquiries', can('enquiries'), validate(schemas.enquiryList, 'query'), admin.getEnquiries);
router.patch(
  '/admin/enquiries/:id/status',
  can('enquiries'),
  (req, res, next) => {
    if (!req.body?.status && req.query.status_val) req.body = { status: req.query.status_val };
    next();
  },
  validate(schemas.enquiryStatus),
  admin.updateEnquiryStatus
);
router.get('/admin/storage-bays', can('storage'), storage.bays);
router.get('/admin/storage-bookings', can('storage'), validate(schemas.storageList, 'query'), storage.listAll);
router.patch('/admin/storage-bookings/:refCode/status', can('storage'), validate(schemas.adminBookingUpdate), storage.updateStatus);
router.get('/admin/users', can('customers'), validate(schemas.userList, 'query'), admin.getUsers);
router.get('/admin/users/:userId', can('customers'), admin.getUser);
router.patch('/admin/users/:userId', can('customers'), validate(schemas.userUpdate), admin.updateUser);
router.get('/admin/users/:userId/documents/:kind', can('customers'), auth.downloadUserDocument);
router.get('/admin/reports', can('reports'), validate(schemas.reportQuery, 'query'), report.getReport);
router.get('/admin/reports/bookings.csv', can('reports'), validate(schemas.reportQuery, 'query'), report.exportBookings);

// ---------- Super admin: finance ----------
router.get('/invoices', requireSuperAdmin, validate(schemas.invoiceList, 'query'), invoice.getInvoices);
router.post('/invoices', requireSuperAdmin, validate(schemas.customInvoice), invoice.createCustomInvoice);
router.get('/invoices/summary', requireSuperAdmin, invoice.getSummary);
router.get('/invoices/adjustment-notes', requireSuperAdmin, invoice.listAdjustmentNotes);
router.post('/invoices/ai-query', requireSuperAdmin, limit.aiLimiter, validate(schemas.aiQuery), invoice.askAssistant);
router.post('/invoices/reconcile', requireSuperAdmin, express.json({ limit: '3mb' }), validate(schemas.reconcile), invoice.reconcileBankCsv);
router.get('/invoices/:invoiceId', requireSuperAdmin, invoice.getInvoice);
router.patch('/invoices/:invoiceId/status', requireSuperAdmin, validate(schemas.invoiceStatus), invoice.updateInvoiceStatus);
router.post('/invoices/:invoiceId/remind', requireSuperAdmin, invoice.remind);
router.post('/invoices/:invoiceId/refund', requireSuperAdmin, validate(schemas.refund), invoice.refund);
router.post('/invoices/:invoiceId/bond', requireSuperAdmin, validate(schemas.bondSettle), invoice.settleBond);

// ---------- Super admin: administration ----------
router.get('/superadmin/staff', requireSuperAdmin, superAdmin.listStaff);
router.post('/superadmin/staff', requireSuperAdmin, validate(schemas.staffCreate), superAdmin.createStaff);
router.patch('/superadmin/staff/:id', requireSuperAdmin, validate(schemas.staffUpdate), superAdmin.updateStaff);
router.post('/superadmin/staff/:id/reset-password', requireSuperAdmin, superAdmin.resetStaffPassword);
router.post('/superadmin/staff/:id/reset-2fa', requireSuperAdmin, superAdmin.resetStaff2fa);
router.get('/superadmin/audit-logs', requireSuperAdmin, validate(schemas.auditList, 'query'), superAdmin.listAuditLogs);
router.get('/superadmin/system', requireSuperAdmin, superAdmin.getSystem);
router.post('/superadmin/system/outbox/retry', requireSuperAdmin, superAdmin.retryOutbox);
router.post('/superadmin/system/outbox/:id/retry', requireSuperAdmin, superAdmin.retryOutbox);

module.exports = router;
