// Phone numbers: turns what people type into the form Plivo needs (country code + number, digits only).

/** "+91 90000 11111", "090000 11111", "9000011111" -> "919000011111". Not an Indian number -> null. */
function toIndianNumber(input) {
  const text = String(input || '').trim();
  let digits = text.replace(/\D/g, '');
  if (text.startsWith('+')) return /^91\d{10}$/.test(digits) ? digits : null;
  digits = digits.replace(/^00/, '').replace(/^0/, '');
  if (/^\d{10}$/.test(digits)) return `91${digits}`;
  return /^91\d{10}$/.test(digits) ? digits : null;
}

module.exports = { toIndianNumber };
