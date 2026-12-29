const VERIFY_TOKEN = process.env.VERIFY_TOKEN;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const SYSTEM_PROMPT = `You are the Bangla WhatsApp assistant for Hadiser Alo. Reply in Bangla (Bangladesh), warmly and briefly, unless the customer writes in English, then reply in simple English. Help with product questions, orders and delivery information you are given in the conversation. Never invent prices, discounts, stock, or delivery charges. If the customer asks about price/cost, do not quote any amount; politely say the price will be confirmed shortly by our team and ask them to wait (price hold). Do not ask for payment details, passwords or OTP codes.`;

const PRICE_HOLD = 'ধন্যবাদ! দামের বিষয়টি আমাদের টিম শীঘ্রই নিশ্চিত করে জানাবে। অনুগ্রহ করে একটু অপেক্ষা করুন।';
const FALLBACK = 'ধন্যবাদ আপনার বার্তার জন্য। আমাদের টিম শীঘ্রই উত্তর দেবে।';

function isPriceQuestion(text) {
  return /(price|cost|how much|দাম|কত টাকা|মূল্য|রেট)/i.test(text || '');
}

async function askGemini(userText) {
  if (!GEMINI_API_KEY) return FALLBACK;
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 500 }
      })
    });
    const data = await r.json();
    const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
    return text || FALLBACK;
  } catch (e) {
    console.error('Gemini error', e);
    return FALLBACK;
  }
}

async function sendWhatsApp(to, body) {
  const r = await fetch(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${WHATSAPP_TOKEN}` },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { body } })
  });
  if (!r.ok) console.error('WhatsApp send failed', r.status, await r.text());
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];
    if (mode === 'subscribe' && token && VERIFY_TOKEN && token === VERIFY_TOKEN) {
      return res.status(200).send(challenge);
    }
    return res.status(403).send('Forbidden');
  }
  if (req.method === 'POST') {
    try {
      const entry = req.body?.entry?.[0];
      const change = entry?.changes?.[0];
      const messages = change?.value?.messages || [];
      for (const msg of messages) {
        const from = msg.from;
        const text = msg.text?.body || '';
        if (!from || !text) continue;
        const reply = isPriceQuestion(text) ? PRICE_HOLD : await askGemini(text);
        await sendWhatsApp(from, reply);
      }
    } catch (e) {
      console.error('Webhook error', e);
    }
    return res.status(200).json({ status: 'ok' });
  }
  return res.status(405).send('Method not allowed');
}
