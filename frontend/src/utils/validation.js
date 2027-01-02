export const isValidPhone = (value) => {
  if (typeof value !== "string") return false;

  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");

  return (
    /^[+0-9()\s-]+$/.test(trimmed) &&
    trimmed.length <= 20 &&
    digits.length >= 7 &&
    digits.length <= 15
  );
};

export const isWithinBcryptByteLimit = (value) =>
  typeof value === "string" && new TextEncoder().encode(value).length <= 72;
