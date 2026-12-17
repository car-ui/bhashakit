"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  API_URL,
  CheckApiResponse,
  INDIC_LANGUAGES,
  RED_PR_URL,
  checkTranslationApi,
  translateBatchApi,
} from "@/lib/api";

interface ExampleCase {
  id: "payment" | "signal" | "amount" | "time" | "custom";
  tabLabel: string;
  appTitle: string;
  screenLabel: string;
  lang: string;
  source: string;
  brokenTranslation: string;
  fixedTranslation: string;
  brokenReadsAs: string;
  brokenReason: string;
  fixedReadsAs: string;
  footnote?: string;
}

const EXAMPLES: Record<"payment" | "signal" | "amount" | "time", ExampleCase> = {
  payment: {
    id: "payment",
    tabLabel: "Payment bug (Hindi)",
    appTitle: "Cartly · UPI Checkout",
    screenLabel: "Payment status alert",
    lang: "hi",
    source: "Payment failed. Do not pay again.",
    brokenTranslation: "भुगतान सफल रहा। कृपया दोबारा भुगतान करें।",
    fixedTranslation: "भुगतान विफल रहा। कृपया दोबारा भुगतान न करें।",
    brokenReadsAs: "Payment successful. Please pay again.",
    brokenReason: "Opposite meaning: tells the user the payment succeeded and asks them to pay again.",
    fixedReadsAs: "Payment failed. Please do not pay again.",
  },
  signal: {
    id: "signal",
    tabLabel: "Signal bug (Telugu)",
    appTitle: "Signal · Group Admin",
    screenLabel: "values-te/strings.xml · line 1860",
    lang: "te",
    source: "%1$s denied a request to join the group from %2$s.",
    brokenTranslation: "%2$s నుండి సమూహంలో చేరమని%1$sమంది అభ్యర్థించారు.",
    fixedTranslation: "%2$s నుండి సమూహంలో చేరడానికి వచ్చిన అభ్యర్థనను %1$s తిరస్కరించారు.",
    brokenReadsAs: "%1$s people requested to join the group from %2$s.",
    brokenReason: "Drops the denial completely and changes who acted on the group request.",
    fixedReadsAs: "%1$s denied the request to join the group from %2$s.",
    footnote: "Real string found in Signal's public Android repository (AGPL-3.0).",
  },
  amount: {
    id: "amount",
    tabLabel: "Amount swap (₹500 → ₹5000)",
    appTitle: "Cartly · UPI Checkout",
    screenLabel: "Deterministic digit guard",
    lang: "hi",
    source: "Pay ₹500 via UPI",
    brokenTranslation: "UPI से ₹5000 का भुगतान करें",
    fixedTranslation: "UPI से ₹५०० का भुगतान करें",
    brokenReadsAs: "Pay ₹5000 via UPI",
    brokenReason: "Number mismatch: English has 500, translation has 5000 (caught deterministically in code).",
    fixedReadsAs: "Pay ₹500 via UPI",
  },
  time: {
    id: "time",
    tabLabel: "Time swap (min → hr)",
    appTitle: "Cartly · OTP Security",
    screenLabel: "Deterministic time-unit guard",
    lang: "hi",
    source: "OTP expires in 10 minutes.",
    brokenTranslation: "OTP 10 घंटे में समाप्त हो जाएगा।",
    fixedTranslation: "OTP 10 मिनट में समाप्त हो जाएगा।",
    brokenReadsAs: "OTP expires in 10 hours.",
    brokenReason: "Time unit mismatch: English says minute, translation says hour (caught deterministically in code).",
    fixedReadsAs: "OTP expires in 10 minutes.",
  },
};

export function HeroMeaningCheck() {
  const [mode, setMode] = useState<"payment" | "signal" | "amount" | "time" | "custom">("payment");
  const [lang, setLang] = useState<string>(EXAMPLES.payment.lang);
  const [source, setSource] = useState<string>(EXAMPLES.payment.source);
  const [translation, setTranslation] = useState<string>(EXAMPLES.payment.brokenTranslation);

  const [checking, setChecking] = useState<boolean>(false);
  const [fixing, setFixing] = useState<boolean>(false);
  const [speaking, setSpeaking] = useState<boolean>(false);
  const [isSavedPreset, setIsSavedPreset] = useState<boolean>(true);
  const [checkError, setCheckError] = useState<string>("");
  const [reverifiedNote, setReverifiedNote] = useState<string>("");
  const [retryTick, setRetryTick] = useState<number>(0);
  const reqSeqRef = useRef<number>(0);
  const savedPresetRef = useRef<boolean>(true);
  const [result, setResult] = useState<CheckApiResponse | null>({
    ok: false,
    status: "flagged",
    confidence: 0,
    masked_source: EXAMPLES.payment.source,
    tokens: [],
    checks: [
      {
        name: "meaning_ok",
        ok: false,
        severity: "block",
        detail: `Reads as "${EXAMPLES.payment.brokenReadsAs}" — ${EXAMPLES.payment.brokenReason}`,
      },
    ],
    meaning: {
      reads_as: EXAMPLES.payment.brokenReadsAs,
      verdict: "different",
      reason: EXAMPLES.payment.brokenReason,
      checked: true,
      model: "saved",
    },
  });

  const handleUserInputChange = (field: "source" | "translation" | "lang", value: string) => {
    setIsSavedPreset(false);
    savedPresetRef.current = false;
    setReverifiedNote("");
    setCheckError("");
    setResult(null);
    const nextSrc = field === "source" ? value : source;
    const nextTgt = field === "translation" ? value : translation;
    setChecking(Boolean(nextSrc.trim() && nextTgt.trim()));
    if (field === "source") setSource(value);
    else if (field === "translation") setTranslation(value);
    else setLang(value);
  };

  const selectExample = (nextMode: "payment" | "signal" | "amount" | "time" | "custom") => {
    setMode(nextMode);
    setReverifiedNote("");
    setCheckError("");
    if (nextMode === "custom") {
      setIsSavedPreset(false);
      savedPresetRef.current = false;
      setResult(null);
      setChecking(true);
      setLang("hi");
      setSource("Step 1 of 3");
      setTranslation("3 में से चरण 1");
      return;
    }
    const ex = EXAMPLES[nextMode];
    setIsSavedPreset(true);
    savedPresetRef.current = true;
    setLang(ex.lang);
    setSource(ex.source);
    setTranslation(ex.brokenTranslation);
    setResult({
      ok: false,
      status: "flagged",
      confidence: 0,
      masked_source: ex.source,
      tokens: [],
      checks: [
        {
          name: "meaning_ok",
          ok: false,
          severity: "block",
          detail: `Reads as "${ex.brokenReadsAs}" — ${ex.brokenReason}`,
        },
      ],
      meaning: {
        reads_as: ex.brokenReadsAs,
        verdict: "different",
        reason: ex.brokenReason,
        checked: true,
        model: "saved",
      },
    });
  };

  // Wake backend silently on mount & support one-click URL hash presets (#example=payment|signal|amount|time)
  useEffect(() => {
    fetch(`${API_URL}/api/health`).catch(() => {});
    const applyHash = () => {
      const rawHash = window.location.hash.replace(/^#/, "");
      const match = rawHash.match(/example=(payment|signal|amount|time)/);
      if (match) {
        selectExample(match[1] as "payment" | "signal" | "amount" | "time");
      }
    };
    const t = window.setTimeout(applyHash, 0);
    window.addEventListener("hashchange", applyHash);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("hashchange", applyHash);
    };
  }, []);

  // Live check via real backend POST /api/check with monotonic sequence guard against stale responses
  useEffect(() => {
    const cleanSrc = source.trim();
    const cleanTgt = translation.trim();
    if (!cleanSrc || !cleanTgt) return;
    const mySeq = ++reqSeqRef.current;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setChecking(true);
      checkTranslationApi(lang, cleanSrc, cleanTgt, ["UPI", "OTP"], null, ctrl.signal, true)
        .then((res) => {
          if (reqSeqRef.current === mySeq) {
            setResult(res);
            setIsSavedPreset(false);
            savedPresetRef.current = false;
            setCheckError("");
          }
        })
        .catch(() => {
          if (reqSeqRef.current === mySeq && !ctrl.signal.aborted && !savedPresetRef.current) {
            setResult(null);
            setCheckError("Could not check right now. Try again.");
          }
        })
        .finally(() => {
          if (reqSeqRef.current === mySeq && !ctrl.signal.aborted) {
            setChecking(false);
          }
        });
    }, 320);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [lang, source, translation, retryTick]);

  const handleFix = async () => {
    setReverifiedNote("");
    setCheckError("");
    if (mode !== "custom") {
      const ex = EXAMPLES[mode];
      if (source === ex.source && translation === ex.brokenTranslation) {
        setFixing(true);
        const mySeq = ++reqSeqRef.current;
        try {
          const verified = await checkTranslationApi(ex.lang, ex.source, ex.fixedTranslation, ["UPI", "OTP"], null, undefined, true);
          if (reqSeqRef.current === mySeq) {
            setTranslation(ex.fixedTranslation);
            setResult(verified);
            setIsSavedPreset(false);
            savedPresetRef.current = false;
            if (verified.ok) setReverifiedNote("Fix re-checked & verified live");
          }
        } catch {
          if (reqSeqRef.current === mySeq) {
            setResult(null);
            setIsSavedPreset(false);
            savedPresetRef.current = false;
            setCheckError("Could not check right now. Try again.");
          }
        } finally {
          setFixing(false);
        }
        return;
      }
    }

    // Live translation repair + independent re-verification for any custom string
    setFixing(true);
    const mySeq = ++reqSeqRef.current;
    try {
      const res = await translateBatchApi(
        lang,
        [{ key: "hero.fix", path: ["hero", "fix"], text: source.trim(), context: "text", max_len: null, icu: null }],
        ["UPI", "OTP"],
        "real",
      );
      const item = res.results[0];
      if (item && item.translation) {
        const verified = await checkTranslationApi(lang, source.trim(), item.translation, ["UPI", "OTP"], null, undefined, true);
        if (reqSeqRef.current === mySeq) {
          setTranslation(item.translation);
          setResult(verified);
          setIsSavedPreset(false);
          savedPresetRef.current = false;
          if (verified.ok) setReverifiedNote("Fix re-checked & verified live");
        }
      } else if (reqSeqRef.current === mySeq) {
        setResult(null);
        setCheckError("Could not check right now. Try again.");
      }
    } catch {
      if (reqSeqRef.current === mySeq) {
        setResult(null);
        setIsSavedPreset(false);
        savedPresetRef.current = false;
        setCheckError("Could not check right now. Try again.");
      }
    } finally {
      setFixing(false);
    }
  };

  const meaning = result?.meaning;
  const isErrorState = result === null && Boolean(checkError);
  const isPendingCheck = result === null && !isErrorState;
  const isBlocked = Boolean(result && !result.ok);
  const isUnchecked = Boolean(
    result && (meaning?.verdict === "unchecked" || (meaning && !meaning.checked && !isBlocked)),
  );
  const isWarn = Boolean(
    result && !isBlocked && (result.status === "warn" || meaning?.verdict === "unsure" || isUnchecked),
  );
  const isPassed = Boolean(result && result.ok && !isWarn);

  const readsAsText =
    isErrorState || isPendingCheck
      ? ""
      : meaning?.reads_as ||
        (isUnchecked ? "Meaning not checked (meaning model offline)" : isPassed ? source : "");

  const failedChecks = (result?.checks || []).filter((c) => !c.ok);
  const activeLangMeta = INDIC_LANGUAGES.find((l) => l.code === lang) || INDIC_LANGUAGES[0];

  const phoneDisplayMessage =
    mode === "signal"
      ? translation.replace("%1$s", "Ananya").replace("%2$s", "Rohan")
      : translation;

  const handleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(phoneDisplayMessage);
    utter.lang = `${lang}-IN`;
    utter.rate = 0.95;
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  return (
    <section data-testid="hero-section" className="space-y-4">
      {/* Compact Editorial Headline — fits cleanly above fold at 1366x768 */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-3xl">
          <h1 className="font-serif-display text-[26px] font-medium leading-[1.1] text-[#141413] sm:text-[34px] lg:text-[38px]">
            Your app told a Hindi user the payment went through.{" "}
            <span className="whitespace-nowrap italic text-[#C84B1F]">It had failed.</span>
          </h1>
          <p className="mt-1.5 text-[14px] text-[#57554F] sm:text-[15.5px]">
            BhashaKit stops wrong Indian-language translations on every pull request — before they ship.
          </p>
        </div>

        {/* Example Switcher Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 sm:pt-0">
          {(["payment", "signal", "custom"] as const).map((id) => {
            const label =
              id === "payment"
                ? EXAMPLES.payment.tabLabel
                : id === "signal"
                  ? EXAMPLES.signal.tabLabel
                  : "Try your own";
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectExample(id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#141413] bg-[#141413] text-white"
                    : "border-[#DDD9D0] bg-white text-[#57554F] hover:border-[#BDB8AE] hover:text-[#141413]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Stage: Live Check Card + Phone Preview */}
      <div className="grid items-stretch gap-5 lg:grid-cols-12">
        {/* Left: Live Meaning Check + Fix */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#E6E3DC] bg-white p-5 shadow-[0_1px_3px_rgba(20,20,19,0.04)] lg:col-span-7">
          <div className="space-y-3.5">
            {/* English + Language Row */}
            <div className="grid gap-3 sm:grid-cols-12">
              <div className="sm:col-span-9">
                <label
                  htmlFor="hero-en-input"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]"
                >
                  English source string
                </label>
                <input
                  id="hero-en-input"
                  type="text"
                  value={source}
                  onChange={(e) => handleUserInputChange("source", e.target.value)}
                  className="w-full rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] px-3.5 py-2 text-sm font-semibold text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label
                  htmlFor="hero-lang-select"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]"
                >
                  Language
                </label>
                <select
                  id="hero-lang-select"
                  value={lang}
                  onChange={(e) => handleUserInputChange("lang", e.target.value)}
                  className="w-full rounded-xl border border-[#E2DFD7] bg-[#FAF9F6] px-2.5 py-2 text-sm font-medium text-[#141413] focus:border-[#141413] focus:bg-white focus:outline-none"
                >
                  {INDIC_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Translation Input */}
            <div>
              <label
                htmlFor="hero-tgt-input"
                className="mb-1 flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7C7972]"
              >
                <span>{activeLangMeta.name} translation ({activeLangMeta.native})</span>
                <span className="font-normal normal-case tracking-normal text-[#8E8B83]">
                  {checking ? "Checking live..." : "Edit any text to test live"}
                </span>
              </label>
              <input
                id="hero-tgt-input"
                type="text"
                lang={lang}
                value={translation}
                onChange={(e) => handleUserInputChange("translation", e.target.value)}
                className={`w-full rounded-xl border px-3.5 py-2.5 text-[15px] font-medium focus:outline-none ${
                  isBlocked
                    ? "border-rose-300 bg-rose-50/40 text-[#141413] focus:border-rose-500"
                    : isPassed
                      ? "border-emerald-300 bg-emerald-50/40 text-[#141413] focus:border-emerald-600"
                      : "border-[#E2DFD7] bg-[#FAF9F6] text-[#141413] focus:border-[#141413]"
                }`}
              />
            </div>

            {/* Large "Your user reads" Box + Verdict Badge */}
            <div
              data-testid="hero-verdict-box"
              className={`rounded-2xl border-2 p-4 transition-colors ${
                isBlocked
                  ? "border-rose-300 bg-rose-50/80"
                  : isPendingCheck
                    ? "border-[#E2DFD7] bg-[#FAF9F6]"
                    : isWarn || isErrorState
                      ? "border-amber-300 bg-amber-50/80"
                      : "border-emerald-300 bg-emerald-50/80"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-[#57554F]">
                  Your user reads
                </span>
                <div className="flex items-center gap-1.5">
                  {result && !checking && (
                    <span className="rounded bg-white/80 px-2 py-0.5 font-mono text-[10px] font-medium text-[#7C7972]">
                      {isSavedPreset ? "saved result" : "live"}
                    </span>
                  )}
                  <span
                    data-testid="hero-status-badge"
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider ${
                      isBlocked
                        ? "bg-rose-700 text-white"
                        : isPendingCheck
                          ? "bg-[#57554F] text-white"
                          : isWarn || isErrorState
                            ? "bg-amber-600 text-white"
                            : "bg-[#0F6E56] text-white"
                    }`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-current opacity-85" />
                    {isPendingCheck
                      ? "Checking…"
                      : isErrorState
                        ? "Unavailable"
                        : isBlocked
                          ? "Blocked"
                          : isUnchecked
                            ? "Meaning not checked"
                            : isWarn
                              ? "Warning"
                              : "Passed"}
                  </span>
                </div>
              </div>

              <div
                data-testid="hero-reads-as"
                className={`mt-2 text-lg font-extrabold leading-snug tracking-[-0.015em] sm:text-xl ${
                  isBlocked
                    ? "text-rose-950"
                    : isPendingCheck
                      ? "text-[#57554F]"
                      : isWarn || isErrorState
                        ? "text-amber-950"
                        : "text-emerald-950"
                }`}
              >
                {isErrorState
                  ? checkError
                  : readsAsText
                    ? `“${readsAsText}”`
                    : isPendingCheck || checking
                      ? "Checking…"
                      : "—"}
              </div>

              <p className="mt-1.5 text-xs leading-relaxed text-[#4A4842]">
                {isErrorState
                  ? "Backend did not respond. Verify your connection and retry — no pass or score is shown without a live check."
                  : isPendingCheck
                    ? "Running meaning, digit, currency, time-unit, and placeholder checks…"
                    : meaning?.reason ||
                      (failedChecks.length > 0
                        ? failedChecks.map((c) => c.detail).join(" · ")
                        : "Meaning, numbers, script, and placeholders match the English source.")}
              </p>

              {mode === "signal" && EXAMPLES.signal.footnote && (
                <p className="mt-1.5 font-mono text-[10.5px] text-[#7C7972]">{EXAMPLES.signal.footnote}</p>
              )}
            </div>
          </div>

          {/* Primary Action Bar: Fix it + Real Red PR Link */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE6] pt-4">
            <div className="flex flex-wrap items-center gap-3">
              {isBlocked ? (
                <button
                  type="button"
                  onClick={handleFix}
                  disabled={fixing}
                  className="inline-flex items-center justify-center rounded-xl bg-[#C84B1F] px-5 py-2.5 text-sm font-bold text-white shadow-[0_2px_6px_rgba(200,75,31,0.28)] transition-colors hover:bg-[#A93D17] disabled:opacity-50"
                >
                  {fixing ? "Fixing..." : "Fix it"}
                </button>
              ) : isErrorState ? (
                <button
                  type="button"
                  onClick={() => {
                    handleUserInputChange("translation", translation);
                    setRetryTick((n) => n + 1);
                  }}
                  className="inline-flex items-center justify-center rounded-xl bg-[#141413] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2B2B28]"
                >
                  Try again
                </button>
              ) : !isPendingCheck ? (
                <button
                  type="button"
                  onClick={() => selectExample(mode === "signal" ? "signal" : "payment")}
                  className="inline-flex items-center justify-center rounded-xl border border-[#DCD8CF] bg-white px-4 py-2 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#F4F2EC]"
                >
                  Show broken message again
                </button>
              ) : null}

              <a
                href={RED_PR_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-sm font-semibold text-[#141413] underline decoration-[#C84B1F] decoration-2 underline-offset-4 transition-colors hover:text-[#C84B1F]"
              >
                See it stop a real pull request →
              </a>
            </div>

            {result && (
              <div className="flex items-center gap-2 font-mono text-[11px] text-[#7C7972] tabular-nums">
                {reverifiedNote && (
                  <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-[#0F6E56]">
                    {reverifiedNote}
                  </span>
                )}
                <span>
                  Score: <strong className="text-[#141413]">{result.confidence}/100</strong>
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right: Live Phone Screen Showing What the User Actually Sees */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E6E3DC] bg-[#F2F0EA] p-4 lg:col-span-5">
          <div className="w-full max-w-[320px] overflow-hidden rounded-[28px] border-[6px] border-[#181816] bg-[#181816] shadow-[0_14px_34px_rgba(20,20,19,0.18)]">
            {/* Phone status bar */}
            <div className="flex items-center justify-between bg-[#141413] px-4 py-1.5 font-mono text-[10px] text-white/80">
              <span>9:41</span>
              <div className="h-3 w-14 rounded-full bg-[#2B2B28]" />
              <span>5G · 98%</span>
            </div>

            {/* Phone screen content */}
            <div className="bg-[#FAF9F6] p-4">
              <div className="flex items-center justify-between border-b border-[#E6E3DC] pb-2.5">
                <div>
                  <div className="text-xs font-bold text-[#141413]">
                    {mode !== "custom" ? EXAMPLES[mode].appTitle : "Your App · Live Preview"}
                  </div>
                  <div className="font-mono text-[10px] text-[#7C7972]">
                    {mode !== "custom" ? EXAMPLES[mode].screenLabel : `${activeLangMeta.name} UI preview`}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSpeak}
                    title="Hear what your user hears (browser Indic TTS)"
                    className="rounded border border-[#DDD9D0] bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-[#141413] transition-colors hover:border-[#141413]"
                  >
                    {speaking ? "Speaking..." : "Listen"}
                  </button>
                  <span className="rounded bg-[#ECEAE3] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#141413]">
                    {lang}
                  </span>
                </div>
              </div>

              {/* Message Card on User's Phone */}
              <div
                className={`mt-4 rounded-2xl border p-4 transition-colors ${
                  isBlocked
                    ? "border-rose-300 bg-white shadow-[0_4px_14px_rgba(190,18,60,0.08)]"
                    : isPendingCheck || isErrorState || isWarn
                      ? "border-[#E6E3DC] bg-white"
                      : "border-emerald-300 bg-white shadow-[0_4px_14px_rgba(15,110,86,0.08)]"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white ${
                      isBlocked
                        ? "bg-rose-600"
                        : isPendingCheck
                          ? "bg-[#7C7972]"
                          : isErrorState || isWarn
                            ? "bg-amber-600"
                            : "bg-[#0F6E56]"
                    }`}
                  >
                    {isBlocked ? "!" : isPendingCheck ? "…" : isErrorState || isWarn ? "?" : "✓"}
                  </span>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#7C7972]">
                    {mode === "payment" ? "₹1,499 · UPI" : mode === "signal" ? "Group notification" : "App message"}
                  </span>
                </div>

                <p
                  data-testid="hero-phone-text"
                  lang={lang}
                  className="mt-3 text-[17px] font-bold leading-snug text-[#141413]"
                >
                  {phoneDisplayMessage}
                </p>

                {mode === "payment" && (
                  <div className="mt-3.5 rounded-xl bg-[#141413] py-2 text-center text-xs font-semibold text-white">
                    {isBlocked ? "Pay ₹1,499" : "Back to Cart"}
                  </div>
                )}
              </div>

              {/* Guard Ribbon */}
              <div
                className={`mt-3.5 rounded-xl px-3 py-2 text-center font-mono text-[10.5px] font-semibold ${
                  isBlocked
                    ? "bg-rose-100 text-rose-900"
                    : isPendingCheck
                      ? "bg-[#ECEAE3] text-[#57554F]"
                      : isWarn || isErrorState
                        ? "bg-amber-100 text-amber-900"
                        : "bg-emerald-100 text-emerald-900"
                }`}
              >
                {isPendingCheck
                  ? "Checking translation live…"
                  : isErrorState
                    ? "Not verified — check unavailable"
                    : isBlocked
                      ? "Blocked by BhashaKit before merge"
                      : isUnchecked
                        ? "Meaning not checked — warning only"
                        : isWarn
                          ? "Passed with warning — review advised"
                          : "Verified by BhashaKit — safe to ship"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Secondary Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E3DC] bg-white px-4 py-2.5 text-xs text-[#57554F]">
        <span>Runs on every GitHub pull request across 6 Indian languages (Hindi, Bengali, Marathi, Telugu, Tamil, Kannada).</span>
        <div className="flex flex-wrap items-center gap-4 font-semibold text-[#141413]">
          <Link href="/demo" className="hover:text-[#C84B1F]">
            Live 5-string demo →
          </Link>
          <Link href="/translate" className="hover:text-[#C84B1F]">
            Check your repo →
          </Link>
          <Link href="/model" className="hover:text-[#C84B1F]">
            300-pair unseen results →
          </Link>
        </div>
      </div>
    </section>
  );
}
