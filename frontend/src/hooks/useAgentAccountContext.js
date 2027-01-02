import { useCallback, useEffect, useReducer, useRef } from "react";

import { fetchAgentAccountContexts } from "../api/agency.js";
import {
  agentAccountReducer,
  createAgentAccountState,
} from "../utils/agentAccountContext.js";
import { getApiErrorKey } from "../utils/localizedError.js";

export function shouldLoadAgentAccountContexts(userRole) { 
  return userRole === "agent";
}

export function useAgentAccountContext({ enabled = true } = {}) {
  const [state, dispatch] = useReducer(
    agentAccountReducer,
    undefined,
    createAgentAccountState,
  );
  const requestGenerationRef = useRef(0);

  useEffect(() => {
    if (!enabled) {
      requestGenerationRef.current += 1;
      dispatch({ type: "disable" });
      return undefined;
    }

    let active = true;
    const generation = ++requestGenerationRef.current;

    fetchAgentAccountContexts().then(
      (payload) => {
        if (active && requestGenerationRef.current === generation) dispatch({ type: "load-success", payload });
      },
      (error) => {
        if (active && requestGenerationRef.current === generation) {
          dispatch({
            type: "load-failure",
            error,
            errorKey: getApiErrorKey(error),
          });
        }
      },
    );

    return () => {
      active = false;
      if (requestGenerationRef.current === generation) requestGenerationRef.current += 1;
    };
  }, [enabled]);

  const selectAccount = useCallback((accountId) => {
    dispatch({ type: "select", accountId });
  }, []);

  const setAccountData = useCallback((key, value, revision) => {
    dispatch({ type: "set-scoped-data", key, value, revision });
  }, []);
   
  const reload = useCallback(async () => {
    const generation = ++requestGenerationRef.current;
    try {
      const payload = await fetchAgentAccountContexts();
      if (requestGenerationRef.current === generation) dispatch({ type: "load-success", payload });
      return payload;
    } catch (error) {
      if (requestGenerationRef.current === generation) {
        dispatch({ type: "load-failure", error, errorKey: getApiErrorKey(error) });
      }
      throw error;
    }
  }, []);

  const selectedAccount =
    state.accounts.find((account) => account._id === state.selectedAccountId) ||
    null;

  return {
    ...state,
    selectedAccount,
    selectAccount,
    setAccountData,
    reload,
  };
}
