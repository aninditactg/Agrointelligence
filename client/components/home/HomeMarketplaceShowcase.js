"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Carrot,
  MapPin,
  RefreshCw,
  ShoppingBag,
  Sprout,
  Store,
  Wheat,
} from "lucide-react";

import { useLang } from "@/lib/i18n/LanguageContext.js";
import { fetchMarketplaceProducts } from "@/services/api.js";

const CATEGORIES = [
  { id: "all", en: "All Produce", bn: "সব ফসল" },
  { id: "grain", en: "Rice, Wheat & Oilseeds", bn: "ধান, চাল ও সরিষা" },
  { id: "vegetable", en: "Vegetables, Potato & Onion", bn: "সবজি, আলু ও পেঁয়াজ" },
];

const GRAIN_PATTERN = /rice|dhan|ধান|চাল|wheat|গম|maize|ভুট্টা|mustard|সরিষা|lentil|ডাল/i;
const VEGETABLE_PATTERN = /potato|আলু|tomato|টমেটো|onion|পেঁয়াজ|eggplant|বেগুন|chilli|chili|মরিচ|cucumber|শসা|pumpkin|কুমড়া|okra|ঢেঁড়স|vegetable|সবজি/i;

function matchesCategory(product, categoryId) {
  if (categoryId === "all") return true;
  const text = `${product?.productName || ""} ${product?.description || ""}`;
  if (categoryId === "grain") return GRAIN_PATTERN.test(text);
  if (categoryId === "vegetable") return VEGETABLE_PATTERN.test(text);
  return true;
}

function isDemoListing(product) {
  return /demo\s*\/\s*sample/i.test(`${product?.productName || ""} ${product?.description || ""}`);
}

function cardArtwork(productName = "") {
  const name = productName.toLocaleLowerCase();
  if (/rice|dhan|grain|wheat|চাল|ধান|গম/.test(name)) {
    return { Icon: Wheat, bg: "from-[#f3ead2] to-[#e4d4ad]", ink: "text-[#9a7028]" };
  }
  if (/potato|tomato|eggplant|chilli|chili|onion|cucumber|pumpkin|আলু|টমেটো|বেগুন|মরিচ|পেঁয়াজ|শসা|কুমড়া/.test(name)) {
    return { Icon: Carrot, bg: "from-[#e7f0df] to-[#cfe4d1]", ink: "text-[#398052]" };
  }
  return { Icon: Sprout, bg: "from-[#e8eee1] to-[#c9dfd1]", ink: "text-[#398052]" };
}

export default function HomeMarketplaceShowcase() {
  const { locale } = useLang();
  const bn = locale === "bn";
  const [category, setCategory] = useState("all");
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState({ status: "loading", products: [] });

  useEffect(() => {
    let active = true;
    fetchMarketplaceProducts({ page: 1, limit: 8 })
      .then((res) => {
        if (!active) return;
        if (res?.success && Array.isArray(res.data?.products)) {
          setState({ status: "ready", products: res.data.products });
        } else {
          setState({ status: "error", products: [] });
        }
      })
      .catch(() => {
        if (active) setState({ status: "error", products: [] });
      });
    return () => { active = false; };
  }, [retryKey]);

  const visibleProducts = useMemo(
    () => state.products.filter((item) => matchesCategory(item, category)).slice(0, 4),
    [state.products, category]
  );

  const fmt = (value) => new Intl.NumberFormat(bn ? "bn-BD" : "en-BD", { maximumFractionDigits: 2 }).format(Number(value) || 0);
  const unitLabel = (unit) => (bn ? { kg: "কেজি", quintal: "কুইন্টাল", ton: "টন" }[unit] || unit : unit);

  return (
    <section
      id="marketplace-showcase"
      aria-labelledby="home-marketplace-title"
      data-bondhu-no-fly
      className="scroll-mt-24 border-b border-line/70 bg-gradient-to-b from-[#f6f8f3] via-surface to-surface px-4 py-12 dark:from-emerald-950/20 dark:via-surface dark:to-surface sm:px-6 sm:py-16"
    >
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-[#247A4B] dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              {bn ? "সরাসরি কৃষক মার্কেটপ্লেস" : "DIRECT FARM MARKETPLACE"}
            </p>
            <h2 id="home-marketplace-title" className="mt-3 text-2xl font-extrabold tracking-tight text-forest dark:text-green-100 sm:text-3xl">
              {bn ? "সরাসরি কৃষকের কাছ থেকে তাজা ফসল কিনুন" : "Fresh harvests directly from Bangladeshi farmers"}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
              {bn
                ? "কৃষকের নির্ধারিত দাম, পরিমাণ ও সংগ্রহের জেলা দেখে সরাসরি কেনার অনুরোধ পাঠান—কোনো মধ্যস্বত্বভোগী ছাড়াই।"
                : "Browse farmer-listed produce with asking prices, stock quantities, and pickup districts—connect directly without middlemen."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/marketplace/sell"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#247A4B] bg-surface px-4 text-sm font-bold text-[#247A4B] transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
            >
              <Store className="h-4 w-4" aria-hidden="true" />
              <span>{bn ? "ফসল বিক্রি করুন" : "Sell Your Crop"}</span>
            </Link>
            <Link
              href="/marketplace"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#247A4B] px-5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1b633d]"
            >
              <span>{bn ? "সব পণ্য দেখুন" : "Browse Marketplace"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Category Filter Bar */}
        <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label={bn ? "ফসলের ধরন" : "Product categories"}>
          {CATEGORIES.map((item) => {
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCategory(item.id)}
                aria-pressed={active}
                className={`min-h-10 rounded-full px-4 text-xs font-bold transition cursor-pointer sm:text-sm ${
                  active
                    ? "bg-[#123D2A] text-white shadow-xs dark:bg-emerald-600"
                    : "border border-line bg-surface text-muted hover:border-emerald/40 hover:text-content"
                }`}
              >
                {bn ? item.bn : item.en}
              </button>
            );
          })}
        </div>

        {/* Product Showcase Grid */}
        <div className="mt-6">
          {state.status === "loading" ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" role="status" aria-label={bn ? "পণ্য লোড হচ্ছে" : "Loading marketplace listings"}>
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="h-72 animate-pulse rounded-2xl border border-line bg-surface-2/70" />
              ))}
            </div>
          ) : state.status === "error" ? (
            <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-6 text-center sm:flex-row sm:text-left">
              <div>
                <p className="font-bold text-content">{bn ? "মার্কেটপ্লেস তালিকা এখন পাওয়া যাচ্ছে না" : "Marketplace listings are temporarily unavailable"}</p>
                <p className="mt-1 text-xs text-muted">{bn ? "সংযোগ পরীক্ষা করে আবার চেষ্টা করুন বা সম্পূর্ণ মার্কেটপ্লেস খুলুন।" : "Retry loading listings or open the full marketplace."}</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setState({ status: "loading", products: [] });
                    setRetryKey((v) => v + 1);
                  }}
                  className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-xs font-bold text-content hover:bg-surface-2"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {bn ? "আবার চেষ্টা" : "Retry"}
                </button>
                <Link href="/marketplace" className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#247A4B] px-4 text-xs font-bold text-white">
                  {bn ? "মার্কেটপ্লেস খুলুন" : "Open Marketplace"}
                </Link>
              </div>
            </div>
          ) : visibleProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-dashed border-line bg-surface p-6 text-center sm:flex-row sm:text-left">
              <div>
                <p className="font-bold text-content">
                  {state.products.length > 0
                    ? (bn ? "এই বিভাগে এখনো কোনো পণ্য নেই" : "No listings in this category yet")
                    : (bn ? "এখনো কোনো কৃষকের পণ্য তালিকাভুক্ত হয়নি" : "No active farmer listings published yet")}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {bn ? "আপনার ফসল তালিকাভুক্ত করুন অথবা সব পণ্য দেখুন।" : "List your harvest for buyers or browse all available listings."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {category !== "all" ? (
                  <button type="button" onClick={() => setCategory("all")} className="min-h-10 rounded-full border border-line px-4 text-xs font-bold text-content hover:bg-surface-2">
                    {bn ? "সব বিভাগ দেখুন" : "Show All"}
                  </button>
                ) : null}
                <Link href="/marketplace/sell" className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#247A4B] px-4 text-xs font-bold text-white">
                  <Store className="h-3.5 w-3.5" aria-hidden="true" />
                  {bn ? "পণ্য যোগ করুন" : "Sell Your Crop"}
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {visibleProducts.map((product) => {
                const art = cardArtwork(product.productName);
                const demo = isDemoListing(product);
                return (
                  <article
                    key={product._id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xs transition duration-200 hover:-translate-y-1 hover:border-emerald/40 hover:shadow-md"
                  >
                    <div className={`relative grid h-40 place-items-center overflow-hidden ${product.productImageDataUrl ? "bg-surface-2" : `bg-gradient-to-br ${art.bg}`}`}>
                      {product.productImageDataUrl ? (
                        <Image
                          src={product.productImageDataUrl}
                          alt={product.productName || "Farm produce"}
                          fill
                          unoptimized
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                          className="object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <span className={`grid h-16 w-16 place-items-center rounded-2xl border border-white/75 bg-white/80 shadow-sm ${art.ink}`}>
                          <art.Icon className="h-8 w-8" aria-hidden="true" />
                        </span>
                      )}
                      {demo ? (
                        <span className="absolute right-2.5 top-2.5 rounded-full bg-amber-100/95 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                          {bn ? "নমুনা" : "DEMO"}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-1 flex-col p-4">
                      <h3 className="line-clamp-1 text-base font-bold text-content">{product.productName}</h3>
                      <p className="mt-1 text-[11px] text-muted">{bn ? "কৃষকের চাওয়া দাম" : "Farmer asking price"}</p>
                      <p className="mt-0.5 text-xl font-extrabold text-[#247A4B] dark:text-emerald-300">
                        ৳{fmt(product.askingPricePerUnit)}
                        <span className="text-xs font-semibold text-muted"> / {unitLabel(product.unit)}</span>
                      </p>

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/70 pt-2.5 text-xs text-muted">
                        <span className="flex items-center gap-1 truncate">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#247A4B]" aria-hidden="true" />
                          <span className="truncate">{[product.upazila, product.district].filter(Boolean).join(", ")}</span>
                        </span>
                        <span className="shrink-0 font-semibold text-content">
                          {fmt(product.quantity)} {unitLabel(product.unit)}
                        </span>
                      </div>

                      <Link
                        href={`/marketplace?q=${encodeURIComponent(product.productName || "")}`}
                        className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#123D2A] px-3 text-xs font-bold text-white transition hover:bg-[#1b633d]"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{bn ? "দেখুন ও কিনুন" : "View & Buy"}</span>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
