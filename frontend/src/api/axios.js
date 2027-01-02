import axios from "axios";

import {
  AUTH_TOKEN_CONFIG_KEY,
  getRequestAuthToken,
} from "../utils/authSession.js";

export const AUTH_UNAUTHORIZED_EVENT = "hantiraad:auth-unauthorized";

const AUTH_FLOW_PATHS = ["/auth/login", "/auth/register"];

const readCurrentAuthToken = () => {
  try {
    const savedUser = localStorage.getItem("user");
    const user = savedUser ? JSON.parse(savedUser) : null;

    return typeof user?.token === "string" && user.token ? user.token : null;
  } catch (error) {
    console.error("Unable to read authentication data:", error);
    return null;
  }
};

const API = axios.create({
  baseURL: import.meta.env?.VITE_API_URL || "http://localhost:5000/api",
});

API.interceptors.request.use(
  (config) => {
    try {
      const savedUser = localStorage.getItem("user");
      const user = savedUser ? JSON.parse(savedUser) : null;
      const token =
        typeof user?.token === "string" && user.token ? user.token : null;

      config[AUTH_TOKEN_CONFIG_KEY] = token;

      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    } catch (error) {
      config[AUTH_TOKEN_CONFIG_KEY] = null;
      console.error("Unable to read authentication data:", error);
    }

    return config;
  },
  (error) => Promise.reject(error),
);

API.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const responseMessage = String(error.response?.data?.message || "");
    const requestPath = String(error.config?.url || "").split("?")[0];
    const isAuthFlowRequest = AUTH_FLOW_PATHS.some((path) =>
      requestPath.endsWith(path),
    );
    const isDeactivatedAccount =
      status === 403 && /deactivated/i.test(responseMessage);

    if (
      (status === 401 || isDeactivatedAccount) &&
      !isAuthFlowRequest
    ) {
      const requestToken = getRequestAuthToken(error.config);
      const currentToken = readCurrentAuthToken();

      // Ignore stale failures from a token that no longer belongs to the
      // active session, and avoid duplicate events after the first clear.
      if (requestToken && currentToken && requestToken === currentToken) {
        try {
          localStorage.removeItem("user");
        } catch (storageError) {
          console.error("Unable to clear authentication data:", storageError);
        }

        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
        }
      }
    }

    return Promise.reject(error);
  },
);

export default API;
