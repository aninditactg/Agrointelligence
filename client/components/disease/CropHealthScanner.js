"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FlaskConical,
  Image as ImageIcon,
  Info,
  Loader2,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  Sprout,
  Upload,
} from "lucide-react";

import { Badge } from "@/components/ui/Badge.js";
import { Button } from "@/components/ui/Button.js";
import { Card, CardBody, CardHeader } from "@/components/ui/Card.js";
import { useLang } from "@/lib/i18n/LanguageContext.js";
import { analyzeCropDisease, fetchCropDiseaseStatus } from "@/services/api.js";

const CROPS = ["rice", "tomato", "potato", "maize", "chili"];
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

function normalizeScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  const pct = Math.abs(num) <= 1 ? Math.abs(num) : Math.abs(num) / 100;
  return pct >= 0 && pct <= 1 ? pct : null;
}

function statusTone(status, healthy) {
  if (status === "ok" && healthy) return "low";
  if (status === "ok") return "moderate";
  if (status === "uncertain" || status === "crop_mismatch" || status === "poor_quality" || status === "unsupported") return "moderate";
  return "unknown";
}

export function CropHealthScanner({ initialCrop = "rice" }) {
  const { t, lang } = useLang();
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);
  const previewUrlRef = useRef(null);

  const [crop, setCrop] = useState(CROPS.includes(initialCrop) ? initialCrop : "rice");
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [fileName, setFileName] = useState("");
  const [inputError, setInputError] = useState(null);
  const [result, setResult] = useState(null);
  const [requestError, setRequestError] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [modelState, setModelState] = useState("checking"); // checking | available | unavailable
  const [modelInfo, setModelInfo] = useState(null);

  const tr = useCallback((key, fallback = "") => {
    const value = t(key);
    return typeof value === "string" && value !== key ? value : fallback;
  }, [t]);

  useEffect(() => {
    let active = true;
    fetchCropDiseaseStatus()
      .then((res) => {
        if (!active) return;
        const available = Boolean(res?.success && res?.data?.available === true);
        setModelState(available ? "available" : "unavailable");
        if (available) setModelInfo(res.data);
      })
      .catch(() => { if (active) setModelState("unavailable"); });
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
  }, []);

  const clearImage = useCallback(() => {
    if (previewUrlRef.current) { URL.revokeObjectURL(previewUrlRef.current); previewUrlRef.current = null; }
    setImageFile(null);
    setPreviewUrl(null);
    setFileName("");
    setInputError(null);
    setResult(null);
    setRequestError(null);
    if (cameraRef.current) cameraRef.current.value = "";
    if (galleryRef.current) galleryRef.current.value = "";
  }, []);

  const handleFile = useCallback((event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setInputError(null);
    setResult(null);
    setRequestError(null);
    const typeOk = ALLOWED_TYPES.includes(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name || "");
    if (!typeOk || file.size > MAX_FILE_BYTES || file.size === 0) {
      setInputError(t("scanner.invalidFile"));
      return;
    }
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const objectUrl = URL.createObjectURL(file);
    previewUrlRef.current = objectUrl;
    setPreviewUrl(objectUrl);
    setImageFile(file);
    setFileName(file.name || "leaf-image");
  }, [t]);

  const handleAnalyze = async () => {
    if (!imageFile || modelState !== "available" || analyzing) return;
    setAnalyzing(true);
    setRequestError(null);
    setResult(null);
    try {
      const response = await analyzeCropDisease({ crop, image: imageFile, lang });
      if (!response.success) {
        const code = response.error?.code || "";
        if ([404, 501, 503].includes(response.status) || code === "MODEL_MISSING" || code === "MODEL_UNAVAILABLE") {
          setModelState("unavailable");
        } else {
          setRequestError(response.error?.message || t("scanner.requestFailed"));
        }
        return;
      }
      setResult(response.data || null);
    } catch {
      setRequestError(t("scanner.requestFailed"));
    } finally {
      setAnalyzing(false);
    }
  };

  const status = result?.status || null;
  const isHealthy = Boolean(result?.healthy);
  const diseaseKey = String(result?.disease || (isHealthy ? "healthy" : "")).toLowerCase() || null;
  const confidence = normalizeScore(result?.score);
  const topScores = result?.scores && typeof result.scores === "object"
    ? Object.entries(result.scores).slice(0, 4)
    : [];

  const statusLabel = {
    ok: t("scanner.statusOk"),
    uncertain: t("scanner.statusUncertain"),
    crop_mismatch: t("scanner.statusCropMismatch"),
    poor_quality: t("scanner.statusPoorQuality"),
    unsupported: t("scanner.statusUnsupported"),
  }[status] || null;

  const statusDetail = {
    crop_mismatch: t("scanner.cropMismatchDetail"),
    poor_quality: t("scanner.poorQualityDetail"),
    unsupported: t("scanner.unsupportedDetail"),
    uncertain: t("scanner.uncertainDetail"),
  }[status] || null;

  const scoreTypeLabel = {
    knn_nearest_cosine_similarity: t("scanner.scoreTypeSimilarity"),
    decision_function: t("scanner.scoreTypeDecision"),
    probability: t("scanner.scoreTypeProbability"),
  }[result?.scoreType] || result?.scoreType || null;

  const info = result?.info;
  const advisoryText = result?.advisory?.text || null;
  const advisorySource = result?.advisory?.source === "gemini"
    ? t("scanner.advisorySourceGemini")
    : result?.advisory?.source === "knowledge_base"
      ? t("scanner.advisorySourceKb")
      : null;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="moderate"><FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />{t("scanner.badge")}</Badge>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-content sm:text-3xl">{t("scanner.title")}</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">{t("scanner.subtitle")}</p>
        </div>
      </header>

      <div role="note" className="flex items-start gap-2.5 rounded-2xl border border-amber/30 bg-amber/10 p-3.5 text-xs leading-5 text-content sm:text-sm">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-strong" aria-hidden="true" />
        <p>{t("scanner.disclaimer")}</p>
      </div>

      {modelState === "unavailable" && (
        <div role="status" className="flex items-start gap-2.5 rounded-2xl border border-line bg-surface-2 p-4 text-sm text-content">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <div>
            <p className="font-semibold">{t("scanner.modelUnavailableTitle")}</p>
            <p className="mt-1 text-xs leading-5 text-muted sm:text-sm">{t("scanner.modelUnavailableDetail")}</p>
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <Card className="rounded-2xl">
          <CardHeader title={t("scanner.cropLabel")} />
          <CardBody className="space-y-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label={t("scanner.cropLabel")}>
              {CROPS.map((item) => {
                const active = crop === item;
                return (
                  <button key={item} type="button" aria-pressed={active} onClick={() => setCrop(item)}
                    className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald cursor-pointer ${active ? "border-emerald bg-emerald/15 text-forest dark:text-emerald-300" : "border-line bg-surface-2/60 text-muted hover:border-emerald/40 hover:text-content"}`}>
                    <Sprout className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t(`scanner.crops.${item}`)}</span>
                  </button>
                );
              })}
            </div>

            <div className="border-t border-line pt-4">
              <h2 className="text-sm font-semibold text-content">{t("scanner.uploadTitle")}</h2>
              <p className="mt-1 text-xs leading-5 text-muted">{t("scanner.uploadHint")}</p>

              <input ref={cameraRef} type="file" accept="image/*" capture="environment" onChange={handleFile} className="sr-only" aria-label={t("scanner.useCamera")} id="scanner-camera-input" />
              <input ref={galleryRef} type="file" accept="image/*" onChange={handleFile} className="sr-only" aria-label={t("scanner.chooseFromGallery")} id="scanner-gallery-input" />

              {!previewUrl ? (
                <div className="mt-3 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-line bg-surface-2/40 px-4 py-8 text-center">
                  <ScanLine className="h-8 w-8 text-emerald" aria-hidden="true" />
                  <p className="mt-2 text-sm font-semibold text-content">{t("scanner.emptyTitle")}</p>
                  <p className="mt-1 max-w-xs text-xs leading-5 text-muted">{t("scanner.emptyHint")}</p>
                  <div className="mt-4 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
                    <Button type="button" variant="primary" size="sm" onClick={() => cameraRef.current?.click()}><Camera className="h-4 w-4" aria-hidden="true" />{t("scanner.useCamera")}</Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => galleryRef.current?.click()}><ImageIcon className="h-4 w-4" aria-hidden="true" />{t("scanner.chooseFromGallery")}</Button>
                  </div>
                </div>
              ) : (
                <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-surface-2/60 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={previewUrl} alt={t("scanner.previewLabel")} className="mx-auto max-h-64 w-auto rounded-xl object-contain" />
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 max-w-[65%] truncate text-xs text-muted" title={fileName}>{fileName}</span>
                    <Button type="button" variant="outline" size="sm" onClick={clearImage}><RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />{t("scanner.retake")}</Button>
                  </div>
                </div>
              )}

              {inputError && (
                <p role="alert" className="mt-3 flex items-center gap-2 text-xs font-medium text-danger-strong">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />{inputError}
                </p>
              )}
            </div>

            <Button type="button" variant="primary" size="lg" className="w-full rounded-xl" disabled={!imageFile || analyzing || modelState !== "available"} onClick={handleAnalyze}>
              {analyzing ? (<><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{t("scanner.analyzing")}</>) : (<><Upload className="h-4 w-4" aria-hidden="true" />{t("scanner.analyze")}</>)}
            </Button>
          </CardBody>
        </Card>

        <div className="space-y-5">
          <Card className="rounded-2xl">
            <CardHeader title={t("scanner.resultTitle")} />
            <CardBody className="space-y-4">
              {analyzing && (
                <div role="status" className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/60 p-4 text-sm text-muted">
                  <Loader2 className="h-5 w-5 animate-spin text-emerald" aria-hidden="true" />{t("scanner.analyzing")}
                </div>
              )}

              {requestError && !analyzing && (
                <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger-strong">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>{requestError}</span>
                </div>
              )}

              {!result && !analyzing && !requestError && (
                <div className="rounded-xl border border-dashed border-line bg-surface-2/40 px-4 py-10 text-center">
                  <ScanLine className="mx-auto h-8 w-8 text-muted" aria-hidden="true" />
                  <p className="mt-2 text-sm font-semibold text-content">{t("scanner.emptyTitle")}</p>
                  <p className="mt-1 text-xs leading-5 text-muted">{t("scanner.emptyHint")}</p>
                </div>
              )}

              {result && !analyzing && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-line bg-surface-2/60 p-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted">{t("scanner.predicted")}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {status === "ok" && (
                        <Badge tone={statusTone(status, isHealthy)}>
                          {isHealthy ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
                          {isHealthy ? t("scanner.healthy") : t("scanner.diseased")}
                        </Badge>
                      )}
                      {status && status !== "ok" && <Badge tone="moderate"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />{statusLabel}</Badge>}
                      <span className="text-sm font-semibold text-content">{result.label || statusLabel || "—"}</span>
                    </div>
                    <div className="mt-3 space-y-1 text-xs text-muted">
                      <div><span>{t("scanner.modelScore")}: </span><span className="font-semibold text-content">{confidence == null ? t("scanner.scoreNotProvided") : `${(confidence * 100).toFixed(1)}%`}</span>{scoreTypeLabel ? <span className="ml-1">({scoreTypeLabel})</span> : null}</div>
                      {typeof result.margin === "number" && <div><span>{t("scanner.marginLabel")}: </span><span className="font-semibold text-content">{Number(result.margin).toFixed(3)}</span></div>}
                      {result.modelVersion ? <div><span>{t("scanner.modelInfoTitle")}: </span><span className="font-semibold text-content">{result.modelVersion}</span></div> : null}
                    </div>
                    {topScores.length > 0 && (
                      <div className="mt-3 space-y-1 border-t border-line pt-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t("scanner.topScoresTitle")}</p>
                        {topScores.map(([key, value]) => {
                          const score = normalizeScore(value);
                          return (
                            <div key={key} className="flex items-center justify-between gap-2 text-xs">
                              <span className="truncate text-muted">{key}</span>
                              <span className="font-semibold text-content">{score == null ? String(value) : `${(score * 100).toFixed(1)}%`}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {statusDetail && (
                    <div className="rounded-xl border border-amber/40 bg-amber/10 p-4 text-xs leading-5 text-content sm:text-sm">
                      <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-strong" aria-hidden="true" />{statusLabel}</p>
                      <p className="mt-1.5 text-muted">{statusDetail}</p>
                    </div>
                  )}

                  {(info || advisoryText || diseaseKey) && (
                    <div className="rounded-xl border border-line bg-surface p-4">
                      {advisorySource && <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{advisorySource}</p>}
                      {advisoryText && <p className="text-xs leading-6 text-content sm:text-sm">{advisoryText}</p>}

                      {!advisoryText && info && (
                        <>
                          <p className="text-xs font-bold uppercase tracking-wider text-emerald">{t("scanner.diseaseInfo")}</p>
                          <p className="mt-1.5 text-xs leading-6 text-muted sm:text-sm">{info.symptoms?.[lang] || info.symptoms?.en || tr(`scanner.infoByLabel.${diseaseKey}`, result.label || "")}</p>
                          <p className="mt-4 text-xs font-bold uppercase tracking-wider text-emerald">{t("scanner.recommendations")}</p>
                          <p className="mt-1.5 text-xs leading-6 text-muted sm:text-sm">{[info.prevention?.[lang] || info.prevention?.en, info.management?.[lang] || info.management?.en, info.expert?.[lang] || info.expert?.en].filter(Boolean).join(" ")}</p>
                        </>
                      )}

                      {!advisoryText && !info && diseaseKey && (
                        <>
                          <p className="text-xs font-bold uppercase tracking-wider text-emerald">{t("scanner.diseaseInfo")}</p>
                          <p className="mt-1.5 text-xs leading-6 text-muted sm:text-sm">{tr(`scanner.infoByLabel.${diseaseKey}`, result.label || "")}</p>
                          <p className="mt-4 text-xs font-bold uppercase tracking-wider text-emerald">{t("scanner.recommendations")}</p>
                          <p className="mt-1.5 text-xs leading-6 text-muted sm:text-sm">{tr(`scanner.recommendationsByLabel.${diseaseKey}`, "")}</p>
                        </>
                      )}
                      <p className="mt-3 border-t border-line pt-2 text-[11px] text-muted">{t("scanner.sourcesNote")}</p>
                    </div>
                  )}

                  <Button type="button" variant="outline" size="sm" className="w-full" onClick={clearImage}>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />{t("scanner.scanAnother")}
                  </Button>
                </div>
              )}
            </CardBody>
          </Card>

          <Card className="rounded-2xl">
            <CardHeader title={t("scanner.modelInfoTitle")} />
            <CardBody className="space-y-2 text-xs leading-5 text-muted sm:text-sm">
              <p>{t("scanner.modelInfoDetail")}</p>
              {modelInfo?.evaluation && (
                <div className="grid gap-2 pt-1 sm:grid-cols-2">
                  <div className="rounded-xl border border-line bg-surface-2/50 p-3"><p className="font-semibold text-content">{t("scanner.modelMetrics")}</p><p>{(modelInfo.evaluation.accuracy * 100).toFixed(1)}% (95% CI {(modelInfo.evaluation.accuracy_ci95[0]*100).toFixed(1)}–{(modelInfo.evaluation.accuracy_ci95[1]*100).toFixed(1)}%)</p></div>
                  <div className="rounded-xl border border-line bg-surface-2/50 p-3"><p className="font-semibold text-content">{t("scanner.modelLatency")}</p><p>~150–500 ms / image (local CPU)</p></div>
                </div>
              )}
              {modelInfo?.classes?.length ? <p><span className="font-semibold text-content">{t("scanner.modelClasses")}:</span> {modelInfo.classes.join(", ")}</p> : null}
              <p className="text-[11px] text-muted">{modelInfo?.evaluation?.note || t("scanner.disclaimer")}</p>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
