import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// One-time cleanup: old carts referenced demo PRODUCTS that no longer exist.
try { localStorage.removeItem('freshcart_items'); } catch {}
createRoot(document.getElementById('root')!).render(<App />);
