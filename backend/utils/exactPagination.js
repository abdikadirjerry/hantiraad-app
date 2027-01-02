function exactTotalPages(total, limit) {
  const count = BigInt(total);
  const pageSize = BigInt(limit);
  if (count < 0n || pageSize < 1n)
    throw new RangeError(
      "Pagination count must be non-negative and limit must be positive.",
    );
  return ((count + pageSize - 1n) / pageSize).toString();
}

module.exports = { exactTotalPages };
