"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  MapPin,
  MapPinOff,
  Save,
  Send,
  Upload,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Input,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui/primitives";
import { SignalBadge, VerificationBadge } from "@/components/shared/evidence-badges";
import { useAuth, useLocale, useOfflineSync } from "@/components/shared/providers";
import { REASON_CATEGORIES, REASON_LABELS, type ReasonCategory } from "@/config/business-rules";
import { assessGpsProximity, haversineDistanceMeters } from "@/lib/geo";
import {
  compressImageToJpeg,
  compressVideoFrameToJpeg,
  type CompressedPhotoResult,
} from "@/lib/image-compression";
import { saveOfflineDraft, type OfflineVisitDraft } from "@/infrastructure/offline/db";
import { syncSingleDraft } from "@/lib/sync-draft";
import type {
  ChecklistDefinition,
  ChecklistResponse,
  ChecklistResponseValue,
  Outlet,
} from "@/types/domain";

interface OutletIntelMin {
  outlet: Outlet;
  checklist: ChecklistDefinition;
}

export default function VisitCapturePage() {
  const params = useParams<{ code: string }>();
  const code = params.code;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { locale, t } = useLocale();
  const { isOnline, refreshPendingCount } = useOfflineSync();

  const [visitId] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `00000000-0000-4000-8000-${Date.now().toString().padStart(12, "0")}`
  );
  const [checkedInAt] = useState(() => new Date().toISOString());

  // GPS state
  const [gpsStatus, setGpsStatus] = useState<"idle" | "loading" | "captured" | "denied">("idle");
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gps, setGps] = useState<{
    latitude: number | null;
    longitude: number | null;
    accuracyMeters: number | null;
    capturedAt: string | null;
    proposedOutletLat: number | null;
    proposedOutletLng: number | null;
  }>({
    latitude: null,
    longitude: null,
    accuracyMeters: null,
    capturedAt: null,
    proposedOutletLat: null,
    proposedOutletLng: null,
  });

  // Camera / Photo state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<(CompressedPhotoResult & { captureSource: "camera" | "file_upload"; capturedAt: string }) | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  // Checklist responses keyed by questionId
  const [answers, setAnswers] = useState<
    Record<string, { response: ChecklistResponseValue; note?: string; reasonCategory?: ReasonCategory }>
  >({});

  // Structured outcomes
  const [ownerAvailable, setOwnerAvailable] = useState<string>("yes");
  const [mainIssue, setMainIssue] = useState<string>("");
  const [supportRequired, setSupportRequired] = useState("");
  const [orderDiscussed, setOrderDiscussed] = useState<string>("yes");
  const [confirmedOrderCommitment, setConfirmedOrderCommitment] = useState("");
  const [paymentDiscussion, setPaymentDiscussion] = useState("");
  const [reportedPaymentAmount, setReportedPaymentAmount] = useState("");
  const [followUpRequired, setFollowUpRequired] = useState(false);
  const [followUpDate, setFollowUpDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return d.toISOString().slice(0, 10);
  });
  const [notes, setNotes] = useState("");
  const [exceptionReason, setExceptionReason] = useState("");

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<{
    kind: "success" | "offline" | "error";
    title: string;
    detail: string;
    verificationStatus?: string;
  } | null>(null);

  const intelQuery = useQuery({
    queryKey: ["outlet-intel", code],
    queryFn: async () => {
      const res = await fetch(`/api/v1/outlets/${encodeURIComponent(code)}/intelligence`);
      if (!res.ok) throw new Error("Could not load outlet details");
      const json = (await res.json()) as { data: OutletIntelMin };
      return json.data;
    },
    enabled: Boolean(code),
  });

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  function captureGps() {
    if (!navigator.geolocation) {
      setGpsStatus("denied");
      setGpsError("Geolocation API is not supported on this browser.");
      return;
    }
    setGpsStatus("loading");
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const now = new Date().toISOString();
        setGps((prev) => ({
          ...prev,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
          capturedAt: now,
        }));
        setGpsStatus("captured");
      },
      (err) => {
        setGpsStatus("denied");
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. You may still submit with an exception reason for manager review."
            : "Could not obtain GPS fix. Ensure location services are enabled or add an exception reason."
        );
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }
    );
  }

  async function openCamera() {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera API unavailable. Please use the file upload fallback below.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 50);
    } catch {
      setCameraError("Camera permission denied or unavailable. Use the upload fallback below.");
    }
  }

  function closeCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }

  async function snapCameraFrame() {
    if (!videoRef.current) return;
    setPhotoBusy(true);
    try {
      const result = await compressVideoFrameToJpeg(videoRef.current);
      setPhoto({
        ...result,
        captureSource: "camera",
        capturedAt: new Date().toISOString(),
      });
      closeCamera();
    } catch (e) {
      setCameraError(e instanceof Error ? e.message : "Could not capture photo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoBusy(true);
    setCameraError(null);
    try {
      const result = await compressImageToJpeg(file);
      setPhoto({
        ...result,
        captureSource: "file_upload",
        capturedAt: new Date().toISOString(),
      });
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : "Could not process image.");
    } finally {
      setPhotoBusy(false);
    }
  }

  function buildDraft(
    outlet: Outlet,
    checklist: ChecklistDefinition,
    syncStatus: OfflineVisitDraft["syncStatus"]
  ): OfflineVisitDraft {
    const responses: ChecklistResponse[] = checklist.items
      .filter((item) => Boolean(answers[item.id]?.response))
      .map((item) => ({
        questionId: item.id,
        questionSnapshot: item.prompt,
        response: answers[item.id]!.response,
        note: answers[item.id]?.note?.trim() || undefined,
        reasonCategory: answers[item.id]?.reasonCategory,
      }));

    return {
      visitId,
      userId: user?.userId ?? "anonymous",
      outletCode: outlet.externalOutletCode,
      outletName: outlet.displayName,
      checklistVersion: checklist.version,
      checklistCondition: checklist.businessCondition,
      checklistTotalItems: checklist.items.length,
      clientCheckedInAt: checkedInAt,
      clientCheckedOutAt: new Date().toISOString(),
      exceptionReason: exceptionReason.trim() || null,
      overrideReason: null,
      responses,
      outcome: {
        ownerAvailable: ownerAvailable === "yes" ? true : ownerAvailable === "no" ? false : null,
        mainIssue: mainIssue ? (mainIssue as ReasonCategory) : null,
        supportRequired: supportRequired.trim() || null,
        orderDiscussed: orderDiscussed === "yes" ? true : orderDiscussed === "no" ? false : null,
        confirmedOrderCommitment: confirmedOrderCommitment.trim() || null,
        paymentDiscussion: paymentDiscussion.trim() || null,
        reportedPaymentAmountInr: reportedPaymentAmount.trim()
          ? Math.max(0, Number(reportedPaymentAmount))
          : null,
        followUpRequired,
        followUpDate: followUpRequired ? followUpDate : null,
        notes: notes.trim(),
      },
      gps: {
        latitude: gps.latitude,
        longitude: gps.longitude,
        accuracyMeters: gps.accuracyMeters,
        capturedAt: gps.capturedAt,
        proposedOutletLat: gps.proposedOutletLat,
        proposedOutletLng: gps.proposedOutletLng,
      },
      photo: photo
        ? {
            dataUrl: photo.dataUrl,
            mimeType: photo.mimeType,
            captureSource: photo.captureSource,
            fileSizeBytes: photo.fileSizeBytes,
            capturedAt: photo.capturedAt,
          }
        : null,
      syncStatus,
      retryCount: 0,
      lastError: null,
      nextRetryAt: null,
      createdAt: checkedInAt,
      updatedAt: new Date().toISOString(),
    };
  }

  async function handleSaveOfflineOnly() {
    if (!intelQuery.data || !user) return;
    const draft = buildDraft(intelQuery.data.outlet, intelQuery.data.checklist, "LOCAL_DRAFT");
    await saveOfflineDraft(draft);
    await refreshPendingCount();
    setSubmitMessage({
      kind: "offline",
      title: "Draft saved on this device",
      detail: `Visit UUID ${visitId.slice(0, 8)}... is stored in IndexedDB and can be resumed or synced from Visits.`,
    });
  }

  async function handleSubmitVisit(e: React.FormEvent) {
    e.preventDefault();
    if (!intelQuery.data || !user) return;
    setSubmitting(true);
    setSubmitMessage(null);
    try {
      const { outlet, checklist } = intelQuery.data;
      // STEP 1: Save locally BEFORE any network attempt
      const draft = buildDraft(outlet, checklist, "PENDING_SYNC");
      await saveOfflineDraft(draft);
      await refreshPendingCount();

      if (!isOnline) {
        setSubmitMessage({
          kind: "offline",
          title: "Saved offline — pending sync",
          detail: "You are offline. Your visit evidence is safely stored locally and will sync automatically when connectivity returns.",
        });
        return;
      }

      // STEP 2: Submit via idempotent finalize endpoint
      const outcome = await syncSingleDraft(draft);
      await refreshPendingCount();

      if (outcome.ok) {
        await queryClient.invalidateQueries({ queryKey: ["visits"] });
        await queryClient.invalidateQueries({ queryKey: ["follow-ups"] });
        await queryClient.invalidateQueries({ queryKey: ["recommendations"] });
        await queryClient.invalidateQueries({ queryKey: ["outlet-intel", code] });
        setSubmitMessage({
          kind: "success",
          title: outcome.idempotentReplay ? "Visit already confirmed" : "Visit submitted",
          detail: `Evidence status assessed and stored (UUID ${visitId.slice(0, 8)}...).`,
          verificationStatus: outcome.verificationStatus,
        });
      } else if (outcome.permanent) {
        setSubmitMessage({
          kind: "error",
          title: "Action required",
          detail: outcome.message,
        });
      } else {
        setSubmitMessage({
          kind: "offline",
          title: "Network issue — queued for retry",
          detail: `${outcome.message} Saved safely on this device.`,
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (intelQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (intelQuery.isError || !intelQuery.data) {
    return (
      <Card className="border-rose-200 bg-rose-50">
        <CardContent className="p-4 text-sm text-rose-800">
          Could not load outlet details for visit capture.
        </CardContent>
      </Card>
    );
  }

  const { outlet, checklist } = intelQuery.data;
  const liveDistance =
    gps.latitude !== null &&
    gps.longitude !== null &&
    outlet.latitude !== null &&
    outlet.longitude !== null
      ? Math.round(haversineDistanceMeters(outlet.latitude, outlet.longitude, gps.latitude, gps.longitude))
      : null;

  const liveProximity =
    gps.latitude !== null && gps.longitude !== null
      ? assessGpsProximity({
          outletLat: outlet.latitude,
          outletLng: outlet.longitude,
          capturedLat: gps.latitude,
          capturedLng: gps.longitude,
          accuracyMeters: gps.accuracyMeters,
          radiusMeters: 100,
        })
      : null;

  if (submitMessage && submitMessage.kind !== "error") {
    return (
      <Card className="border-emerald-200 bg-white">
        <CardContent className="space-y-4 p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">{submitMessage.title}</h1>
            <p className="mt-1 text-xs text-slate-600">{submitMessage.detail}</p>
          </div>
          {submitMessage.verificationStatus && (
            <div className="flex justify-center">
              <VerificationBadge status={submitMessage.verificationStatus as never} />
            </div>
          )}
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Button variant="outline" onClick={() => router.push("/bdm/visits")}>
              View Visits & Drafts
            </Button>
            <Button variant="primary" onClick={() => router.push("/bdm")}>
              Back to Today
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <form onSubmit={handleSubmitVisit} className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`/bdm/outlets/${outlet.externalOutletCode}`}
          className="inline-flex min-h-[36px] items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Intelligence
        </Link>
        <Badge variant="slate">UUID: {visitId.slice(0, 8)}…</Badge>
      </div>

      <div>
        <h1 className="text-lg font-bold text-slate-900">{outlet.displayName}</h1>
        <p className="text-xs text-slate-500">
          {outlet.externalOutletCode} · {outlet.territoryName} · {outlet.outletType}
        </p>
      </div>

      {submitMessage?.kind === "error" && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{submitMessage.detail}</span>
        </div>
      )}

      {/* 1. GPS Evidence */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">1. {t.bdm.captureLocation}</h2>
            {liveProximity ? (
              <SignalBadge status={liveProximity.status} />
            ) : outlet.coordinatesMissing ? (
              <Badge variant="amber">
                <MapPinOff className="h-3 w-3" /> Master GPS Missing
              </Badge>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {outlet.sharedCoordinatesWith.length > 0 && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-2.5 text-xs text-blue-900">
              Adjacent shop shares these GPS coordinates ({outlet.sharedCoordinatesWith.join(", ")}). A storefront photo is strongly recommended.
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={gpsStatus === "captured" ? "outline" : "secondary"}
              onClick={captureGps}
              disabled={gpsStatus === "loading"}
            >
              <MapPin className="h-4 w-4" />
              {gpsStatus === "loading"
                ? "Getting GPS..."
                : gpsStatus === "captured"
                  ? "Recapture GPS"
                  : t.bdm.captureLocation}
            </Button>
          </div>

          {gpsError && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
              {gpsError}
            </p>
          )}

          {gps.latitude !== null && gps.longitude !== null && (
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
              <div className="font-mono">
                {gps.latitude.toFixed(5)}, {gps.longitude.toFixed(5)} (±{gps.accuracyMeters ?? "?"}m)
              </div>
              {liveDistance !== null && (
                <div className="mt-1">
                  Distance from registered outlet: <strong>{liveDistance}m</strong>
                  {liveProximity ? ` — ${liveProximity.explanation}` : ""}
                </div>
              )}
              {outlet.coordinatesMissing && (
                <div className="mt-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setGps((prev) => ({
                        ...prev,
                        proposedOutletLat: prev.latitude,
                        proposedOutletLng: prev.longitude,
                      }))
                    }
                  >
                    {gps.proposedOutletLat !== null
                      ? "Proposed as master location (pending manager approval)"
                      : "Propose as outlet master coordinates"}
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. Storefront Photo */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">2. {t.bdm.capturePhoto}</h2>
            {photo && (
              <Badge variant={photo.captureSource === "camera" ? "emerald" : "amber"}>
                {photo.captureSource === "camera" ? "Direct Camera" : "File Upload"}
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            Avoid photographing customers. Images are compressed on-device and hashed (SHA-256) for exact duplicate checks.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          {!cameraOpen && !photo && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => void openCamera()}>
                <Camera className="h-4 w-4" /> Open Camera
              </Button>
              <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50">
                <Upload className="h-4 w-4" />
                {t.bdm.uploadFallback}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => void handleFileUpload(e)}
                />
              </label>
            </div>
          )}

          {cameraOpen && (
            <div className="space-y-2">
              <video
                ref={videoRef}
                playsInline
                muted
                className="aspect-video w-full rounded-lg bg-slate-900 object-cover"
              />
              <div className="flex gap-2">
                <Button type="button" variant="primary" className="flex-1" onClick={() => void snapCameraFrame()} disabled={photoBusy}>
                  <Camera className="h-4 w-4" /> Capture Photo
                </Button>
                <Button type="button" variant="outline" onClick={closeCamera}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {photo && (
            <div className="space-y-2">
              <div className="relative overflow-hidden rounded-lg border border-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.dataUrl}
                  alt="Storefront evidence preview"
                  className="max-h-64 w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPhoto(null)}
                  className="absolute right-2 top-2 rounded-full bg-slate-900/80 p-1.5 text-white"
                  aria-label="Remove photo"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-wrap justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  {photo.width}×{photo.height} · {Math.round(photo.fileSizeBytes / 1024)} KB JPEG
                </span>
                {photo.sha256Hex && (
                  <span className="font-mono">SHA-256: {photo.sha256Hex.slice(0, 14)}…</span>
                )}
              </div>
            </div>
          )}

          {cameraError && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
              {cameraError}
            </p>
          )}
        </CardContent>
      </Card>

      {/* 3. Context-Aware Checklist (<= 5 items) */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                3. {t.bdm.conversationChecklist}
              </h2>
              <p className="text-[11px] text-slate-500">
                {locale === "ta" ? checklist.titleTa : checklist.title} · {t.bdm.maxItemsNote}
              </p>
            </div>
            <Badge variant="blue">{checklist.items.length} / 5</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {checklist.items.map((item, idx) => {
            const current = answers[item.id];
            return (
              <div key={item.id} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3">
                <div className="text-xs font-medium text-slate-900">
                  {idx + 1}. {locale === "ta" ? item.promptTa : item.prompt}
                </div>
                <div className="flex gap-2">
                  {(["YES", "NO", "NA"] as ChecklistResponseValue[]).map((val) => {
                    const selected = current?.response === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() =>
                          setAnswers((prev) => ({
                            ...prev,
                            [item.id]: { ...prev[item.id], response: val },
                          }))
                        }
                        className={`min-h-[38px] flex-1 rounded-lg border text-xs font-semibold transition-colors ${
                          selected
                            ? val === "YES"
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : val === "NO"
                                ? "border-rose-600 bg-rose-600 text-white"
                                : "border-slate-700 bg-slate-700 text-white"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {val === "NA" ? "N/A" : val}
                      </button>
                    );
                  })}
                </div>
                {item.allowsNote && (
                  <Input
                    placeholder="Short note (optional, EN/தமிழ்)"
                    value={current?.note ?? ""}
                    onChange={(e) =>
                      setAnswers((prev) => ({
                        ...prev,
                        [item.id]: {
                          response: prev[item.id]?.response ?? "YES",
                          ...prev[item.id],
                          note: e.target.value,
                        },
                      }))
                    }
                    className="min-h-[38px] text-xs"
                  />
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* 4. Structured Visit Outcome & Follow-up */}
      <Card>
        <CardHeader>
          <h2 className="text-sm font-semibold text-slate-900">4. {t.bdm.nextOrder}</h2>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Owner available?</label>
              <Select value={ownerAvailable} onChange={(e) => setOwnerAvailable(e.target.value)}>
                <option value="yes">Yes</option>
                <option value="no">No (Staff / Closed)</option>
                <option value="unknown">Not recorded</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Order discussed?</label>
              <Select value={orderDiscussed} onChange={(e) => setOrderDiscussed(e.target.value)}>
                <option value="yes">Yes</option>
                <option value="no">No</option>
                <option value="unknown">Not applicable</option>
              </Select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Main business issue</label>
            <Select value={mainIssue} onChange={(e) => setMainIssue(e.target.value)}>
              <option value="">None / Not specified</option>
              {REASON_CATEGORIES.map((rc) => (
                <option key={rc} value={rc}>
                  {REASON_LABELS[rc][locale]}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Confirmed order commitment (if agreed)
            </label>
            <Input
              placeholder="e.g. 8 units iPhone 15/16 next Monday"
              value={confirmedOrderCommitment}
              onChange={(e) => setConfirmedOrderCommitment(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Support required</label>
              <Input
                placeholder="Scheme / display / stock allocation"
                value={supportRequired}
                onChange={(e) => setSupportRequired(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Payment discussion (optional)
              </label>
              <Input
                placeholder="Note from owner conversation"
                value={paymentDiscussion}
                onChange={(e) => setPaymentDiscussion(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Payment amount reported during visit (INR, optional)
            </label>
            <Input
              type="number"
              min="0"
              placeholder="Only enter if explicitly confirmed by owner"
              value={reportedPaymentAmount}
              onChange={(e) => setReportedPaymentAmount(e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Short visit note (English or தமிழ்)
            </label>
            <Textarea
              rows={3}
              placeholder="Summary of owner conversation..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-900">
              <input
                type="checkbox"
                checked={followUpRequired}
                onChange={(e) => setFollowUpRequired(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
              {t.bdm.followUp}
            </label>
            {followUpRequired && (
              <div>
                <label className="mb-1 block text-[11px] text-slate-600">Due date</label>
                <Input
                  type="date"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                  required={followUpRequired}
                />
              </div>
            )}
          </div>

          {(gpsStatus === "denied" || !photo || outlet.coordinatesMissing) && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Exception reason (if GPS / photo missing)
              </label>
              <Input
                placeholder="e.g. Basement mall shop, GPS permission restricted, owner requested no photo"
                value={exceptionReason}
                onChange={(e) => setExceptionReason(e.target.value)}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-2 pb-6 sm:flex-row">
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => void handleSaveOfflineOnly()}
          disabled={submitting}
          className="sm:flex-1"
        >
          <Save className="h-4 w-4" />
          {t.bdm.saveOffline}
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          disabled={submitting}
          className="sm:flex-[2]"
        >
          <Send className="h-4 w-4" />
          {submitting ? "Submitting..." : isOnline ? t.bdm.submitVisit : t.bdm.saveOffline}
        </Button>
      </div>
    </form>
  );
}
