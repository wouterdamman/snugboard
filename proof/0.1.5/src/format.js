// Pure helper shared by every candidate tile. Written for this measurement.
export function formatTemperature(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '--';
  }
  return `${Number(value).toFixed(1)}°`;
}
