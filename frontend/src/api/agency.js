import API from "./axios.js";
import { accountRequestConfig } from "./accountContext.js";

export async function fetchAgentAccountContexts() {
  const { data } = await API.get("/agent/accounts");
  return data;
}

export async function fetchAgencyAccounts() {
  const { data } = await API.get("/agency/accounts");
  return data;
}

export async function createAgency(name) {
  const { data } = await API.post("/agency", { name });
  return data;
}

export async function fetchAgencyOverview(accountId) {
  const { data } = await API.get(
    "/agency/",
    accountRequestConfig(accountId),
  );
  return data;
}

export async function fetchAgencyMembers(accountId) {
  const { data } = await API.get(
    "/agency/members",
    accountRequestConfig(accountId),
  );
  return data;
}

export async function fetchMyInvitations() {
  const { data } = await API.get("/agency/invitations/mine");
  return data;
}

export async function createAgencyInvitation(accountId, { email, role }) {
  const { data } = await API.post(
    "/agency/invitations",
    { email, ...(role === undefined ? {} : { role }) },
    accountRequestConfig(accountId),
  );
  return data;
}

export async function acceptAgencyInvitation(invitationId) {
  const { data } = await API.post(
    `/agency/invitations/${encodeURIComponent(invitationId)}/accept`,
  );
  return data;
}


export async function revokeAgencyInvitation(accountId, invitationId) {
  const { data } = await API.delete(
    `/agency/invitations/${encodeURIComponent(invitationId)}`,
    accountRequestConfig(accountId),
  );
  return data;
}

export async function changeAgencyMemberRole(accountId, membershipId, role) {
  const { data } = await API.patch(
    `/agency/members/${encodeURIComponent(membershipId)}`,
    { role },
    accountRequestConfig(accountId),
  );
  return data;
}

export async function removeAgencyMember(accountId, membershipId) {
  const { data } = await API.delete(
    `/agency/members/${encodeURIComponent(membershipId)}`,
    accountRequestConfig(accountId),
  );
  return data;
}

export async function reassignPropertyContact(
  accountId,
  propertyId,
  contactUserId,
) {
  const { data } = await API.patch(
    `/agency/properties/${encodeURIComponent(propertyId)}/contact`,
    { contactUserId },
    accountRequestConfig(accountId),
  );
  return data;
}
