import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Search, ShoppingBag, Plus, Minus, X, ArrowLeft, ArrowRight, Check,
  UploadCloud, Trash2, ShieldCheck, PackageCheck,
  Truck, Headset, Menu, SlidersHorizontal, Shirt,
  CreditCard, MapPin, Phone, User, Copy, CheckCircle2, AlertCircle, Info, Sparkles
} from 'lucide-react';

type SheetProduct = { id: string; code: string; description: string; title: string; details: string[]; size: string; image: string; price: number; category: string };
type Product = SheetProduct;
type CartLine = { product: Product; quantity: number };
type Customer = { firstName: string; lastName: string; phone: string; province: string; city: string; postalCode: string; address: string };
const rial = (n: number) => `${Math.round(n).toLocaleString('fa-IR')} ریال`;
const digits = (s: string) => s.replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));

function ProductImage({ product, className = '' }: { product: Product; className?: string }) {
  const [failed, setFailed] = useState(false);
  return <div className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-stone-100 to-stone-200 ${className}`}>
    {!failed ? <img src={`/pics/${encodeURIComponent(product.image)}`} alt={product.description} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" /> :
      <div className="flex flex-col items-center gap-2 text-stone-400"><Shirt size={42} strokeWidth={1.2}/><span className="text-[11px] font-medium">تصویر کالا</span><span className="text-[10px]">{product.code}</span></div>}
  </div>;
}

const COLOR_MAP: Record<string,string> = { 'مشکی':'#1c1917','زرشکی':'#7a1f2b','قهوه ای':'#6b4a35','قهوه‌ای':'#6b4a35','استخوانی':'#efe8d8','طوسی':'#8c8f94','سرمه ای':'#1f2a44','سرمه‌ای':'#1f2a44','سفید':'#ffffff','کرم':'#e8dcbc','کله غازی':'#1f5b57','سبز':'#3f7d4e','آبی':'#2f5fa8','قرمز':'#c0392b','شیری':'#f3ead8','نوک مدادی':'#4a4d52' };
const swatch = (name: string) => { const k = Object.keys(COLOR_MAP).find(k => name.includes(k)); return k ? COLOR_MAP[k] : null; };
const marqueeItems = ['بافت‌های نرم و باکیفیت','رنگ‌بندی متنوع','سایزبندی کامل','ثبت سفارش آنلاین','پشتیبانی فروش'];

function Reveal({ children, i = 0 }: { children: React.ReactNode; i?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add('in'); io.disconnect(); } }, { threshold: .08, rootMargin: '0px 0px -40px 0px' });
    io.observe(el); return () => io.disconnect();
  }, []);
  return <div ref={ref} className="reveal h-full" style={{ transitionDelay: `${(i % 4) * 70}ms` }}>{children}</div>;
}

function TiltCard({ children, onOpen, label }: { children: React.ReactNode; onOpen: () => void; label: string }) {
  const ref = useRef<HTMLElement>(null);
  const move = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse' || !ref.current) return;
    const r = ref.current.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    ref.current.style.setProperty('--ry', `${(x - .5) * 10}deg`); ref.current.style.setProperty('--rx', `${(.5 - y) * 10}deg`);
    ref.current.style.setProperty('--gx', `${x * 100}%`); ref.current.style.setProperty('--gy', `${y * 100}%`);
  };
  const leave = () => { ref.current?.style.setProperty('--rx', '0deg'); ref.current?.style.setProperty('--ry', '0deg'); };
  return <article ref={ref} role="button" tabIndex={0} aria-label={`مشاهده ${label}`} onClick={onOpen} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }} onPointerMove={move} onPointerLeave={leave} className="tilt group cursor-pointer bg-white rounded-[28px] p-2 border border-white shadow-[0_2px_12px_rgba(28,25,23,.05)] h-full">{children}</article>;
}

function AppContent() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loadState, setLoadState] = useState<'loading'|'ok'|'error'>('loading');
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState<Product | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('default');
  const [cart, setCart] = useState<CartLine[]>(() => { try { return JSON.parse(localStorage.getItem('paramount_cart') || '[]'); } catch { return []; } });
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [toast, setToastState] = useState<{id:number;msg:string;kind:'ok'|'error'|'warn'}|null>(null);
  const toastTimer = useRef<number>(0);
  const setToast = (msg: string) => {
    window.clearTimeout(toastTimer.current);
    if (!msg) { setToastState(null); return; }
    const kind = /ناموفق|فقط تصویر|حجم/.test(msg) ? 'error' : /نیاز به بررسی/.test(msg) ? 'warn' : 'ok';
    setToastState({ id: Date.now(), msg, kind });
    toastTimer.current = window.setTimeout(() => setToastState(null), 2600);
  };
  const [copied, setCopied] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [baleStatus, setBaleStatus] = useState('');
  const [activeCategory, setActiveCategory] = useState('همه محصولات');
  const [customer, setCustomer] = useState<Customer>({ firstName:'', lastName:'', phone:'', province:'', city:'', postalCode:'', address:'' });
  const [step, setStep] = useState(1);
  const [receipt, setReceipt] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState('');
  const [orderDone, setOrderDone] = useState(false);
  const [orderNumber, setOrderNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [paymentInfo, setPaymentInfo] = useState<{cardNumber:string;holder:string}|null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { localStorage.setItem('paramount_cart', JSON.stringify(cart)); }, [cart]);
  useEffect(() => {
    fetch('/api/products').then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error || 'خطا در دریافت محصولات'); setProducts(d); setLoadState('ok'); })
      .catch(e => { setLoadError(e?.message || 'خطا در دریافت محصولات'); setLoadState('error'); });
  }, []);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelected(null); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);
  useEffect(() => { fetch('/api/config').then(r => r.ok ? r.json() : null).then(data => setPaymentInfo(data?.payment || null)).catch(() => setPaymentInfo(null)); }, []);
  useEffect(() => {
    if (!products.length) return;
    const byId = new Map(products.map(product => [product.id, product]));
    setCart(current => current.map(line => ({ ...line, product: byId.get(line.product.id) || line.product })));
  }, [products]);


  const cartBtnRef = useRef<HTMLButtonElement>(null);
  const modalImgRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [ind, setInd] = useState({ left: 0, width: 0 });
  useEffect(() => {
    const onScroll = () => { const h = document.documentElement; const p = h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight); progressRef.current?.style.setProperty('transform', `scaleX(${Math.min(1, p)})`); };
    window.addEventListener('scroll', onScroll, { passive: true }); return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const fly = (src: HTMLElement | null) => {
    const dst = cartBtnRef.current;
    if (!src || !dst || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = src.getBoundingClientRect(), b = dst.getBoundingClientRect();
    const el = src.cloneNode(true) as HTMLElement; el.removeAttribute('id');
    el.style.cssText = `position:fixed;z-index:120;pointer-events:none;margin:0;left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px;border-radius:26px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.35)`;
    document.body.appendChild(el);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    el.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx * .6}px,${dy * .3 - 40}px) scale(.35)`, opacity: .9, offset: .55 }, { transform: `translate(${dx}px,${dy}px) scale(.04)`, opacity: .2 }], { duration: 750, easing: 'cubic-bezier(.5,0,.2,1)' }).onfinish = () => el.remove();
  };
  const filtered = useMemo(() => {
    let list = products.filter(p => `${p.code} ${p.description}`.toLocaleLowerCase('fa').includes(search.trim().toLocaleLowerCase('fa')));
    if (activeCategory !== 'همه محصولات') list = list.filter(p => p.category === activeCategory);
    if (sort === 'price-asc') list = [...list].sort((a,b) => (a.price ?? Infinity)-(b.price ?? Infinity));
    if (sort === 'price-desc') list = [...list].sort((a,b) => (b.price ?? -1)-(a.price ?? -1));
    return list;
  }, [products, search, sort, activeCategory]);
  const categories = useMemo(() => ['همه محصولات', ...Array.from(new Set(products.map(p=>p.category)))], [products]);
  const cartCount = cart.reduce((n,l)=>n+l.quantity,0);
  const subtotal = cart.reduce((n,l)=>n+(l.product.price || 0)*l.quantity,0);
  const hasUnknownPrice = cart.some(l => !Number.isFinite(l.product.price) || l.product.price <= 0);
  useLayoutEffect(() => {
    const update = () => { const el = tabRefs.current[activeCategory]; if (el) setInd({ left: el.offsetLeft, width: el.offsetWidth }); };
    update(); (document as any).fonts?.ready?.then(update); window.addEventListener('resize', update); return () => window.removeEventListener('resize', update);
  }, [activeCategory, categories, loadState]);
  const heroProducts = products.slice(0, 3);
  const minPrice = products.length ? Math.min(...products.map(p => p.price)) : 0;
  const add = (product: Product) => { setCart(prev => { const found=prev.find(l=>l.product.id===product.id); return found ? prev.map(l=>l.product.id===product.id?{...l,quantity:l.quantity+1}:l) : [...prev,{product,quantity:1}]; }); setToast('به سبد خرید اضافه شد'); };
  const quantity = (id:string, q:number) => setCart(prev => q <= 0 ? prev.filter(l=>l.product.id!==id) : prev.map(l=>l.product.id===id?{...l,quantity:q}:l));
  const openCheckout = () => { setCartOpen(false); setCheckoutOpen(true); setStep(1); setOrderDone(false); };
  const field = (key:keyof Customer, value:string) => setCustomer(prev=>({...prev,[key]:value}));
  const customerValid = customer.firstName.trim() && customer.lastName.trim() && /^09\d{9}$/.test(digits(customer.phone).replace(/\s/g,'')) && customer.province.trim() && customer.city.trim() && digits(customer.postalCode).replace(/\D/g,'').length===10 && customer.address.trim().length>=8;
  const submitOrder = async () => {
    if (!receipt || !customerValid || !cart.length || hasUnknownPrice || submitting) return;
    setSubmitting(true); setSubmitError('');
    try {
      const receiptDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('خواندن تصویر رسید ناموفق بود.'));
        reader.onerror = () => reject(new Error('خواندن تصویر رسید ناموفق بود.'));
        reader.readAsDataURL(receipt);
      });
      const response = await fetch('/api/orders', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ customer, items: cart.map(line => ({ id: line.product.id, quantity: line.quantity })), receiptDataUrl, receiptName: receipt.name, receiptType: receipt.type }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'ثبت سفارش انجام نشد.');
      setOrderNumber(result.orderId); setOrderDone(true); setCart([]); localStorage.removeItem('paramount_cart');
      setBaleStatus(result.baleNotification || '');
    } catch (error:any) {
      setSubmitError(error?.message || 'ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.');
    } finally { setSubmitting(false); }
  };
  const chooseReceipt = (file?:File) => {
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) { setToast('فقط تصویر JPG، PNG یا WEBP مجاز است'); return; }
    if (file.size > 5*1024*1024) { setToast('حجم تصویر باید کمتر از ۵ مگابایت باشد'); return; }
    setReceipt(file); setReceiptPreview(URL.createObjectURL(file));
  };

  return <div dir="rtl" className="min-h-screen text-[#262522] overflow-x-clip">
    <div ref={progressRef} className="fixed top-0 inset-x-0 h-[3px] z-[100] origin-right scale-x-0 bg-gradient-to-l from-[#b8913f] via-[#e5c98d] to-[#b8913f]"/>
    <header className="sticky top-3 z-30 px-3 sm:px-6 pt-3">
      <div className="max-w-7xl mx-auto glass rounded-full shadow-[0_8px_30px_rgba(28,25,23,.08)] h-16 pl-2 pr-3 sm:pr-5 flex items-center gap-3">
        <button aria-label="منو" className="md:hidden w-11 h-11 rounded-full flex items-center justify-center hover:bg-black/5 cursor-pointer" onClick={()=>setMobileMenu(v=>!v)}><Menu size={20}/></button>
        <a href="#top" className="flex items-center gap-2.5 shrink-0"><div className="w-10 h-10 rounded-full bg-[#1c1917] text-[#e5c98d] flex items-center justify-center shadow-inner"><Shirt size={20}/></div><div className="leading-none"><div className="font-black text-lg tracking-tight">PARAMUNT</div><div className="text-[8.5px] tracking-[.32em] text-stone-500 mt-1">APPAREL STORE</div></div></a>
        <nav className="hidden md:flex items-center gap-1 mr-6 text-sm font-medium text-stone-600">{[['#products','فروشگاه'],['#about','درباره ما'],['#contact','تماس با ما']].map(([h,t])=><a key={h} href={h} className="px-4 py-2 rounded-full hover:bg-black/5 hover:text-black transition-colors">{t}</a>)}</nav>
        <div className="hidden md:block mr-auto relative group"><Search className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none" size={17}/><input aria-label="جستجو" value={search} onChange={e=>setSearch(e.target.value)} placeholder="جستجوی نام یا کد کالا" className="w-52 focus:w-80 transition-[width] duration-300 bg-black/[.04] focus:bg-white border border-transparent focus:border-stone-300 rounded-full pr-10 pl-4 py-2.5 text-sm outline-none"/></div>
        <button ref={cartBtnRef} onClick={()=>setCartOpen(true)} aria-label="سبد خرید" className="relative mr-auto md:mr-0 flex items-center gap-2 bg-[#1c1917] text-white h-11 px-4 sm:px-5 rounded-full hover:bg-black transition-colors cursor-pointer"><ShoppingBag size={18}/><span className="hidden sm:inline text-sm font-bold">سبد خرید</span>{cartCount>0&&<span key={cartCount} className="anim-bump min-w-5 h-5 px-1 rounded-full bg-[#e5c98d] text-[#1c1917] text-[11px] font-black flex items-center justify-center">{cartCount.toLocaleString('fa-IR')}</span>}</button>
      </div>
      {mobileMenu&&<div className="md:hidden max-w-7xl mx-auto mt-2 glass rounded-3xl p-2 anim-pop flex flex-col">{[['#products','فروشگاه'],['#about','درباره ما'],['#contact','تماس با ما']].map(([h,t])=><a key={h} href={h} onClick={()=>setMobileMenu(false)} className="px-5 py-3.5 rounded-2xl text-sm font-bold hover:bg-black/5">{t}</a>)}</div>}
    </header>

    <main id="top" className="max-w-7xl mx-auto px-3 sm:px-6">
      <section onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect();e.currentTarget.style.setProperty('--mx',String(((e.clientX-r.left)/r.width-.5)*2));e.currentTarget.style.setProperty('--my',String(((e.clientY-r.top)/r.height-.5)*2));}} className="grain relative mt-4 overflow-hidden rounded-[32px] sm:rounded-[44px] bg-[#14120f] text-white min-h-[480px] sm:min-h-[560px] flex items-center">
        <div className="absolute inset-0 overflow-hidden"><div className="blob-a absolute -top-24 -right-16 w-[420px] h-[420px] rounded-full bg-[#b8913f] opacity-40 blur-[90px]"/><div className="blob-b absolute -bottom-32 left-1/4 w-[460px] h-[460px] rounded-full bg-[#7a5a1f] opacity-50 blur-[100px]"/><div className="blob-a absolute top-1/3 -left-24 w-[300px] h-[300px] rounded-full bg-[#e5c98d] opacity-20 blur-[80px]"/><div className="absolute inset-0" style={{backgroundImage:'linear-gradient(rgba(255,255,255,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.04) 1px,transparent 1px)',backgroundSize:'56px 56px',maskImage:'radial-gradient(ellipse at 70% 40%,#000 0,transparent 70%)',WebkitMaskImage:'radial-gradient(ellipse at 70% 40%,#000 0,transparent 70%)'}}/></div>
        <div className="relative z-10 p-7 sm:p-14 lg:p-16 w-full lg:w-[58%]">
          <span className="inline-flex items-center gap-2 glass-dark rounded-full pl-4 pr-2 py-1.5 text-[11px] font-bold text-[#e5c98d]"><span className="w-6 h-6 rounded-full bg-[#e5c98d] text-[#1c1917] flex items-center justify-center"><Sparkles size={13}/></span>کالکشن جدید پارامونت</span>
          <h1 className="font-black text-[40px] sm:text-6xl leading-[1.35] mt-6">استایل متفاوت،<br/><span className="gold-text">انتخابی ماندگار</span></h1>
          <p className="text-stone-300/90 text-sm sm:text-base mt-5 leading-8 max-w-lg">بافت‌هایی نرم و باکیفیت با رنگ‌بندی و سایزبندی متنوع. محصول را انتخاب کن، به سبد اضافه کن و سفارشت را همین‌جا ثبت کن.</p>
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 mt-7 sm:mt-8"><a href="#products" className="btn-sweep inline-flex items-center gap-2 bg-[#e5c98d] text-[#1c1917] font-black rounded-full px-6 sm:px-7 py-4 text-sm hover:bg-[#f2dfb0] transition-colors">مشاهده محصولات <ArrowLeft size={17}/></a><a href="#about" className="inline-flex items-center gap-2 glass-dark rounded-full px-5 sm:px-6 py-4 text-sm font-bold hover:bg-white/10 transition-colors">درباره پارامونت</a></div>
          <div className="grid grid-cols-3 sm:flex gap-2.5 sm:gap-3 mt-8 sm:mt-10">{[{n:products.length,l:'مدل متنوع'},{n:Math.max(categories.length-1,0),l:'دسته‌بندی'},{n:minPrice,l:'قیمت از',money:true}].map((s,i)=><div key={i} className="glass-dark rounded-2xl px-3 sm:px-4 py-3 sm:min-w-[96px]"><div className="font-black text-xl text-[#e5c98d]">{s.money?(s.n?s.n.toLocaleString('fa-IR'):'—'):s.n.toLocaleString('fa-IR')}</div><div className="text-[10.5px] text-stone-400 mt-0.5">{s.l}{s.money?' (ریال)':''}</div></div>)}</div>
        </div>
        <div className="hidden lg:block absolute left-0 top-0 bottom-0 w-[42%]" aria-hidden>
          {heroProducts.map((p,i)=>{const pos=[{t:'6%',l:'34%',r:-5,k:22,w:200},{t:'34%',l:'6%',r:6,k:-30,w:185},{t:'54%',l:'40%',r:-3,k:38,w:195}][i];return <div key={p.id} className="absolute" style={{top:pos.t,left:pos.l,width:pos.w,transform:`translate3d(calc(var(--mx,0)*${pos.k}px),calc(var(--my,0)*${pos.k*.6}px),0) rotate(${pos.r}deg)`,transition:'transform .3s ease-out'}}><div className="float-slow glass-dark rounded-3xl p-2 shadow-2xl" style={{animationDelay:`${i*.8}s`}}><ProductImage product={p} className="aspect-[4/4.6] rounded-2xl"/><div className="px-2 pt-2 pb-1 flex items-center justify-between"><span className="text-[11px] font-black">{p.title}</span><span className="text-[10px] text-[#e5c98d]">{p.price.toLocaleString('fa-IR')}</span></div></div></div>;})}
        </div>
      </section>

      <div className="mt-5 overflow-hidden rounded-full bg-[#1c1917] text-[#e5c98d] py-3 text-xs font-bold" aria-hidden><div className="marquee">{[0,1].map(k=><div key={k} className="flex shrink-0 items-center">{[...marqueeItems,...marqueeItems].map((t,i)=><span key={i} className="flex items-center gap-6 px-3">{t}<span className="w-1.5 h-1.5 rotate-45 bg-[#e5c98d]/60"/></span>)}</div>)}</div></div>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5">
        {[{icon:Truck,title:'ارسال سفارش',desc:'هماهنگی پس از ثبت سفارش'},{icon:ShieldCheck,title:'خرید مطمئن',desc:'بررسی سفارش توسط کارشناسان'},{icon:PackageCheck,title:'تنوع محصولات',desc:'رنگ و سایزهای مختلف'},{icon:Headset,title:'پشتیبانی فروش',desc:'تماس جهت هماهنگی سفارش'}].map((x,i)=><Reveal key={i} i={i}><div className="group bg-white/70 border border-white rounded-3xl p-4 flex items-center gap-3 hover:bg-white hover:shadow-lg transition-all duration-300 h-full"><div className="w-11 h-11 rounded-2xl bg-[#1c1917] text-[#e5c98d] flex items-center justify-center shrink-0 group-hover:rotate-6 transition-transform"><x.icon size={19}/></div><div><div className="font-black text-xs sm:text-sm">{x.title}</div><div className="text-[10px] sm:text-xs text-stone-500 mt-1">{x.desc}</div></div></div></Reveal>)}
      </section>

      <section id="products" className="pt-16 pb-20 scroll-mt-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-5 mb-7"><div><div className="flex items-center gap-3 text-[11px] font-bold tracking-[.28em] text-[#92794a]"><span className="w-8 h-px bg-[#92794a]"/>OUR COLLECTION</div><h2 className="text-3xl sm:text-4xl font-black mt-3">محصولات فروشگاه</h2><p className="text-xs sm:text-sm text-stone-500 mt-2">روی هر محصول بزنید تا جزئیات، رنگ و سایزها را ببینید.</p></div>
          <div className="flex items-center gap-2"><div className="md:hidden relative flex-1"><Search className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400" size={16}/><input aria-label="جستجو" value={search} onChange={e=>setSearch(e.target.value)} placeholder="جستجو..." className="w-full bg-white border border-stone-200 rounded-full pr-10 pl-4 py-3 text-sm outline-none"/></div><div className="relative"><SlidersHorizontal size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-500 pointer-events-none"/><select aria-label="مرتب‌سازی" value={sort} onChange={e=>setSort(e.target.value)} className="appearance-none bg-white border border-stone-200 rounded-full py-3 pr-10 pl-5 text-xs font-bold outline-none cursor-pointer"><option value="default">ترتیب پیش‌فرض</option><option value="price-asc">ارزان‌ترین</option><option value="price-desc">گران‌ترین</option></select></div></div></div>
        <div className="relative flex gap-1 overflow-x-auto no-scrollbar mb-7 p-1.5 rounded-full bg-white border border-stone-200/80 w-fit max-w-full"><span className="absolute top-1.5 bottom-1.5 left-0 rounded-full bg-[#1c1917] shadow-md transition-[transform,width] duration-300 ease-out" style={{transform:`translateX(${ind.left}px)`,width:ind.width}}/>{categories.map(c=><button key={c} ref={el=>{tabRefs.current[c]=el;}} onClick={()=>setActiveCategory(c)} className={`relative z-10 whitespace-nowrap rounded-full px-5 h-10 text-xs font-bold transition-colors cursor-pointer ${activeCategory===c?'text-white':'text-stone-600 hover:text-black'}`}>{c}</button>)}</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
          {loadState==='loading'&&Array.from({length:8}).map((_,i)=><div key={i} className="rounded-[28px] bg-white p-2 animate-pulse"><div className="aspect-[4/4.6] rounded-[22px] bg-stone-200"/><div className="h-4 w-2/3 mx-auto bg-stone-200 rounded-full my-4"/></div>)}
          {filtered.map((p,i)=>{const inCart=cart.find(l=>l.product.id===p.id);return <Reveal key={p.id} i={i}><TiltCard onOpen={()=>setSelected(p)} label={p.title}><div className="relative"><ProductImage product={p} className="aspect-[4/4.6] rounded-[22px]"/><div className="glare absolute inset-0 rounded-[22px] pointer-events-none"/><div className="absolute inset-x-0 bottom-0 h-1/3 rounded-b-[22px] bg-gradient-to-t from-black/35 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"/>{inCart&&<span className="absolute top-3 right-3 bg-[#1c1917] text-[#e5c98d] rounded-full pl-3 pr-2 py-1 text-[10px] font-black flex items-center gap-1"><Check size={12}/>در سبد · {inCart.quantity.toLocaleString('fa-IR')}</span>}<span className="absolute bottom-3 left-3 w-10 h-10 rounded-full bg-white text-[#1c1917] shadow-lg flex items-center justify-center sm:translate-y-3 sm:opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-300"><ArrowLeft size={17}/></span></div><div className="px-3 pt-4 pb-3"><h3 className="font-black text-sm sm:text-base text-center text-stone-900">{p.title}</h3></div></TiltCard></Reveal>})}
        </div>
        {loadState==="error"&&<div className="text-center py-20 text-red-600 text-sm">{loadError}</div>}{loadState==="ok"&&filtered.length===0&&<div className="text-center py-20 text-stone-500">محصولی با این مشخصات پیدا نشد.</div>}
      </section>
    </main>

    <footer id="about" className="grain relative overflow-hidden bg-[#14120f] text-white rounded-t-[40px] mx-1 sm:mx-3"><div className="blob-b absolute -top-24 right-10 w-72 h-72 rounded-full bg-[#b8913f] opacity-20 blur-[90px]"/><div className="relative max-w-7xl mx-auto px-5 sm:px-8 pt-14 pb-6">
      <div className="font-black text-5xl sm:text-7xl tracking-tight gold-text w-fit">PARAMOUNT</div>
      <div className="grid sm:grid-cols-3 gap-8 mt-10"><div><p className="text-xs text-stone-400 leading-7">فروش آنلاین پوشاک با امکان مشاهده محصولات، انتخاب تعداد و ثبت سفارش آسان.</p></div><div><div className="font-black mb-3 text-[#e5c98d]">راهنمای خرید</div><p className="text-xs text-stone-400 leading-7">محصولات را انتخاب کنید، اطلاعات ارسال را وارد کنید و تصویر رسید پرداخت را در مرحله نهایی بارگذاری کنید.</p></div><div id="contact"><div className="font-black mb-3 text-[#e5c98d]">ارتباط با ما</div><div className="flex items-center gap-2 text-xs text-stone-300"><Phone size={15}/> پشتیبانی و هماهنگی پس از ثبت سفارش</div><div className="flex items-center gap-2 text-xs text-stone-400 mt-3"><MapPin size={15}/> اطلاعات تماس و نشانی به‌زودی تکمیل می‌شود</div></div></div>
      <div className="border-t border-white/10 text-center text-[10px] text-stone-500 mt-10 pt-5">© {new Date().getFullYear()} PARAMOUNT — تمامی حقوق محفوظ است.</div></div></footer>

    {cart.length>0&&!cartOpen&&!selected&&!checkoutOpen&&<button onClick={()=>setCartOpen(true)} className="md:hidden fixed bottom-4 inset-x-4 z-40 glass-dark rounded-full h-16 px-3 flex items-center justify-between text-white shadow-2xl anim-sheet cursor-pointer"><span className="flex items-center gap-3"><span className="w-11 h-11 rounded-full bg-[#e5c98d] text-[#1c1917] flex items-center justify-center relative"><ShoppingBag size={19}/><span key={cartCount} className="anim-bump absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full bg-white text-[#1c1917] text-[10px] font-black flex items-center justify-center">{cartCount.toLocaleString('fa-IR')}</span></span><span className="text-xs text-stone-300">مشاهده سبد خرید</span></span><span className="font-black text-sm pl-3">{rial(subtotal)}</span></button>}

    {selected&&(()=>{const inCart=cart.find(l=>l.product.id===selected.id);const [fabric,...others]=selected.details;return <div role="dialog" aria-modal="true" aria-label={selected.title} className="fixed inset-0 z-[55] bg-[#14120f]/60 backdrop-blur-md flex items-end sm:items-center justify-center sm:p-6 anim-fade" onClick={()=>setSelected(null)}><div onClick={e=>e.stopPropagation()} className="anim-sheet relative w-full max-w-4xl max-h-[94vh] overflow-y-auto bg-[#faf8f3] rounded-t-[32px] sm:rounded-[36px] shadow-2xl grid sm:grid-cols-[1.05fr_1fr]">
      <button onClick={()=>setSelected(null)} aria-label="بستن" className="absolute top-4 left-4 z-10 w-11 h-11 rounded-full glass flex items-center justify-center hover:bg-white cursor-pointer"><X size={19}/></button>
      <div className="p-3 sm:p-4"><div ref={modalImgRef} className="relative rounded-[26px] overflow-hidden"><ProductImage product={selected} className="aspect-[16/11] sm:aspect-auto sm:h-full sm:min-h-[460px]"/><span className="absolute bottom-3 right-3 glass-dark text-white text-[10px] rounded-full px-3 py-1.5">کد {selected.code}</span></div></div>
      <div className="p-6 sm:p-8 sm:pr-4 flex flex-col"><div className="text-[11px] font-bold tracking-[.22em] text-[#92794a]">PARAMOUNT</div><h3 className="font-black text-3xl mt-2 leading-snug">{selected.title}</h3>
        <div className="mt-6 space-y-4">
          {fabric&&<div className="flex items-center justify-between border-b border-stone-200/80 pb-3"><span className="text-xs text-stone-500">جنس</span><span className="text-sm font-bold">{fabric}</span></div>}
          {others.map((o,i)=>{const parts=o.split(/\s*[\/،,؛]\s*|\s+و\s+/).map(s=>s.trim()).filter(Boolean);const isColor=parts.some(s=>swatch(s));return <div key={i} className="flex items-start justify-between gap-4 border-b border-stone-200/80 pb-3"><span className="text-xs text-stone-500 pt-1">{isColor?(parts.length>1?'رنگ‌ها':'رنگ'):'مشخصات'}</span><span className="flex flex-wrap justify-end gap-x-5 gap-y-2">{parts.map((c,j)=>{const sw=swatch(c);return <span key={j} className="text-sm font-bold flex items-center gap-2">{sw&&<span className="w-5 h-5 rounded-full border border-black/15 shadow-inner" style={{background:sw}}/>}{c}</span>;})}</span></div>;})}
          {selected.size&&<div><div className="text-xs text-stone-500 mb-2.5">سایزهای موجود</div><div dir="ltr" className="flex flex-wrap gap-2 justify-end">{selected.size.split('/').map(s=><span key={s} className="min-w-12 h-11 px-3 rounded-xl border-2 border-[#1c1917] bg-white text-sm font-black flex items-center justify-center">{s}</span>)}</div></div>}
        </div>
        <div className="mt-auto pt-6 sticky bottom-0 bg-[#faf8f3] -mx-6 px-6 pb-5 sm:static sm:mx-0 sm:px-0 sm:pb-0 sm:pt-8 border-t border-stone-200/60 sm:border-0"><div className="flex items-end justify-between mb-4"><span className="text-xs text-stone-500">قیمت هر عدد</span><span className="font-black text-2xl">{rial(selected.price)}</span></div>
          {inCart?<div className="flex items-center gap-3"><div className="flex items-center bg-white border border-stone-200 rounded-full h-14 px-1.5"><button aria-label="افزایش" onClick={()=>quantity(selected.id,inCart.quantity+1)} className="w-11 h-11 rounded-full hover:bg-stone-100 flex items-center justify-center cursor-pointer"><Plus size={17}/></button><span className="font-black w-8 text-center">{inCart.quantity.toLocaleString('fa-IR')}</span><button aria-label="کاهش" onClick={()=>quantity(selected.id,inCart.quantity-1)} className="w-11 h-11 rounded-full hover:bg-stone-100 flex items-center justify-center cursor-pointer"><Minus size={17}/></button></div><button onClick={()=>{setSelected(null);setCartOpen(true);}} className="btn-sweep flex-1 h-14 bg-[#1c1917] text-[#e5c98d] rounded-full text-sm font-black cursor-pointer">مشاهده سبد خرید</button></div>
          :<button onClick={()=>{fly(modalImgRef.current);add(selected);}} className="btn-sweep w-full h-14 bg-[#1c1917] hover:bg-black text-white rounded-full text-sm font-black flex items-center justify-center gap-2 transition-colors cursor-pointer"><ShoppingBag size={18} className="text-[#e5c98d]"/> افزودن به سبد خرید</button>}</div>
      </div></div></div>;})()}

    {cartOpen&&<div className="fixed inset-0 z-50 bg-stone-900/50 backdrop-blur-[2px] anim-fade" onClick={()=>setCartOpen(false)}><aside onClick={e=>e.stopPropagation()} className="anim-drawer absolute left-0 top-0 h-full w-full max-w-[440px] bg-[#faf9f6] shadow-2xl flex flex-col">
      <div className="px-5 py-4 bg-white border-b border-stone-200/70 flex items-center justify-between"><div className="flex items-center gap-3"><div className="w-11 h-11 rounded-2xl bg-[#292820] text-[#e5c98d] flex items-center justify-center"><ShoppingBag size={20}/></div><div><h3 className="font-black text-lg leading-6">سبد خرید</h3><p className="text-[11px] text-stone-500">{cart.length?`${cart.length.toLocaleString('fa-IR')} کالا · ${cartCount.toLocaleString('fa-IR')} عدد`:'هنوز کالایی انتخاب نشده'}</p></div></div><button onClick={()=>setCartOpen(false)} className="w-9 h-9 rounded-full hover:bg-stone-100 flex items-center justify-center text-stone-500"><X size={20}/></button></div>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">{cart.length===0?<div className="h-full flex flex-col items-center justify-center text-center px-8"><div className="w-24 h-24 rounded-full bg-[#f1ede3] text-[#b9a272] flex items-center justify-center"><ShoppingBag size={40} strokeWidth={1.3}/></div><p className="font-black text-base mt-5">سبد خرید شما خالی است</p><p className="text-xs text-stone-500 mt-2 leading-6">محصول مورد علاقه‌تان را انتخاب کنید و به سبد خرید اضافه کنید.</p><button onClick={()=>setCartOpen(false)} className="mt-6 bg-[#292820] text-white rounded-xl px-6 py-3 text-xs font-bold">مشاهده محصولات</button></div>:cart.map(l=><div key={l.product.id} className="anim-pop bg-white border border-stone-200/80 rounded-2xl p-3 flex gap-3 shadow-[0_1px_2px_rgba(0,0,0,.03)]"><ProductImage product={l.product} className="w-[84px] h-[96px] rounded-xl shrink-0"/><div className="flex-1 min-w-0 flex flex-col"><div className="flex items-start justify-between gap-2"><div className="font-black text-sm leading-6 text-stone-900">{l.product.title}</div><button onClick={()=>quantity(l.product.id,0)} aria-label="حذف" className="text-stone-300 hover:text-red-500 transition p-1 -m-1"><Trash2 size={16}/></button></div><div className="flex flex-wrap gap-1.5 mt-1">{l.product.details.map((part,i)=><span key={i} className="text-[10.5px] bg-stone-100 text-stone-600 rounded-md px-2 py-0.5 flex items-center gap-1.5">{part.split(/\s*[\/،,؛]\s*/).filter(s=>swatch(s)).map((s,k)=><span key={k} className="w-2.5 h-2.5 rounded-full border border-black/15" style={{background:swatch(s)!}}/>)}{part}</span>)}{l.product.size&&<span dir="ltr" className="text-[10.5px] bg-[#f3efe5] text-[#75613a] rounded-md px-2 py-0.5 font-medium">{l.product.size}</span>}</div><div className="text-[10px] text-stone-400 mt-1.5">کد {l.product.code}</div><div className="flex items-end justify-between mt-auto pt-2"><div className="flex items-center bg-stone-100 rounded-xl"><button onClick={()=>quantity(l.product.id,l.quantity+1)} className="w-8 h-8 flex items-center justify-center hover:bg-stone-200 rounded-xl"><Plus size={14}/></button><span className="text-xs font-black w-6 text-center">{l.quantity.toLocaleString('fa-IR')}</span><button onClick={()=>quantity(l.product.id,l.quantity-1)} className="w-8 h-8 flex items-center justify-center hover:bg-stone-200 rounded-xl"><Minus size={14}/></button></div><div className="text-left"><div className="text-[10px] text-stone-400">{l.quantity>1?`${rial(l.product.price)} × ${l.quantity.toLocaleString('fa-IR')}`:'قیمت'}</div><div className="font-black text-sm">{rial(l.product.price*l.quantity)}</div></div></div></div></div>)}</div>
      {cart.length>0&&<div className="bg-white border-t border-stone-200/70 p-5 space-y-3 shadow-[0_-8px_24px_rgba(0,0,0,.04)]"><div className="rounded-2xl bg-[#faf7ef] border border-[#eee5d4] p-4 space-y-2"><div className="flex justify-between text-xs text-stone-500"><span>تعداد کالا</span><b className="text-stone-700">{cartCount.toLocaleString('fa-IR')} عدد</b></div><div className="h-px bg-[#eee5d4]"/><div className="flex items-center justify-between"><span className="text-sm font-bold">مبلغ قابل پرداخت</span><b className="font-black text-lg">{rial(subtotal)}</b></div></div>{hasUnknownPrice&&<p className="text-[11px] text-red-600">قیمت یک یا چند کالا مشخص نیست.</p>}<button disabled={hasUnknownPrice} onClick={openCheckout} className="w-full bg-[#292820] hover:bg-black text-white rounded-2xl py-4 font-bold text-sm disabled:bg-stone-300 flex items-center justify-center gap-2 transition">ادامه و ثبت سفارش <ArrowLeft size={17}/></button><button onClick={()=>setCartOpen(false)} className="w-full text-xs text-stone-500 hover:text-stone-800 py-1">ادامه خرید</button></div>}
    </aside></div>}

    {checkoutOpen&&<div className="fixed inset-0 z-[60] bg-stone-900/55 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 anim-fade" onClick={()=>setCheckoutOpen(false)}><div onClick={e=>e.stopPropagation()} className="anim-pop w-full max-w-2xl max-h-[94vh] overflow-hidden bg-[#faf9f6] rounded-t-[28px] sm:rounded-[28px] shadow-2xl flex flex-col">
      <div className="px-5 py-4 bg-white border-b border-stone-200/70 flex items-center justify-between"><div className="font-black text-lg">{orderDone?'سفارش ثبت شد':'نهایی‌کردن سفارش'}</div><button onClick={()=>setCheckoutOpen(false)} className="w-9 h-9 rounded-full hover:bg-stone-100 flex items-center justify-center text-stone-500"><X size={20}/></button></div>
      {orderDone?<div className="p-8 sm:p-12 text-center overflow-y-auto"><div className="relative w-24 h-24 mx-auto"><div className="absolute inset-0 rounded-full bg-emerald-100 animate-ping opacity-40"/><div className="relative w-24 h-24 bg-emerald-50 border-4 border-emerald-100 text-emerald-600 rounded-full flex items-center justify-center"><CheckCircle2 size={46}/></div></div><h2 className="text-2xl font-black mt-6">سفارش شما با موفقیت ثبت شد</h2><p className="text-sm text-stone-500 mt-2">شماره پیگیری خود را نزد خود نگه دارید.</p><div className="inline-flex items-center gap-3 bg-white border border-dashed border-stone-300 rounded-2xl px-5 py-3.5 mt-5"><span dir="ltr" className="font-black text-lg tracking-widest">{orderNumber}</span><button onClick={()=>{navigator.clipboard?.writeText(orderNumber);setToast('شماره پیگیری کپی شد');}} className="text-stone-400 hover:text-stone-800"><Copy size={16}/></button></div><div className="mt-7 text-right bg-white border border-stone-200 rounded-2xl p-4 space-y-3 max-w-md mx-auto">{['رسید پرداخت شما دریافت شد.','کارشناسان فروش پرداخت را بررسی می‌کنند.','برای هماهنگی ارسال با شما تماس گرفته می‌شود.'].map((t,i)=><div key={i} className="flex items-center gap-3 text-xs text-stone-600"><span className="w-6 h-6 rounded-full bg-[#f3efe5] text-[#75613a] font-black flex items-center justify-center text-[11px] shrink-0">{(i+1).toLocaleString('fa-IR')}</span>{t}</div>)}</div>{baleStatus&&baleStatus!=='sent'&&<p className="text-[11px] text-amber-700 mt-4">اطلاع‌رسانی به فروشنده در صف بررسی است؛ نگران نباشید، سفارش شما ثبت شده است.</p>}<button onClick={()=>setCheckoutOpen(false)} className="mt-7 bg-[#292820] text-white rounded-2xl px-10 py-3.5 text-sm font-bold">بازگشت به فروشگاه</button></div>
      :<><div className="px-5 pt-5 bg-white"><div className="flex items-center">{[{n:1,t:'اطلاعات گیرنده'},{n:2,t:'پرداخت و رسید'}].map((s,i)=><React.Fragment key={s.n}>{i>0&&<div className={`flex-1 h-0.5 mx-3 rounded transition-colors ${step>=2?'bg-[#292820]':'bg-stone-200'}`}/>}<div className="flex items-center gap-2"><span className={`w-8 h-8 rounded-full text-xs font-black flex items-center justify-center transition-colors ${step>s.n?'bg-emerald-500 text-white':step===s.n?'bg-[#292820] text-white':'bg-stone-200 text-stone-500'}`}>{step>s.n?<Check size={15}/>:s.n.toLocaleString('fa-IR')}</span><span className={`text-xs font-bold ${step>=s.n?'text-stone-900':'text-stone-400'}`}>{s.t}</span></div></React.Fragment>)}</div><div className="h-5"/></div>
      <div className="p-5 overflow-y-auto flex-1">
        {step===1?<><div className="grid sm:grid-cols-2 gap-3.5">{([{k:'firstName',l:'نام',ph:'نام گیرنده',ic:User},{k:'lastName',l:'نام خانوادگی',ph:'نام خانوادگی گیرنده',ic:User},{k:'phone',l:'شماره موبایل',ph:'0912xxxxxxx',ic:Phone},{k:'postalCode',l:'کد پستی ۱۰ رقمی',ph:'کد پستی',ic:MapPin},{k:'province',l:'استان',ph:'استان محل تحویل',ic:MapPin},{k:'city',l:'شهر',ph:'شهر محل تحویل',ic:MapPin}] as const).map(f=><label key={f.k} className="block"><span className="block text-xs font-bold mb-1.5 text-stone-700">{f.l}<i className="text-red-500 not-italic"> *</i></span><div className="relative"><f.ic size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-stone-400"/><input value={customer[f.k]} onChange={e=>field(f.k,e.target.value)} placeholder={f.ph} inputMode={f.k==='phone'||f.k==='postalCode'?'numeric':undefined} dir={f.k==='phone'||f.k==='postalCode'?'ltr':'rtl'} className="w-full bg-white border border-stone-200 focus:border-[#292820] focus:ring-4 focus:ring-stone-900/5 rounded-xl pr-10 pl-3 py-3 text-sm outline-none transition placeholder:text-stone-300"/></div></label>)}</div><label className="block mt-3.5"><span className="block text-xs font-bold mb-1.5 text-stone-700">آدرس کامل <i className="text-red-500 not-italic">*</i></span><textarea value={customer.address} onChange={e=>field('address',e.target.value)} rows={3} placeholder="خیابان، کوچه، پلاک، واحد و توضیحات لازم..." className="w-full bg-white border border-stone-200 focus:border-[#292820] focus:ring-4 focus:ring-stone-900/5 rounded-xl px-3.5 py-3 text-sm outline-none resize-none transition placeholder:text-stone-300"/></label>
          <div className="mt-5 bg-white border border-stone-200 rounded-2xl p-4"><div className="text-xs font-black mb-3">خلاصه سفارش</div><div className="space-y-2 max-h-36 overflow-y-auto">{cart.map(l=><div key={l.product.id} className="flex items-center gap-3 text-xs"><ProductImage product={l.product} className="w-9 h-10 rounded-lg shrink-0"/><div className="flex-1 min-w-0 truncate"><b>{l.product.title}</b><span className="text-stone-400"> · {l.product.details.join(' · ')}</span></div><span className="text-stone-500">×{l.quantity.toLocaleString('fa-IR')}</span></div>)}</div><div className="flex justify-between items-center mt-3 pt-3 border-t border-stone-100"><span className="text-xs text-stone-500">مبلغ قابل پرداخت</span><b className="font-black text-lg">{rial(subtotal)}</b></div></div></>
        :<>
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2f2d25] via-[#26251f] to-[#14130f] text-white p-5 shadow-xl"><div className="absolute -top-16 -left-10 w-52 h-52 rounded-full bg-[#e5c98d]/15 blur-2xl"/><div className="absolute -bottom-20 right-0 w-56 h-56 rounded-full bg-[#e5c98d]/10 blur-2xl"/><div className="relative flex items-center justify-between"><div className="flex items-center gap-2 text-xs font-bold text-[#e5c98d]"><CreditCard size={18}/> کارت‌به‌کارت</div><div className="w-10 h-7 rounded-md bg-gradient-to-br from-[#e5c98d] to-[#a88b4f] opacity-90"/></div>
            {paymentInfo?<div className="relative mt-6"><div className="text-[10px] text-stone-400">شماره کارت مقصد</div><div dir="ltr" className="text-[22px] sm:text-2xl tracking-[.18em] font-bold mt-1.5 text-left">{paymentInfo.cardNumber.replace(/\D/g,'').replace(/(\d{4})(?=\d)/g,'$1 ')}</div><div className="flex items-end justify-between mt-5"><div><div className="text-[10px] text-stone-400">به نام</div><div className="text-sm font-bold mt-0.5">{paymentInfo.holder}</div></div><button onClick={()=>{navigator.clipboard?.writeText(paymentInfo.cardNumber.replace(/\D/g,''));setCopied(true);window.setTimeout(()=>setCopied(false),1600);}} className={`flex items-center gap-1.5 text-[11px] font-bold rounded-xl px-3.5 py-2 transition ${copied?'bg-emerald-400 text-emerald-950':'bg-white/10 hover:bg-white/20'}`}>{copied?<><Check size={14}/> کپی شد</>:<><Copy size={14}/> کپی شماره کارت</>}</button></div></div>
            :<p className="relative text-xs text-stone-300 leading-6 mt-5">شماره کارت مقصد در این قسمت نمایش داده می‌شود. اگر مشاهده نمی‌شود با پشتیبانی تماس بگیرید.</p>}</div>
          <div className="mt-3.5 flex items-center justify-between bg-[#faf7ef] border border-[#eee5d4] rounded-2xl px-5 py-4"><span className="text-xs text-stone-600 font-bold">مبلغ قابل پرداخت</span><span className="font-black text-xl">{rial(subtotal)}</span></div>
          <div className="mt-5"><div className="font-black text-sm mb-2.5">تصویر رسید پرداخت <i className="text-red-500 not-italic">*</i></div><input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e=>chooseReceipt(e.target.files?.[0])}/>
            {receiptPreview?<div className="bg-white border border-emerald-200 rounded-2xl p-3 flex items-center gap-3"><img src={receiptPreview} className="w-20 h-20 object-cover rounded-xl"/><div className="flex-1 min-w-0"><div className="flex items-center gap-1.5 text-emerald-600 text-xs font-bold"><CheckCircle2 size={15}/> رسید انتخاب شد</div><div className="text-xs text-stone-600 truncate mt-1.5">{receipt?.name}</div><div className="text-[10px] text-stone-400 mt-0.5">{((receipt?.size||0)/1024/1024).toLocaleString('fa-IR',{maximumFractionDigits:2})} مگابایت</div></div><button onClick={()=>{setReceipt(null);setReceiptPreview('');}} className="w-9 h-9 rounded-full hover:bg-red-50 text-stone-400 hover:text-red-600 flex items-center justify-center"><Trash2 size={17}/></button></div>
            :<button onClick={()=>fileRef.current?.click()} onDragOver={e=>{e.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);chooseReceipt(e.dataTransfer.files?.[0]);}} className={`w-full border-2 border-dashed rounded-2xl py-9 flex flex-col items-center gap-2 transition ${dragging?'border-[#292820] bg-stone-100':'border-stone-300 bg-white hover:bg-stone-50'}`}><div className="w-12 h-12 rounded-2xl bg-[#f3efe5] text-[#75613a] flex items-center justify-center"><UploadCloud size={24}/></div><span className="text-sm font-bold">انتخاب یا رها کردن تصویر رسید</span><span className="text-[10.5px] text-stone-400">JPG، PNG یا WEBP — حداکثر ۵ مگابایت</span></button>}</div>
          <div className="mt-4 rounded-2xl bg-sky-50 border border-sky-100 text-sky-900 p-3.5 text-xs leading-6 flex gap-2.5"><ShieldCheck size={17} className="shrink-0 mt-0.5"/>پس از ثبت نهایی، کارشناسان فروش پرداخت را تأیید می‌کنند و برای هماهنگی ارسال با شما تماس می‌گیرند.</div></>}
      </div>
      <div className="bg-white border-t border-stone-200/70 p-4 flex items-center justify-between gap-3"><button onClick={()=>step===1?setCheckoutOpen(false):setStep(1)} className="px-4 py-3 text-sm font-bold text-stone-500 hover:text-stone-900 flex items-center gap-1.5">{step===2&&<ArrowRight size={16}/>}{step===1?'انصراف':'بازگشت'}</button>{step===1?<button disabled={!customerValid} onClick={()=>setStep(2)} className="bg-[#292820] hover:bg-black text-white rounded-2xl px-8 py-3.5 text-sm font-bold disabled:bg-stone-300 flex items-center gap-2 transition">ادامه به پرداخت <ArrowLeft size={16}/></button>:<div className="flex flex-col items-end gap-1.5">{submitError&&<span className="text-[11px] text-red-600 max-w-[240px] text-left leading-5">{submitError}</span>}<button disabled={!receipt||submitting} onClick={submitOrder} className="bg-[#292820] hover:bg-black text-white rounded-2xl px-8 py-3.5 text-sm font-bold disabled:bg-stone-300 flex items-center gap-2 transition">{submitting?<><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> در حال ثبت...</>:<>ثبت نهایی سفارش <Check size={16}/></>}</button></div>}</div></>}
    </div></div>}
    {toast&&<div key={toast.id} className={`anim-toast fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[130] max-w-[92vw] flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-medium shadow-2xl border ${toast.kind==='error'?'bg-red-50 text-red-800 border-red-200':toast.kind==='warn'?'bg-amber-50 text-amber-900 border-amber-200':'bg-[#292820] text-white border-white/10'}`}>{toast.kind==='error'?<AlertCircle size={17} className="shrink-0"/>:toast.kind==='warn'?<Info size={17} className="shrink-0"/>:<CheckCircle2 size={17} className="shrink-0 text-emerald-400"/>}<span>{toast.msg}</span></div>}
  </div>;
}
export default function App(){return <AppContent/>;}
