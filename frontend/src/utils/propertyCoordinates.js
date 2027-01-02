export function isValidCoordinates(coordinates) {
  return Boolean(
    coordinates &&
      typeof coordinates.latitude === "number" &&
      Number.isFinite(coordinates.latitude) &&
      coordinates.latitude >= -90 &&
      coordinates.latitude <= 90 &&
      typeof coordinates.longitude === "number" &&
      Number.isFinite(coordinates.longitude) &&
      coordinates.longitude >= -180 &&
      coordinates.longitude <= 180,
  );
}

export function getDirectionsUrl(coordinates) {
  if (!isValidCoordinates(coordinates)) return "";
  return `https://www.google.com/maps/dir/?api=1&destination=${coordinates.latitude},${coordinates.longitude}`;
}

export function getMapViewport(coordinates) {
  if (!isValidCoordinates(coordinates)) {
    return { center: [9.56, 44.06], zoom: 11 };
  }
  return {
    center: [coordinates.latitude, coordinates.longitude],
    zoom: 16,
  };
}
