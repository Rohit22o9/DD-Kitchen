/** Shared by the test server and the tests. Test-only accounts on a throwaway database. */
const WEB_PORT = 4273;
const API_PORT = 8100;
module.exports = {
  WEB_PORT,
  API_PORT,
  SMTP_PORT: 8125,
  MAIL_PORT: 8126,
  WEB: `http://127.0.0.1:${WEB_PORT}`,
  API: `http://127.0.0.1:${API_PORT}/api`,
  STAFF: { name: 'Sam Staff', email: 'staff@example.test', password: 'e2e quiet copper kettle' },
  DIRECTOR: { name: 'Dana Director', email: 'director@example.test', password: 'e2e nine purple lanterns' },
};
