import { create } from 'zustand';
import { getUserToken, setUserToken, userLogin, userLogout, userMe, userRegister, type UserInfo } from './api';

interface UserState {
  user: UserInfo | null;
  token: string;
  loading: boolean;
  error: string | null;
  init: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string, email: string) => Promise<{ needsConfirmation?: boolean; message?: string }>;
  logout: () => Promise<void>;
  clearError: () => void;
}

export const useUser = create<UserState>((set, get) => ({
  user: null,
  token: getUserToken(),
  loading: false,
  error: null,
  init: async () => {
    const token = getUserToken();
    if (!token) { set({ user: null, token: '' }); return; }
    try {
      const r = await userMe();
      set({ user: r.user, token });
    } catch {
      setUserToken('');
      set({ user: null, token: '' });
    }
  },
  login: async (username, password) => {
    set({ loading: true, error: null });
    try {
      const r = await userLogin(username, password);
      setUserToken(r.token);
      set({ user: r.user, token: r.token, loading: false });
    } catch (e: any) {
      set({ loading: false, error: e?.message || 'Login failed' });
      throw e;
    }
  },
  register: async (username, password, email) => {
    set({ loading: true, error: null });
    try {
      const r = await userRegister(username, password, email);
      if (r.needsConfirmation) {
        set({ loading: false, error: null });
        return { needsConfirmation: true, message: r.message };
      }
      if (r.token && r.user) {
        setUserToken(r.token);
        set({ user: r.user, token: r.token, loading: false });
      } else {
        set({ loading: false });
      }
      return { needsConfirmation: !!r.needsConfirmation, message: r.message };
    } catch (e: any) {
      set({ loading: false, error: e?.message || 'Register failed' });
      throw e;
    }
  },
  logout: async () => {
    try { await userLogout(); } catch {}
    setUserToken('');
    set({ user: null, token: '', error: null });
  },
  clearError: () => set({ error: null }),
}));