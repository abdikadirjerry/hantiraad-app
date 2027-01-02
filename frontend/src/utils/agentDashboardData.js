const isCount = (value) => Number.isInteger(value) && value >= 0;
const isAmount = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;

export function normalizeAgentDashboardMetrics(response) {
  const raw = response?.metrics;
  if (
    typeof response?.accountId !== "string" ||
    !response.accountId ||
    !raw ||
    !isCount(raw.totalProperties)
  ) {
    return null;
  }

  const normalized = {
    accountId: response.accountId,
    totalProperties: raw.totalProperties,
  };
  if (
    !isAmount(raw.totalPropertiesPrice) ||
    !isCount(raw.totalSaleProperties) ||
    !isAmount(raw.totalSalePrice) ||
    !isCount(raw.totalRentProperties) ||
    !isAmount(raw.totalMonthlyRentPrice)
  ) return null;
  normalized.totalPropertiesPrice = raw.totalPropertiesPrice;
  normalized.totalSaleProperties = raw.totalSaleProperties;
  normalized.totalSalePrice = raw.totalSalePrice;
  normalized.totalRentProperties = raw.totalRentProperties;
  normalized.totalMonthlyRentPrice = raw.totalMonthlyRentPrice;
  return normalized;
}

export function getAgentDashboardMetricCards(metrics) {
  if (!metrics) return [];
  return [
    { labelKey: "totalProperties", value: metrics.totalProperties, amount: false },
    { labelKey: "totalPropertiesPrice", value: metrics.totalPropertiesPrice, amount: true },
    { labelKey: "totalSaleProperties", value: metrics.totalSaleProperties, amount: false },
    { labelKey: "totalSalePrice", value: metrics.totalSalePrice, amount: true },
    { labelKey: "totalRentProperties", value: metrics.totalRentProperties, amount: false },
    { labelKey: "totalMonthlyRentPrice", value: metrics.totalMonthlyRentPrice, amount: true },
  ];
}

export function getCurrentAgentDashboardMetrics(state, accountId, revision) {
  if (
    state?.accountId !== accountId ||
    state?.revision !== revision ||
    !state.metrics ||
    state.metrics.accountId !== accountId
  ) {
    return null;
  }
  return state.metrics;
}

export function parseAgentDashboardData(properties, inquiryResponse, metricsResponse = null) {
  if (!Array.isArray(properties) || !Array.isArray(inquiryResponse?.inquiries)) {
    return null;
  }

  return {
    properties,
    inquiries: inquiryResponse.inquiries,
    metrics: normalizeAgentDashboardMetrics(metricsResponse),
  };
}
