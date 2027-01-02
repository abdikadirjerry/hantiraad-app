import API from "./axios.js";
import { accountRequestConfig } from "./accountContext.js";

export function accountlessAgentRequestConfig() {
  return { headers: { "x-agent-account-id": null } };
}

export function agentPropertyRequestConfig(role, accountId) {
  if (role === "admin") return accountlessAgentRequestConfig();
  if (role === "agent") return accountRequestConfig(accountId);
  throw new TypeError("An Agent or global Admin role is required for property requests.");
}

export async function fetchAgentPropertyVideo(role, accountId, propertyId) {
  return API.get(
    `/properties/videos/${propertyId}`,
    agentPropertyRequestConfig(role, accountId),
  );
}

export async function createAgentProperty(role, accountId, formData) {
  return API.post(
    "/properties",
    formData,
    agentPropertyRequestConfig(role, accountId),
  );
}

export async function updateAgentProperty(role, accountId, propertyId, formData) {
  return API.put(
    `/properties/${propertyId}`,
    formData,
    agentPropertyRequestConfig(role, accountId),
  );
}

export async function deleteAgentProperty(role, accountId, propertyId) {
  return API.delete(
    `/properties/${propertyId}`,
    agentPropertyRequestConfig(role, accountId),
  );
}

export async function updateAgentPropertyAvailability(
  role,
  accountId,
  propertyId,
  availability,
) {
  return API.patch(
    `/properties/${propertyId}/availability`,
    { availability },
    agentPropertyRequestConfig(role, accountId),
  );
}
