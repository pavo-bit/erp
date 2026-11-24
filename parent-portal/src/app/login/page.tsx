"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  BookOpenCheck,
  CalendarCheck2,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UsersRound,
  WalletCards,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiCall } from "@/lib/api-hooks";

const ease = [0.22, 1, 0.36, 1] as const;

function normaliseIndianMobile(value: string): string | null {
  const digits = value.replace(/\\D/g, "");
  const tenDigits =
    digits.length === 10 ? digits :
    digits.length === 11 && digits.startsWith("0") ? digits.slice(1) :
    digits.length === 12 && digits.startsWith("91") ? digits.slice(2) :
    "";
  return /^[6-9]\\d{9}$/.test(tenDigits) ? tenDigits : null;
}

function BrandMark({ small = false }: { small?: boolean }) {
  return (
    <div className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#153d34] text-white shadow-[0_12px_30px_rgba(21,61,52,0.18)] ${small ? "h-11 w-11" : "h-[58px] w-[58px]"}`}>
      <div className="absolute -right-3 -top-3 h-9 w-9 rounded-full border border-white/20" />
      <div className="absolute -bottom-4 -left-3 h-9 w-9 rounded-full border border-white/20" />
      <span className={`relative font-black tracking-[-0.08em] ${small ? "text-base" : "text-xl"}`}>SS</span>
      <span className="absolute bottom-[8px] right-[9px] h-1.5 w-1.5 rounded-full bg-[#a8d6bd]" />
    </div>
  );
}

function SplashScreen() {
  return (
    <motion.div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#102f29] text-white"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.025, filter: "blur(10px)" }}
      transition={{ duration: 0.48, ease }}
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.9 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.65, ease }}
        className="flex flex-col items-center"
      >
        <div className="relative">
          <motion.div
            className="absolute -inset-4 rounded-[28px] border border-white/15"
            animate={{ scale: [0.94, 1.08, 0.94], opacity: [0.25, 0.7, 0.25] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          />
          <BrandMark />
        </div>
        <motion.p
          className="mt-7 text-[11px] font-semibold uppercase tracking-[0.34em] text-[#b9d8ca]"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18, duration: 0.55 }}
        >
          SSVM Family
        </motion.p>
        <motion.h1
          className="mt-2 text-[27px] font-semibold tracking-[-0.04em]"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.28, duration: 0.55 }}
        >
          Growing together.
        </motion.h1>
      </motion.div>
      <div className="absolute bottom-12 flex items-center gap-2 text-[10px] font-medium tracking-[0.18em] text-white/45">
        <span className="h-1 w-1 rounded-full bg-[#a8d6bd]" />
        YOUR FAMILY. ONE SCHOOL SPACE.
      </div>
    </motion.div>
  );
}

export default function Login() {
  const { login } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const [showSplash, setShowSplash] = useState(true);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [requires2FA, setRequires2FA] = useState(false);
  const [pendingToken, setPendingToken] = useState("");
  const [verificationCode, setVerificationCode] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setShowSplash(false), prefersReducedMotion ? 250 : 1250);
    return () => window.clearTimeout(timer);
  }, [prefersReducedMotion]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!requires2FA) {
      const cleanIdentifier = identifier.trim();
      if (!cleanIdentifier) {
        setError("Enter your registered mobile number or email address.");
        return;
      }
      if (cleanIdentifier.includes("@")) {
        const emailPattern = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;
        if (!emailPattern.test(cleanIdentifier)) {
          setError("Enter a valid email address.");
          return;
        }
      } else if (!normaliseIndianMobile(cleanIdentifier)) {
        setError("Enter a valid 10-digit Indian mobile number, with or without +91.");
        return;
      }
      if (!password) {
        setError("Enter your password to continue.");
        return;
      }
    } else if (verificationCode.trim().length < 6 || verificationCode.trim().length > 16) {
      setError("Enter your 6-digit authenticator code or recovery code.");
      return;
    }

    setLoading(true);
    try {
      if (requires2FA) {
        const result = await apiCall("/api/v1/2fa/validate", "POST", {
          pendingToken,
          token: verificationCode.trim(),
        });
        if (result?.user?.role !== "PARENT") {
          throw new Error("This account is not authorised for the Parent App.");
        }
        login("", result.user);
        return;
      }

      const result = await apiCall("/api/v1/auth/login", "POST", {
        email: identifier.trim(),
        password,
        portal: "parent-portal",
      });

      if (result?.requires2FA) {
        if (!result.pendingToken) {
          throw new Error("A secure verification session could not be created. Please try again.");
        }
        setPendingToken(result.pendingToken);
        setRequires2FA(true);
        setVerificationCode("");
        return;
      }

      if (result?.user?.role !== "PARENT") {
        throw new Error("This account is not authorised for the Parent App. Please use the correct school portal.");
      }
      if (!result.user.guardian?.students?.length) {
        throw new Error("Your parent account is not linked to a child yet. Please contact the school office.");
      }

      login("", result.user);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const goBackToCredentials = () => {
    setRequires2FA(false);
    setPendingToken("");
    setVerificationCode("");
    setError("");
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f5f6f1] text-[#1b302b] selection:bg-[#b9d9c6] selection:text-[#153d34]">
      <div className="pointer-events-none absolute -left-40 -top-40 h-[460px] w-[460px] rounded-full bg-[#d8e9dc]/70 blur-[100px]" />
      <div className="pointer-events-none absolute -bottom-48 -right-32 h-[520px] w-[520px] rounded-full bg-[#e8e3d2]/80 blur-[110px]" />
      <div className="pointer-events-none absolute inset-0 opacity-[0.22]" style={{ backgroundImage: "radial-gradient(#809487 0.65px, transparent 0.65px)", backgroundSize: "18px 18px" }} />

      <div className="relative mx-auto grid min-h-screen w-full max-w-[1240px] grid-cols-1 items-center gap-8 px-4 py-7 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 lg:px-12 lg:py-10">
        <section className="hidden lg:block">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease }}
            className="max-w-[540px]"
          >
            <div className="flex items-center gap-3">
              <BrandMark />
              <div>
                <p className="text-[15px] font-bold tracking-[-0.02em]">SSVM Family</p>
                <p className="mt-0.5 text-[11px] font-medium tracking-[0.12em] text-[#74847b]">PARENT APPLICATION</p>
              </div>
            </div>

            <div className="mt-16">
              <p className="inline-flex items-center gap-2 rounded-full border border-[#d8e2d7] bg-white/70 px-3 py-1.5 text-[11px] font-semibold text-[#476c59] shadow-sm">
                <Sparkles size={13} /> A closer connection to school life
              </p>
              <h1 className="mt-6 max-w-[520px] text-[54px] font-semibold leading-[1.06] tracking-[-0.055em] text-[#173b32]">
                Every little milestone. <span className="font-serif italic font-medium text-[#78977e]">One family view.</span>
              </h1>
              <p className="mt-5 max-w-[440px] text-[15px] leading-7 text-[#68796f]">
                Stay connected to your children&apos;s learning, wellbeing and school journey — all from one secure place.
              </p>
            </div>

            <div className="relative mt-12 max-w-[485px]">
              <motion.div
                animate={prefersReducedMotion ? undefined : { y: [0, -7, 0] }}
                transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
                className="relative overflow-hidden rounded-[26px] border border-white/80 bg-white/85 p-5 shadow-[0_24px_70px_rgba(32,57,45,0.10)] backdrop-blur-xl"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#88988c]">Family overview</p>
                    <p className="mt-1 text-[17px] font-semibold tracking-[-0.03em]">Your children, together</p>
                  </div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edf4ed] text-[#47785a]"><UsersRound size={17}/></div>
                </div>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-[#f2f6f0] p-4">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#dceade] text-[#41694b]"><GraduationCap size={16}/></div>
                      <span className="text-[11px] font-semibold text-[#52685a]">Academics</span>
                    </div>
                    <p className="mt-3 text-[13px] font-semibold">Progress at a glance</p>
                    <p className="mt-1 text-[10px] text-[#829087]">Published marks & reports</p>
                  </div>
                  <div className="rounded-2xl bg-[#f8f5ed] p-4">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#eee6d3] text-[#8a7045]"><WalletCards size={16}/></div>
                      <span className="text-[11px] font-semibold text-[#76664c]">Fee desk</span>
                    </div>
                    <p className="mt-3 text-[13px] font-semibold">Stay up to date</p>
                    <p className="mt-1 text-[10px] text-[#9b907c]">Dues, payments & receipts</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-3 rounded-2xl border border-[#edf0e9] bg-white p-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edf3f1] text-[#47786b]"><BellRing size={16}/></div>
                  <div className="flex-1">
                    <p className="text-[11px] font-semibold">School updates, in one place</p>
                    <p className="mt-0.5 text-[10px] text-[#8a968d]">Important notices and reminders</p>
                  </div>
                  <span className="h-2 w-2 rounded-full bg-[#82ad8a]"/>
                </div>
              </motion.div>
              <motion.div
                animate={prefersReducedMotion ? undefined : { y: [0, 6, 0], rotate: [0, 1, 0] }}
                transition={{ duration: 6, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}
                className="absolute -bottom-7 -right-6 hidden items-center gap-2 rounded-2xl border border-white/80 bg-white/90 px-4 py-3 shadow-[0_16px_40px_rgba(32,57,45,0.12)] xl:flex"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#e6f1e5] text-[#4f805d]"><CheckCircle2 size={16}/></div>
                <div>
                  <p className="text-[11px] font-semibold">One parent account</p>
                  <p className="text-[10px] text-[#839087]">Switch between linked children</p>
                </div>
              </motion.div>
            </div>

            <div className="mt-14 flex items-center gap-5 text-[10px] font-medium text-[#8b998f]">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck size={13}/> Private & secure</span>
              <span className="h-1 w-1 rounded-full bg-[#b2bdb3]"/>
              <span>Designed for every family</span>
            </div>
          </motion.div>
        </section>

        <section className="flex w-full items-center justify-center">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 22, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.75, delay: showSplash ? 0.15 : 0, ease }}
            className="w-full max-w-[450px]"
          >
            <div className="mb-7 flex items-center justify-between lg:hidden">
              <div className="flex items-center gap-3">
                <BrandMark small/>
                <div>
                  <p className="text-[14px] font-bold">SSVM Family</p>
                  <p className="text-[9px] font-semibold tracking-[0.15em] text-[#819187]">PARENT APPLICATION</p>
                </div>
              </div>
              <span className="rounded-full border border-[#dce6dc] bg-white/65 px-3 py-1.5 text-[10px] font-semibold text-[#5e7d65]">Secure access</span>
            </div>

            <div className="overflow-hidden rounded-[28px] border border-white/90 bg-white/90 shadow-[0_28px_80px_rgba(33,60,45,0.13)] backdrop-blur-2xl sm:rounded-[32px]">
              <div className="h-1.5 w-full bg-[#e7eee5]">
                <motion.div
                  className="h-full bg-[#6f9a78]"
                  initial={{ width: requires2FA ? "50%" : "0%" }}
                  animate={{ width: requires2FA ? "100%" : "48%" }}
                  transition={{ duration: 0.55, ease }}
                />
              </div>
              <div className="p-6 sm:p-9">
                <AnimatePresence mode="wait" initial={false}>
                  {!requires2FA ? (
                    <motion.div
                      key="credentials"
                      initial={prefersReducedMotion ? false : { opacity: 0, x: -14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={prefersReducedMotion ? undefined : { opacity: 0, x: -12 }}
                      transition={{ duration: 0.28, ease }}
                    >
                      <div className="mb-7">
                        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#edf4ed] text-[#416d50]">
                          <UsersRound size={22}/>
                        </div>
                        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#719078]">Welcome to your family space</p>
                        <h2 className="mt-2 text-[29px] font-semibold tracking-[-0.055em] text-[#1a382f] sm:text-[32px]">Welcome back.</h2>
                        <p className="mt-2 text-[13px] leading-6 text-[#7a8980]">Sign in to see how your children are doing at school.</p>
                      </div>

                      {error && (
                        <motion.div
                          role="alert"
                          aria-live="polite"
                          initial={{ opacity: 0, y: -5 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#efd8d2] bg-[#fff6f3] px-3.5 py-3 text-[12px] leading-5 text-[#a24f43]"
                        >
                          <ShieldCheck size={16} className="mt-0.5 shrink-0"/>
                          <span>{error}</span>
                        </motion.div>
                      )}

                      <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                          <label htmlFor="parent-identifier" className="mb-2 block text-[11px] font-semibold text-[#42584c]">
                            Registered mobile number or email
                          </label>
                          <div className="relative">
                            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-[#84958a]">
                              {identifier.includes("@") ? <Mail size={17}/> : <Smartphone size={17}/>}
                            </div>
                            <input
                              id="parent-identifier"
                              type="text"
                              name="username"
                              autoComplete="username"
                              autoCapitalize="none"
                              spellCheck={false}
                              required
                              value={identifier}
                              onChange={(event) => { setIdentifier(event.target.value); if (error) setError(""); }}
                              placeholder="+91 98765 43210"
                              className="h-[54px] w-full rounded-xl border border-[#e0e7df] bg-[#fbfcf9] pl-11 pr-4 text-[14px] font-medium text-[#253c31] outline-none transition-all placeholder:font-normal placeholder:text-[#a5afa7] hover:border-[#c8d7c9] focus:border-[#70977a] focus:bg-white focus:ring-4 focus:ring-[#70977a]/10"
                            />
                          </div>
                          <p className="mt-2 text-[10px] text-[#95a097]">Use the number registered with your school, or your account email.</p>
                        </div>

                        <div>
                          <div className="mb-2 flex items-center justify-between">
                            <label htmlFor="parent-password" className="block text-[11px] font-semibold text-[#42584c]">Password</label>
                            <span className="text-[10px] font-medium text-[#9aa59d]">Keep it private</span>
                          </div>
                          <div className="relative">
                            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-4 text-[#84958a]"><LockKeyhole size={17}/></div>
                            <input
                              id="parent-password"
                              type={showPassword ? "text" : "password"}
                              name="password"
                              autoComplete="current-password"
                              required
                              value={password}
                              onChange={(event) => { setPassword(event.target.value); if (error) setError(""); }}
                              placeholder="Enter your password"
                              className="h-[54px] w-full rounded-xl border border-[#e0e7df] bg-[#fbfcf9] pl-11 pr-12 text-[14px] font-medium text-[#253c31] outline-none transition-all placeholder:font-normal placeholder:text-[#a5afa7] hover:border-[#c8d7c9] focus:border-[#70977a] focus:bg-white focus:ring-4 focus:ring-[#70977a]/10"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((value) => !value)}
                              aria-label={showPassword ? "Hide password" : "Show password"}
                              className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-[#8b9b8f] transition-colors hover:text-[#315b43]"
                            >
                              {showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}
                            </button>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={loading}
                          className="group mt-2 flex h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#173e33] px-5 text-[13px] font-semibold text-white shadow-[0_10px_24px_rgba(23,62,51,0.18)] transition-all hover:-translate-y-0.5 hover:bg-[#205343] hover:shadow-[0_14px_28px_rgba(23,62,51,0.22)] active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-65"
                        >
                          {loading ? (
                            <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/35 border-t-white"/> Signing you in...</>
                          ) : (
                            <>Continue to family dashboard <ArrowRight size={16} className="transition-transform group-hover:translate-x-1"/></>
                          )}
                        </button>
                      </form>

                      <div className="my-6 flex items-center gap-3">
                        <div className="h-px flex-1 bg-[#edf0ea]"/>
                        <span className="text-[9px] font-semibold uppercase tracking-[0.15em] text-[#a1aca3]">Your family, connected</span>
                        <div className="h-px flex-1 bg-[#edf0ea]"/>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { icon: CalendarCheck2, label: "Attendance" },
                          { icon: BookOpenCheck, label: "Academics" },
                          { icon: WalletCards, label: "Fees" },
                        ].map((item) => (
                          <div key={item.label} className="flex flex-col items-center gap-2 rounded-xl bg-[#f7f9f5] px-2 py-3 text-[#728578]">
                            <item.icon size={17}/>
                            <span className="text-[10px] font-semibold">{item.label}</span>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="verification"
                      initial={prefersReducedMotion ? false : { opacity: 0, x: 14 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={prefersReducedMotion ? undefined : { opacity: 0, x: 12 }}
                      transition={{ duration: 0.28, ease }}
                    >
                      <button
                        type="button"
                        onClick={goBackToCredentials}
                        className="mb-6 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#718278] transition-colors hover:text-[#315b43]"
                      >
                        <ArrowLeft size={14}/> Back to sign in
                      </button>
                      <div className="mb-7">
                        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#edf4ed] text-[#416d50]"><ShieldCheck size={22}/></div>
                        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#719078]">Extra account protection</p>
                        <h2 className="mt-2 text-[29px] font-semibold tracking-[-0.055em] text-[#1a382f]">Verify it&apos;s you.</h2>
                        <p className="mt-2 text-[13px] leading-6 text-[#7a8980]">Enter the code from your authenticator app, or use one of your saved recovery codes.</p>
                      </div>

                      {error && (
                        <div role="alert" aria-live="polite" className="mb-5 rounded-xl border border-[#efd8d2] bg-[#fff6f3] px-3.5 py-3 text-[12px] text-[#a24f43]">{error}</div>
                      )}
                      <form onSubmit={handleSubmit} className="space-y-5">
                        <div>
                          <label htmlFor="parent-2fa-code" className="mb-2 block text-[11px] font-semibold text-[#42584c]">Authenticator or recovery code</label>
                          <input
                            id="parent-2fa-code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={16}
                            required
                            autoFocus
                            value={verificationCode}
                            onChange={(event) => { setVerificationCode(event.target.value.replace(/\\s/g, "")); if (error) setError(""); }}
                            placeholder="000000"
                            className="h-[58px] w-full rounded-xl border border-[#dce6dc] bg-[#f9fbf7] px-4 text-center font-mono text-[23px] font-semibold tracking-[0.32em] text-[#234536] outline-none transition-all placeholder:text-[#b4c0b5] focus:border-[#70977a] focus:ring-4 focus:ring-[#70977a]/10"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={loading}
                          className="flex h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-[#173e33] px-5 text-[13px] font-semibold text-white shadow-[0_10px_24px_rgba(23,62,51,0.18)] transition-all hover:bg-[#205343] disabled:cursor-not-allowed disabled:opacity-65"
                        >
                          {loading ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-white/35 border-t-white"/> Verifying...</> : <>Verify and continue <ArrowRight size={16}/></>}
                        </button>
                      </form>
                      <div className="mt-5 rounded-xl border border-[#e8eee5] bg-[#f8faf6] p-3.5 text-[10px] leading-5 text-[#87948a]">
                        This is your account&apos;s authenticator verification step. It is not an SMS message. Keep your recovery codes somewhere private.
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {!requires2FA && (
                  <div className="mt-6 flex flex-col items-center gap-2 border-t border-[#edf0ea] pt-5 text-center">
                    <p className="text-[11px] text-[#8a988e]">Having trouble signing in?</p>
                    <p className="text-[10px] leading-5 text-[#a1aba3]">Contact your school office to verify your registered mobile number or request a secure password setup link.</p>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-center gap-2 text-[10px] text-[#94a097]">
              <ShieldCheck size={13}/>
              Your children&apos;s information is protected by school account permissions.
            </div>
          </motion.div>
        </section>

        <div className="text-center text-[10px] text-[#9aa69c] lg:hidden">
          One parent account. All your linked children.
        </div>
      </div>

      <AnimatePresence>{showSplash && <SplashScreen/>}</AnimatePresence>
    </main>
  );
}
