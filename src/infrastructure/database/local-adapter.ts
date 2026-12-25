import type { BeatIqRepository, HealthInfo } from "@/infrastructure/database/repository";
import {
  finalizeVisitIdempotent,
  getAllTerritoryIds,
  getBeatPlan,
  getDataset,
  getManagerOverview,
  getOutletIntelligence,
  getVisitById,
  listAuthorizedOutlets,
  listFollowUps,
  listVisits,
  reviewVisitException,
  saveBeatPlan,
  updateFollowUp,
} from "@/infrastructure/database/local-repository";
import { validateAndHashImageUpload } from "@/lib/image-validation";

export class LocalRepository implements BeatIqRepository {
  async getHealthInfo(): Promise<HealthInfo> {
    const dataset = getDataset();
    return {
      mode: "local_dataset_store",
      dataFreshnessMonth:
        dataset.availableBillingMonths[dataset.availableBillingMonths.length - 1] ?? "2026-07",
      counts: {
        territories: dataset.territories.length,
        bdms: dataset.bdms.length,
        outlets: dataset.outlets.length,
        billingRows: dataset.billing.length,
        legacyVisits: dataset.legacyVisits.length,
      },
    };
  }

  async getAllTerritoryIds() {
    return getAllTerritoryIds();
  }

  async listAuthorizedOutlets(session: Parameters<BeatIqRepository["listAuthorizedOutlets"]>[0], filters?: Parameters<BeatIqRepository["listAuthorizedOutlets"]>[1]) {
    return listAuthorizedOutlets(session, filters);
  }

  async getOutletIntelligence(session: Parameters<BeatIqRepository["getOutletIntelligence"]>[0], outletIdOrCode: string) {
    return getOutletIntelligence(session, outletIdOrCode);
  }

  async finalizeVisitIdempotent(session: Parameters<BeatIqRepository["finalizeVisitIdempotent"]>[0], payload: Parameters<BeatIqRepository["finalizeVisitIdempotent"]>[1]) {
    // Enforce server-side image magic-byte validation & authoritative SHA-256 hash before persistence
    if (payload.photo?.dataUrl) {
      const validated = validateAndHashImageUpload({
        dataUrl: payload.photo.dataUrl,
        declaredMimeType: payload.photo.mimeType,
      });
      return finalizeVisitIdempotent(session, {
        ...payload,
        photo: {
          ...payload.photo,
          mimeType: validated.mimeType,
          fileSizeBytes: validated.fileSizeBytes,
          clientHashSha256: validated.sha256Hex,
        },
      });
    }
    return finalizeVisitIdempotent(session, payload);
  }

  async listVisits(session: Parameters<BeatIqRepository["listVisits"]>[0], scope?: Parameters<BeatIqRepository["listVisits"]>[1]) {
    return listVisits(session, scope);
  }

  async getVisitById(session: Parameters<BeatIqRepository["getVisitById"]>[0], id: string) {
    return getVisitById(session, id);
  }

  async listFollowUps(session: Parameters<BeatIqRepository["listFollowUps"]>[0]) {
    return listFollowUps(session);
  }

  async updateFollowUp(
    session: Parameters<BeatIqRepository["updateFollowUp"]>[0],
    id: string,
    patch: Parameters<BeatIqRepository["updateFollowUp"]>[2]
  ) {
    return updateFollowUp(session, id, patch);
  }

  async getBeatPlan(session: Parameters<BeatIqRepository["getBeatPlan"]>[0], weekStartDate?: string) {
    return getBeatPlan(session, weekStartDate);
  }

  async saveBeatPlan(
    session: Parameters<BeatIqRepository["saveBeatPlan"]>[0],
    input: Parameters<BeatIqRepository["saveBeatPlan"]>[1]
  ) {
    return saveBeatPlan(session, input);
  }

  async getManagerOverview(session: Parameters<BeatIqRepository["getManagerOverview"]>[0]) {
    return getManagerOverview(session);
  }

  async reviewVisitException(
    session: Parameters<BeatIqRepository["reviewVisitException"]>[0],
    visitId: string,
    input: Parameters<BeatIqRepository["reviewVisitException"]>[2]
  ) {
    return reviewVisitException(session, visitId, input);
  }
}
