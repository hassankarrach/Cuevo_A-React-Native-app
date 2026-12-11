// The form keeps these fields on-device for the demo preview. The backend accepts only cardNumber.
export function validatePaymentForm(name: string, number: string, expiry: string, cvv: string, now = new Date()) {
  const digits = number.replace(/\D/g, '');
  if (!name.trim()) return 'Enter the cardholder name.';
  if (!/^\d{13,19}$/.test(digits)) return 'Enter a valid card number.';
  if (!/^\d{2}\/\d{2}$/.test(expiry)) return 'Enter the expiry as MM/YY.';
  const [month, year] = expiry.split('/').map(Number);
  if (month < 1 || month > 12 || 2000 + year < now.getFullYear()
    || (2000 + year === now.getFullYear() && month < now.getMonth() + 1)) return 'Enter a valid, unexpired date.';
  if (!/^\d{3,4}$/.test(cvv)) return 'Enter a valid security code.';
  return null;
}
