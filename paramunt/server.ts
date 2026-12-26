import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import path from 'path';
import fs from 'fs/promises';
import { randomUUID, timingSafeEqual } from 'crypto';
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
const ordersFile = path.resolve(ordersDir, 'orders.json');
const ORDER_ID_RE = /^PM-\d{6,10}-[A-F0-9]{4}$/;
const BOT_USERNAME_RE = /^[A-Za-z0-9_]{3,64}$/;
const normalizeDigits = (value: string) => value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit))).replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));

const getBaleBotUsername = () => {
  const raw = (process.env.BALE_BOT_USERNAME || 'paramunt_bot').trim().replace(/^@/, '');
  return BOT_USERNAME_RE.test(raw) ? raw : 'paramunt_bot';
};
const isBaleWalletConfigured = () => Boolean(process.env.BALE_BOT_TOKEN?.trim() && process.env.BALE_PAYMENT_PROVIDER_TOKEN?.trim());
const isBaleGatewayConfigured = () => Boolean(process.env.BALE_PAY_API_KEY?.trim() && process.env.BALE_PAY_CREATE_URL?.trim());
const getBalePayMode = (): 'wallet' | 'gateway' | 'none' =>
  isBaleWalletConfigured() ? 'wallet' : isBaleGatewayConfigured() ? 'gateway' : 'none';
const isBalePayConfigured = () => getBalePayMode() !== 'none';
const isSafeHttpUrl = (value: string): boolean => {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};
const safeEqual = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
};

async function callBaleBotApi(method: string, payload: Record<string, any>): Promise<any> {
  const token = process.env.BALE_BOT_TOKEN?.trim();
  if (!token) throw new Error('BALE_BOT_TOKEN is not configured.');
  const response = await fetch(`https://tapi.bale.ai/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok || data?.ok === false) {
    throw new Error(data?.description || `Bale Bot API ${method} failed (${response.status})`);
  }
  return data.result;
}

function buildInvoiceFields(order: any) {
  const providerToken = process.env.BALE_PAYMENT_PROVIDER_TOKEN?.trim();
  if (!providerToken) throw new Error('BALE_PAYMENT_PROVIDER_TOKEN is not configured.');
  const itemSummary = order.items
    .map((item: any) => `${item.title} ×${item.quantity}`)
    .join('، ')
    .slice(0, 230);
  return {
    title: `سفارش ${order.id}`.slice(0, 32),
    description: itemSummary || `پرداخت سفارش ${order.id} فروشگاه پارامونت`,
    payload: order.id,
    provider_token: providerToken,
    prices: [{ label: 'مبلغ کل سفارش', amount: Math.round(Number(order.total)) }],
  };
}

async function inquireBaleWalletTransaction(transactionId: string): Promise<{ status: string; amount?: number; userID?: number } | null> {
  if (!transactionId || !process.env.BALE_BOT_TOKEN?.trim()) return null;
  const result = await callBaleBotApi('inquireTransaction', { transaction_id: transactionId });
  if (!result || typeof result !== 'object') return null;
  return {
    status: String(result.status || '').toLowerCase(),
    amount: result.amount != null ? Number(result.amount) : undefined,
    userID: result.userID != null ? Number(result.userID) : undefined,
  };
}

async function readOrders(): Promise<any[]> {
  try {
    const parsed = JSON.parse(await fs.readFile(ordersFile, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeOrders(orders: any[]): Promise<void> {
  await fs.mkdir(ordersDir, { recursive: true });
  await fs.writeFile(ordersFile, JSON.stringify(orders, null, 2), 'utf8');
}

function validateCustomerAndItems(customer: any, items: any, products: Awaited<ReturnType<typeof loadProducts>>) {
  if (!customer || !Array.isArray(items) || items.length === 0) {
    throw new Error('اطلاعات سفارش ناقص است.');
  }
  const required = ['firstName', 'lastName', 'phone', 'province', 'city', 'postalCode', 'address'];
  if (required.some((key) => typeof customer[key] !== 'string' || !customer[key].trim())) {
    throw new Error('لطفاً همه اطلاعات گیرنده را کامل وارد کنید.');
  }
  const cleanPhone = normalizeDigits(customer.phone).replace(/\s/g, '');
  const cleanPostalCode = normalizeDigits(customer.postalCode).replace(/\s/g, '');
  if (!/^09\d{9}$/.test(cleanPhone) || !/^\d{10}$/.test(cleanPostalCode)) {
    throw new Error('شماره موبایل یا کد پستی معتبر نیست.');
  }
  const normalizedItems = items.map((item: any) => {
    const product = products.find((entry) => entry.id === String(item.id));
    const quantity = Number(item.quantity);
    if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
      throw new Error('یکی از کالاهای سفارش معتبر نیست.');
    }
    return {
      id: product.id,
      code: product.code,
      title: product.title,
      details: product.details,
      size: product.size,
      description: product.description,
      quantity,
      unitPrice: Number(product.price),
    };
  });
  const total = normalizedItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  if (!Number.isFinite(total) || total <= 0) {
    throw new Error('مبلغ سفارش معتبر نیست.');
  }
  return {
    normalizedCustomer: {
      firstName: customer.firstName.trim(),
      lastName: customer.lastName.trim(),
      phone: cleanPhone,
      province: customer.province.trim(),
      city: customer.city.trim(),
      postalCode: cleanPostalCode,
      address: customer.address.trim(),
    },
    normalizedItems,
    total,
  };
}

function buildOrderMessage(order: any, headerLabel: string) {
  const itemLines = order.items
    .map((item: any) => `• ${[item.title, ...item.details, item.size && `سایز ${item.size}`].filter(Boolean).join(' - ')} | کد ${item.code} | ${item.quantity} عدد × ${Number(item.unitPrice).toLocaleString('fa-IR')} ریال`)
    .join('\n');
  return [
    `${headerLabel}: ${order.id}`,
    `نام: ${order.customer.firstName} ${order.customer.lastName}`,
    `موبایل: ${order.customer.phone}`,
    `استان/شهر: ${order.customer.province} / ${order.customer.city}`,
    `کد پستی: ${order.customer.postalCode}`,
    `آدرس: ${order.customer.address}`,
    'اقلام سفارش:',
    itemLines,
    `مبلغ کل: ${Number(order.total).toLocaleString('fa-IR')} ریال`,
    order.transactionId ? `شناسه تراکنش: ${order.transactionId}` : '',
  ].filter(Boolean).join('\n');
}

async function sendBaleTextMessage(text: string): Promise<'sent' | 'pending' | 'failed'> {
  const token = process.env.BALE_BOT_TOKEN;
  const chatId = process.env.BALE_CHAT_ID;
  if (!token || !chatId) return 'pending';
  try {
    const messageResponse = await fetch(`https://tapi.bale.ai/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    const messageResult: any = await messageResponse.json();
    if (!messageResponse.ok || messageResult.ok === false) {
      throw new Error(messageResult.description || 'Bale sendMessage failed');
    }
    return 'sent';
  } catch (error) {
    console.error('Bale text notification failed:', error);
    return 'failed';
  }
}

async function verifyBaleTransaction(transactionId: string, order: any): Promise<{ verified: boolean; amountMatches: boolean; reason?: string }> {
  const verifyUrl = process.env.BALE_PAY_VERIFY_URL?.trim();
  const apiKey = process.env.BALE_PAY_API_KEY?.trim();
  if (!verifyUrl || !apiKey || !isSafeHttpUrl(verifyUrl)) {
    return { verified: false, amountMatches: false, reason: 'verify_not_configured' };
  }
  const verifyRes = await fetch(verifyUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      transaction_id: transactionId,
      transactionId,
      order_id: order.id,
      amount: order.total,
    }),
  });
  const data: any = await verifyRes.json().catch(() => ({}));
  if (!verifyRes.ok) {
    return { verified: false, amountMatches: false, reason: data?.message || 'verify_request_failed' };
  }
  const remoteStatus = String(data?.status ?? data?.data?.status ?? '').toUpperCase();
  const isSuccess = data?.verified === true || data?.ok === true || ['SUCCESS', 'PAID', 'VERIFIED', 'COMPLETED'].includes(remoteStatus);
  const remoteAmount = data?.amount ?? data?.data?.amount;
  const amountMatches = remoteAmount == null ? true : Number(remoteAmount) === Number(order.total);
  return { verified: isSuccess && amountMatches, amountMatches, reason: isSuccess ? (amountMatches ? undefined : 'amount_mismatch') : 'payment_not_verified' };
}

function getCallbackUrl(req: express.Request, orderId: string): string {
  const configured = process.env.BALE_PAY_CALLBACK_URL?.trim();
  if (configured && isSafeHttpUrl(configured)) {
    const url = new URL(configured);
    if (!url.searchParams.has('orderId')) url.searchParams.set('orderId', orderId);
    return url.toString();
  }
  const base = process.env.APP_URL?.trim();
  if (base && isSafeHttpUrl(base)) {
    return `${base.replace(/\/$/, '')}/api/payment/callback?orderId=${encodeURIComponent(orderId)}`;
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).split(',')[0].trim();
  return `${proto}://${host}/api/payment/callback?orderId=${encodeURIComponent(orderId)}`;
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'paramunt-storefront' }));
app.get('/api/config', (_req, res) => res.json({
  payment: process.env.PAYMENT_CARD_NUMBER && process.env.PAYMENT_CARD_HOLDER
    ? { cardNumber: process.env.PAYMENT_CARD_NUMBER, holder: process.env.PAYMENT_CARD_HOLDER }
    : null,
  balePayEnabled: isBalePayConfigured(),
  balePayMode: getBalePayMode(),
  baleBotUsername: getBaleBotUsername(),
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
    if (typeof receiptDataUrl !== 'string') {
      return res.status(400).json({ error: 'اطلاعات سفارش یا تصویر رسید ناقص است.' });
    }
    const { normalizedCustomer, normalizedItems, total } = validateCustomerAndItems(customer, items, products);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(receiptType)) {
      return res.status(400).json({ error: 'فرمت تصویر رسید معتبر نیست.' });
    }
    const match = receiptDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match || match[1] !== receiptType) return res.status(400).json({ error: 'فایل رسید قابل پردازش نیست.' });
    const receiptBuffer = Buffer.from(match[2], 'base64');
    if (!receiptBuffer.length || receiptBuffer.length > 5 * 1024 * 1024) return res.status(400).json({ error: 'حجم تصویر رسید باید حداکثر ۵ مگابایت باشد.' });

    const orderId = `PM-${Date.now().toString().slice(-7)}-${randomUUID().slice(0, 4).toUpperCase()}`;
    const extension = receiptType === 'image/png' ? 'png' : receiptType === 'image/webp' ? 'webp' : 'jpg';
    const receiptFile = `${orderId}.${extension}`;
    const resolvedReceiptPath = path.resolve(receiptsDir, receiptFile);
    if (!resolvedReceiptPath.startsWith(receiptsDir + path.sep)) {
      return res.status(400).json({ error: 'مسیر فایل رسید معتبر نیست.' });
    }
    await fs.mkdir(receiptsDir, { recursive: true });
    await fs.writeFile(resolvedReceiptPath, receiptBuffer);

    const order = {
      id: orderId,
      createdAt: new Date().toISOString(),
      paymentMethod: 'card_to_card',
      paymentStatus: 'receipt_uploaded',
      customer: normalizedCustomer,
      items: normalizedItems,
      total,
      receiptFile,
      baleNotification: 'pending' as 'sent' | 'pending' | 'failed',
    };
    const savedOrders = await readOrders();
    savedOrders.push(order);
    await writeOrders(savedOrders);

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
        const photoResult: any = await photoResponse.json();
        if (!photoResponse.ok || photoResult.ok === false) throw new Error(photoResult.description || 'Bale sendPhoto failed');
        baleNotification = await sendBaleTextMessage(buildOrderMessage(order, '🛍 سفارش جدید (کارت‌به‌کارت)'));
      } catch (error) {
        console.error('Bale notification failed:', error);
        baleNotification = 'failed';
      }
    }
    order.baleNotification = baleNotification;
    await writeOrders(savedOrders);
    return res.json({ ok: true, orderId, baleNotification });
  } catch (error: any) {
    console.error('Order submission failed:', error);
    return res.status(400).json({ error: error?.message || 'ثبت سفارش با خطا روبه‌رو شد.' });
  }
});

app.post('/api/bale-pay/create', async (req, res) => {
  try {
    const mode = getBalePayMode();
    if (mode === 'none') {
      return res.status(503).json({
        error: 'پرداخت کیف پولی بله هنوز روی سرور فعال نشده است. لطفاً متغیرهای BALE_BOT_TOKEN و BALE_PAYMENT_PROVIDER_TOKEN را در تنظیمات سرور وارد کنید یا از روش کارت‌به‌کارت استفاده کنید.',
      });
    }

    const products = await loadProducts();
    const { customer, items } = req.body ?? {};
    const { normalizedCustomer, normalizedItems, total } = validateCustomerAndItems(customer, items, products);

    const orderId = `PM-${Date.now().toString().slice(-7)}-${randomUUID().slice(0, 4).toUpperCase()}`;

    const order = {
      id: orderId,
      createdAt: new Date().toISOString(),
      paymentMethod: mode === 'wallet' ? 'bale_wallet' : 'bale_pay',
      paymentStatus: 'pending',
      transactionId: '',
      customer: normalizedCustomer,
      items: normalizedItems,
      total,
      baleNotification: 'pending' as 'sent' | 'pending' | 'failed',
    };

    const savedOrders = await readOrders();
    savedOrders.push(order);
    await writeOrders(savedOrders);

    if (mode === 'wallet') {
      const botUsername = getBaleBotUsername();
      const botDeepLink = `https://ble.ir/${botUsername}?start=pay_${orderId}`;
      let invoiceParams: string | null = null;
      let directPaymentUrl: string | null = null;
      try {
        const result = await callBaleBotApi('createInvoiceLink', buildInvoiceFields(order));
        if (typeof result === 'string' && result.trim()) {
          invoiceParams = result.trim();
          if (isSafeHttpUrl(invoiceParams)) directPaymentUrl = invoiceParams;
        }
      } catch (err) {
        console.warn('Bale createInvoiceLink fallback to bot deep link:', err);
      }
      return res.json({
        ok: true,
        mode: 'wallet',
        orderId,
        total,
        invoiceParams,
        paymentUrl: directPaymentUrl,
        botDeepLink,
        botUsername,
      });
    }

    const apiKey = process.env.BALE_PAY_API_KEY!.trim();
    const createUrl = process.env.BALE_PAY_CREATE_URL!.trim();
    if (!isSafeHttpUrl(createUrl)) {
      return res.status(503).json({ error: 'آدرس درگاه پرداخت معتبر نیست.' });
    }
    const callbackUrl = getCallbackUrl(req, orderId);

    const gatewayResponse = await fetch(createUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        amount: total,
        order_id: orderId,
        description: `پرداخت سفارش ${orderId} - فروشگاه پارامونت`,
        callback_url: callbackUrl,
      }),
    });

    const gatewayData: any = await gatewayResponse.json().catch(() => ({}));
    const paymentUrl = gatewayData?.payment_url ?? gatewayData?.paymentUrl ?? gatewayData?.data?.payment_url ?? gatewayData?.url;
    const transactionId = gatewayData?.transaction_id ?? gatewayData?.transactionId ?? gatewayData?.data?.transaction_id ?? '';

    if (!gatewayResponse.ok || typeof paymentUrl !== 'string' || !isSafeHttpUrl(paymentUrl)) {
      order.paymentStatus = 'gateway_error';
      await writeOrders(savedOrders);
      console.error('BalePay create payment failed:', gatewayResponse.status, gatewayData);
      return res.status(502).json({ error: 'ایجاد لینک پرداخت در درگاه بله ناموفق بود. لطفاً دوباره تلاش کنید.' });
    }

    if (transactionId) order.transactionId = String(transactionId);
    await writeOrders(savedOrders);

    return res.json({ ok: true, mode: 'gateway', orderId, total, paymentUrl });
  } catch (error: any) {
    console.error('BalePay creation error:', error);
    return res.status(400).json({ error: error?.message || 'خطا در اتصال به درگاه پرداخت بله.' });
  }
});

// Official Bale Bot Webhook for @paramunt_bot wallet payments
app.post('/api/bale-bot/webhook', async (req, res) => {
  try {
    const webhookSecret = process.env.BALE_WEBHOOK_SECRET?.trim();
    if (webhookSecret) {
      const provided = String(
        req.headers['x-telegram-bot-api-secret-token'] ??
        req.headers['x-bale-secret-token'] ??
        req.query.secret ??
        ''
      ).trim();
      if (!provided || !safeEqual(provided, webhookSecret)) {
        return res.status(401).json({ ok: false, error: 'Unauthorized webhook' });
      }
    }

    const update = req.body ?? {};

    // 1. Pre-checkout confirmation before Bale debits the wallet
    if (update.pre_checkout_query) {
      const query = update.pre_checkout_query;
      const orderId = String(query.invoice_payload || '').trim();
      const totalAmount = Number(query.total_amount);
      const savedOrders = await readOrders();
      const order = ORDER_ID_RE.test(orderId) ? savedOrders.find((entry) => entry.id === orderId) : null;
      if (!order || order.paymentStatus === 'paid' || totalAmount !== Math.round(Number(order.total))) {
        await callBaleBotApi('answerPreCheckoutQuery', {
          pre_checkout_query_id: query.id,
          ok: false,
          error_message: !order ? 'سفارش یافت نشد.' : order.paymentStatus === 'paid' ? 'این سفارش قبلاً پرداخت شده است.' : 'مبلغ پرداخت با مبلغ سفارش مطابقت ندارد.',
        });
        return res.json({ ok: true });
      }
      await callBaleBotApi('answerPreCheckoutQuery', {
        pre_checkout_query_id: query.id,
        ok: true,
      });
      return res.json({ ok: true });
    }

    const message = update.message;
    if (!message) return res.json({ ok: true });

    // 2. Customer opened @paramunt_bot via deep link: /start pay_PM-...
    const text = typeof message.text === 'string' ? message.text.trim() : '';
    const startMatch = text.match(/^\/start\s+pay_(PM-\d{6,10}-[A-F0-9]{4})$/);
    if (startMatch && message.chat?.id != null) {
      const orderId = startMatch[1];
      const savedOrders = await readOrders();
      const order = savedOrders.find((entry) => entry.id === orderId);
      if (!order) {
        await callBaleBotApi('sendMessage', { chat_id: message.chat.id, text: 'سفارش مورد نظر پیدا نشد.' });
      } else if (order.paymentStatus === 'paid') {
        await callBaleBotApi('sendMessage', { chat_id: message.chat.id, text: `سفارش ${order.id} قبلاً با موفقیت پرداخت شده است.` });
      } else if (!isBaleWalletConfigured()) {
        await callBaleBotApi('sendMessage', { chat_id: message.chat.id, text: 'درگاه پرداخت کیف پولی در حال حاضر در دسترس نیست.' });
      } else {
        await callBaleBotApi('sendInvoice', {
          chat_id: message.chat.id,
          ...buildInvoiceFields(order),
        });
      }
      return res.json({ ok: true });
    }

    // 3. Final payment confirmation update from Bale
    if (message.successful_payment) {
      const sp = message.successful_payment;
      const orderId = String(sp.invoice_payload || '').trim();
      const txnId = String(sp.provider_payment_charge_id || sp.telegram_payment_charge_id || sp.transaction_id || '').trim();
      if (!ORDER_ID_RE.test(orderId)) return res.json({ ok: true });

      const savedOrders = await readOrders();
      const order = savedOrders.find((entry) => entry.id === orderId);
      if (!order || order.paymentStatus === 'paid') return res.json({ ok: true });

      let verified = Number(sp.total_amount) === Math.round(Number(order.total));
      if (verified && txnId) {
        try {
          const tx = await inquireBaleWalletTransaction(txnId);
          if (tx) {
            const amountOk = tx.amount == null ? true : Math.round(tx.amount) === Math.round(Number(order.total));
            verified = tx.status === 'paid' && amountOk;
          }
        } catch (err) {
          console.warn('Bale inquireTransaction check warning:', err);
          // For real transactions, fail closed if inquireTransaction rejects
          verified = false;
        }
      }

      order.transactionId = txnId || order.transactionId || '';
      if (!verified) {
        order.paymentStatus = 'pending_verification';
        order.updatedAt = new Date().toISOString();
        await writeOrders(savedOrders);
        return res.json({ ok: true });
      }

      order.paymentStatus = 'paid';
      order.paidAt = new Date().toISOString();
      order.baleNotification = await sendBaleTextMessage(buildOrderMessage(order, '💳 سفارش پرداخت‌شده (کیف پول بله)'));
      await writeOrders(savedOrders);
      if (message.chat?.id != null) {
        await callBaleBotApi('sendMessage', {
          chat_id: message.chat.id,
          text: `پرداخت سفارش ${order.id} با موفقیت تأیید شد. سپاس از خرید شما از پارامونت!`,
        }).catch(() => {});
      }
      return res.json({ ok: true });
    }

    return res.json({ ok: true });
  } catch (error) {
    console.error('Bale bot webhook error:', error);
    return res.status(500).json({ ok: false });
  }
});

async function handlePaymentCallback(req: express.Request, res: express.Response) {
  try {
    const source = req.method === 'GET' ? req.query : { ...req.query, ...(req.body ?? {}) };
    const rawOrderId = String(source.orderId ?? source.order_id ?? '').trim();
    const transactionId = String(source.transactionId ?? source.transaction_id ?? source.ref_id ?? '').trim();
    const rawStatus = String(source.status ?? '').toUpperCase();

    const webhookSecret = process.env.BALE_PAY_WEBHOOK_SECRET?.trim();
    if (webhookSecret) {
      const providedSecret = String(req.headers['x-bale-signature'] ?? req.headers['x-webhook-secret'] ?? source.secret ?? '').trim();
      if (!providedSecret || !safeEqual(providedSecret, webhookSecret)) {
        return req.method === 'GET'
          ? res.redirect('/?payment=failed&reason=unauthorized')
          : res.status(401).json({ ok: false, error: 'Invalid callback signature' });
      }
    }

    if (!ORDER_ID_RE.test(rawOrderId)) {
      return req.method === 'GET'
        ? res.redirect('/?payment=failed&reason=invalid_order')
        : res.status(400).json({ ok: false, error: 'Invalid orderId' });
    }

    const savedOrders = await readOrders();
    const order = savedOrders.find((entry) => entry.id === rawOrderId);
    if (!order) {
      return req.method === 'GET'
        ? res.redirect('/?payment=failed&reason=not_found')
        : res.status(404).json({ ok: false, error: 'Order not found' });
    }

    if (order.paymentStatus === 'paid') {
      return req.method === 'GET'
        ? res.redirect(`/?payment=success&orderId=${encodeURIComponent(order.id)}`)
        : res.status(200).json({ ok: true, orderId: order.id, status: 'paid' });
    }

    const effectiveTxnId = transactionId || String(order.transactionId || '');
    if (rawStatus !== 'SUCCESS' && rawStatus !== 'PAID' && rawStatus !== 'OK') {
      order.paymentStatus = 'failed';
      order.updatedAt = new Date().toISOString();
      await writeOrders(savedOrders);
      return req.method === 'GET'
        ? res.redirect(`/?payment=failed&orderId=${encodeURIComponent(order.id)}`)
        : res.status(400).json({ ok: false, orderId: order.id, status: 'failed' });
    }

    if (!effectiveTxnId) {
      order.paymentStatus = 'pending_verification';
      await writeOrders(savedOrders);
      return req.method === 'GET'
        ? res.redirect(`/?payment=pending&orderId=${encodeURIComponent(order.id)}`)
        : res.status(400).json({ ok: false, orderId: order.id, error: 'Missing transactionId' });
    }

    const verification = await verifyBaleTransaction(effectiveTxnId, order);
    if (!verification.verified) {
      console.warn('BalePay verification did not confirm payment:', order.id, verification.reason);
      order.paymentStatus = verification.reason === 'verify_not_configured' ? 'pending_verification' : 'failed';
      order.transactionId = effectiveTxnId;
      order.updatedAt = new Date().toISOString();
      await writeOrders(savedOrders);
      const queryState = verification.reason === 'verify_not_configured' ? 'pending' : 'failed';
      return req.method === 'GET'
        ? res.redirect(`/?payment=${queryState}&orderId=${encodeURIComponent(order.id)}`)
        : res.status(verification.reason === 'verify_not_configured' ? 503 : 400).json({
          ok: false,
          orderId: order.id,
          status: order.paymentStatus,
          error: verification.reason,
        });
    }

    order.paymentStatus = 'paid';
    order.transactionId = effectiveTxnId;
    order.paidAt = new Date().toISOString();
    order.baleNotification = await sendBaleTextMessage(buildOrderMessage(order, '💳 سفارش پرداخت‌شده (درگاه بله)'));
    await writeOrders(savedOrders);

    return req.method === 'GET'
      ? res.redirect(`/?payment=success&orderId=${encodeURIComponent(order.id)}`)
      : res.status(200).json({ ok: true, orderId: order.id, status: 'paid' });
  } catch (error) {
    console.error('Payment callback error:', error);
    return req.method === 'GET'
      ? res.redirect('/?payment=failed&reason=server_error')
      : res.status(500).json({ ok: false, error: 'Payment callback failed' });
  }
}

app.post('/api/payment/callback', handlePaymentCallback);
app.get('/api/payment/callback', handlePaymentCallback);

app.get('/api/orders/:orderId/payment-status', async (req, res) => {
  const orderId = String(req.params.orderId || '').trim();
  if (!ORDER_ID_RE.test(orderId)) {
    return res.status(400).json({ error: 'شماره سفارش معتبر نیست.' });
  }
  const savedOrders = await readOrders();
  const order = savedOrders.find((entry) => entry.id === orderId);
  if (!order) {
    return res.status(404).json({ error: 'سفارش پیدا نشد.' });
  }
  if (order.paymentMethod === 'bale_wallet' && order.paymentStatus !== 'paid' && order.transactionId) {
    try {
      const tx = await inquireBaleWalletTransaction(String(order.transactionId));
      if (tx && tx.status === 'paid' && (tx.amount == null || Math.round(tx.amount) === Math.round(Number(order.total)))) {
        order.paymentStatus = 'paid';
        order.paidAt = new Date().toISOString();
        order.baleNotification = await sendBaleTextMessage(buildOrderMessage(order, '💳 سفارش پرداخت‌شده (کیف پول بله)'));
        await writeOrders(savedOrders);
      }
    } catch (err) {
      console.warn('Status inquireTransaction check warning:', err);
    }
  }
  return res.json({
    ok: true,
    orderId: order.id,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    total: Number(order.total),
    transactionId: order.transactionId || '',
  });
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
  console.log(`paramunt storefront running at http://localhost:${PORT}`);
});
