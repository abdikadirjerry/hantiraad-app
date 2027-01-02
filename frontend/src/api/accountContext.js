export function requireAccountId(accountId) {
  if (typeof accountId !== "string" || !accountId.trim()) {
    throw new TypeError("A selected account ID is required for this request.");
  }

  return accountId.trim();
}

export function accountRequestConfig(accountId, config = {}) {
  const selectedAccountId = requireAccountId(accountId);

  return {
    ...config,
    headers: {
      ...config.headers,
      "x-agent-account-id": selectedAccountId,
    },
  };
}
