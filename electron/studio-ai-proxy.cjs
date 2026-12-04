// Cloud traffic uses the OS's effective proxy for cloud requests, but does not change OS/app global proxy settings.
const { createHash } = require('node:crypto');
const net = require('node:net');
const approvedProxyHosts = new Set([
  'api.openai.com','api.deepseek.com','api-inference.modelscope.cn','dashscope.aliyuncs.com',
  'api.moonshot.cn','open.bigmodel.cn','generativelanguage.googleapis.com',
]);
function trustedCloudEndpoint(url) {return url.protocol==="https:"&&!url.port&&approvedProxyHosts.has(url.hostname);}
function readSystemProxy(result) {
  if (typeof result !== 'string' || !result.trim()) throw Error('无法读取系统代理，未发出请求。');
  const first = result.split(';',1)[0].trim();
  if (/^DIRECT$/i.test(first)) return null;
  const m = /^(PROXY|HTTP|HTTPS|SOCKS|SOCKS4|SOCKS5)\s+(\[[\da-f:]+\]|[a-z0-9._-]+):([1-9]\d{0,4})$/i.exec(first);
  if (!m || Number(m[3]) > 65535 || (m[2].startsWith('[') && net.isIP(m[2].slice(1,-1))!==6)) throw Error('系统返回了 Studio 尚不支持的代理格式，未切换为直连。');
  return ({PROXY:'http',HTTP:'http',HTTPS:'https',SOCKS:'socks4',SOCKS4:'socks4',SOCKS5:'socks5'})[m[1].toUpperCase()] + '://' + m[2] + ':' + m[3];
}
function createStudioAiProxy({resolveProxy,fetchThrough}) {
  return async (profile,url,signal) => {
    if (profile.mode !== 'cloud') return null;
    if (signal.aborted) throw Error('已停止模型请求');
    // Apply the first route explicitly. In particular do not accept the browser's implicit DIRECT fallback on a failed proxy.
    const proxy = readSystemProxy(await resolveProxy(url.href));
    if (signal.aborted) throw Error('已停止模型请求');
    if (!proxy) return null;
    if (!trustedCloudEndpoint(url)) {
      throw Error('此自定义服务暂不支持经代理解析目标地址。请使用受支持的厂商地址。');
    }
    return init => fetchThrough(proxy,url.href,init);
  };
}
function createElectronAiProxy(session) {
  const sessions = new Map();
  return createStudioAiProxy({
    resolveProxy: url => session.defaultSession.resolveProxy(url),
    async fetchThrough(proxy,url,init) {
      if (init.signal.aborted) throw Error('已停止模型请求');
      if (!sessions.has(proxy)) {
        if (sessions.size >= 16) throw Error('代理地址变更过多，请重启 Studio 再试。');
        const ses = session.fromPartition('qingyue-ai-proxy-' + createHash('sha256').update(proxy).digest('hex'), {cache:false});
        const configured = ses.setProxy({mode:'fixed_servers',proxyRules:proxy,proxyBypassRules:'<-loopback>'}).then(()=>ses);
        sessions.set(proxy,configured);
        configured.catch(()=>{if(sessions.get(proxy)===configured)sessions.delete(proxy);});
      }
      const ses = await sessions.get(proxy);
      if(init.signal.aborted)throw Error('已停止模型请求');
      return ses.fetch(url,{...init,credentials:'omit',redirect:'manual',cache:'no-store',bypassCustomProtocolHandlers:true});
    },
  });
}
module.exports={trustedCloudEndpoint,readSystemProxy,createStudioAiProxy,createElectronAiProxy};
