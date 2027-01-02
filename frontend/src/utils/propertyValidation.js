export const PROPERTY_FIELD_ERRORS = {
  TITLE_INVALID: ["Cinwaanku waa inuu ka koobnaadaa 5 ilaa 120 xaraf.", "Title must contain between 5 and 120 characters."],
  DESCRIPTION_INVALID: ["Faahfaahintu waa inay ka koobnaataa 15 ilaa 5,000 xaraf.", "Description must contain between 15 and 5,000 characters."],
  PRICE_INVALID: ["Qiimuhu waa inuu u dhexeeyaa $1 iyo $100,000,000,000.", "Price must be between $1 and $100,000,000,000."],
  DISTRICT_INVALID: ["Xaafaddu waa inay ka koobnaataa 2 ilaa 100 xaraf.", "District must contain between 2 and 100 characters."],
  LOCATION_INVALID: ["Fadlan geli goob sax ah.", "Please enter a valid location."],
  LANDMARK_INVALID: ["Meesha caanka ahi kama badnaan karto 200 xaraf.", "Landmark must not exceed 200 characters."],
  PROPERTY_CATEGORY_INVALID: ["Fadlan dooro nooc hanti oo sax ah.", "Please choose a valid property category."],
  LISTING_TYPE_INVALID: ["Fadlan dooro ujeeddo sax ah.", "Please choose a valid listing purpose."],
  LAND_SALE_ONLY: ["Dhulka waxaa loo qori karaa iib oo keliya.", "Land can only be listed for sale."],
  BEDROOMS_REQUIRED: ["Tirada qolalka waa waajib.", "Bedrooms are required."],
  BEDROOMS_INVALID: ["Tirada qolalku waa inay noqotaa tiro dhan oo u dhexaysa 0 iyo 100.", "Bedrooms must be a whole number between 0 and 100."],
  BATHROOMS_REQUIRED: ["Tirada suuliyadu waa waajib.", "Bathrooms are required."],
  BATHROOMS_INVALID: ["Tirada suuliyadu waa inay noqotaa tiro dhan oo u dhexaysa 0 iyo 100.", "Bathrooms must be a whole number between 0 and 100."],
  AREA_SIZE_REQUIRED: ["Cabbirka dhulku waa waajib.", "Land area is required."],
  AREA_SIZE_INVALID: ["Cabbirku waa inuu qoraal ahaadaa oo aanu ka badnaan 100 xaraf.", "Area size must be text and cannot exceed 100 characters."],
  COORDINATES_INVALID: ["Latitude iyo longitude waa inay sax ahaadaan oo wada jiraan.", "Latitude and longitude must be valid and provided together."],
};

export const PROPERTY_FORM_FIELDS = new Set([
  "title",
  "description",
  "price",
  "district",
  "landmark",
  "propertyCategory",
  "listingType",
  "bedrooms",
  "bathrooms",
  "areaSize",
  "coordinates",
]);

export function formatPropertyFieldError(code, translate) {
  if (!Object.hasOwn(PROPERTY_FIELD_ERRORS, code)) return null;
  const messages = PROPERTY_FIELD_ERRORS[code];
  return messages ? translate(messages[0], messages[1]) : null;
}

export function mapPropertyFieldErrors(fieldErrors, translate, propertyCategory) {
  const mappedErrors = {};
  let hasUnmappedError = !Array.isArray(fieldErrors) || fieldErrors.length === 0;

  for (const fieldError of fieldErrors || []) {
    const field = fieldError?.field;
    const message = formatPropertyFieldError(fieldError?.code, translate);
    const isRenderedField =
      PROPERTY_FORM_FIELDS.has(field) &&
      (field !== "areaSize" || propertyCategory === "land");
    if (typeof field === "string" && isRenderedField && message) {
      mappedErrors[field] = message;
    } else {
      hasUnmappedError = true;
    }
  }

  return { mappedErrors, hasUnmappedError };
}

export function clearCategoryDependentErrors(errors) {
  return {
    ...errors,
    propertyCategory: null,
    listingType: null,
    bedrooms: null,
    bathrooms: null,
    areaSize: null,
  };
}

export function validatePropertyFields(form) {
  const errors = {};
  const title = String(form.title ?? "").trim();
  const description = String(form.description ?? "").trim();
  const district = String(form.district ?? "").trim();
  const landmark = String(form.landmark ?? "").trim();
  const priceInput = String(form.price ?? "").trim();
  const price = Number(priceInput);

  if (title.length < 5 || title.length > 120) errors.title = "TITLE_INVALID";
  if (description.length < 15 || description.length > 5000) errors.description = "DESCRIPTION_INVALID";
  if (!priceInput || !Number.isFinite(price) || price < 1 || price > 100000000000) errors.price = "PRICE_INVALID";
  if (district.length < 2 || district.length > 100) errors.district = "DISTRICT_INVALID";
  if (landmark.length > 200) errors.landmark = "LANDMARK_INVALID";

  if (form.propertyCategory === "land") {
    if (form.listingType !== "sale") errors.listingType = "LAND_SALE_ONLY";
    const areaSize = String(form.areaSize ?? "").trim();
    if (!areaSize) errors.areaSize = "AREA_SIZE_REQUIRED";
    else if (areaSize.length > 100) errors.areaSize = "AREA_SIZE_INVALID";
  } else {
    for (const field of ["bedrooms", "bathrooms"]) {
      const value = String(form[field] ?? "").trim();
      if (!value) {
        errors[field] = field === "bedrooms" ? "BEDROOMS_REQUIRED" : "BATHROOMS_REQUIRED";
        continue;
      }
      const number = Number(value);
      if (!Number.isInteger(number) || number < 0 || number > 100) {
        errors[field] = field === "bedrooms" ? "BEDROOMS_INVALID" : "BATHROOMS_INVALID";
      }
    }
  }

  return errors;
}
