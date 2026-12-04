const path=require('node:path');
const {fileURLToPath}=require('node:url');
function sameDocumentUrl(actual,expected){
 try{
  const a=new URL(actual),b=new URL(expected);
  if(a.protocol!==b.protocol||a.username||a.password||a.search!==b.search)return false;
  if(a.protocol==='file:'){
   const x=path.resolve(fileURLToPath(a)),y=path.resolve(fileURLToPath(b));
   return process.platform==='win32'?x.toLowerCase()===y.toLowerCase():x===y;
  }
  return a.origin===b.origin&&a.pathname===b.pathname;
 }catch{return false;}
}
function trustedSender(event,window,expected){
 try{
  const sender=event.sender,frame=event.senderFrame,main=window?.webContents?.mainFrame;
  return !!(window&&!window.isDestroyed()&&sender===window.webContents&&frame&&main&&frame.processId===main.processId&&frame.routingId===main.routingId&&sameDocumentUrl(frame.url,expected));
 }catch{return false;}
}
function staticPrintHtml(html,offline){
 if(typeof html!=='string'||Buffer.byteLength(html)>48*1024*1024)throw Error('出版 HTML 超限或格式无效');
 const images=offline?'data:':'data: https: http:';
 const policy="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src "+images+"; font-src data:; media-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
 return '<!doctype html><meta http-equiv="Content-Security-Policy" content="'+policy+'">'+html.replace(/^\uFEFF?\s*<!doctype\s+html\s*>/i,'').replace(/\bloading=(["'])lazy\1/gi,'loading="eager"');
}
module.exports={sameDocumentUrl,trustedSender,staticPrintHtml};
