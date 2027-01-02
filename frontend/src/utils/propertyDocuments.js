export const MAX_PROPERTY_DOCUMENTS = 5;
export const MAX_PROPERTY_DOCUMENT_SIZE = 10 * 1024 * 1024;
export const PROPERTY_DOCUMENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
];

export function validatePropertyDocumentSelection(files, currentCount = 0) {
  const accepted = [];
  const invalidTypes = [];
  const oversized = [];
  const remaining = Math.max(0, MAX_PROPERTY_DOCUMENTS - currentCount);

  for (const file of files) {
    if (!PROPERTY_DOCUMENT_TYPES.includes(file.type)) invalidTypes.push(file);
    else if (file.size > MAX_PROPERTY_DOCUMENT_SIZE) oversized.push(file);
    else accepted.push(file);
  }

  return {
    files: accepted.slice(0, remaining),
    invalidTypes,
    oversized,
    exceededLimit: accepted.length > remaining,
  };
}
