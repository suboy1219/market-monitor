// All coordinates are Electron DIP coordinates, including negative monitor origins.
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
function fit(bounds, area) {
  const width = Math.min(Math.max(320, bounds.width || 360), area.width);
  const height = Math.min(Math.max(360, bounds.height || 600), area.height);
  return { width, height, x: clamp(bounds.x ?? area.x + area.width - width - 24, area.x, area.x + area.width - width), y: clamp(bounds.y ?? area.y + 60, area.y, area.y + area.height - height) };
}
function dock(bounds, area, threshold = 18) {
  const left = Math.abs(bounds.x - area.x), right = Math.abs(bounds.x + bounds.width - area.x - area.width);
  if (Math.min(left, right) > threshold) return null;
  const side = left <= right ? 'left' : 'right';
  const full = fit(bounds, area);
  full.x = side === 'left' ? area.x : area.x + area.width - full.width;
  return { side, full, strip: { x: side === 'left' ? area.x : area.x + area.width - 36, y: full.y, width: 36, height: 132 } };
}
function contains(bounds, point) { return point.x >= bounds.x && point.x < bounds.x + bounds.width && point.y >= bounds.y && point.y < bounds.y + bounds.height; }
module.exports = { fit, dock, contains };
