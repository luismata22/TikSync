export interface AdminDashboardLiveStreamer {
  userId: string;
  username: string;
  name: string;
  tiktokUsername: string;
  robloxUsername: string | null;
  gameId: string | null;
  gameName: string | null;
  viewerCount: number;
  totalLikes: number;
  sessionEventsCount: number;
  connectedSince: string | null;
}

export interface AdminDashboardPlanBreakdown {
  planKey: string;
  planName: string;
  count: number;
  isTrial: boolean;
  isFree: boolean;
}

export interface AdminDashboardExpiringSubscription {
  id: string;
  userId: string;
  username: string;
  name: string;
  email: string;
  planName: string;
  isTrial: boolean;
  expiresAt: string;
  daysLeft: number;
}

export interface AdminDashboardPendingPayment {
  id: string;
  userId: string;
  username: string;
  name: string;
  email: string;
  planName: string;
  paymentMethodName: string | null;
  providerType: string | null;
  amountPaid: number;
  paymentReference: string | null;
  createdAt: string;
}

export interface AdminDashboardTopGame {
  gameId: string;
  name: string;
  slug: string;
  eventsCount: number;
}

export interface AdminDashboardTopAction {
  actionKey: string;
  displayName: string;
  gameName: string;
  category: string;
  count: number;
}

export interface AdminDashboardRecentUser {
  id: string;
  username: string;
  name: string;
  email: string;
  role: string;
  subscriptionStatus: string;
  activePlanName: string | null;
  isTrial: boolean;
  createdAt: string;
}

export interface AdminDashboardStats {
  generatedAt: string;
  realtime: {
    liveStreamersCount: number;
    connectedSocketsCount: number;
    uniqueConnectedUsersCount: number;
    liveStreamers: AdminDashboardLiveStreamer[];
  };
  users: {
    total: number;
    newToday: number;
    newLast7Days: number;
    activeCount: number;
    inactiveCount: number;
  };
  subscriptions: {
    totalActive: number;
    totalPaidActive: number;
    totalTrialActive: number;
    totalFreeUsers: number;
    byPlan: AdminDashboardPlanBreakdown[];
    expiringSoonCount: number;
    expiringSoon: AdminDashboardExpiringSubscription[];
  };
  finance: {
    revenueThisMonth: number;
    revenueTotal: number;
    approvedPaymentsThisMonth: number;
    pendingPaymentsCount: number;
    pendingPayments: AdminDashboardPendingPayment[];
  };
  activity: {
    eventsLast24h: number;
    eventsTotal: number;
    topGames: AdminDashboardTopGame[];
    topActions: AdminDashboardTopAction[];
    catalogHealth: {
      totalGifts: number;
      readyForRoblox: number;
      missingRobloxAsset: number;
      readinessPercent: number;
    };
  };
  supportAndRecent: {
    openFeedbackCount: number;
    inReviewFeedbackCount: number;
    bugsOpenCount: number;
    improvementsOpenCount: number;
    recentUsers: AdminDashboardRecentUser[];
  };
}
