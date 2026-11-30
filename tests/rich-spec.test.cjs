const test = require('node:test');
const assert = require('node:assert/strict');
const spec = import('../src/renderer/rich-spec.mjs');
test('chart whitelist supports data types and safe tooltips', async () => {
  const { chartOption } = await spec;
  for (const type of ['bar','line','pie','scatter','radar','heatmap','boxplot','candlestick','sankey','funnel','gauge','treemap','tree','graph','sunburst']) {
    const option = chartOption(JSON.stringify({series:[{type,data:[1,2,3]}]}));
    assert.equal(option.series[0].type,type);
    assert.equal(option.tooltip.renderMode,'richText');
  }
});
test('rejects prototype pollution, callbacks, URL symbols and unsupported chart types', async () => {
  const { chartOption } = await spec;
  for (const source of ['{"__proto__":{"polluted":true},"series":[{"type":"bar"}]}','{"series":[{"type":"custom"}]}','{"series":[{"type":"bar","symbol":"image://https://example.com/a.png"}]}','{"tooltip":{"formatter":"<script>"},"series":[{"type":"line"}]}','{"series":[{"type":"pie","data":[{"link":"file:///x"}]}]}']) assert.throws(()=>chartOption(source));
});
test('graph topology and safe calculator arithmetic', async () => {
  const { chartOption, calculatorSpec, evaluateExpression } = await spec;
  const graph=chartOption(JSON.stringify({nodes:[{id:'a'},{id:'b'}],links:[{source:'a',target:'b'}]}),'graph');
  assert.equal(graph.series[0].type,'graph');
  assert.throws(()=>chartOption('{"nodes":[{"id":"a"}],"links":[{"source":"a","target":"b"}]}','graph'));
  const c=calculatorSpec(JSON.stringify({inputs:[{id:'rate',min:1,max:100,value:20}],outputs:[{label:'带宽',expr:{op:'*',args:[{var:'rate'},1.2]}}]}));
  assert.equal(evaluateExpression(c.outputs[0].expr,{rate:20}),24);
  assert.throws(()=>evaluateExpression({op:'/',args:[1,0]},{}));
  assert.throws(()=>evaluateExpression({op:'eval',args:[1,2]},{}));
});
