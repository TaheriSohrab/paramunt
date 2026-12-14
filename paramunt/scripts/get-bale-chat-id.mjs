import 'dotenv/config';

const token = process.env.BALE_BOT_TOKEN;
if (!token) {
  console.error('Set BALE_BOT_TOKEN in your server .env first.');
  process.exit(1);
}
const response = await fetch(`https://tapi.bale.ai/bot${token}/getUpdates`);
const data = await response.json();
if (!response.ok || data.ok === false) {
  console.error(data.description || 'Could not read Bale updates.');
  process.exit(1);
}
const updates = data.result || [];
const chats = [...new Map(updates.map((update) => update.message?.chat).filter(Boolean).map((chat) => [String(chat.id), chat])).values()];
if (!chats.length) {
  console.log('No chat found yet. Open your bot in Bale, send /start, then run this script again.');
} else {
  console.log('Recent chats (set the intended private chat id as BALE_CHAT_ID):');
  for (const chat of chats) console.log(JSON.stringify({ id: chat.id, type: chat.type, first_name: chat.first_name, username: chat.username }));
}
