import { ReactNode, useEffect, useState } from 'react';
import {
  BarChart3,
  Clock,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Settings,
  X,
} from 'lucide-react';
import { AppRoute, ThemeMode } from '../types/debate';
import { BrandMark } from './BrandMark';

interface NavItem {
  route: AppRoute;
  label: string;
  icon: typeof LayoutDashboard;
  group: 'main' | 'arenas' | 'system';
}

const NAV_ITEMS: NavItem[] = [
  { route: AppRoute.Dashboard, label: 'Dashboard', icon: LayoutDashboard, group: 'main' },
  { route: AppRoute.Configure, label: 'New Debate', icon: PlusCircle, group: 'main' },
  { route: AppRoute.TextArena, label: 'Text Arena', icon: MessageSquareText, group: 'arenas' },
  { route: AppRoute.VoiceArena, label: 'Voice Arena', icon: Mic, group: 'arenas' },
  { route: AppRoute.Analytics, label: 'Analytics', icon: BarChart3, group: 'system' },
  { route: AppRoute.History, label: 'History', icon: Clock, group: 'system' },
  { route: AppRoute.Settings, label: 'Settings', icon: Settings, group: 'system' },
];

const ROUTE_TITLES: Record<AppRoute, { section: string; title: string }> = {
  [AppRoute.Landing]: { section: 'Overview', title: 'Home' },
  [AppRoute.Dashboard]: { section: 'Workspace', title: 'Dashboard' },
  [AppRoute.Configure]: { section: 'Workspace', title: 'Configure Debate' },
  [AppRoute.TextArena]: { section: 'Arenas', title: 'Text Debate Arena' },
  [AppRoute.VoiceArena]: { section: 'Arenas', title: 'Voice Debate Arena' },
  [AppRoute.Analytics]: { section: 'Insights', title: 'Performance Analytics' },
  [AppRoute.History]: { section: 'Insights', title: 'Debate History' },
  [AppRoute.Settings]: { section: 'Preferences', title: 'Settings' },
};

interface AppShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  theme: ThemeMode;
  children: ReactNode;
}

export function AppShell({
  activeRoute,
  onNavigate,
  collapsed,
  onToggleCollapse,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activeRoute]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const meta = ROUTE_TITLES[activeRoute];

  const renderGroup = (group: NavItem['group'], heading: string, isMobile: boolean) => {
    const items = NAV_ITEMS.filter((item) => item.group === group);
    return (
      <div className="space-y-1">
        {(!collapsed || isMobile) && (
          <div className="px-3 pb-1.5 text-[11px] font-medium tracking-wide text-slate-500 dark:text-slate-400">
            {heading}
          </div>
        )}
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activeRoute === item.route;
          return (
            <button
              key={item.route}
              type="button"
              onClick={() => onNavigate(item.route)}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`w-full flex items-center gap-3 rounded-lg text-sm font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                collapsed && !isMobile ? 'justify-center px-2 py-2.5' : 'px-3 py-2'
              } ${
                isActive
                  ? 'bg-indigo-600/10 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200'
                  : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-slate-100'
              }`}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon
                className={`w-[18px] h-[18px] shrink-0 ${
                  isActive ? 'text-indigo-600 dark:text-indigo-300' : ''
                }`}
                strokeWidth={isActive ? 2 : 1.75}
              />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F6F6FA] text-[#14141F] dark:bg-[#09090F] dark:text-[#EDEDFA] transition-colors duration-200">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 border-r border-slate-200/90 dark:border-white/[0.07] bg-white/80 dark:bg-[#0D0D15]/90 backdrop-blur-md transition-[width] duration-200 ease-out sticky top-0 h-screen ${
          collapsed ? 'w-[70px]' : 'w-64'
        }`}
      >
        <div
          className={`h-16 flex items-center border-b border-slate-200/90 dark:border-white/[0.07] shrink-0 ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <BrandMark compact={collapsed} onClick={() => onNavigate(AppRoute.Landing)} />
          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Workspace navigation">
          {renderGroup('main', 'Workspace', false)}
          {renderGroup('arenas', 'Debate Arenas', false)}
          {renderGroup('system', 'Insights & Setup', false)}
        </nav>

        <div className="p-3 border-t border-slate-200/90 dark:border-white/[0.07] shrink-0">
          {collapsed ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="w-full flex items-center justify-center p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate(AppRoute.Landing)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <span>Return to Home</span>
              <span aria-hidden="true">↗</span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[82vw] bg-white dark:bg-[#0E0E17] border-r border-slate-200 dark:border-white/[0.08] flex flex-col h-full">
            <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 dark:border-white/[0.08]">
              <BrandMark onClick={() => onNavigate(AppRoute.Landing)} />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Mobile workspace navigation">
              {renderGroup('main', 'Workspace', true)}
              {renderGroup('arenas', 'Debate Arenas', true)}
              {renderGroup('system', 'Insights & Setup', true)}
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => onNavigate(AppRoute.Landing)}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.05] cursor-pointer"
              >
                <span>Return to Home</span>
                <span aria-hidden="true">↗</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 shrink-0 sticky top-0 z-30 flex items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 border-b border-slate-200/90 dark:border-white/[0.07] bg-[#F6F6FA]/85 dark:bg-[#09090F]/85 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/[0.06] cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {meta.section}
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                {meta.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeRoute !== AppRoute.Configure && (
              <button
                type="button"
                onClick={() => onNavigate(AppRoute.Configure)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F6FA] dark:focus-visible:ring-offset-[#09090F]"
              >
                New Debate
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
