export const AUTH_TOKEN_CONFIG_KEY = "_hantiraadAuthToken";

export const getRequestAuthToken = (config) => {
  const associatedToken = config?.[AUTH_TOKEN_CONFIG_KEY];

  if (typeof associatedToken === "string" && associatedToken) {
    return associatedToken;
  }

  const headers = config?.headers;
  const authHeader =
    typeof headers?.get === "function"
      ? headers.get("Authorization") ?? headers.get("authorization")
      : headers?.Authorization ?? headers?.authorization;

  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.slice(7).trim();

  return token || null;
};

export const runStartupSessionSync = async ({
  capturedToken,
  capturedGeneration,
  isMounted = () => true,
  getCurrentToken,
  getCurrentGeneration,
  fetchProfile,
  onSynced,
  onUnauthorized,
  onFinished,
}) => {
  const isCurrentSession = () =>
    Boolean(isMounted()) &&
    getCurrentGeneration() === capturedGeneration &&
    getCurrentToken() === capturedToken;

  try {
    const profile = await fetchProfile();

    if (!isCurrentSession()) return;

    onSynced(profile);
  } catch (error) {
    if (!isCurrentSession()) return;

    const status = error?.response?.status;

    if (status === 401 || status === 403) {
      onUnauthorized();
    }
  } finally {
    if (isCurrentSession()) {
      onFinished();
    }
  }
};
