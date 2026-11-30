const test=require('node:test'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),path=require('node:path');
const {sameDocumentUrl,trustedSender,staticPrintHtml}=require('../electron/window-security.cjs');
test('IPC is restricted to the main trusted app document, not a different window or frame',()=>{
 const entry=pathToFileURL(path.resolve('dist','index.html')).href,frame={url:entry+'#heading',processId:1,routingId:2},wc={mainFrame:frame},win={isDestroyed:()=>false,webContents:wc};
 assert.equal(trustedSender({sender:wc,senderFrame:frame},win,entry),true);
 assert.equal(trustedSender({sender:wc,senderFrame:{...frame,routingId:3}},win,entry),false);
 assert.equal(trustedSender({sender:{mainFrame:frame},senderFrame:frame},win,entry),false);
 frame.url='https://example.invalid/';assert.equal(trustedSender({sender:wc,senderFrame:frame},win,entry),false);
 assert.equal(sameDocumentUrl('http://127.0.0.1:5173/','http://127.0.0.1:5173/'),true);
 assert.equal(sameDocumentUrl('http://localhost:5173/other','http://localhost:5173/'),false);
});
test('print policy precedes document and prohibits script and frames',()=>{
 const html=staticPrintHtml('<!doctype html><script>throw 1</script><img loading="lazy" src="data:image/png;base64,abc">',true);
 assert.ok(html.indexOf('Content-Security-Policy')<html.indexOf('<script>'));
 assert.match(html,/script-src 'none'/);assert.match(html,/frame-src 'none'/);assert.match(html,/loading="eager"/);assert.match(html,/img-src data:;/);
 assert.match(staticPrintHtml('<p>body</p>',false),/img-src data: https: http:/);assert.throws(()=>staticPrintHtml({},false));
});
