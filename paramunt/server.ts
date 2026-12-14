import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import path from 'path';
import fs from 'fs/promises';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));

import { loadProducts } from './catalog.ts';
const ordersDir = path.resolve(__dirname, 'data/orders');
const receiptsDir = path.resolve(__dirname, 'data/receipts');
const normalizeDigits = (value: string) => value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'paramount-storefront' }));
app.get('/api/config', (_req, res) => res.json({
  payment: process.env.PAYMENT_CARD_NUMBER && process.env.PAYMENT_CARD_HOLDER
    ? { cardNumber: process.env.PAYMENT_CARD_NUMBER, holder: process.env.PAYMENT_CARD_HOLDER }
    : null,
}));

app.get('/api/products', async (_req, res) => {
  try { res.set('Cache-Control', 'no-store').json(await loadProducts()); }
  catch (e: any) { console.error(e); res.status(500).json({ error: e?.message || 'خواندن فایل اکسل ناموفق بود.' }); }
});
app.use('/pics', express.static(path.resolve(__dirname, 'public/pics'), { maxAge: '5m' }));

app.post('/api/orders', async (req, res) => {
  try {
    const products = await loadProducts();
    const { customer, items, receiptDataUrl, receiptName, receiptType } = req.body ?? {};
    if (!customer || !Array.isArray(items) || items.length === 0 || typeof receiptDataUrl !== 'string') {
      return res.status(400).json({ error: 'اطلاعات سفارش یا تصویر رسید ناقص است.' });
    }
    const required = ['firstName','lastName','phone','province','city','postalCode','address'];
    if (required.some((key) => typeof customer[key] !== 'string' || !customer[key].trim())) {
      return res.status(400).json({ error: 'لطفاً همه اطلاعات گیرنده را کامل وارد کنید.' });
    }
    if (!/^09\d{9}$/.test(normalizeDigits(customer.phone).replace(/\s/g, '')) || !/^\d{10}$/.test(normalizeDigits(customer.postalCode).replace(/\s/g, ''))) {
      return res.status(400).json({ error: 'شماره موبایل یا کد پستی معتبر نیست.' });
    }
    if (!['image/jpeg','image/png','image/webp'].includes(receiptType)) {
      return res.status(400).json({ error: 'فرمت تصویر رسید معتبر نیست.' });
    }
    const match = receiptDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match || match[1] !== receiptType) return res.status(400).json({ error: 'فایل رسید قابل پردازش نیست.' });
    const receiptBuffer = Buffer.from(match[2], 'base64');
    if (!receiptBuffer.length || receiptBuffer.length > 5 * 1024 * 1024) return res.status(400).json({ error: 'حجم تصویر رسید باید حداکثر ۵ مگابایت باشد.' });

    const normalizedItems = items.map((item:any) => {
      const product = products.find((entry) => entry.id === String(item.id));
      const quantity = Number(item.quantity);
      if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) throw new Error('یکی از کالاهای سفارش معتبر نیست.');
      return { id: product.id, code: product.code, title: product.title, details: product.details, size: product.size, description: product.description, quantity, unitPrice: Number(product.price) };
    });
    const total = normalizedItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const orderId = `PM-${Date.now().toString().slice(-7)}-${randomUUID().slice(0,4).toUpperCase()}`;
    const extension = receiptType === 'image/png' ? 'png' : receiptType === 'image/webp' ? 'webp' : 'jpg';
    const receiptFile = `${orderId}.${extension}`;
    await fs.mkdir(ordersDir, { recursive: true });
    await fs.mkdir(receiptsDir, { recursive: true });
    await fs.writeFile(path.join(receiptsDir, receiptFile), receiptBuffer);

    const order = {
      id: orderId, createdAt: new Date().toISOString(), customer: {
        firstName: customer.firstName.trim(), lastName: customer.lastName.trim(), phone: normalizeDigits(customer.phone).trim(),
        province: customer.province.trim(), city: customer.city.trim(), postalCode: normalizeDigits(customer.postalCode).trim(), address: customer.address.trim(),
      }, items: normalizedItems, total, receiptFile, baleNotification: 'pending',
    };
    const ordersFile = path.join(ordersDir, 'orders.json');
    let savedOrders:any[] = [];
    try { savedOrders = JSON.parse(await fs.readFile(ordersFile, 'utf8')); } catch { savedOrders = []; }
    savedOrders.push(order);
    await fs.writeFile(ordersFile, JSON.stringify(savedOrders, null, 2), 'utf8');

    let baleNotification: 'sent' | 'pending' | 'failed' = 'pending';
    const token = process.env.BALE_BOT_TOKEN;
    const chatId = process.env.BALE_CHAT_ID;
    if (token && chatId) {
      try {
        const caption = `رسید سفارش ${orderId} | ${order.customer.firstName} ${order.customer.lastName}`;
        const form = new FormData();
        form.append('chat_id', chatId);
        form.append('caption', caption);
        form.append('photo', new Blob([Uint8Array.from(receiptBuffer).buffer], { type: receiptType }), receiptName || receiptFile);
        const photoResponse = await fetch(`https://tapi.bale.ai/bot${token}/sendPhoto`, { method: 'POST', body: form });
        const photoResult:any = await photoResponse.json();
        if (!photoResponse.ok || photoResult.ok === false) throw new Error(photoResult.description || 'Bale sendPhoto failed');
        const itemLines = normalizedItems.map((item) => `• ${[item.title, ...item.details, item.size && `سایز ${item.size}`].filter(Boolean).join(' - ')} | کد ${item.code} | ${item.quantity} عدد × ${item.unitPrice.toLocaleString('fa-IR')} ریال`).join('\n');
        const message = [
          `🛍 سفارش جدید: ${orderId}`,
          `نام: ${order.customer.firstName} ${order.customer.lastName}`,
          `موبایل: ${order.customer.phone}`,
          `استان/شهر: ${order.customer.province} / ${order.customer.city}`,
          `کد پستی: ${order.customer.postalCode}`,
          `آدرس: ${order.customer.address}`,
          'اقلام سفارش:', itemLines,
          `مبلغ کل: ${total.toLocaleString('fa-IR')} ریال`,
        ].join('\n');
        const messageResponse = await fetch(`https://tapi.bale.ai/bot${token}/sendMessage`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chatId, text: message }),
        });
        const messageResult:any = await messageResponse.json();
        if (!messageResponse.ok || messageResult.ok === false) throw new Error(messageResult.description || 'Bale sendMessage failed');
        baleNotification = 'sent';
      } catch (error) {
        console.error('Bale notification failed:', error);
        baleNotification = 'failed';
      }
    }
    order.baleNotification = baleNotification;
    await fs.writeFile(ordersFile, JSON.stringify(savedOrders, null, 2), 'utf8');
    return res.json({ ok: true, orderId, baleNotification });
  } catch (error:any) {
    console.error('Order submission failed:', error);
    return res.status(400).json({ error: error?.message || 'ثبت سفارش با خطا روبه‌رو شد.' });
  }
});

if (process.env.NODE_ENV === 'production') {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath, { maxAge: '1h' }));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).end();
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(distPath, 'index.html'));
  });
} else {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Paramount storefront running at http://localhost:${PORT}`);
});
