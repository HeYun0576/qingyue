const test=require('node:test'),assert=require('node:assert/strict');
test('Mermaid accepts ordinary diagrams and refuses document config, resource actions and oversized data',async()=>{
 const {validateMermaidSource}=await import('../src/renderer/diagram-guard.mjs');
 assert.equal(validateMermaidSource('flowchart LR\nA[开始] --> B[完成]'),'flowchart LR\nA[开始] --> B[完成]');
 for(const bad of ['%%{init: {"securityLevel":"loose"}}%%\nflowchart LR\nA-->B','---\nconfig:\n  theme: dark\n---\nflowchart LR','flowchart LR\nA@{ img: "https://example.invalid/a.png" }','flowchart LR\nA-->B\nclick A "https://example.invalid"','flowchart LR\nA["<img src=x>"]','中'.repeat(30000)])assert.throws(()=>validateMermaidSource(bad));
});
