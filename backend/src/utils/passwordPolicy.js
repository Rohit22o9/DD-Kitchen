/**
 * Password rules (length first, in line with NIST SP 800-63B and ACSC advice):
 * long enough, not a well-known password, not built from the person's own
 * details. No composition rules. bcrypt only reads 72 bytes, so longer
 * passwords are refused instead of being silently cut.
 */
const MIN_CUSTOMER = 10;
const MIN_STAFF = 12;
const MAX_BYTES = 72;

// Compared after lower-casing, undoing common swaps (@->a, 0->o ...) and dropping digits and symbols.
const COMMON = new Set(
  (
    'password passwords passwort mypassword password welcome welcomehome letmein letmeinnow qwerty qwertyuiop qwertyui asdfghjkl asdfgh zxcvbnm ' +
    'iloveyou admin administrator superadmin root login monkey dragon football baseball basketball sunshine princess ' +
    'master shadow superman batman trustno abc abcdef abcdefg abcdefgh abcdefghij test testing tester changeme ' +
    'secret default guest user kitchen kitchens dailydrop dailydropkitchen dailydropkitchens perth australia summer winter ' +
    'autumn spring january february march april june july august september october november december cricket footy ' +
    'whatever starwars computer internet passwordpassword qwertyqwerty adminadmin'
  ).split(' ')
);

const normalise = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z@$]+$/, '') // trailing years and punctuation: "P@ssw0rd2026!"
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/0/g, 'o')
    .replace(/1(?=[a-z])/g, 'i')
    .replace(/3(?=[a-z])/g, 'e')
    .replace(/[^a-z]/g, '');

const isSequence = (s) => {
  const steps = new Set();
  for (let i = 1; i < s.length; i++) steps.add(s.charCodeAt(i) - s.charCodeAt(i - 1));
  return steps.size <= 1 || new Set(s).size <= 3;
};

/** Returns a message to show the person, or null when the password is acceptable. */
const passwordProblem = (password, { email = '', full_name = '', role = 'hirer' } = {}) => {
  const pw = String(password || '');
  const min = role === 'hirer' ? MIN_CUSTOMER : MIN_STAFF;
  if (pw.length < min) return `Password must be at least ${min} characters.`;
  if (Buffer.byteLength(pw, 'utf8') > MAX_BYTES) return `Password must be ${MAX_BYTES} characters or fewer.`;
  if (isSequence(pw) || /^(0?1234567890?|0987654321)+\d*$/.test(pw)) return 'That password is too easy to guess. Try a few unrelated words.';
  if (COMMON.has(normalise(pw)) || COMMON.has(pw.toLowerCase().replace(/[^a-z]/g, ''))) {
    return 'That password is too common. Try a few unrelated words.';
  }
  const lower = pw.toLowerCase();
  const local = String(email).toLowerCase().split('@')[0];
  if (local.length >= 5 && lower.includes(local)) return 'Password must not contain your email address.';
  const name = String(full_name).toLowerCase().replace(/\s+/g, '');
  if (name.length >= 5 && lower.replace(/\s+/g, '').includes(name)) return 'Password must not contain your name.';
  return null;
};

module.exports = { passwordProblem, MIN_CUSTOMER, MIN_STAFF, MAX_BYTES };
