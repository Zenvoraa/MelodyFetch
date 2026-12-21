require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');
const path = require('node:path');
const { downloadYouTube, downloadSoundCloud, assertSupportedUrl } = require('./downloader');

const token = process.env.BOT_TOKEN;
if (!token) { console.error('BOT_TOKEN is missing. Run the installer or configure .env.'); process.exit(1); }
const config = {
  downloadDir: path.resolve(process.env.DOWNLOAD_DIR || './downloads'),
  ytdlpPath: process.env.YTDLP_PATH || path.resolve('.venv/bin/yt-dlp'),
  maxFileSizeMb: Math.max(5, Math.min(49, Number(process.env.MAX_FILE_SIZE_MB || 49))),
  soundcloudClientId: process.env.SOUNDCLOUD_CLIENT_ID || ''
};
const admins = new Set((process.env.ADMIN_CHAT_IDS || '').split(',').map(x=>x.trim()).filter(Boolean));
const bot = new Telegraf(token);
const busy = new Set();
const maxConcurrentJobs = Math.max(1, Math.min(5, Number(process.env.MAX_CONCURRENT_JOBS || 2)));
const lang = new Map();
const platform = new Map();
const pendingUrl = new Map();
const quality = new Map();
const texts = {
 fa:{welcome:'سلام! به MelodyFetch خوش اومدی. پلتفرم رو انتخاب کن:',yt:'یوتیوب',sc:'ساندکلاد',send:'حالا لینک رو بفرست.',quality:'کیفیت ویدیو رو انتخاب کن:',working:'در حال پردازش لینک مجاز شما…',bad:'لینک معتبر یوتیوب یا ساندکلاد بفرست.',fail:'پردازش انجام نشد:',busy:'یک درخواستت هنوز در حال پردازشه؛ کمی صبر کن.',done:'فایل آماده شد.',legal:'فقط محتوایی را دریافت کن که مالک آن هستی یا اجازه دانلودش را داری.'},
 en:{welcome:'Welcome to MelodyFetch. Choose a platform:',yt:'YouTube',sc:'SoundCloud',send:'Now send the link.',quality:'Choose video quality:',working:'Processing your authorized link…',bad:'Send a valid YouTube or SoundCloud URL.',fail:'Could not process:',busy:'You already have a job running. Please wait.',done:'Your file is ready.',legal:'Only download content you own or are authorized to download.'}
};
const t = ctx => texts[lang.get(ctx.chat.id) || process.env.DEFAULT_LANGUAGE || 'fa'];
const menu = ctx => Markup.inlineKeyboard([[Markup.button.callback('▶️ YouTube','p_yt'),Markup.button.callback('☁️ SoundCloud','p_sc')],[Markup.button.callback('🇮🇷 فارسی','l_fa'),Markup.button.callback('🇬🇧 English','l_en')]]);
bot.start(async ctx => { lang.set(ctx.chat.id, process.env.DEFAULT_LANGUAGE==='en'?'en':'fa'); await ctx.reply(t(ctx).welcome+'\n'+t(ctx).legal,menu(ctx)); });
bot.command('language',ctx=>ctx.reply('Choose language / زبان را انتخاب کن:',Markup.inlineKeyboard([[Markup.button.callback('فارسی','l_fa'),Markup.button.callback('English','l_en')]])));
bot.command('cancel',ctx=>{pendingUrl.delete(ctx.chat.id); platform.delete(ctx.chat.id); quality.delete(ctx.chat.id); return ctx.reply('Cancelled. / لغو شد.');});
bot.command('status',ctx=>{
 if(!admins.has(String(ctx.chat.id))) return ctx.reply('Not authorized.');
 return ctx.reply('MelodyFetch is online. / ربات فعال است.');
});
bot.action(/^l_(fa|en)$/,async ctx=>{lang.set(ctx.chat.id,ctx.match[1]);await ctx.answerCbQuery();await ctx.reply(t(ctx).welcome,menu(ctx));});
bot.action(/^p_(yt|sc)$/,async ctx=>{platform.set(ctx.chat.id,ctx.match[1]);quality.delete(ctx.chat.id);pendingUrl.delete(ctx.chat.id);await ctx.answerCbQuery();await ctx.reply(t(ctx).send);});
bot.action(/^q_(240p|360p|480p|720p|1080p)$/,async ctx=>{quality.set(ctx.chat.id,ctx.match[1]);await ctx.answerCbQuery();await processLink(ctx,pendingUrl.get(ctx.chat.id));});
async function processLink(ctx,url){
 if(!url) return;
 const id=String(ctx.chat.id);
 if(busy.has(id)) return ctx.reply(t(ctx).busy);
 if(busy.size >= maxConcurrentJobs) return ctx.reply('The bot is busy right now. Please try again shortly. / ربات در حال حاضر مشغول است؛ کمی بعد دوباره تلاش کن.');
 let safe, isYt;
 try {
   safe=assertSupportedUrl(url);
   const host=new URL(safe).hostname.replace(/^www\./,'');
   isYt=['youtube.com','m.youtube.com','youtu.be','music.youtube.com'].includes(host);
 } catch { return ctx.reply(t(ctx).bad); }
 if(isYt && !quality.has(ctx.chat.id)){
   pendingUrl.set(ctx.chat.id,safe);
   return ctx.reply(t(ctx).quality,Markup.inlineKeyboard([['240p','360p','480p','720p','1080p'].map(q=>Markup.button.callback(q,'q_'+q))]));
 }
 busy.add(id);
 let result;
 try{
   await ctx.reply(t(ctx).working);
   result=isYt ? await downloadYouTube(safe,quality.get(ctx.chat.id)||'720p',config) : await downloadSoundCloud(safe,config);
   await ctx.replyWithDocument({source:result.file,filename:path.basename(result.file)},{caption:t(ctx).done});
 }catch(e){await ctx.reply(t(ctx).fail+' '+String(e.message).slice(0,900));}
 finally{if(result) await result.cleanup().catch(()=>{});busy.delete(id);pendingUrl.delete(ctx.chat.id);quality.delete(ctx.chat.id);}
}
bot.on('text',async ctx=>{
 const value=ctx.message.text.trim();
 if(value.startsWith('/')) return;
 const selected=platform.get(ctx.chat.id);
 if(!selected) return ctx.reply(t(ctx).welcome,menu(ctx));
 try{
   const safe=assertSupportedUrl(value);
   const host=new URL(safe).hostname.replace(/^www\./,'');
   const isYt=['youtube.com','m.youtube.com','youtu.be','music.youtube.com'].includes(host);
   if((selected==='yt'&&!isYt)||(selected==='sc'&&isYt)) return ctx.reply(t(ctx).bad);
   await processLink(ctx,safe);
 }catch(e){return ctx.reply(t(ctx).bad);}
});
bot.catch(err=>console.error('Telegram bot error:',err.message));
bot.launch().then(()=>console.log('MelodyFetch is running.'));
process.once('SIGINT',()=>bot.stop('SIGINT'));
process.once('SIGTERM',()=>bot.stop('SIGTERM'));
