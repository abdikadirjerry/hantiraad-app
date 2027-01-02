import API from "./axios.js";
import { accountRequestConfig } from "./accountContext.js";

export async function requestVerificationBadge(accountId) {
  const { data } = await API.post(
    "/verification-requests",
    {},
    accountRequestConfig(accountId),
  );
  return data;
}
