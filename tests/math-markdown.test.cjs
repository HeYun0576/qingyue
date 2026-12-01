const test=require('node:test'),assert=require('node:assert/strict'),MarkdownIt=require('markdown-it');
const load=async()=>new MarkdownIt({html:false}).use((await import('../src/renderer/math-markdown.mjs')).default);
test('safe KaTeX preserves ordinary inline and block math, escapes and unclosed text',async()=>{
 const md=await load(),inline=md.render('Formula $x^2+1$ and text');
 assert.match(inline,/class="katex"/);assert.match(inline,/<math/);
 assert.match(md.render('$$\n\\frac{a}{b}\n$$'),/katex-display/);
 assert.match(md.render('$$x^2$$'),/katex-display/);
 assert.doesNotMatch(md.render('\\$x and \`$y$\` and $ unfinished'),/class="katex"/);
 assert.doesNotMatch(md.render('$5 and $10'),/class="katex"/);
 assert.doesNotMatch(md.render('~~~text\n$$x$$\n~~~'),/katex-display/);
});
test('untrusted math cannot create live link or resource markup',async()=>{
 const md=await load();
 for(const source of ['$\\href{javascript:alert(1)}{x}$','$\\includegraphics{https://example.invalid/a.png}$','$\\htmlClass{danger}{x}$']){
  const html=md.render(source);assert.doesNotMatch(html,/<a\b|<img\b|class="danger"/);assert.doesNotMatch(html,/href="javascript:/);
 }
 assert.doesNotMatch(md.render('$'+'x'.repeat(8300)+'$'),/class="katex"/);
});

test('formula-local macro definitions cannot leak into a later formula',async()=>{
 const md=await load();
 assert.match(md.render('$\\def\\qytest{3}\\qytest$'),/class="katex"/);
 assert.doesNotMatch(md.render('$\\qytest$'),/class="katex"/);
});
