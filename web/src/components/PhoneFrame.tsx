"use client";

import { useEffect, useMemo, useState } from "react";
import i18next, { i18n as I18nInstance } from "i18next";
import { I18nextProvider, Trans, initReactI18next, useTranslation } from "react-i18next";
import { INDIC_LANGUAGES } from "@/lib/api";

type TabId = "home" | "product" | "cart" | "checkout" | "errors";

const PSEUDO_FROM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const PSEUDO_TO = "ÀßÇÐÉƑĜĦÎĴĶŁMÑÔṔQŔŠŤÛVWXÝŽàßçðéƒĝħîĵķłmñôṕqŕšťûvwxýž";

function pseudoString(src: string): string {
  const tokens = src.split(/(\{\{[^{}]+\}\}|<[^>]+>|\$t\([^)]+\))/g);
  let prose = 0;
  const body = tokens
    .map((part) => {
      if (/^(\{\{[^{}]+\}\}|<[^>]+>|\$t\([^)]+\))$/.test(part)) return part;
      return part
        .split("")
        .map((ch) => {
          const idx = PSEUDO_FROM.indexOf(ch);
          if (idx >= 0) {
            prose += 1;
            return PSEUDO_TO[idx];
          }
          return ch;
        })
        .join("");
    })
    .join("");
  const pad = "~".repeat(Math.max(1, Math.round(prose * 0.35)));
  return `[!! ${body} ${pad} !!]`;
}

function pseudoTree(node: unknown): unknown {
  if (typeof node === "string") return pseudoString(node);
  if (Array.isArray(node)) return node.map(pseudoTree);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) out[k] = pseudoTree(v);
    return out;
  }
  return node;
}

function createLocalI18n(resources: Record<string, { translation: Record<string, unknown> }>): I18nInstance {
  const inst = i18next.createInstance();
  inst.use(initReactI18next).init({
    resources,
    lng: "en",
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  });
  return inst;
}

function CartlyScreens({
  activeTab,
  setActiveTab,
  highlightMap,
  highlightEnabled,
  activeLang,
}: {
  activeTab: TabId;
  setActiveTab: (t: TabId) => void;
  highlightMap: Record<string, "ok" | "fixed" | "flagged" | "cached">;
  highlightEnabled: boolean;
  activeLang: string;
}) {
  const { t } = useTranslation();
  const inr = (amount: number) =>
    new Intl.NumberFormat(activeLang === "en" || activeLang === "pseudo" ? "en-IN" : `${activeLang}-IN`, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(amount);

  const hl = (key: string) => {
    if (!highlightEnabled) return "";
    const st = highlightMap[key];
    if (st === "fixed") return "ring-2 ring-amber-400 bg-amber-50 rounded px-1 text-[#141413]";
    if (st === "flagged") return "ring-2 ring-rose-400 bg-rose-50 rounded px-1 text-[#141413]";
    if (st === "ok" || st === "cached") return "bg-[#FDF2EE] ring-1 ring-[#C84B1F]/40 rounded px-1 text-[#141413]";
    return "";
  };

  return (
    <div lang={activeLang} className="flex h-[520px] flex-col bg-[#F6F5F1] text-xs text-[#1F1F1D]">
      {/* Authentic quick-commerce header */}
      <div className="bg-[#0F4C3A] px-3.5 py-2.5 text-white">
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-0.5">
            <span className={`text-sm font-bold tracking-tight leading-tight ${hl("common.appName")}`}>
              {t("common.appName")}
            </span>
            <span className={`text-[10px] leading-snug text-emerald-100/90 ${hl("common.tagline")}`}>
              {t("common.tagline")}
            </span>
          </div>
          <span className="rounded-md bg-white/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-emerald-50">
            {activeLang}
          </span>
        </div>
        <input
          readOnly
          placeholder={t("common.searchHint")}
          className="mt-2 w-full rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-[#141413] placeholder:text-[#7C7972]"
        />
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {activeTab === "home" && (
          <>
            <div className="rounded-xl border border-[#E6E3DC] bg-white p-3">
              <div className={`text-sm font-bold text-[#141413] ${hl("home.title")}`}>{t("home.title")}</div>
              <div className={`text-[11px] font-medium text-[#0F6E56] ${hl("home.subtitle")}`}>
                {t("home.subtitle", { count: 15 })}
              </div>
              <div className={`mt-1 text-[11px] text-[#57554F] ${hl("common.welcome_user")}`}>
                {t("common.welcome_user", { name: "Ananya" })}
              </div>
              <p className={`mt-1.5 text-[11px] leading-relaxed text-[#57554F] ${hl("common.marketing_banner")}`}>
                {t("common.marketing_banner")}
              </p>
              <div className="mt-2.5 flex gap-2">
                <button type="button" className="rounded-lg bg-[#0F4C3A] px-2.5 py-1 text-[11px] font-semibold text-white">
                  {t("home.explore_button")}
                </button>
                <button type="button" className="rounded-lg border border-[#DCD8CF] px-2.5 py-1 text-[11px] font-semibold text-[#141413]">
                  {t("home.view_all_button")}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#E6E3DC] bg-white p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#141413]">{t("home.deals_heading")}</span>
                <span className="rounded-md bg-[#FDF2EE] px-2 py-0.5 text-[10px] font-semibold text-[#C84B1F]">
                  {t("home.featured_badge")}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-[#57554F]">{t("home.categories_heading")}</div>
              <div className="mt-1 text-[11px] font-medium text-[#0F6E56]">{t("home.free_delivery", { price: "₹499" })}</div>
              <div className="mt-0.5 text-[11px] text-[#7C7972]">{t("home.delivery_eta", { date: "14 Dec" })}</div>
              <div className="mt-2 whitespace-pre-line text-[10px] text-[#7C7972]">{t("common.support_line")}</div>
              <div className="mt-1 text-[10px] text-[#7C7972]">
                <Trans i18nKey="common.terms_agree">
                  By continuing, you agree to our <span className="underline text-[#0F4C3A]">terms of service</span> and privacy policy.
                </Trans>
              </div>
            </div>
          </>
        )}

        {activeTab === "product" && (
          <div className="space-y-2 rounded-xl border border-[#E6E3DC] bg-white p-3">
            <div className="text-sm font-bold text-[#141413]">{t("product.title")}</div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#141413]">{t("product.rating_label")}: 4.8 ★</span>
              <span className="text-[#7C7972]">{t("product.reviews", { count: 1 })} · {t("product.reviews", { count: 42 })}</span>
            </div>
            <div className="text-[11px] font-semibold text-[#141413] tabular-nums">
              {t("product.price_label")}: {inr(12799)} <span className="font-normal text-[#7C7972]">{t("product.mrp_note", { price: inr(14999) })}</span>
            </div>
            <div className="text-[11px] font-medium text-[#C84B1F]">{t("product.stock_left", { count: 3 })}</div>
            <div className="text-[11px] text-[#57554F]">{t("product.seller_label", { name: "Kaveri Mart" })}</div>
            <div className="flex gap-1.5 pt-1">
              <input readOnly placeholder={t("product.pincode_hint")} className="flex-1 rounded-md border border-[#DCD8CF] px-2 py-1 text-[11px]" />
              <button type="button" className="rounded-md bg-[#141413] px-2.5 py-1 text-[11px] font-semibold text-white">
                {t("product.check_pincode_button")}
              </button>
            </div>
            <div className="flex gap-1.5 pt-1">
              <button type="button" className="flex-1 rounded-lg bg-[#0F4C3A] py-1.5 font-semibold text-white">
                {t("product.add_to_cart_button")}
              </button>
              <button type="button" className="flex-1 rounded-lg bg-[#C84B1F] py-1.5 font-semibold text-white">
                {t("product.buy_now_button")}
              </button>
            </div>
            <button type="button" className="w-full rounded-lg border border-[#DCD8CF] py-1 text-[11px] font-medium text-[#141413]">
              {t("product.wishlist_button")}
            </button>
            <div className="text-[10px] text-[#7C7972]">
              <Trans i18nKey="product.delivery_guarantee">
                100% genuine product with <span className="underline text-[#0F4C3A]">easy returns</span> within 7 days.
              </Trans>
            </div>
          </div>
        )}

        {activeTab === "cart" && (
          <div className="space-y-2 rounded-xl border border-[#E6E3DC] bg-white p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#141413]">{t("cart.title")}</span>
              <span className="text-[11px] font-semibold text-[#0F6E56]">{t("cart.items", { count: 2 })}</span>
            </div>
            <div className="rounded-lg bg-[#F8F7F4] p-2 text-[11px]">
              <div className="font-semibold text-[#141413]">{t("cart.empty_title")}</div>
              <div className="text-[#7C7972]">{t("cart.empty_subtitle")}</div>
            </div>
            <div className="flex gap-1.5">
              <input readOnly placeholder={t("cart.coupon_hint")} className="flex-1 rounded-md border border-[#DCD8CF] px-2 py-1 text-[11px]" />
              <button type="button" className="rounded-md bg-[#141413] px-2.5 py-1 font-semibold text-white">
                {t("cart.apply_coupon_button")}
              </button>
            </div>
            <div className="space-y-1 border-t border-[#ECEAE3] pt-2 text-[11px] tabular-nums">
              <div className="flex justify-between"><span>{t("cart.subtotal_label")}</span><span>₹799</span></div>
              <div className="flex justify-between"><span>{t("cart.delivery_fee_label")}</span><span>₹40</span></div>
              <div className="flex justify-between text-[#0F6E56]"><span>{t("cart.discount_label")}</span><span>-₹50</span></div>
              <div className="flex justify-between font-bold text-[#141413]"><span>{t("cart.total_label")}</span><span>₹789</span></div>
            </div>
            <div className="flex gap-2 pt-1">
              <button type="button" className="rounded-lg border border-[#DCD8CF] px-2.5 py-1 text-[11px] text-rose-700">
                {t("cart.remove_button")}
              </button>
              <button type="button" className="flex-1 rounded-lg bg-[#0F4C3A] py-1.5 font-semibold text-white">
                {t("cart.checkout_button")}
              </button>
            </div>
          </div>
        )}

        {activeTab === "checkout" && (
          <div className="space-y-2 rounded-xl border border-[#E6E3DC] bg-white p-3">
            <div className="text-sm font-bold text-[#141413]">{t("checkout.title")}</div>
            <div className="text-[11px] font-semibold text-[#57554F]">{t("checkout.address_heading")}</div>
            <input readOnly placeholder={t("checkout.address_hint")} className="w-full rounded-md border border-[#DCD8CF] px-2 py-1 text-[11px]" />
            <input readOnly placeholder={t("checkout.phone_hint")} className="w-full rounded-md border border-[#DCD8CF] px-2 py-1 text-[11px]" />
            <div className="text-[11px] font-semibold text-[#57554F]">{t("checkout.payment_heading")}</div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-2 text-[11px]">
              <div className="font-medium text-emerald-950">{t("checkout.upi_option")}</div>
              <input readOnly placeholder={t("checkout.upi_id_hint")} className="mt-1 w-full rounded-md border border-emerald-200 bg-white px-2 py-1 text-[11px]" />
            </div>
            <div className="text-[11px] text-[#57554F]">{t("checkout.cod_option")}</div>
            <div className="text-[11px] text-[#7C7972]">{t("checkout.otp_label", { phone: "+91 98***210" })}</div>
            <div className="flex gap-1.5">
              <button type="button" className="rounded-md bg-[#141413] px-2 py-1 text-[11px] text-white">{t("checkout.send_otp_button")}</button>
              <button type="button" className="rounded-md bg-[#0F6E56] px-2 py-1 text-[11px] text-white">{t("checkout.verify_otp_button")}</button>
            </div>
            <div className="flex gap-1.5">
              <button type="button" className="flex-1 rounded-lg bg-[#0F4C3A] py-1.5 font-semibold text-white">
                {t("checkout.pay_now_button", { price: inr(12789) })}
              </button>
              <button type="button" className="rounded-lg border border-[#DCD8CF] px-2 py-1.5 font-semibold text-[#141413]">
                {t("checkout.place_order_button")}
              </button>
            </div>
            <div className="text-[10px] text-[#7C7972]">{t("checkout.orders", { count: 1 })}</div>
            <div className="rounded-md bg-emerald-50 p-1.5 text-[10px] text-emerald-900">
              {t("checkout.order_confirmed", { name: "Ananya", date: "14 Dec" })}
            </div>
          </div>
        )}

        {activeTab === "errors" && (
          <div className="space-y-1.5 rounded-xl border border-[#E6E3DC] bg-white p-3">
            <div className="text-sm font-bold text-[#141413]">{t("errors.title")}</div>
            {[
              t("errors.network_error"),
              t("errors.server_error"),
              t("errors.invalid_otp_error"),
              t("errors.expired_otp_error"),
              t("errors.upi_failed_error"),
              t("errors.upi_timeout_error"),
              t("errors.out_of_stock_error", { name: "Organic Rice" }),
              t("errors.invalid_pincode_error"),
              t("errors.invalid_coupon_error"),
              t("errors.min_order_warning", { price: "₹120" }),
            ].map((msg, i) => (
              <div key={i} className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-900">
                {msg}
              </div>
            ))}
            <div className="flex flex-wrap gap-1 pt-1 text-[10px]">
              <span className="rounded bg-[#F2F0EA] px-1.5 py-0.5">{t("common.loading", { item: "Cart" })}</span>
              <span className="rounded bg-[#F2F0EA] px-1.5 py-0.5">{t("common.save_button")}</span>
              <span className="rounded bg-[#F2F0EA] px-1.5 py-0.5">{t("common.cancel_button")}</span>
              <span className="rounded bg-[#F2F0EA] px-1.5 py-0.5">{t("common.confirm_button")}</span>
              <span className="rounded bg-[#F2F0EA] px-1.5 py-0.5">{t("common.back_button")}</span>
              <span className="rounded bg-[#F2F0EA] px-1.5 py-0.5">{t("common.close_button")}</span>
              <span className="rounded bg-[#F2F0EA] px-1.5 py-0.5">{t("common.retry_button")}</span>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-5 border-t border-[#E6E3DC] bg-white text-[10px] font-medium">
        {(
          [
            ["home", t("home.tab_home")],
            ["product", t("home.tab_product")],
            ["cart", t("home.tab_cart")],
            ["checkout", t("home.tab_checkout")],
            ["errors", t("home.tab_errors")],
          ] as [TabId, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`py-2 text-center transition-colors ${
              activeTab === id ? "border-t-2 border-[#0F4C3A] font-bold text-[#0F4C3A]" : "text-[#7C7972] hover:text-[#141413]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PhoneFrame({
  enJson,
  translatedLocales,
  highlightMapByLang,
}: {
  enJson: Record<string, unknown> | null;
  translatedLocales: Record<string, Record<string, unknown>>;
  highlightMapByLang: Record<string, Record<string, "ok" | "fixed" | "flagged" | "cached">>;
}) {
  const [activeLang, setActiveLang] = useState<string>("en");
  const [activeTab, setActiveTab] = useState<TabId>("home");
  const [highlightEnabled, setHighlightEnabled] = useState<boolean>(false);

  const availableLangs = ["en", ...Object.keys(translatedLocales), ...(enJson ? ["pseudo"] : [])];
  const safeLang = availableLangs.includes(activeLang) ? activeLang : "en";

  const i18nInst = useMemo(() => {
    const resources: Record<string, { translation: Record<string, unknown> }> = {
      en: { translation: enJson || {} },
    };
    if (enJson) {
      resources.pseudo = { translation: pseudoTree(enJson) as Record<string, unknown> };
    }
    for (const [code, data] of Object.entries(translatedLocales)) {
      resources[code] = { translation: data };
    }
    return createLocalI18n(resources);
  }, [enJson, translatedLocales]);

  useEffect(() => {
    if (i18nInst.language !== safeLang) {
      i18nInst.changeLanguage(safeLang);
    }
  }, [i18nInst, safeLang]);

  return (
    <div className="rounded-2xl border border-[#E6E3DC] bg-white p-5 shadow-[0_1px_2px_rgba(20,20,19,0.03)]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEAE3] pb-3.5">
        <div className="flex flex-wrap gap-1.5">
          {availableLangs.map((code) => {
            const meta = INDIC_LANGUAGES.find((l) => l.code === code);
            const label =
              code === "en"
                ? "English"
                : code === "pseudo"
                  ? "Pseudo-L10n (+35%)"
                  : meta
                    ? `${meta.name} (${meta.native})`
                    : code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => setActiveLang(code)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  safeLang === code
                    ? "bg-[#141413] text-white"
                    : "border border-[#E6E3DC] bg-[#F8F7F4] text-[#57554F] hover:border-[#CFCBC1] hover:text-[#141413]"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#57554F]">
          <input
            type="checkbox"
            checked={highlightEnabled}
            onChange={(e) => setHighlightEnabled(e.target.checked)}
            className="rounded border-[#CFCBC1] accent-[#C84B1F]"
          />
          Highlight changed strings
        </label>
      </div>

      <div className="rounded-xl bg-[#F4F2EC] bg-architectural-grid py-5">
        <div className="mx-auto w-full max-w-[350px] overflow-hidden rounded-[32px] border-[7px] border-[#181816] bg-[#181816] shadow-[0_18px_40px_rgba(20,20,19,0.18)] xl:max-w-[380px]">
          {/* Status bar */}
          <div className="flex items-center justify-between bg-[#0F4C3A] px-5 pb-1 pt-2 font-mono text-[10px] text-white/85">
            <span>9:41</span>
            <div className="h-3.5 w-16 rounded-full bg-[#181816]" />
            <span>5G · 98%</span>
          </div>
          <div data-testid="phone-screen" className="overflow-hidden rounded-b-[24px] bg-white">
            <I18nextProvider i18n={i18nInst}>
              <CartlyScreens
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                highlightMap={highlightMapByLang[safeLang] || {}}
                highlightEnabled={highlightEnabled}
                activeLang={safeLang}
              />
            </I18nextProvider>
          </div>
        </div>
      </div>

      {safeLang !== "en" && enJson && translatedLocales[safeLang] && (
        <div className="mt-4 rounded-xl border border-[#E6E3DC] bg-[#F8F7F4] p-3.5 text-xs">
          <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#7C7972]">
            Side-by-Side Preview (English → {safeLang.toUpperCase()})
          </div>
          <div className="grid gap-1.5">
            {(["home.title", "cart.checkout_button", "checkout.upi_option", "errors.upi_failed_error"] as const).map((k) => {
              const [sec, leaf] = k.split(".");
              const enVal = ((enJson[sec] as Record<string, string> | undefined)?.[leaf]) || "";
              const trVal = (((translatedLocales[safeLang][sec]) as Record<string, string> | undefined)?.[leaf]) || "";
              const isFlagged = highlightMapByLang[safeLang]?.[k] === "flagged";
              return (
                <div key={k} className="grid grid-cols-2 gap-3 rounded-lg border border-[#E6E3DC] bg-white px-3 py-2">
                  <span className="text-[#57554F]">{enVal}</span>
                  {isFlagged ? (
                    <span className="font-medium text-rose-700">Flagged for review (English kept)</span>
                  ) : (
                    <span className="font-semibold text-[#141413]">{trVal}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
