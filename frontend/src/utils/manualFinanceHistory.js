export const createEmptyManualFinanceFilters = () => ({
  search: "",
  category: "",
  status: "",
  from: "",
  to: "",
});

export const resetManualFinanceHistory = () => ({
  filters: createEmptyManualFinanceFilters(),
  page: 1,
});

export const buildManualFinanceHistoryParams = (page, filters, limit = 20) => ({
  page,
  limit,
  search: filters.search || undefined,
  category: filters.category || undefined,
  status: filters.status || undefined,
  from: filters.from || undefined,
  to: filters.to || undefined,
});
