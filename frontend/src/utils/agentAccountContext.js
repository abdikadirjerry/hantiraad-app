export function parseAgentAccountContexts(payload) {
  if (!Array.isArray(payload?.accounts)) return null;

  const validAccounts = payload.accounts.every(
    (account) =>
      account &&
      typeof account._id === "string" &&
      account._id.length > 0 &&
      (account.type === "personal" || account.type === "agency") &&
      typeof account.role === "string",
  );
  return validAccounts ? payload.accounts : null;
}

export function getInitialAccountId(accounts) {
  if (!Array.isArray(accounts)) return null;
  const activeAccounts = accounts.filter((account) => account.status === "active");
  return (
    activeAccounts.find((account) => account.type === "personal")?._id ||
    activeAccounts[0]?._id ||
    null
  );
}

export function createAgentAccountState() {
  return {
    accounts: [],
    selectedAccountId: null,
    loading: true,
    error: null,
    errorKey: null,
    revision: 0,
    scopedData: {},
  };
}

export function agentAccountReducer(state, action) {
  switch (action.type) {
    case "disable":
      return {
        ...state,
        accounts: [],
        selectedAccountId: null,
        loading: false,
        error: null,
        errorKey: null,
        revision: state.revision + 1,
        scopedData: {},
      };
    case "load-success": {
      const accounts = parseAgentAccountContexts(action.payload);
      if (!accounts) {
        return {
          ...state,
          loading: false,
          error: new TypeError("Account contexts response is invalid."),
          errorKey: null,
          accounts: [],
          selectedAccountId: null,
          scopedData: {},
          revision: state.revision + 1,
        };
      }
      return {
        ...state,
        accounts,
        selectedAccountId: getInitialAccountId(accounts),
        loading: false,
        error: null,
        errorKey: null,
        scopedData: {},
        revision: state.revision + 1,
      };
    }
    case "load-failure":
      return {
        ...state,
        accounts: [],
        selectedAccountId: null,
        loading: false,
        error: action.error,
        errorKey: action.errorKey || null,
        scopedData: {},
        revision: state.revision + 1,
      };
    case "select": {
      const account = state.accounts.find((item) => item._id === action.accountId);
      if (!account) {
        return {
          ...state,
          error: new TypeError("The selected account is unavailable."),
          errorKey: "errors.invalidAccountId",
        };
      }
      if (account.status !== "active") {
        return {
          ...state,
          error: new TypeError("The selected account is inactive."),
          errorKey: "errors.accountInactive",
        };
      }
      if (account._id === state.selectedAccountId) return state;
      return {
        ...state,
        selectedAccountId: account._id,
        error: null,
        errorKey: null,
        scopedData: {},
        revision: state.revision + 1,
      };
    }
    case "set-scoped-data":
      if (action.revision !== state.revision || !state.selectedAccountId) return state;
      return {
        ...state,
        scopedData: { ...state.scopedData, [action.key]: action.value },
      };
    default:
      return state;
  }
}
