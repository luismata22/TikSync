import { Router } from 'express';
import type {
  AdminDashboardExpiringSubscription,
  AdminDashboardLiveStreamer,
  AdminDashboardPendingPayment,
  AdminDashboardPlanBreakdown,
  AdminDashboardStats,
  AdminDashboardTopAction,
  AdminDashboardTopGame,
} from '@tiksync/shared';
import { prisma } from '../db/prisma.js';
import { realtimeHub } from '../realtime/socket.js';
import { sessionStateService } from '../services/sessionState.js';
import { asyncHandler } from '../utils/errors.js';

export const adminDashboardRouter = Router();

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * GET /api/admin/dashboard-stats
 * Endpoint consolidado de métricas ejecutivas para el Dashboard del Panel de Administrador.
 */
adminDashboardRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(now.getTime() - 7 * DAY_MS);
    const twentyFourHoursAgo = new Date(now.getTime() - DAY_MS);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const expiringThreshold = new Date(now.getTime() + 7 * DAY_MS);

    // 1. Pulso en tiempo real (en memoria)
    const liveSnapshots = sessionStateService.getLiveSessionsSnapshot();
    const socketStats = realtimeHub.getConnectionStats();

    const liveUserIds = Array.from(new Set(liveSnapshots.map((s) => s.userId)));
    const liveGameIds = Array.from(
      new Set(liveSnapshots.map((s) => s.activeGameId).filter((id): id is string => Boolean(id))),
    );

    const [
      liveUsers,
      liveGames,
      totalUsers,
      newUsersToday,
      newUsersLast7Days,
      activeUsersCount,
      activeSubscriptions,
      approvedPaidSubscriptions,
      pendingSubscriptions,
      eventsLast24h,
      eventsTotal,
      topGameGroups,
      topActionGroups,
      allGames,
      allActions,
      totalGiftsCatalog,
      readyGiftsCatalog,
      feedbackGroups,
      recentUsersRaw,
    ] = await Promise.all([
      liveUserIds.length > 0
        ? prisma.user.findMany({
            where: { id: { in: liveUserIds } },
            select: { id: true, username: true, name: true },
          })
        : Promise.resolve([]),
      liveGameIds.length > 0
        ? prisma.game.findMany({
            where: { id: { in: liveGameIds } },
            select: { id: true, name: true },
          })
        : Promise.resolve([]),

      // Usuarios
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: startOfToday } } }),
      prisma.user.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
      prisma.user.count({ where: { isActive: true } }),

      // Suscripciones activas vigentes
      prisma.userSubscription.findMany({
        where: {
          status: 'ACTIVE',
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        include: {
          plan: { select: { id: true, name: true, price: true } },
          user: { select: { id: true, username: true, name: true, email: true } },
        },
        orderBy: { expiresAt: 'asc' },
      }),

      // Pagos aprobados (ACTIVE o EXPIRED, excluyendo trials $0)
      prisma.userSubscription.findMany({
        where: {
          status: { in: ['ACTIVE', 'EXPIRED'] },
          isTrial: false,
          amountPaid: { gt: 0 },
        },
        select: {
          amountPaid: true,
          startsAt: true,
          createdAt: true,
        },
      }),

      // Pagos pendientes de aprobación
      prisma.userSubscription.findMany({
        where: { status: 'PENDING' },
        include: {
          user: { select: { id: true, username: true, name: true, email: true } },
          plan: { select: { name: true } },
          paymentMethod: { select: { name: true, providerType: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),

      // Actividad de juegos y eventos
      prisma.eventLog.count({
        where: {
          createdAt: { gte: twentyFourHoursAgo },
          status: { not: 'IGNORED' },
        },
      }),
      prisma.eventLog.count({
        where: { status: { not: 'IGNORED' } },
      }),
      prisma.eventLog.groupBy({
        by: ['gameId'],
        where: { status: { not: 'IGNORED' } },
        _count: { _all: true },
        orderBy: { _count: { gameId: 'desc' } },
        take: 5,
      }),
      prisma.eventLog.groupBy({
        by: ['gameId', 'actionKey'],
        where: { status: { not: 'IGNORED' } },
        _count: { _all: true },
        orderBy: { _count: { actionKey: 'desc' } },
        take: 6,
      }),
      prisma.game.findMany({
        select: { id: true, name: true, slug: true },
      }),
      prisma.gameAction.findMany({
        select: { gameId: true, actionKey: true, displayName: true, category: true },
      }),

      // Salud del catálogo de regalos (agrupado por giftId único o total de filas)
      prisma.giftCatalog.count(),
      prisma.giftCatalog.count({
        where: {
          AND: [{ robloxAssetId: { not: null } }, { robloxAssetId: { not: '' } }],
        },
      }),

      // Soporte / Feedback (Mejoras y Errores)
      prisma.gameFeedback.groupBy({
        by: ['status', 'type'],
        where: { status: { in: ['OPEN', 'IN_REVIEW'] } },
        _count: { _all: true },
      }),

      // Últimos 5 usuarios registrados
      prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          username: true,
          name: true,
          email: true,
          role: true,
          subscriptionStatus: true,
          createdAt: true,
          subscriptions: {
            where: {
              status: 'ACTIVE',
              OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              isTrial: true,
              plan: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    // Mapear Streamers en Vivo
    const liveUserMap = new Map(liveUsers.map((u) => [u.id, u]));
    const liveGameMap = new Map(liveGames.map((g) => [g.id, g.name]));
    const liveStreamers: AdminDashboardLiveStreamer[] = liveSnapshots.map((snap) => {
      const userInfo = liveUserMap.get(snap.userId);
      return {
        userId: snap.userId,
        username: userInfo?.username ?? snap.tiktokUsername,
        name: userInfo?.name ?? snap.tiktokUsername,
        tiktokUsername: snap.tiktokUsername,
        robloxUsername: snap.robloxUsername,
        gameId: snap.activeGameId,
        gameName: snap.activeGameId ? (liveGameMap.get(snap.activeGameId) ?? null) : null,
        viewerCount: snap.viewerCount,
        totalLikes: snap.totalLikes,
        sessionEventsCount: snap.sessionEventsCount,
        connectedSince: snap.connectedSince,
      };
    });

    // Desglose de planes activos (incluyendo usuarios en plan gratuito)
    const activeUserIdsWithSub = new Set<string>();
    const planCountMap = new Map<string, AdminDashboardPlanBreakdown>();
    let totalPaidActive = 0;
    let totalTrialActive = 0;
    const expiringSoon: AdminDashboardExpiringSubscription[] = [];

    for (const sub of activeSubscriptions) {
      activeUserIdsWithSub.add(sub.userId);
      if (sub.isTrial) {
        totalTrialActive += 1;
      } else {
        totalPaidActive += 1;
      }

      const planKey = sub.isTrial ? `trial:${sub.planId}` : `paid:${sub.planId}`;
      const planLabel = sub.isTrial ? `${sub.plan.name} (Trial)` : sub.plan.name;
      const existing = planCountMap.get(planKey);
      if (existing) {
        existing.count += 1;
      } else {
        planCountMap.set(planKey, {
          planKey,
          planName: planLabel,
          count: 1,
          isTrial: sub.isTrial,
          isFree: false,
        });
      }

      if (sub.expiresAt && sub.expiresAt <= expiringThreshold) {
        const diffMs = sub.expiresAt.getTime() - now.getTime();
        const daysLeft = Math.max(0, Math.ceil(diffMs / DAY_MS));
        expiringSoon.push({
          id: sub.id,
          userId: sub.userId,
          username: sub.user.username,
          name: sub.user.name,
          email: sub.user.email,
          planName: sub.plan.name,
          isTrial: sub.isTrial,
          expiresAt: sub.expiresAt.toISOString(),
          daysLeft,
        });
      }
    }

    const totalFreeUsers = Math.max(0, totalUsers - activeUserIdsWithSub.size);
    const byPlan: AdminDashboardPlanBreakdown[] = [
      ...Array.from(planCountMap.values()).sort((a, b) => b.count - a.count),
      {
        planKey: 'free',
        planName: 'Gratis (Sin Plan Activo)',
        count: totalFreeUsers,
        isTrial: false,
        isFree: true,
      },
    ];

    // Resumen financiero
    let revenueTotal = 0;
    let revenueThisMonth = 0;
    let approvedPaymentsThisMonth = 0;
    for (const row of approvedPaidSubscriptions) {
      revenueTotal += row.amountPaid;
      const effectiveDate = row.startsAt ?? row.createdAt;
      if (effectiveDate >= startOfMonth) {
        revenueThisMonth += row.amountPaid;
        approvedPaymentsThisMonth += 1;
      }
    }
    revenueTotal = Math.round(revenueTotal * 100) / 100;
    revenueThisMonth = Math.round(revenueThisMonth * 100) / 100;

    const pendingPaymentsCount = await prisma.userSubscription.count({
      where: { status: 'PENDING' },
    });

    const pendingPayments: AdminDashboardPendingPayment[] = pendingSubscriptions.map((sub) => ({
      id: sub.id,
      userId: sub.userId,
      username: sub.user.username,
      name: sub.user.name,
      email: sub.user.email,
      planName: sub.plan.name,
      paymentMethodName: sub.paymentMethod?.name ?? null,
      providerType: sub.paymentMethod?.providerType ?? null,
      amountPaid: sub.amountPaid,
      paymentReference: sub.paymentReference,
      createdAt: sub.createdAt.toISOString(),
    }));

    // Top juegos y acciones
    const gameById = new Map(allGames.map((g) => [g.id, g]));
    const actionLookup = new Map(
      allActions.map((a) => [`${a.gameId}:${a.actionKey}`, a]),
    );

    const topGames: AdminDashboardTopGame[] = topGameGroups.map((group) => {
      const game = gameById.get(group.gameId);
      return {
        gameId: group.gameId,
        name: game?.name ?? 'Juego eliminado',
        slug: game?.slug ?? '',
        eventsCount: group._count._all,
      };
    });

    const topActions: AdminDashboardTopAction[] = topActionGroups.map((group) => {
      const action = actionLookup.get(`${group.gameId}:${group.actionKey}`);
      const game = gameById.get(group.gameId);
      return {
        actionKey: group.actionKey,
        displayName: action?.displayName ?? group.actionKey,
        gameName: game?.name ?? 'Juego',
        category: action?.category ?? 'General',
        count: group._count._all,
      };
    });

    // Salud del catálogo
    const missingRobloxAsset = Math.max(0, totalGiftsCatalog - readyGiftsCatalog);
    const readinessPercent =
      totalGiftsCatalog > 0 ? Math.round((readyGiftsCatalog / totalGiftsCatalog) * 100) : 0;

    // Feedback / Soporte
    let openFeedbackCount = 0;
    let inReviewFeedbackCount = 0;
    let bugsOpenCount = 0;
    let improvementsOpenCount = 0;
    for (const grp of feedbackGroups) {
      if (grp.status === 'OPEN') {
        openFeedbackCount += grp._count._all;
      } else if (grp.status === 'IN_REVIEW') {
        inReviewFeedbackCount += grp._count._all;
      }
      if (grp.type === 'BUG') {
        bugsOpenCount += grp._count._all;
      } else if (grp.type === 'IMPROVEMENT') {
        improvementsOpenCount += grp._count._all;
      }
    }

    const recentUsers = recentUsersRaw.map((u) => {
      const activeSub = u.subscriptions[0] ?? null;
      return {
        id: u.id,
        username: u.username,
        name: u.name,
        email: u.email,
        role: u.role,
        subscriptionStatus: u.subscriptionStatus,
        activePlanName: activeSub?.plan.name ?? null,
        isTrial: activeSub?.isTrial ?? false,
        createdAt: u.createdAt.toISOString(),
      };
    });

    const payload: AdminDashboardStats = {
      generatedAt: now.toISOString(),
      realtime: {
        liveStreamersCount: liveStreamers.length,
        connectedSocketsCount: socketStats.connectedSocketsCount,
        uniqueConnectedUsersCount: socketStats.uniqueConnectedUsersCount,
        liveStreamers,
      },
      users: {
        total: totalUsers,
        newToday: newUsersToday,
        newLast7Days: newUsersLast7Days,
        activeCount: activeUsersCount,
        inactiveCount: Math.max(0, totalUsers - activeUsersCount),
      },
      subscriptions: {
        totalActive: activeSubscriptions.length,
        totalPaidActive,
        totalTrialActive,
        totalFreeUsers,
        byPlan,
        expiringSoonCount: expiringSoon.length,
        expiringSoon: expiringSoon.slice(0, 8),
      },
      finance: {
        revenueThisMonth,
        revenueTotal,
        approvedPaymentsThisMonth,
        pendingPaymentsCount,
        pendingPayments,
      },
      activity: {
        eventsLast24h,
        eventsTotal,
        topGames,
        topActions,
        catalogHealth: {
          totalGifts: totalGiftsCatalog,
          readyForRoblox: readyGiftsCatalog,
          missingRobloxAsset,
          readinessPercent,
        },
      },
      supportAndRecent: {
        openFeedbackCount,
        inReviewFeedbackCount,
        bugsOpenCount,
        improvementsOpenCount,
        recentUsers,
      },
    };

    res.json(payload);
  }),
);
