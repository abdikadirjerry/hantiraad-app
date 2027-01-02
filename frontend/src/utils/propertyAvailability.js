export function getAgentAvailabilityControl(property) {
  const current = property?.availability || "available";

  if (property?.status !== "approved") {
    return { disabled: true, values: [current], reason: "approval" };
  }

  if (property.propertyCategory === "land" && property.listingType !== "sale") {
    return { disabled: true, values: [current], reason: "invalid" };
  }

  if (property.listingType === "sale") {
    if (current === "available") {
      return { disabled: false, values: ["available", "sold"], reason: null };
    }
    if (current === "sold") {
      return { disabled: true, values: ["sold"], reason: "sold" };
    }
  }

  if (property.listingType === "rent") {
    if (current === "available") {
      return { disabled: false, values: ["available", "rented"], reason: null };
    }
    if (current === "rented") {
      return { disabled: false, values: ["rented", "available"], reason: null };
    }
  }

  return { disabled: true, values: [current], reason: "invalid" };
}
