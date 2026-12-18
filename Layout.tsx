import React, { useState } from 'react';
import {
  Bell,
  Briefcase,
  CheckCircle2,
  AlertCircle,
  Info,
  LogOut,
  Menu,
  Moon,
  Sun,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../context/RouterContext.tsx';
import { useTheme } from '../context/ThemeContext.tsx';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, unreadNotifications, toasts, dismissToast, logout } = useAuth();
  const { pathname, navigate } = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const dashboardPath =
    user?.role === 'ADMIN'
      ? '/admin/dashboard'
      : user?.role === 'RECRUITER'
        ? '/recruiter/dashboard'
        : '/candidate/dashboard';

  const navItems = [
    { label: 'Home', path: '/' },
    { label: 'Find Jobs', path: '/jobs' },
    { label: 'Companies', path: '/companies' },
    { label: 'Career Advice', path: '/career-advice' },
    { label: 'About Us', path: '/about' },
  ];

  const handleNav = (path: string) => {
    setMobileMenuOpen(false);
    navigate(path);
  };

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-slate-950 text-[#172B4D] dark:text-slate-100 transition-colors duration-150">
      {/* Top Bar: Clean 3-Zone Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleNav('/')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] rounded-md"
          >
            <span className="w-8 h-8 rounded-lg bg-[#102A56] dark:bg-[#2563EB] text-white flex items-center justify-center">
              <Briefcase className="w-4 h-4" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-[#102A56] dark:text-white">
              CareerHub
            </span>
          </button>

          {/* Zone 2: 5 Concise Single-Line Nav Links */}
          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            {navItems.map((item) => {
              const active =
                item.path === '/'
                  ? pathname === '/'
                  : pathname.startsWith(item.path);
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => handleNav(item.path)}
                  className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                    active
                      ? 'border-[#2563EB] text-[#102A56] dark:text-white font-semibold'
                      : 'border-transparent hover:text-[#102A56] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Actions & Controls */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
              className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#F4F7FC] dark:hover:bg-slate-900 transition-colors"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {user ? (
              <div className="hidden sm:flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleNav('/notifications')}
                  aria-label="Notifications"
                  className="relative w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#F4F7FC] dark:hover:bg-slate-900 transition-colors"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#2563EB] text-white text-[10px] font-mono font-semibold flex items-center justify-center">
                      {unreadNotifications > 9 ? '9+' : unreadNotifications}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleNav(dashboardPath)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#102A56] dark:bg-[#2563EB] text-white text-sm font-medium hover:bg-[#1a3d7a] dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                >
                  <UserIcon className="w-4 h-4" />
                  <span className="max-w-[120px] truncate">{user.fullName}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    navigate('/');
                  }}
                  aria-label="Sign out"
                  className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleNav('/login')}
                  className="px-3 py-2 text-sm font-medium text-[#172B4D] dark:text-slate-200 hover:text-[#2563EB] dark:hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0"
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => handleNav('/register/candidate')}
                  className="px-3 py-2 text-sm font-medium text-[#172B4D] dark:text-slate-200 hover:text-[#2563EB] dark:hover:text-cyan-400 transition-colors whitespace-nowrap shrink-0"
                >
                  Register
                </button>
                <button
                  type="button"
                  onClick={() => handleNav('/register/recruiter')}
                  className="px-4 py-2 rounded-lg bg-[#2563EB] text-white text-sm font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                >
                  Post a Job
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-4 space-y-2">
            {navItems.map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => handleNav(item.path)}
                className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-[#F4F7FC] dark:hover:bg-slate-900"
              >
                {item.label}
              </button>
            ))}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleNav(dashboardPath)}
                    className="w-full px-4 py-2.5 rounded-lg bg-[#102A56] dark:bg-[#2563EB] text-white text-sm font-semibold"
                  >
                    Open Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNav('/notifications')}
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm font-medium"
                  >
                    Notifications ({unreadNotifications})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      handleNav('/');
                    }}
                    className="w-full px-4 py-2.5 rounded-lg text-sm font-medium text-red-600 dark:text-red-400"
                  >
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleNav('/login')}
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm font-medium"
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNav('/register/candidate')}
                    className="w-full px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm font-medium"
                  >
                    Register as Candidate
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNav('/register/recruiter')}
                    className="w-full px-4 py-2.5 rounded-lg bg-[#2563EB] text-white text-sm font-semibold"
                  >
                    Post a Job
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-[#F4F7FC] dark:bg-slate-900/60 mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#102A56] dark:bg-[#2563EB] text-white flex items-center justify-center">
                  <Briefcase className="w-4 h-4" />
                </span>
                <span className="font-display text-lg font-bold text-[#102A56] dark:text-white">
                  CareerHub
                </span>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Your Career. Your Future. Your Opportunity. Connecting verified employers and ambitious talent on one transparent recruitment platform.
              </p>
            </div>

            <div>
              <h4 className="font-display text-sm font-semibold text-[#102A56] dark:text-white mb-3">
                For Job Seekers
              </h4>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                <li><button type="button" onClick={() => navigate('/jobs')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">Find Jobs</button></li>
                <li><button type="button" onClick={() => navigate('/companies')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">Top Hiring Companies</button></li>
                <li><button type="button" onClick={() => navigate('/career-advice')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">Career Advice</button></li>
                <li><button type="button" onClick={() => navigate('/register/candidate')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">Create Candidate Account</button></li>
              </ul>
            </div>

            <div>
              <h4 className="font-display text-sm font-semibold text-[#102A56] dark:text-white mb-3">
                For Recruiters
              </h4>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                <li><button type="button" onClick={() => navigate('/register/recruiter')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">Create Company Account</button></li>
                <li><button type="button" onClick={() => navigate('/recruiter/post-job')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">Post a Job Opening</button></li>
                <li><button type="button" onClick={() => navigate('/recruiter/dashboard')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">Recruitment Analytics</button></li>
                <li><button type="button" onClick={() => navigate('/login')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">Portal Sign In</button></li>
              </ul>
            </div>

            <div>
              <h4 className="font-display text-sm font-semibold text-[#102A56] dark:text-white mb-3">
                Platform & Legal
              </h4>
              <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
                <li><button type="button" onClick={() => navigate('/about')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">About CareerHub</button></li>
                <li><button type="button" onClick={() => navigate('/contact')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">Contact & FAQ</button></li>
                <li><button type="button" onClick={() => navigate('/privacy')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">Privacy Policy</button></li>
                <li><button type="button" onClick={() => navigate('/terms')} className="hover:text-[#2563EB] dark:hover:text-cyan-400">Terms & Conditions</button></li>
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
            <p>© {new Date().getFullYear()} CareerHub Recruitment Platform. All rights reserved.</p>
            <p>
              Developed by <span className="font-semibold text-[#102A56] dark:text-slate-200">Mayur Nikhade</span>
            </p>
          </div>
        </div>
      </footer>

      {/* Toast Notifications */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg"
          >
            {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />}
            {t.type === 'error' && <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />}
            {t.type === 'info' && <Info className="w-4 h-4 text-[#2563EB] dark:text-cyan-400 shrink-0 mt-0.5" />}
            <p className="text-sm font-medium text-[#172B4D] dark:text-slate-100 flex-1">{t.title}</p>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
