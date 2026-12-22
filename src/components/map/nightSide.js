/**
 * The half of the earth where it is night, as one polygon: the line where the
 * sun is on the horizon, closed around the dark pole. The sun's longitude
 * leaves out the equation of time (4° at most), which shading does not show.
 */
export function nightSide(date = new Date()) {
  const rad = Math.PI / 180;
  const days = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const turn = (degrees) => ((degrees % 360) + 360) % 360;
  const anomaly = turn(357.528 + 0.9856003 * days) * rad;
  const lambda = (turn(280.46 + 0.9856474 * days) + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * rad;
  const tilt = (23.439 - 0.0000004 * days) * rad;
  const declination = Math.asin(Math.sin(tilt) * Math.sin(lambda));
  const noonLng = -15 * (date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600 - 12);
  const slope = Math.tan(declination) || 1e-6;
  const ring = [];
  for (let lng = -180; lng <= 180; lng += 2) {
    const lat = Math.atan(-Math.cos((lng - noonLng) * rad) / slope) / rad;
    ring.push([lng, Math.max(-89.9, Math.min(89.9, lat))]);
  }
  const darkPole = declination > 0 ? -90 : 90;
  ring.push([180, darkPole], [-180, darkPole], ring[0]);
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: { id: 'night' }, geometry: { type: 'Polygon', coordinates: [ring] } }],
  };
}
