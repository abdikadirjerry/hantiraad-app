export const MAX_PROPERTY_VIDEO_SIZE = 50 * 1024 * 1024;
export const PROPERTY_VIDEO_TYPES = ["video/mp4", "video/quicktime"];

export function validatePropertyVideo(file) {
  if (!file) return { valid: false, error: "missing" };
  if (!PROPERTY_VIDEO_TYPES.includes(file.type)) {
    return { valid: false, error: "type" };
  }
  if (file.size > MAX_PROPERTY_VIDEO_SIZE) {
    return { valid: false, error: "size" };
  }
  return { valid: true, error: null };
}

export function getPropertyMedia(property) {
  const images = Array.isArray(property?.images) ? property.images : [];
  const video = property?.video?.videoId ? property.video : null;
  return { images, video, isEmpty: images.length === 0 && !video };
}

export function canPubliclyPlayVideo(property) {
  return Boolean(
    property?.status === "approved" &&
      property?.availability === "available" &&
      property?.video?.videoId,
  );
}
