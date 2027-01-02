import API from "./axios.js";
import {
  accountlessAgentRequestConfig,
  agentPropertyRequestConfig,
} from "./agentProperties.js"; 

export async function fetchAgentDashboardData({ role, accountId }) {
  const propertyConfig = agentPropertyRequestConfig(role, accountId);
  const requests = [
    API.get("/properties/agent/my-properties", propertyConfig),
    API.get("/inquiries/agent", accountlessAgentRequestConfig()),
    role === "agent"
      ? API.get("/properties/agent/dashboard/metrics", propertyConfig).catch(() => null)
      : Promise.resolve(null),
  ];

    const [propertiesResponse, inquiriesResponse, metricsResponse] = await Promise.all(requests);

  return {
    properties: propertiesResponse.data,
    inquiries: inquiriesResponse.data,
    metrics: metricsResponse?.data || null,
  };
}
