import { useCallback, useEffect, useRef } from "react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import markerIconUrl from "leaflet/dist/images/marker-icon.png";
import markerIcon2xUrl from "leaflet/dist/images/marker-icon-2x.png";
import markerShadowUrl from "leaflet/dist/images/marker-shadow.png";
import { getMapViewport, isValidCoordinates } from "../utils/propertyCoordinates.js";

const markerIcon = L.icon({
  iconUrl: markerIconUrl, 
  iconRetinaUrl: markerIcon2xUrl,
  shadowUrl: markerShadowUrl, 
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

function MapResizeHandler() {
  const map = useMap();
  useEffect(() => {
    const element = map.getContainer();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [map]);
  return null;
}

function PickerEvents({ onSelect }) {
  useMapEvents({ click: (event) => onSelect({ latitude: event.latlng.lat, longitude: event.latlng.lng }) });
  return null;
}

function MarkerPosition({ coordinates, draggable, onSelect }) {
  const update = useCallback((event) => {
    const { lat, lng } = event.target.getLatLng();
    onSelect({ latitude: lat, longitude: lng });
  }, [onSelect]);
  if (!isValidCoordinates(coordinates)) return null;
  return <Marker position={[coordinates.latitude, coordinates.longitude]} icon={markerIcon} draggable={draggable} eventHandlers={draggable ? { dragend: update } : undefined} />;
}

const tileUrl = import.meta.env.VITE_OSM_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

function MapViewportSync({ coordinates, localSelectionRef }) {
  const map = useMap();
  const valid = isValidCoordinates(coordinates);
  const latitude = valid ? coordinates.latitude : null;
  const longitude = valid ? coordinates.longitude : null;
  const viewportKey = valid ? `${latitude}:${longitude}` : "default";
  const previousViewportKey = useRef(viewportKey);

  useEffect(() => {
    if (previousViewportKey.current === viewportKey) return;
    previousViewportKey.current = viewportKey;

    // Clicks and marker drags already happen inside the visible map. Let those
    // actions update the marker without moving the viewport underneath the user.
    if (localSelectionRef.current === viewportKey) {
      localSelectionRef.current = null;
      return;
    }

    const viewport = getMapViewport(valid ? { latitude, longitude } : null);
    map.setView(viewport.center, viewport.zoom, { animate: false });
  }, [latitude, localSelectionRef, longitude, map, valid, viewportKey]);

  return null;
}

export function PropertyMap({ coordinates, selectable = false, onSelect = () => {}, className = "" }) {
  const valid = isValidCoordinates(coordinates);
  const { center, zoom } = getMapViewport(coordinates);
  const currentCoordinateKey = valid ? `${coordinates.latitude}:${coordinates.longitude}` : "default";
  const localSelectionRef = useRef(null);
  const selectLocation = useCallback((nextCoordinates) => {
    const nextCoordinateKey = `${nextCoordinates.latitude}:${nextCoordinates.longitude}`;
    localSelectionRef.current = nextCoordinateKey === currentCoordinateKey ? null : nextCoordinateKey;
    onSelect(nextCoordinates);
  }, [currentCoordinateKey, onSelect]);
  if (!selectable && !valid) return null;

  return (
    <div className={`property-map ${className}`}>
      <MapContainer center={center} zoom={zoom} scrollWheelZoom className="h-full w-full" attributionControl>
        <TileLayer url={tileUrl} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' />
        <MapResizeHandler />
        <MapViewportSync coordinates={coordinates} localSelectionRef={localSelectionRef} />
        {selectable && <PickerEvents onSelect={selectLocation} />}
        <MarkerPosition coordinates={coordinates} draggable={selectable} onSelect={selectLocation} />
      </MapContainer>
    </div>
  );
}
