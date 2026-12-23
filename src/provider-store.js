const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');

function createProviderStore(dataDir) {
  const file = path.join(dataDir, 'providers.json');
  const keyFile = path.join(dataDir, 'provider-master.key');
  let key;
  let state = { providers: [] };
  async function init() {
    await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
    try { key = await fs.readFile(keyFile); }
    catch (e) {
      if (e.code !== 'ENOENT') throw e;
      key = crypto.randomBytes(32);
      await fs.writeFile(keyFile, key, { flag: 'wx', mode: 0o600 });
      await fs.chmod(keyFile, 0o600);
    }
    if (key.length !== 32) throw new Error('Provider encryption key is invalid.');
    try { state = JSON.parse(await fs.readFile(file, 'utf8')); if (!Array.isArray(state.providers)) state={providers:[]}; }
    catch (e) { if (e.code !== 'ENOENT') throw e; await save(); }
  }
  function encrypt(value) {
    const iv=crypto.randomBytes(12), cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
    const data=Buffer.concat([cipher.update(String(value),'utf8'),cipher.final()]);
    return { iv:iv.toString('base64'), tag:cipher.getAuthTag().toString('base64'), data:data.toString('base64') };
  }
  function decrypt(value) {
    const decipher=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(value.iv,'base64'));
    decipher.setAuthTag(Buffer.from(value.tag,'base64'));
    return Buffer.concat([decipher.update(Buffer.from(value.data,'base64')),decipher.final()]).toString('utf8');
  }
  async function save() {
    const tmp=file+'.tmp';
    await fs.writeFile(tmp,JSON.stringify(state,null,2)+'\n',{mode:0o600});
    await fs.chmod(tmp,0o600);
    await fs.rename(tmp,file);
  }
  function validEndpoint(value) {
    let u; try { u=new URL(value); } catch { return false; }
    if (u.protocol!=='https:' || u.username || u.password) return false;
    const h=u.hostname.toLowerCase().replace(/^\\[|\\]$/g,'');
    if (h==='localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return false;
    if (net.isIP(h) === 4 && (/^(127|10|0)\\./.test(h) || /^192\\.168\\./.test(h) || /^169\\.254\\./.test(h) || /^172\\.(1[6-9]|2\\d|3[01])\\./.test(h))) return false;
    if (net.isIP(h) === 6 && (h==='::1' || h==='::' || /^f[cd]/i.test(h) || /^fe[89ab]/i.test(h))) return false;
    return true;
  }
  async function add({id,platform,name,endpoint,apiKey}) {
    if (!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(id)) throw new Error('شناسه باید ۲ تا ۴۰ کاراکتر انگلیسی، عدد، _ یا - باشد.');
    if (!['youtube','soundcloud','instagram'].includes(platform)) throw new Error('پلتفرم نامعتبر است.');
    if (!validEndpoint(endpoint)) throw new Error('Endpoint باید HTTPS عمومی باشد؛ آدرس محلی یا HTTP پذیرفته نمی‌شود.');
    if (!apiKey || String(apiKey).length>4096) throw new Error('API Key نامعتبر است.');
    if (state.providers.some(p=>p.id===id)) throw new Error('این شناسه قبلاً ثبت شده است.');
    state.providers.push({id,platform,name:String(name).slice(0,80),endpoint,secret:encrypt(apiKey),enabled:false,adapter:'pending',createdAt:new Date().toISOString()});
    await save();
  }
  async function setEnabled(id,enabled) {
    const p=state.providers.find(x=>x.id===id); if(!p) throw new Error('Provider پیدا نشد.');
    if(enabled && p.adapter==='pending') throw new Error('برای استفاده عملی، Adapter مخصوص این API هنوز باید پیاده‌سازی و تست شود. Provider فقط ثبت شده است.');
    p.enabled=Boolean(enabled); await save();
  }
  function list() { return state.providers.map(({secret,...p})=>p); }
  function getSecret(id) { const p=state.providers.find(x=>x.id===id); if(!p) return null; return decrypt(p.secret); }
  return { init, add, setEnabled, list, getSecret };
}
module.exports = { createProviderStore };
