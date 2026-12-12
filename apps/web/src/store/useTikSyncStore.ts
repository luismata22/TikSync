import { create } from 'zustand';
import type {
  GiftCatalogItem,
  LiveFeedEvent,
  LiveSessionState,
  LoginInput,
  PlatformPublicConfig,
  PublicUser,
  RegisterInput,
  RegisterResponse,
  VerifyEmailInput,
} from '@tiksync/shared';
import { getCurrentLanguage, pickLang, translate } from '../i18n';
import {
  api,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
  type StreamerGameDetail,
  type StreamerGameSummary,
} from '../lib/api';
import { connectSocket, disconnectSocket } from '../lib/socket';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

interface TikSyncStoreState {
  // Autenticación
  token: string | null;
  user: PublicUser | null;
  isCheckingAuth: boolean;
  sessionExpiredMessage: string | null;

  // Datos del panel Streamer
  socketConnected: boolean;
  isLoadingStreamerData: boolean;
  games: StreamerGameSummary[];
  selectedGameId: string | null;
  selectedGameDetail: StreamerGameDetail | null;
  gifts: GiftCatalogItem[];
  giftsCountryCode: string;
  sessionState: LiveSessionState;
  feed: LiveFeedEvent[];

  // Configuración pública de plataforma (Términos y Redes Sociales)
  platformConfig: PlatformPublicConfig | null;

  // Indicador de novedades recientes (últimos 7 días)
  hasRecentAnnouncements: boolean;
  recentAnnouncementsCount: number;
  hasLoadedAnnouncementsMeta: boolean;

  // Notificaciones
  toasts: ToastItem[];

  // Acciones de notificaciones
  pushToast: (type: ToastItem['type'], message: string) => void;
  dismissToast: (id: string) => void;
  clearFeed: () => void;

  // Acciones de plataforma
  loadPlatformConfig: () => Promise<void>;
  loadAnnouncementsMeta: () => Promise<void>;

  // Acciones de autenticación
  bootstrapAuth: () => Promise<void>;
  login: (input: LoginInput) => Promise<PublicUser>;
  register: (input: RegisterInput) => Promise<RegisterResponse>;
  verifyEmail: (input: VerifyEmailInput) => Promise<PublicUser>;
  completeOAuthLogin: (token: string) => Promise<PublicUser>;
  logout: (silent?: boolean) => void;
  setUser: (user: PublicUser) => void;
  clearSessionExpiredMessage: () => void;

  // Acciones del panel Streamer
  initializeStreamerData: () => Promise<void>;
  initSocketListeners: () => () => void;
  refreshGames: () => Promise<void>;
  refreshSelectedGame: (gameId?: string | null) => Promise<void>;
  refreshGifts: (countryCode?: string) => Promise<void>;
  selectGame: (gameId: string | null, syncAsActiveOnServer?: boolean) => Promise<void>;
}

const DEFAULT_SESSION_STATE: LiveSessionState = {
  activeGameId: null,
  tiktokUsername: null,
  robloxUsername: null,
  connectionStatus: 'DISCONNECTED',
  interactionState: 'STOPPED',
  viewerCount: 0,
  totalLikes: 0,
  queueSize: 0,
  webGameConnected: false,
  webGameConnectedCount: 0,
  lastError: null,
};

const MAX_FEED_ITEMS = 120;

export const useTikSyncStore = create<TikSyncStoreState>((set, get) => ({
  token: getStoredToken(),
  user: null,
  isCheckingAuth: true,
  sessionExpiredMessage: null,

  socketConnected: false,
  isLoadingStreamerData: false,
  games: [],
  selectedGameId: null,
  selectedGameDetail: null,
  gifts: [],
  giftsCountryCode: 'VE',
  sessionState: DEFAULT_SESSION_STATE,
  feed: [],
  platformConfig: null,
  hasRecentAnnouncements: false,
  recentAnnouncementsCount: 0,
  hasLoadedAnnouncementsMeta: false,
  toasts: [],

  loadPlatformConfig: async () => {
    try {
      const config = await api.getPublicPlatformConfig();
      set({ platformConfig: config });
    } catch {
      // Silencioso para no interrumpir la navegación si falla el endpoint público
    }
  },

  loadAnnouncementsMeta: async () => {
    if (!get().token) return;
    try {
      const data = await api.getAnnouncements();
      set({
        hasRecentAnnouncements: data.hasRecent,
        recentAnnouncementsCount: data.recentCount,
        hasLoadedAnnouncementsMeta: true,
      });
    } catch {
      // Silencioso para no interrumpir la navegación
    }
  },

  pushToast: (type, message) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-4), { id, type, message }],
    }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 4500);
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),

  clearFeed: () => set({ feed: [] }),

  clearSessionExpiredMessage: () => set({ sessionExpiredMessage: null }),

  bootstrapAuth: async () => {
    setUnauthorizedHandler((reason) => {
      const hadSession = Boolean(get().token || get().user);
      get().logout(true);
      if (hadSession) {
        const lang = getCurrentLanguage();
        const notice =
          reason === 'disabled'
            ? pickLang(
                lang,
                'Tu cuenta ha sido inhabilitada por un administrador.',
                'Your account has been disabled by an administrator.',
              )
            : translate('auth.sessionExpired', undefined, lang);
        set({ sessionExpiredMessage: notice });
        get().pushToast('warning', notice);
      }
    });

    const stored = getStoredToken();
    if (!stored) {
      set({ token: null, user: null, isCheckingAuth: false });
      return;
    }

    set({ isCheckingAuth: true, token: stored });
    try {
      const user = await api.getMe();
      set({
        user,
        token: stored,
        giftsCountryCode: user.countryCode ?? 'VE',
        isCheckingAuth: false,
        sessionExpiredMessage: null,
      });
    } catch {
      setStoredToken(null);
      disconnectSocket();
      set({
        token: null,
        user: null,
        isCheckingAuth: false,
        sessionExpiredMessage: translate('auth.sessionExpired'),
      });
    }
  },

  login: async (input) => {
    const auth = await api.login(input);
    setStoredToken(auth.token);
    set({
      token: auth.token,
      user: auth.user,
      giftsCountryCode: auth.user.countryCode ?? 'VE',
      feed: [],
      sessionState: DEFAULT_SESSION_STATE,
      sessionExpiredMessage: null,
    });
    return auth.user;
  },

  register: async (input) => {
    const res = await api.register(input);
    if (!res.requiresEmailVerification && res.token && res.user) {
      setStoredToken(res.token);
      set({
        token: res.token,
        user: res.user,
        giftsCountryCode: res.user.countryCode ?? 'VE',
        feed: [],
        sessionState: DEFAULT_SESSION_STATE,
      });
    }
    return res;
  },

  verifyEmail: async (input) => {
    const auth = await api.verifyEmail(input);
    setStoredToken(auth.token);
    set({
      token: auth.token,
      user: auth.user,
      giftsCountryCode: auth.user.countryCode ?? 'VE',
      feed: [],
      sessionState: DEFAULT_SESSION_STATE,
    });
    return auth.user;
  },

  completeOAuthLogin: async (token) => {
    setStoredToken(token);
    set({ token, isCheckingAuth: true });
    try {
      const user = await api.getMe();
      set({
        token,
        user,
        giftsCountryCode: user.countryCode ?? 'VE',
        feed: [],
        sessionState: DEFAULT_SESSION_STATE,
        isCheckingAuth: false,
      });
      return user;
    } catch (error) {
      setStoredToken(null);
      set({ token: null, user: null, isCheckingAuth: false });
      throw error;
    }
  },

  logout: (silent = false) => {
    setStoredToken(null);
    disconnectSocket();
    set({
      token: null,
      user: null,
      socketConnected: false,
      games: [],
      selectedGameId: null,
      selectedGameDetail: null,
      gifts: [],
      sessionState: DEFAULT_SESSION_STATE,
      feed: [],
      hasRecentAnnouncements: false,
      recentAnnouncementsCount: 0,
      hasLoadedAnnouncementsMeta: false,
    });
    if (!silent) {
      get().pushToast('info', translate('store.sessionClosed'));
    }
  },

  setUser: (user) =>
    set({
      user,
      giftsCountryCode: user.countryCode ?? 'VE',
    }),

  initializeStreamerData: async () => {
    const user = get().user;
    if (!user) return;

    set({ isLoadingStreamerData: true });
    try {
      const [games, giftPayload, sessionState] = await Promise.all([
        api.getGames(),
        api.getGifts({ countryCode: user.countryCode ?? 'VE' }),
        api.getLiveState(),
      ]);

      const accessibleGames = games.filter((g) => g.hasAccess);
      const currentSelected = get().selectedGameId;
      const validCurrent =
        currentSelected && accessibleGames.some((g) => g.id === currentSelected)
          ? currentSelected
          : null;

      const initialGameId =
        validCurrent ??
        (sessionState.activeGameId &&
        accessibleGames.some((g) => g.id === sessionState.activeGameId)
          ? sessionState.activeGameId
          : null) ??
        accessibleGames[0]?.id ??
        null;

      set({
        games,
        gifts: giftPayload.gifts,
        giftsCountryCode: giftPayload.countryCode,
        sessionState,
        selectedGameId: initialGameId,
      });

      if (initialGameId) {
        await get().refreshSelectedGame(initialGameId);
      } else {
        set({ selectedGameDetail: null });
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : pickLang(
              getCurrentLanguage(),
              'No se pudo cargar la configuración del streamer.',
              'Could not load streamer configuration.',
            );
      get().pushToast('error', message);
    } finally {
      set({ isLoadingStreamerData: false });
    }
  },

  initSocketListeners: () => {
    const token = get().token;
    if (!token) {
      return () => undefined;
    }

    const socket = connectSocket(token);

    const onConnect = (): void => {
      set({ socketConnected: true });
      socket.emit('session:requestState');
    };

    const onDisconnect = (): void => {
      set({ socketConnected: false });
    };

    const onSessionState = (sessionState: LiveSessionState): void => {
      set((state) => ({
        sessionState,
        selectedGameId: state.selectedGameId ?? sessionState.activeGameId,
      }));
    };

    const onFeedEvent = (event: LiveFeedEvent): void => {
      set((state) => ({
        feed: [event, ...state.feed].slice(0, MAX_FEED_ITEMS),
      }));
    };

    const onQueueUpdated = ({ gameId, queueSize }: { gameId: string; queueSize: number }): void => {
      set((state) => ({
        games: state.games.map((g) => (g.id === gameId ? { ...g, queueSize } : g)),
        selectedGameDetail:
          state.selectedGameDetail && state.selectedGameDetail.id === gameId
            ? { ...state.selectedGameDetail, queueSize }
            : state.selectedGameDetail,
      }));
    };

    const onTikTokError = ({ message }: { message: string; timestamp: string }): void => {
      get().pushToast('warning', `TikTok Live: ${message}`);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('session:state', onSessionState);
    socket.on('feed:event', onFeedEvent);
    socket.on('queue:updated', onQueueUpdated);
    socket.on('tiktok:error', onTikTokError);

    if (socket.connected) {
      onConnect();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('session:state', onSessionState);
      socket.off('feed:event', onFeedEvent);
      socket.off('queue:updated', onQueueUpdated);
      socket.off('tiktok:error', onTikTokError);
    };
  },

  refreshGames: async () => {
    const games = await api.getGames();
    const accessibleGames = games.filter((g) => g.hasAccess);
    const currentSelected = get().selectedGameId;
    const stillExists =
      currentSelected && accessibleGames.some((g) => g.id === currentSelected);
    const nextSelectedId = stillExists ? currentSelected : (accessibleGames[0]?.id ?? null);

    set({ games, selectedGameId: nextSelectedId });
    if (nextSelectedId) {
      await get().refreshSelectedGame(nextSelectedId);
    } else {
      set({ selectedGameDetail: null });
    }
  },

  refreshSelectedGame: async (explicitId) => {
    const targetId = explicitId !== undefined ? explicitId : get().selectedGameId;
    if (!targetId) {
      set({ selectedGameDetail: null });
      return;
    }
    try {
      const detail = await api.getGame(targetId);
      set({ selectedGameDetail: detail });
    } catch {
      set({ selectedGameDetail: null });
    }
  },

  refreshGifts: async (countryCode) => {
    const targetCountry = countryCode ?? get().user?.countryCode ?? get().giftsCountryCode ?? 'VE';
    const res = await api.getGifts({ countryCode: targetCountry });
    set({ gifts: res.gifts, giftsCountryCode: res.countryCode });
  },

  selectGame: async (gameId, syncAsActiveOnServer = true) => {
    set({ selectedGameId: gameId });
    if (syncAsActiveOnServer) {
      try {
        const sessionState = await api.setActiveGame(gameId);
        set({ sessionState });
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : translate('store.selectGameError');
        get().pushToast('error', message);
      }
    }
    await get().refreshSelectedGame(gameId);
  },
}));
