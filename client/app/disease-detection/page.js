"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

import { useAuth } from "@/contexts/AuthContext.js";
import { AppShell } from "@/components/layout/AppShell.js";
import { PublicHeader, PublicFooter } from "@/components/layout/PublicChrome.js";
import { CropHealthScanner } from "@/components/disease/CropHealthScanner.js";
import { useLang } from "@/lib/i18n/LanguageContext.js";

const SUPPORTED = new Set(["rice", "tomato", "potato", "maize", "chili"]);

const CROP_ALIASES = {
  paddy: "rice",
  "t. aman rice": "rice",
  "boro rice": "rice",
  "aus rice": "rice",
  corn: "maize",
  "sweet potato": "potato",
  pepper: "chili",
  chilli: "chili",
};

function normalizeCrop(value) {
  const key = String(value || "").trim().toLowerCase();
  if (SUPPORTED.has(key)) return key;
  return CROP_ALIASES[key] || "rice";
}

function ScannerContent() {
  const searchParams = useSearchParams();
  const crop = normalizeCrop(searchParams.get("crop"));
  return <CropHealthScanner key={crop} initialCrop={crop} />;
}

export default function DiseaseDetectionPage() {
  const { t } = useLang();
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <div className="min-h-screen bg-bg p-6 text-muted" role="status">{t("common.loading")}</div>;
  }

  if (user) {
    return (
      <AppShell>
        <Suspense fallback={<p role="status">{t("common.loading")}</p>}><ScannerContent /></Suspense>
      </AppShell>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <PublicHeader />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <Suspense fallback={<p role="status">{t("common.loading")}</p>}><ScannerContent /></Suspense>
      </main>
      <PublicFooter />
    </div>
  );
}
