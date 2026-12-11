import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { createOperationId } from '../api/operationId';
import { useAuth } from './AuthContext';

export type DemoMethod = { id: string; brand: string; lastFour: string; isDefault: boolean; createdAt: string };
type Billing = {
  methods: DemoMethod[]; selectedMethod: DemoMethod | undefined; loading: boolean; error: string;
  plusActive: boolean; expiresAt: string | null;
  refresh: () => Promise<void>; saveMethod: (cardNumber: string) => Promise<void>;
  selectMethod: (id: string) => Promise<void>; removeMethod: (id: string) => Promise<void>;
  activatePlus: () => Promise<void>;
};
const BillingContext = createContext<Billing | null>(null);
const base = '/api/v1/subscriptions/me';
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid subscription response.');
  return value as Record<string, unknown>;
};
function method(value: unknown): DemoMethod {
  const item = object(value);
  if (typeof item.id !== 'string' || item.brand !== 'demo' || typeof item.lastFour !== 'string'
    || !/^\d{4}$/.test(item.lastFour) || typeof item.isDefault !== 'boolean' || typeof item.createdAt !== 'string') {
    throw new Error('Invalid payment method response.');
  }
  return item as DemoMethod;
}

export function BillingProvider({ children }: { children: ReactNode }) {
  const { account, requestForAccount } = useAuth();
  const accountId = account?.id;
  const [methods, setMethods] = useState<DemoMethod[]>([]);
  const [plusActive, setPlusActive] = useState(false);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const call = useCallback((path: string, options?: Parameters<typeof requestForAccount>[2]) => {
    if (!accountId) return Promise.reject(new Error('Sign in to manage your subscription.'));
    return requestForAccount(accountId, path, options);
  }, [accountId, requestForAccount]);
  const refresh = useCallback(async () => {
    if (!accountId) { setMethods([]); setPlusActive(false); setLoading(false); return; }
    setLoading(true);
    try {
      const [listValue, statusValue] = await Promise.all([call(`${base}/payment-methods`), call(base)]);
      const list = object(listValue), status = object(statusValue), offer = object(status.currentOffer);
      if (!Array.isArray(list.items) || !['free', 'plus'].includes(String(offer.planId))) throw new Error('Invalid subscription response.');
      const next = list.items.map(method);
      if (list.defaultPaymentMethodId !== null && typeof list.defaultPaymentMethodId !== 'string') throw new Error('Invalid payment method selection.');
      setMethods(next);
      setPlusActive(offer.planId === 'plus');
      setExpiresAt(typeof status.expiresAt === 'string' ? status.expiresAt : null);
      setError('');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load subscription.'); throw cause; }
    finally { setLoading(false); }
  }, [accountId, call]);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => { if (active) return refresh(); }).catch(() => undefined);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void refresh().catch(() => undefined); });
    return () => { active = false; listener.remove(); };
  }, [refresh]);
  async function saveMethod(cardNumber: string) {
    const digits = cardNumber.replace(/\D/g, '');
    if (!/^\d{13,19}$/.test(digits)) throw new Error('Enter a valid card number.');
    method(await call(`${base}/payment-methods`, { method: 'POST', body: { cardNumber: digits } }));
    await refresh();
  }
  async function selectMethod(id: string) {
    try {
      method(await call(`${base}/payment-methods/${encodeURIComponent(id)}/default`, { method: 'PATCH' }));
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not select payment method.'); throw cause; }
  }
  async function removeMethod(id: string) {
    try {
      await call(`${base}/payment-methods/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not remove payment method.'); throw cause; }
  }
  async function activatePlus() {
    const result = object(await call(`${base}/change`, { method: 'POST', body: { operationId: createOperationId(), planId: 'plus' } }));
    if (object(result.offer).planId !== 'plus' || result.paidActivation !== false) throw new Error('Could not confirm Plus activation. Refresh your subscription.');
    await refresh();
  }
  const selectedMethod = methods.find(item => item.isDefault);
  return <BillingContext.Provider value={{ methods, selectedMethod, loading, error, plusActive, expiresAt, refresh, saveMethod, selectMethod, removeMethod, activatePlus }}>{children}</BillingContext.Provider>;
}

export function useBilling() {
  const value = useContext(BillingContext);
  if (!value) throw new Error('BillingProvider is required');
  return value;
}
