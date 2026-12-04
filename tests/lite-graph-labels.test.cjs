const test = require('node:test');
const assert = require('node:assert/strict');

test('portable graph snapshots keep full labels at default width and only compact Studio rendering truncates', async () => {
  const { chartOption } = await import('../src/renderer/rich-spec.mjs');
  const { fitChartOption } = await import('../src/renderer/responsive-chart.mjs');
  const graph = JSON.stringify({
    title: 'Portable mind map',
    nodes: [{ id: 'a', name: 'Native scene root' }, { id: 'b', name: 'Native scene child' }],
    links: [{ source: 'a', target: 'b' }]
  });
  const option = chartOption(graph, 'graph');
  const label = option.series[0].label;
  assert.equal(option.series[0].data[1].name, 'Native scene child');
  assert.equal(label.show, true);
  assert.equal(label.width, undefined);
  assert.equal(label.overflow, undefined);
  assert.equal(fitChartOption(option, 680).series[0].label.overflow, undefined);
  const compact = fitChartOption(option, 320).series[0].label;
  assert.equal(compact.overflow, 'truncate');
  assert.ok(compact.width > 0);
  assert.equal(option.series[0].label.overflow, undefined, 'responsive rendering must not mutate saved options');
});
