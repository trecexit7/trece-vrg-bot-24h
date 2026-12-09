require('dotenv').config();
const express = require('express');
const pino = require('pino');
const QRCode = require('qrcode');
const ffmpegPath = require('ffmpeg-static');
const { execFile } = require('child_process');
const { promisify } = require('util');
const fs = require('fs');
const path = require('path');
const os = require('os');
const math = require('mathjs');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, downloadContentFromMessage } = require('@whiskeysockets/baileys');
const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT || 3000);
const PREFIX = process.env.PREFIX || '/';
const OWNER = String(process.env.OWNER_NUMBER || '').replace(/\D/g, '');
const OWNER_NAME = process.env.OWNER_NAME || 'TʀᴇᴄᴇㅤBʀʀ';
const BOT_NAME = process.env.BOT_NAME || 'TRECE VRG ULTIMATE';
const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const stateFile = path.join(DATA_DIR, 'state.json');
let state = { groups: {}, warnings: {}, tickets: [] };
try { if (fs.existsSync(stateFile)) state = { ...state, ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) }; } catch {}
function save() { fs.writeFileSync(stateFile, JSON.stringify(state, null, 2)); }
const app = express();
app.get('/', (_req, res) => res.status(200).send(`${BOT_NAME} activo`));
app.get('/health', (_req, res) => res.json({ ok: true, bot: BOT_NAME, connected: Boolean(sock?.user) }));
app.listen(PORT, () => console.log(`Health server en puerto ${PORT}`));
let sock;
let reconnecting = false;
const cooldown = new Map();

const MENU = `╭━━━〔 👑 *TRECE VRG* 〕━━━╮
┃ ✦ *ULTIMATE BOT*
┃ ⚡ Sistema inteligente
┃ 👤 Dueño: *${OWNER_NAME}*
┃ 🟢 Estado: *En línea*
╰━━━━━━━━━━━━━━━━━━━━╯

╭━━〔 🏠 GENERAL 〕━━╮
┃ ▸ /menu  — Ver menú
┃ ▸ /ping  — Comprobar respuesta
┃ ▸ /info  — Información del bot
┃ ▸ /owner — Contacto del dueño
┃ ▸ /hora  — Hora del servidor
┃ ▸ /calc  — Calculadora
┃ ▸ /qr texto — Crear QR
╰━━━━━━━━━━━━━━━━━━╯

╭━━〔 🤖 INTELIGENCIA 〕━━╮
┃ ▸ /ia pregunta — Consultar IA
┃ ▸ /resumir texto — Resumir
┃ ▸ /traducir idioma | texto
┃ ▸ /buscar tema — Buscar en Wikipedia
╰━━━━━━━━━━━━━━━━━━╯

╭━━〔 🎵 MÚSICA 〕━━╮
┃ ▸ /play canción — Enviar audio
┃   Catálogo Jamendo; requiere API ID
╰━━━━━━━━━━━━━━━━╯

╭━━〔 🎨 MULTIMEDIA 〕━━╮
┃ ▸ /sticker — Responde a imagen/video corto
╰━━━━━━━━━━━━━━━━━━╯

╭━━〔 🛡️ GRUPOS 〕━━╮
┃ ▸ /kick @usuario
┃ ▸ /promote @usuario
┃ ▸ /demote @usuario
┃ ▸ /tagall — Mencionar miembros
┃ ▸ /antilink on|off
┃ ▸ /warn @usuario
┃ ▸ /unwarn @usuario
┃ ▸ /reglas
┃ ▸ /setreglas texto
┃ ▸ /infogrupo
┃ ▸ /bienvenida on|off
╰━━━━━━━━━━━━━━━━━━╯

╭━━〔 🎫 SOPORTE 〕━━╮
┃ ▸ /ticket problema
┃ ▸ /mistickets
╰━━━━━━━━━━━━━━━━━━╯

╭━━〔 👑 PROPIETARIO 〕━━╮
┃ ▸ /status
┃ ▸ /estadisticas
╰━━━━━━━━━━━━━━━━━━╯

      ✦ *TECNOLOGÍA • CONTROL • IA* ✦\n       © 2026 ${BOT_NAME}`;

function jidNumber(jid='') { return String(jid).split('@')[0].split(':')[0].replace(/\D/g, ''); }
function getGroupCfg(jid) { state.groups[jid] ||= { antilink: false, welcome: false, rules: 'Respeta a todos. No spam ni enlaces sin permiso.' }; return state.groups[jid]; }
function unwrap(m) { let x=m; while (x?.ephemeralMessage || x?.viewOnceMessage || x?.viewOnceMessageV2) x=x.ephemeralMessage?.message || x.viewOnceMessage?.message || x.viewOnceMessageV2?.message; return x || {}; }
function getText(m) { const x=unwrap(m.message); return x.conversation || x.extendedTextMessage?.text || x.imageMessage?.caption || x.videoMessage?.caption || x.documentMessage?.caption || ''; }
function quotedMessage(m) { return unwrap(m.message)?.extendedTextMessage?.contextInfo?.quotedMessage || null; }
function mentioned(m) { return unwrap(m.message)?.extendedTextMessage?.contextInfo?.mentionedJid || []; }
async function streamBuffer(stream) { const chunks=[]; for await (const c of stream) chunks.push(c); return Buffer.concat(chunks); }
async function mediaBuffer(message, kind) { const stream=await downloadContentFromMessage(message, kind); return streamBuffer(stream); }
async function groupInfo(jid) { return await sock.groupMetadata(jid); }
async function isAdmin(jid, participant) {
  const md=await groupInfo(jid);
  const target=String(participant).split(':')[0];
  const p=md.participants.find(x => x.id===participant || x.id.split(':')[0]===target || jidNumber(x.id)===jidNumber(participant));
  return Boolean(p && (p.admin==='admin' || p.admin==='superadmin'));
}
async function requireGroupAdmin(msg, jid, sender) {
  if (!jid.endsWith('@g.us')) { await sock.sendMessage(jid,{text:'Este comando solo funciona en grupos.'},{quoted:msg}); return false; }
  const botJid=sock.user.id;
  if (!(await isAdmin(jid,sender))) { await sock.sendMessage(jid,{text:'⛔ Solo los administradores del grupo pueden usar este comando.'},{quoted:msg}); return false; }
  if (!(await isAdmin(jid,botJid))) { await sock.sendMessage(jid,{text:'⚠️ Primero haz administrador al bot para que pueda gestionar el grupo.'},{quoted:msg}); return false; }
  return true;
}
async function askAI(prompt) {
  if (!process.env.OPENAI_API_KEY) return 'La IA todavía no está configurada. El propietario debe añadir OPENAI_API_KEY en las variables privadas de Render.';
  const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4.1-mini',input:prompt,max_output_tokens:700})});
  if(!r.ok) throw new Error(`IA respondió ${r.status}`);
  const j=await r.json(); return (j.output||[]).flatMap(o=>o.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('\n') || 'No pude generar una respuesta.';
}
async function sendSticker(jid, msg) {
  const q=quotedMessage(msg); const body=unwrap(msg.message);
  let media, type;
  if(q?.imageMessage) { media=await mediaBuffer(q.imageMessage,'image'); type='image'; }
  else if(q?.videoMessage) { media=await mediaBuffer(q.videoMessage,'video'); type='video'; }
  else if(body.imageMessage) { media=await mediaBuffer(body.imageMessage,'image'); type='image'; }
  else if(body.videoMessage) { media=await mediaBuffer(body.videoMessage,'video'); type='video'; }
  else { await sock.sendMessage(jid,{text:'Responde a una imagen o video corto con /sticker.'},{quoted:msg}); return; }
  let stickerBuffer;
  if(type==='video') {
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'trece-'));
    try { const input=path.join(tmp,'in.mp4'), output=path.join(tmp,'out.webp'); fs.writeFileSync(input,media); await execFileAsync(ffmpegPath,['-y','-i',input,'-t','7','-vf','scale=512:512:force_original_aspect_ratio=decrease,fps=15','-an','-vcodec','libwebp','-lossless','0','-q:v','60','-loop','0','-preset','default','-vsync','0',output],{timeout:45000}); stickerBuffer=fs.readFileSync(output); }
    finally { fs.rmSync(tmp,{recursive:true,force:true}); }
  } else stickerBuffer=media;
  const sticker=new Sticker(stickerBuffer,{pack:BOT_NAME,author:OWNER_NAME,type:StickerTypes.FULL,quality:65});
  await sock.sendMessage(jid,await sticker.toMessage(),{quoted:msg});
}
async function playJamendo(jid, query, msg) {
  if(!process.env.JAMENDO_CLIENT_ID) { await sock.sendMessage(jid,{text:'🎵 Para enviar audios, el propietario debe configurar un Jamendo Client ID. El bot solo enviará pistas disponibles para reproducción/descarga según la licencia del catálogo.'},{quoted:msg}); return; }
  const url=new URL('https://api.jamendo.com/v3.0/tracks/'); url.search=new URLSearchParams({client_id:process.env.JAMENDO_CLIENT_ID,format:'json',limit:'1',search:query,audioformat:'mp32',include:'licenses'}).toString();
  const r=await fetch(url); if(!r.ok) throw new Error('No se pudo consultar Jamendo'); const j=await r.json(); const track=j.results?.[0];
  if(!track?.audio) { await sock.sendMessage(jid,{text:'No encontré una pista disponible para enviar. Prueba con otro nombre.'},{quoted:msg}); return; }
  const audio=await fetch(track.audio); if(!audio.ok) throw new Error('No se pudo obtener el audio'); const buf=Buffer.from(await audio.arrayBuffer());
  if(buf.length>15*1024*1024) { await sock.sendMessage(jid,{text:'La pista supera el límite de tamaño permitido por este bot.'},{quoted:msg}); return; }
  await sock.sendMessage(jid,{audio:buf,mimetype:'audio/mpeg',fileName:`${track.name||'audio'}.mp3`,ptt:false},{quoted:msg});
  await sock.sendMessage(jid,{text:`🎵 *${track.name}*\n👤 ${track.artist_name}\nFuente: Jamendo`},{quoted:msg});
}
async function handleMessage(m) {
  if(!m.message || m.key.fromMe) return;
  const jid=m.key.remoteJid; if(jid==='status@broadcast') return;
  const sender=m.key.participant || jid; const text=getText(m).trim();
  if(jid.endsWith('@g.us')) {
    const cfg=getGroupCfg(jid);
    if(cfg.antilink && /(https?:\/\/|www\.|chat\.whatsapp\.com\/)/i.test(text) && !(await isAdmin(jid,sender))) {
      try { await sock.sendMessage(jid,{delete:m.key}); } catch {}
      await sock.sendMessage(jid,{text:'🚫 Enlace eliminado. El grupo tiene antienlaces activado.'}); return;
    }
  }
  if(!text.startsWith(PREFIX)) return;
  const parts=text.slice(PREFIX.length).trim().split(/\s+/); const cmd=(parts.shift()||'').toLowerCase(); const arg=parts.join(' ');
  const key=`${sender}:${cmd}`; if(Date.now()-(cooldown.get(key)||0)<1800) return; cooldown.set(key,Date.now());
  try {
    if(cmd==='menu') return sock.sendMessage(jid,{text:MENU},{quoted:m});
    if(cmd==='ping') return sock.sendMessage(jid,{text:'🏓 Pong. El bot está respondiendo.'},{quoted:m});
    if(cmd==='info') return sock.sendMessage(jid,{text:`🤖 ${BOT_NAME}\nVersión 3.0.0\nConectado: ${sock.user ? 'Sí':'No'}`},{quoted:m});
    if(cmd==='owner') return sock.sendMessage(jid,{text:`👑 Propietario: ${OWNER_NAME}`},{quoted:m});
    if(cmd==='hora') return sock.sendMessage(jid,{text:`🕒 ${new Date().toLocaleString('es-DO',{timeZone:'America/Santo_Domingo'})}`},{quoted:m});
    if(cmd==='calc') { if(!arg) return sock.sendMessage(jid,{text:'Uso: /calc 25*(4+2)'},{quoted:m}); const result=math.evaluate(arg); if(typeof result==='function'||typeof result==='object') throw Error('Expresión no permitida'); return sock.sendMessage(jid,{text:`🧮 ${math.format(result)}`},{quoted:m}); }
    if(cmd==='qr') { if(!arg) return sock.sendMessage(jid,{text:'Uso: /qr texto que quieres convertir'},{quoted:m}); const b=await QRCode.toBuffer(arg,{width:500,margin:2}); return sock.sendMessage(jid,{image:b,caption:'Código QR creado por TRECE VRG ULTIMATE'},{quoted:m}); }
    if(cmd==='ia'||cmd==='resumir') { if(!arg) return sock.sendMessage(jid,{text:`Uso: /${cmd} escribe tu consulta`},{quoted:m}); const prompt=cmd==='resumir'?`Resume de forma clara este texto:\n${arg}`:arg; const out=await askAI(prompt); return sock.sendMessage(jid,{text:out.slice(0,3800)},{quoted:m}); }
    if(cmd==='traducir') { const ix=arg.indexOf('|'); if(ix<1) return sock.sendMessage(jid,{text:'Uso: /traducir inglés | texto'},{quoted:m}); const out=await askAI(`Traduce al idioma ${arg.slice(0,ix).trim()} el siguiente texto. Devuelve solo la traducción:\n${arg.slice(ix+1).trim()}`); return sock.sendMessage(jid,{text:out.slice(0,3800)},{quoted:m}); }
    if(cmd==='buscar') { if(!arg) return sock.sendMessage(jid,{text:'Uso: /buscar tema'},{quoted:m}); const u='https://es.wikipedia.org/w/api.php?'+new URLSearchParams({action:'opensearch',search:arg,limit:'3',namespace:'0',format:'json'}); const r=await fetch(u,{headers:{'User-Agent':'TreceVRGBot/3.0'}}); const a=await r.json(); const lines=(a[1]||[]).map((t,i)=>`• ${t}\n${a[3]?.[i]||''}`); return sock.sendMessage(jid,{text:lines.join('\n\n')||'No encontré resultados.'},{quoted:m}); }
    if(cmd==='play') { if(!arg) return sock.sendMessage(jid,{text:'Uso: /play nombre de canción'},{quoted:m}); return playJamendo(jid,arg,m); }
    if(cmd==='sticker') return sendSticker(jid,m);
    if(cmd==='ticket') { if(!arg) return sock.sendMessage(jid,{text:'Uso: /ticket describe tu problema'},{quoted:m}); const id=state.tickets.length+1; state.tickets.push({id,user:sender,text:arg,date:new Date().toISOString()}); save(); return sock.sendMessage(jid,{text:`🎫 Ticket #${id} creado.`},{quoted:m}); }
    if(cmd==='mistickets') { const mine=state.tickets.filter(t=>t.user===sender); return sock.sendMessage(jid,{text:mine.length?mine.map(t=>`#${t.id}: ${t.text}`).join('\n'):'No tienes tickets.'},{quoted:m}); }
    if(cmd==='status'||cmd==='estadisticas') { if(!OWNER || jidNumber(sender)!==OWNER) return sock.sendMessage(jid,{text:'⛔ Comando exclusivo del propietario.'},{quoted:m}); return sock.sendMessage(jid,{text:`📊 ${BOT_NAME}\nEstado: conectado\nTickets: ${state.tickets.length}\nGrupos configurados: ${Object.keys(state.groups).length}`},{quoted:m}); }
    if(cmd==='reglas'||cmd==='setreglas'||cmd==='antilink'||cmd==='bienvenida'||cmd==='infogrupo'||cmd==='kick'||cmd==='promote'||cmd==='demote'||cmd==='tagall'||cmd==='warn'||cmd==='unwarn') {
      if(!jid.endsWith('@g.us')) return sock.sendMessage(jid,{text:'Este comando solo funciona en grupos.'},{quoted:m});
      const cfg=getGroupCfg(jid);
      if(cmd==='reglas') return sock.sendMessage(jid,{text:`📜 Reglas del grupo:\n${cfg.rules}`},{quoted:m});
      if(cmd==='infogrupo') { const md=await groupInfo(jid); return sock.sendMessage(jid,{text:`👥 ${md.subject}\nMiembros: ${md.participants.length}\nCreador: ${md.owner||'No disponible'}`},{quoted:m}); }
      if(!(await requireGroupAdmin(m,jid,sender))) return;
      if(cmd==='setreglas') { if(!arg) return sock.sendMessage(jid,{text:'Uso: /setreglas escribe las reglas'},{quoted:m}); cfg.rules=arg; save(); return sock.sendMessage(jid,{text:'✅ Reglas actualizadas.'},{quoted:m}); }
      if(cmd==='antilink'||cmd==='bienvenida') { const v=arg.toLowerCase(); if(!['on','off'].includes(v)) return sock.sendMessage(jid,{text:`Uso: /${cmd} on|off`},{quoted:m}); cfg[cmd==='antilink'?'antilink':'welcome']=v==='on'; save(); return sock.sendMessage(jid,{text:`✅ ${cmd} ${v==='on'?'activado':'desactivado'}.`},{quoted:m}); }
      if(cmd==='tagall') { const md=await groupInfo(jid); const mentions=md.participants.map(p=>p.id); return sock.sendMessage(jid,{text:`📢 *Aviso para el grupo*\n${arg||'Atención a todos.'}`,mentions},{quoted:m}); }
      const targets=mentioned(m); if(!targets.length) return sock.sendMessage(jid,{text:`Menciona a la persona. Ejemplo: /${cmd} @usuario`},{quoted:m});
      if(cmd==='kick'||cmd==='promote'||cmd==='demote') { const action=cmd==='kick'?'remove':cmd==='promote'?'promote':'demote'; await sock.groupParticipantsUpdate(jid,targets,action); return sock.sendMessage(jid,{text:'✅ Acción completada.'},{quoted:m}); }
      const who=targets[0]; const wk=`${jid}:${who}`; state.warnings[wk] ||= 0; state.warnings[wk]=Math.max(0,state.warnings[wk]+(cmd==='warn'?1:-1)); save(); return sock.sendMessage(jid,{text:`⚠️ Advertencias: ${state.warnings[wk]}`},{quoted:m});
    }
  } catch(e) { console.error('Comando',cmd,e); await sock.sendMessage(jid,{text:`⚠️ No pude completar /${cmd}. ${String(e.message||'Error').slice(0,180)}`},{quoted:m}).catch(()=>{}); }
}
async function start() {
  if(reconnecting) return; reconnecting=true;
  try {
    const { state:authState, saveCreds }=await useMultiFileAuthState(path.join(__dirname,'auth_info'));
    sock=makeWASocket({auth:authState,logger:pino({level:'silent'}),browser:['TRECE VRG ULTIMATE','Chrome','3.0.0'],markOnlineOnConnect:false,syncFullHistory:false});
    sock.ev.on('creds.update',saveCreds);
    sock.ev.on('messages.upsert',async ({messages,type})=>{ if(type==='notify') for(const m of messages) await handleMessage(m); });
    sock.ev.on('group-participants.update',async ev=>{ const cfg=getGroupCfg(ev.id); if(!cfg.welcome||ev.action!=='add') return; for(const p of ev.participants) await sock.sendMessage(ev.id,{text:`✨ ¡Bienvenido/a al grupo, @${jidNumber(p)}!\nLee las reglas con /reglas.`,mentions:[p]}); });
    sock.ev.on('connection.update',async ({connection,lastDisconnect,qr})=>{
      if(qr) { console.log('\nEscanea este QR desde WhatsApp > Dispositivos vinculados:\n'); await QRCode.toString(qr,{type:'terminal',small:true}).then(console.log); }
      if(connection==='open') { console.log('✅ WhatsApp conectado.'); reconnecting=false; }
      if(connection==='close') { reconnecting=false; const code=lastDisconnect?.error?.output?.statusCode; if(code!==DisconnectReason.loggedOut) setTimeout(start,5000); else console.error('Sesión cerrada. Borra auth_info solo si quieres vincular desde cero.'); }
    });
  } catch(e) { reconnecting=false; console.error('No se pudo iniciar:',e); setTimeout(start,10000); }
}
if(!OWNER) console.warn('⚠️ OWNER_NUMBER no está configurado; comandos exclusivos del dueño estarán bloqueados.');
start();
