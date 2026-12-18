import React from 'react';
import { Bell, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../context/RouterContext.tsx';
import type { UserRole } from '../types/careerhub.ts';

export interface SidebarNavItem {
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface DashboardShellProps {
  title: string;
  subtitle?: string;
  requiredRole: UserRole;
  navItems: SidebarNavItem[];
  children: React.ReactNode;
}

export function DashboardShell({
  title,
  subtitle,
  requiredRole,
  navItems,
  children,
}: DashboardShellProps) {
  const { user, unreadNotifications } = useAuth();
  const { pathname, navigate } = useRouter();

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-[#2563EB] dark:text-cyan-400 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#102A56] dark:text-white">
          Sign In Required
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Please sign in with a {requiredRole.toLowerCase()} account to access this workspace.
        </p>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="px-5 py-2.5 rounded-lg bg-[#2563EB] text-white text-sm font-semibold hover:bg-blue-700"
        >
          Go to Login
        </button>
      </div>
    );
  }

  if (user.role !== requiredRole) {
    const homeDash =
      user.role === 'ADMIN'
        ? '/admin/dashboard'
        : user.role === 'RECRUITER'
          ? '/recruiter/dashboard'
          : '/candidate/dashboard';
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-[#102A56] dark:text-white">
          Role Access Restricted
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          This area requires {requiredRole.toLowerCase()} permissions. You are signed in as {user.role.toLowerCase()}.
        </p>
        <button
          type="button"
          onClick={() => navigate(homeDash)}
          className="px-5 py-2.5 rounded-lg bg-[#2563EB] text-white text-sm font-semibold"
        >
          Go to Your Dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2 lg:sticky lg:top-24">
          <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-2">
            <p className="text-xs font-medium text-[#2563EB] dark:text-cyan-400">
              {requiredRole === 'CANDIDATE'
                ? 'Candidate Workspace'
                : requiredRole === 'RECRUITER'
                  ? 'Recruiter Console'
                  : 'Platform Admin'}
            </p>
            <p className="font-display text-sm font-bold text-[#102A56] dark:text-white truncate mt-0.5">
              {user.fullName}
            </p>
          </div>

          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.path;
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#102A56] dark:bg-[#2563EB] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-[#F4F7FC] dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => navigate('/notifications')}
            className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
              pathname === '/notifications'
                ? 'bg-[#102A56] dark:bg-[#2563EB] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-[#F4F7FC] dark:hover:bg-slate-800'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <Bell className="w-4 h-4 shrink-0" /> Notifications
            </span>
            {unreadNotifications > 0 && (
              <span className="font-mono tabular-nums text-xs font-semibold px-1.5 py-0.5 rounded bg-[#2563EB]/15 text-[#2563EB] dark:text-cyan-300">
                {unreadNotifications}
              </span>
            )}
          </button>
        </aside>

        <section className="lg:col-span-9 space-y-6 min-w-0">
          <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#102A56] dark:text-white">
              {title}
            </h1>
            {subtitle && (
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{subtitle}</p>
            )}
          </div>
          {children}
        </section>
      </div>
    </div>
  );
}
