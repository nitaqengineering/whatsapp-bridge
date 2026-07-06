/**
 * سيرفر جسر (Bridge) بسيط يربط واتساب (عن طريق مكتبة Baileys المجانية مفتوحة المصدر)
 * بجوجل شيتس عن طريق Google Apps Script.
 *
 * الاستخدام:
 *  1) npm install
 *  2) npm start
 *  3) هيظهر لك QR Code في التيرمينال -> امسحه من تطبيق واتساب (الرابطة > ربط جهاز)
 *     يفضّل تستخدم رقم مخصص للإشعارات مش رقمك الشخصي.
 *  4) بعد الربط، اعمل GET لـ /groups عشان تجيب أسماء وأرقام (JID) كل الجروبات اللي الرقم عضو فيها.
 *  5) انسخ الـ JID بتاع كل جروب حطه في شيت "اعدادات-المجموعات" في الجوجل شيت.
 *  6) بعد ما تعمل Deploy للسيرفر ده (Render / Railway) حط رابط السيرفر في متغيّر BRIDGE_URL في Code.gs
 */

const express = require('express');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const P = require('pino');

const app = express();
app.use(express.json());

let sock;

async function startSock() {
  const { state, saveCreds } = await useMultiFileAuthState('auth_info');
  sock = makeWASocket({
    auth: state,
    printQRInTerminal: true,
    logger: P({ level: 'silent' })
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === 'close') {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      console.log('الاتصال اتقفل، إعادة اتصال:', shouldReconnect);
      if (shouldReconnect) startSock();
    } else if (connection === 'open') {
      console.log('✅ الاتصال بواتساب تم بنجاح');
    }
  });
}

startSock();

// نقطة نهاية لإرسال رسالة: لرقم شخصي أو لجروب (JID ينتهي بـ @g.us)
app.post('/send', async (req, res) => {
  try {
    const { to, message } = req.body;
    if (!to || !message) return res.status(400).json({ error: 'محتاج to و message' });

    let jid = to;
    if (!jid.includes('@')) {
      // رقم شخصي عادي بالصيغة الدولية بدون +
      jid = `${jid}@s.whatsapp.net`;
    }

    await sock.sendMessage(jid, { text: message });
    res.json({ status: 'sent', to: jid });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

// نقطة نهاية لعرض كل الجروبات وأرقام الـ JID بتاعتها (تستخدمها مرة واحدة بس عشان تجيب الأرقام)
app.get('/groups', async (req, res) => {
  try {
    const groups = await sock.groupFetchAllParticipating();
    const list = Object.values(groups).map(g => ({ name: g.subject, jid: g.id }));
    res.json(list);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/', (req, res) => res.send('WhatsApp Bridge Server شغال ✅'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`السيرفر شغال على بورت ${PORT}`));
