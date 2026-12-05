import "server-only";
import { getMode } from "@/lib/config/env";
import type { CatalogRepository } from "./repository";
import { DemoCatalogRepository } from "./demo-repository";
import { SupabaseCatalogRepository } from "./supabase-repository";

/** Selects the repository for the configured operating mode. Live mode never falls back to demo data. */
export function getCatalogRepository(): CatalogRepository {
  return getMode() === "live" ? new SupabaseCatalogRepository() : new DemoCatalogRepository();
}
