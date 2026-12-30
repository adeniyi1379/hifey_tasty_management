"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  Boxes,
  ClipboardCheck,
  Eye,
  EyeOff,
  KeyRound,
} from "lucide-react";
import { sendJson } from "@/lib/client-api";

const digitsOnly = (value: string) => value.replace(/\D/g, "");

export function LoginForm() {
  const router = useRouter();
  const pinRef = useRef<HTMLInputElement>(null);
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Password managers and mobile autofill can set the input's DOM value without
  // firing React's onChange. Keep state in sync so the form never appears stuck.
  useEffect(() => {
    if (pin) return;
    const sync = () => {
      const value = digitsOnly(pinRef.current?.value ?? "");
      if (value) setPin(value);
    };
    const timer = window.setInterval(sync, 250);
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [pin]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    // Read the live input value so autofilled or IME-entered PINs still submit.
    const entered = digitsOnly(pinRef.current?.value ?? pin);
    setPin(entered);
    if (!entered) {
      setError("Enter your 6-digit POS PIN.");
      pinRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // The API chooses a role-appropriate landing page when no valid `next` is given.
      const requested = new URLSearchParams(window.location.search).get("next");
      const result = await sendJson<{ next: string }>(
        "/api/auth/pos/login",
        "POST",
        requested ? { pin: entered, next: requested } : { pin: entered },
      );
      router.replace(result.next);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Login failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-cream lg:grid lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden overflow-hidden bg-palm-950 px-10 py-12 text-cream lg:flex lg:flex-col">
        <div aria-hidden className="sidebar-texture pointer-events-none absolute inset-0 opacity-50" />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-40 top-1/3 h-[520px] w-[520px] rounded-full border border-cream/10"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 top-1/3 h-[360px] w-[360px] rounded-full border border-cream/[0.07]"
        />

        <div className="relative flex items-center gap-3">
          <div className="relative grid h-12 w-12 place-items-center overflow-hidden rounded-2xl bg-cream shadow-lg shadow-black/25 ring-1 ring-white/15">
            <Image
              src="/logo.png"
              alt="Hifeh Tasty Kitchen"
              width={48}
              height={48}
              className="h-10 w-10 object-contain"
              priority
            />
          </div>
          <div>
            <p className="font-display text-xl font-semibold leading-none tracking-tight">Hifeh</p>
            <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.26em] text-cream/45">
              Tasty Kitchen
            </p>
          </div>
        </div>

        <div className="relative my-auto max-w-xl py-16">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-gold-200/80">
            Back-of-house ledger
          </p>
          <h1 className="mt-5 font-display text-[3.1rem] font-semibold leading-[1.02] tracking-[-0.03em] text-cream">
            Every bag, bottle and sachet — accounted for.
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-cream/65">
            One place for the store and the till. Sign in with your POS PIN to see stock, approve
            releases or review paid sales.
          </p>

          <ul className="mt-10 grid max-w-md gap-4">
            {[
              {
                icon: Boxes,
                title: "Stock you can trust",
                copy: "Receipts, releases and adjustments share one movement history.",
              },
              {
                icon: ClipboardCheck,
                title: "Approved releases",
                copy: "A fresh manager PIN is checked before any stock leaves the store.",
              },
              {
                icon: BadgeCheck,
                title: "Sales at a glance",
                copy: "Paid orders, payment mix and top dishes for the owner.",
              },
            ].map((feature) => (
              <li key={feature.title} className="flex gap-3.5">
                <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.05] text-gold-200">
                  <feature.icon className="h-4 w-4" aria-hidden />
                </span>
                <div>
                  <p className="text-sm font-semibold text-cream">{feature.title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-cream/55">{feature.copy}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-10 inline-flex w-fit -rotate-3 items-center gap-2 rounded-full border border-gold-300/40 px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-gold-200">
            <KeyRound className="h-3.5 w-3.5" aria-hidden />
            POS PIN only
          </div>
        </div>

        <div className="relative flex items-center justify-between border-t border-white/10 pt-5 text-[11px] text-cream/40">
          <span>West Africa Time · Naira</span>
          <span>Inventory &amp; Sales</span>
        </div>
      </section>

      <section className="flex min-h-[100dvh] items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-[420px]">
          <div className="mb-7 flex items-center justify-center gap-3 lg:hidden">
            <div className="relative grid h-11 w-11 place-items-center overflow-hidden rounded-2xl bg-white shadow-lg shadow-brand-900/10 ring-1 ring-black/5">
              <Image
                src="/logo.png"
                alt="Hifeh Tasty Kitchen"
                width={44}
                height={44}
                className="h-9 w-9 object-contain"
                priority
              />
            </div>
            <div>
              <p className="font-display text-lg font-semibold leading-none tracking-tight">Hifeh</p>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-stone-500">
                Tasty Kitchen
              </p>
            </div>
          </div>

          <div className="panel p-6 sm:p-8">
            <p className="eyebrow">Welcome back</p>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink">
              Sign in with PIN
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              Use the same PIN you enter at the POS. Your role and menu follow your POS account.
            </p>

            <form onSubmit={submit} className="mt-7 grid gap-5">
              <label className="text-sm">
                <span className="field-label">POS PIN</span>
                <span className="relative block">
                  <input
                    ref={pinRef}
                    type={showPin ? "text" : "password"}
                    inputMode="numeric"
                    autoComplete="off"
                    autoFocus
                    required
                    maxLength={12}
                    value={pin}
                    onChange={(event) => setPin(digitsOnly(event.target.value))}
                    className="field h-14 pr-12 text-center font-display text-2xl tracking-[0.45em]"
                    placeholder="••••"
                    aria-describedby="pin-help"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((current) => !current)}
                    aria-label={showPin ? "Hide PIN" : "Show PIN"}
                    className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                  >
                    {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </span>
                <span id="pin-help" className="field-hint">
                  Digits only. Your PIN is never stored in this browser.
                </span>
              </label>

              {error && (
                <p className="alert alert-danger" role="alert">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>{error}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="btn btn-primary w-full py-3 text-base"
              >
                {busy ? "Signing in…" : "Sign in"}
                {!busy && <ArrowRight className="h-4 w-4" aria-hidden />}
              </button>
            </form>

            <div className="mt-6 flex items-start gap-3 rounded-xl border border-line bg-stone-50 px-4 py-3">
              <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
              <p className="text-xs leading-relaxed text-stone-600">
                PIN not accepted, or your menu looks incomplete? Ask the owner to check your POS
                account.
              </p>
            </div>
          </div>

          <p className="mt-6 text-center text-[11px] text-stone-500">
            Hifeh Tasty Kitchen · Secure staff access
          </p>
        </div>
      </section>
    </div>
  );
}
