const test = require('node:test');
const assert = require('node:assert/strict');
const { fit, dock, contains } = require('../apps/windows/geometry.cjs');
test('dock to either work-area edge, including negative monitor origins and a side taskbar', () => {
  const area = { x: -1880, y: -200, width: 1880, height: 1040 };
  const left = dock({ x: -1870, y: -150, width: 360, height: 600 }, area);
  assert.equal(left.side, 'left'); assert.equal(left.strip.x, -1880); assert.equal(left.full.x, -1880);
  const right = dock({ x: -370, y: -150, width: 360, height: 600 }, area);
  assert.equal(right.side, 'right'); assert.equal(right.strip.x, -36); assert.equal(right.full.x, -360);
  assert.equal(dock({ x: -900, y: 0, width: 360, height: 600 }, area), null);
});
test('fit restored windows inside a changed display without overlapping the taskbar', () => {
  const result = fit({ x: 3000, y: 1000, width: 360, height: 600 }, { x: 40, y: 0, width: 1240, height: 720 });
  assert.deepEqual(result, { x: 920, y: 120, width: 360, height: 600 });
  assert.equal(contains(result, { x: 920, y: 120 }), true);
  assert.equal(contains(result, { x: 1280, y: 120 }), false);
});
