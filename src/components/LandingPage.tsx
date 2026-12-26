import { ArrowRight, BarChart3, MessageSquareText, Mic, SlidersHorizontal } from 'lucide-react';
import { HERO_ARENA_IMAGE, MODE_ACOUSTIC_IMAGE } from '../constants/debate';
import { AppRoute } from '../types/debate';
import { AiOrb } from './AiOrb';
import { BrandMark } from './BrandMark';

interface LandingPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function LandingPage({ onNavigate }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#F6F6FA] text-[#14141F] dark:bg-[#09090F] dark:text-[#EDEDFA] transition-colors duration-200">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-white/[0.07] bg-[#F6F6FA]/85 dark:bg-[#09090F]/85 backdrop-blur-md">
        <div className="max-w-[1280px] mx-auto h-16 px-5 sm:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <BrandMark onClick={() => onNavigate(AppRoute.Landing)} />

          {/* Zone 2: 4 single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-400">
            <a
              href="#capabilities"
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#modes"
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Modes
            </a>
            <button
              type="button"
              onClick={() => onNavigate(AppRoute.Analytics)}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Analytics
            </button>
            <button
              type="button"
              onClick={() => onNavigate(AppRoute.Dashboard)}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Workspace
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <button
            type="button"
            onClick={() => onNavigate(AppRoute.Configure)}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            Open Workspace
          </button>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-slate-200/80 dark:border-white/[0.06]">
          <div className="absolute inset-0 surface-grid opacity-60 pointer-events-none" aria-hidden="true" />
          <div
            className="absolute -top-32 right-1/4 w-[520px] h-[520px] rounded-full blur-[120px] pointer-events-none opacity-45 dark:opacity-30"
            style={{
              background: 'radial-gradient(circle, rgba(99,102,241,0.35) 0%, rgba(139,92,246,0.16) 50%, transparent 72%)',
            }}
            aria-hidden="true"
          />

          <div className="relative max-w-[1280px] mx-auto px-5 sm:px-8 py-14 sm:py-20 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs sm:text-sm font-medium text-indigo-600 dark:text-indigo-300 tracking-wide mb-4">
                  Structured Voice and Text Debate Simulator
                </p>

                <h1
                  className="font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.08] mb-5"
                  style={{ fontSize: 'clamp(2.25rem, 4.1vw, 3.6rem)', textWrap: 'balance' }}
                >
                  Think Critically. Speak Confidently. Debate Intelligently.
                </h1>

                <p className="text-base sm:text-[17px] leading-relaxed text-slate-600 dark:text-slate-300 max-w-xl mb-8">
                  Configure formal motions, practice timed opening statements and rebuttals across text and voice arenas, and track longitudinal growth inside a calm, distraction-free workspace.
                </p>

                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onNavigate(AppRoute.Configure)}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    Configure a Debate
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(AppRoute.Dashboard)}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-white/[0.12] hover:bg-slate-200/50 dark:hover:bg-white/[0.05] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Go to Dashboard
                  </button>
                </div>

                <div className="mt-10 pt-6 border-t border-slate-200/90 dark:border-white/[0.07] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>Voice and Text Arenas</span>
                  <span aria-hidden="true">·</span>
                  <span>1 to 5 Configurable Rounds</span>
                  <span aria-hidden="true">·</span>
                  <span>Dark and Light Themes</span>
                </div>
              </div>

              <div className="lg:col-span-6 flex">
                <div className="relative w-full min-h-[300px] sm:min-h-[360px] lg:min-h-full rounded-2xl overflow-hidden border border-slate-200 dark:border-white/[0.09] bg-gradient-to-br from-[#12121F] via-[#1B1830] to-[#0D0D17]">
                  <img
                    src={HERO_ARENA_IMAGE}
                    alt="Minimalist architectural debate amphitheater with curved obsidian tiers and subtle indigo cove lighting"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-[#09090F]/85 via-[#09090F]/20 to-transparent pointer-events-none"
                    aria-hidden="true"
                  />
                  <div className="absolute bottom-0 inset-x-0 p-6 sm:p-7">
                    <p className="text-xs font-medium text-indigo-300 mb-1">
                      Live Text Debate Engine
                    </p>
                    <p className="text-sm text-slate-200 max-w-md leading-relaxed">
                      Challenge six distinct Gemini AI personalities across Beginner to Expert difficulty tiers. Real-time voice AI arrives in the next phase.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities Bento Section */}
        <section id="capabilities" className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16 sm:py-24">
          <div className="max-w-2xl mb-12">
            <h2
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mb-3"
              style={{ textWrap: 'balance' }}
            >
              Built for disciplined reasoning and clear delivery
            </h2>
            <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
              Every view focuses on the mechanics of structured argumentation—topic framing, position discipline, pacing, and honest post-session records.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Large Bento Card */}
            <div className="md:col-span-2 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-7 sm:p-8 flex flex-col justify-between min-h-[240px]">
              <div className="flex items-start justify-between gap-4 mb-6">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-2">
                    01. Custom Debate Configuration
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400 max-w-xl">
                    Define any motion or pick a curated policy prompt, choose affirmative or negative stance, scale rigor from Foundational to Championship, select 1 to 5 rounds, and set optional per-turn timers before entering the arena.
                  </p>
                </div>
                <SlidersHorizontal className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-1" />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-4 border-t border-slate-200/80 dark:border-white/[0.06]">
                <span>Affirmative / Negative</span>
                <span aria-hidden="true">·</span>
                <span>4 Difficulty Tiers</span>
                <span aria-hidden="true">·</span>
                <span>Timed or Untimed</span>
                <span className="ml-auto">
                  <button
                    type="button"
                    onClick={() => onNavigate(AppRoute.Configure)}
                    className="text-indigo-600 dark:text-indigo-300 font-medium hover:underline cursor-pointer"
                  >
                    Configure session →
                  </button>
                </span>
              </div>
            </div>

            {/* Narrow Bento Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-7 flex flex-col justify-between min-h-[240px]">
              <div>
                <MessageSquareText className="w-5 h-5 text-indigo-600 dark:text-indigo-400 mb-5" />
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-2">
                  02. Text Arena
                </h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Draft opening cases, rebuttals, and closing summaries round by round with live word counts and transcript archiving.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(AppRoute.TextArena)}
                className="text-left text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:underline mt-6 cursor-pointer"
              >
                Open Text Arena →
              </button>
            </div>

            {/* Narrow Bento Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-7 flex flex-col justify-between min-h-[240px]">
              <div>
                <Mic className="w-5 h-5 text-indigo-600 dark:text-indigo-400 mb-5" />
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-2">
                  03. Voice Arena
                </h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  An acoustic stage centered on a responsive AI orb with optional live browser microphone reactivity and speaking notes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(AppRoute.VoiceArena)}
                className="text-left text-xs font-medium text-indigo-600 dark:text-indigo-300 hover:underline mt-6 cursor-pointer"
              >
                Open Voice Arena →
              </button>
            </div>

            {/* Large Bento Card */}
            <div className="md:col-span-2 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-7 sm:p-8 flex flex-col justify-between min-h-[240px]">
              <div className="flex items-start justify-between gap-4 mb-6">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-2">
                    04. Honest Analytics and History
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400 max-w-xl">
                    Zero fabricated scores or dummy charts. Every metric starts cleanly at zero and reflects only real session data you log, with full scoring dimensions reserved for when AI evaluation goes live.
                  </p>
                </div>
                <BarChart3 className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-1" />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 pt-4 border-t border-slate-200/80 dark:border-white/[0.06]">
                <span>Local Draft Storage</span>
                <span aria-hidden="true">·</span>
                <span>JSON Export</span>
                <span aria-hidden="true">·</span>
                <span>Zero Paid Dependencies</span>
                <span className="ml-auto">
                  <button
                    type="button"
                    onClick={() => onNavigate(AppRoute.Analytics)}
                    className="text-indigo-600 dark:text-indigo-300 font-medium hover:underline cursor-pointer"
                  >
                    View Analytics →
                  </button>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Modes Showcase */}
        <section
          id="modes"
          className="border-y border-slate-200/80 dark:border-white/[0.06] bg-white/50 dark:bg-[#0C0C14]"
        >
          <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16 sm:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
              <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] overflow-hidden bg-white dark:bg-[#0F0F19] flex flex-col">
                <div className="relative h-56 sm:h-64 overflow-hidden bg-[#12121F]">
                  <img
                    src={MODE_ACOUSTIC_IMAGE}
                    alt="Minimalist acoustic chamber with matte charcoal vertical sound diffusers and soft indigo glow"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-[#0F0F19] via-transparent to-transparent"
                    aria-hidden="true"
                  />
                </div>
                <div className="p-7 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white mb-2">
                      Text Debate Mode
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      Craft precise arguments with structured round progression, turn timing, and live word-count tracking. Ideal for tightening logic, evidence structure, and rebuttal discipline before speaking aloud.
                    </p>
                  </div>
                  <div className="mt-6">
                    <button
                      type="button"
                      onClick={() => onNavigate(AppRoute.TextArena)}
                      className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
                    >
                      Launch Text Arena
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] overflow-hidden bg-white dark:bg-[#0F0F19] flex flex-col">
                <div className="h-56 sm:h-64 flex items-center justify-center bg-gradient-to-b from-[#131325] to-[#0F0F19] relative overflow-hidden">
                  <div className="absolute inset-0 surface-grid opacity-50 pointer-events-none" aria-hidden="true" />
                  <AiOrb state="idle" size="sm" />
                </div>
                <div className="p-7 flex-1 flex flex-col justify-between">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white mb-2">
                      Voice Debate Mode
                    </h3>
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      Step onto a serene acoustic canvas powered by an animated AI orb. Test your pacing against real countdown timers and enable live microphone visualization via native browser Web Audio APIs.
                    </p>
                  </div>
                  <div className="mt-6">
                    <button
                      type="button"
                      onClick={() => onNavigate(AppRoute.VoiceArena)}
                      className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
                    >
                      Launch Voice Arena
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Conversion Section */}
        <section className="max-w-[1280px] mx-auto px-5 sm:px-8 py-16 sm:py-20">
          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F0F19] p-8 sm:p-12 flex flex-col md:flex-row md:items-center md:justify-between gap-8">
            <div className="max-w-xl">
              <h2
                className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white mb-3"
                style={{ textWrap: 'balance' }}
              >
                Ready to prepare your next motion?
              </h2>
              <p className="text-sm sm:text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
                Set your topic, stance, difficulty, and round format in under a minute. Everything saves locally in your browser with full dark and light theme control.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(AppRoute.Configure)}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Start Configuration
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200/80 dark:border-white/[0.06]">
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-display font-semibold text-slate-800 dark:text-slate-200">
              DebateArena AI
            </span>
            <span aria-hidden="true">·</span>
            <span>Think Critically. Speak Confidently. Debate Intelligently.</span>
          </div>
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => onNavigate(AppRoute.Dashboard)}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate(AppRoute.Configure)}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
            >
              Configure
            </button>
            <button
              type="button"
              onClick={() => onNavigate(AppRoute.Settings)}
              className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
            >
              Settings
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
