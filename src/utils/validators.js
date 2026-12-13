// Server-side input validation (NFR-SEC4). Each function returns { errors, values }.
// `errors` maps field name -> message; it is empty when the input is valid.
const CONDITIONS = ['New', 'Like New', 'Good', 'Acceptable'];
const LANGUAGES = ['English', 'Arabic', 'French', 'German', 'Other'];
const MOBILE_RE = /^(\+20|0)?1[0125][0-9]{8}$/; // Egyptian mobile numbers
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const clean = (v) => (typeof v === 'string' ? v.trim() : '');

function validateRegistration(body) {
  const v = {
    fullName: clean(body.fullName), email: clean(body.email).toLowerCase(),
    mobile: clean(body.mobile).replace(/\s|-/g, ''), password: typeof body.password === 'string' ? body.password : '',
    confirmPassword: typeof body.confirmPassword === 'string' ? body.confirmPassword : '',
    acceptTerms: body.acceptTerms === 'on' || body.acceptTerms === 'true',
  };
  const errors = {};
  if (v.fullName.length < 3 || v.fullName.length > 100) errors.fullName = 'Full name must be 3 to 100 characters.';
  if (!EMAIL_RE.test(v.email) || v.email.length > 150) errors.email = 'Enter a valid e-mail address.';
  if (!MOBILE_RE.test(v.mobile)) errors.mobile = 'Enter a valid Egyptian mobile number, e.g. 01012345678.';
  if (v.password.length < 8 || !/[A-Za-z]/.test(v.password) || !/[0-9]/.test(v.password)) {
    errors.password = 'Password must have at least 8 characters including letters and digits.';
  }
  if (v.password !== v.confirmPassword) errors.confirmPassword = 'Passwords do not match.';
  if (!v.acceptTerms) errors.acceptTerms = 'You must accept the terms of use and privacy policy.';
  return { errors, values: v };
}

function validateListing(body, activeCategoryIds) {
  const v = {
    isbn: clean(body.isbn), title: clean(body.title), author: clean(body.author), publisher: clean(body.publisher),
    edition: clean(body.edition), language: clean(body.language), condition: clean(body.condition),
    categoryId: Number(body.categoryId), price: Number(body.price), quantity: Number(body.quantity),
    description: clean(body.description),
  };
  const errors = {};
  if (!v.title) errors.title = 'Title is required.';
  else if (v.title.length > 200) errors.title = 'Title is limited to 200 characters.';
  if (!v.author) errors.author = 'Author is required.';
  else if (v.author.length > 150) errors.author = 'Author is limited to 150 characters.';
  if (v.isbn && !/^[0-9Xx-]{10,17}$/.test(v.isbn)) errors.isbn = 'ISBN must contain 10 to 17 digits or hyphens.';
  if (!activeCategoryIds.includes(v.categoryId)) errors.categoryId = 'Choose a valid category.';
  if (!LANGUAGES.includes(v.language)) errors.language = 'Choose a language.';
  if (!CONDITIONS.includes(v.condition)) errors.condition = 'Choose a condition grade.';
  if (body.price === undefined || body.price === '' || Number.isNaN(v.price)) errors.price = 'Price is required.';
  else if (v.price <= 0) errors.price = 'Price must be greater than zero.';
  else if (v.price > 100000) errors.price = 'Price must not exceed 100000 EGP.';
  if (body.quantity === undefined || body.quantity === '' || !Number.isInteger(v.quantity)) errors.quantity = 'Quantity must be a whole number.';
  else if (v.quantity < 1) errors.quantity = 'Quantity must be at least 1.';
  else if (v.quantity > 999) errors.quantity = 'Quantity must not exceed 999.';
  if (v.description.length > 2000) errors.description = 'Description is limited to 2000 characters.';
  v.price = Math.round(v.price * 100) / 100;
  return { errors, values: v };
}

function validateAddress(body) {
  const v = {
    recipient: clean(body.recipient), phone: clean(body.phone).replace(/\s|-/g, ''),
    street: clean(body.street), city: clean(body.city), governorate: clean(body.governorate),
  };
  const errors = {};
  if (v.recipient.length < 3) errors.recipient = 'Recipient name is required.';
  if (!MOBILE_RE.test(v.phone)) errors.phone = 'Enter a valid Egyptian mobile number.';
  if (v.street.length < 5) errors.street = 'Street address is required.';
  if (!v.city) errors.city = 'City is required.';
  if (!v.governorate) errors.governorate = 'Governorate is required.';
  return { errors, values: v };
}

function validateShipping(body) {
  const v = { courier: clean(body.courier), tracking: clean(body.tracking) };
  const errors = {};
  if (!v.courier || v.courier.length > 60) errors.courier = 'Courier name is required (max 60 characters).';
  if (!/^[A-Za-z0-9-]{4,40}$/.test(v.tracking)) errors.tracking = 'Tracking number must be 4 to 40 letters, digits or hyphens.';
  return { errors, values: v };
}

function validateCategoryName(name) {
  const v = clean(name);
  if (v.length < 2 || v.length > 80) return { error: 'Category name must be 2 to 80 characters.', value: v };
  return { error: null, value: v };
}

module.exports = {
  CONDITIONS, LANGUAGES, validateRegistration, validateListing, validateAddress, validateShipping, validateCategoryName,
};
