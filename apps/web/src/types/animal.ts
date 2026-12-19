export type SourceLang = "auto" | "vi" | "en";

export type InputMethod = "text" | "voice_web" | "voice_api" | "chip" | "random";

export type EntityType =
  "extant_animal" | "extinct_animal" | "mythical_creature" | "generic_group" | "non_animal";

export type ConservationStatus =
  "LC" | "NT" | "VU" | "EN" | "CR" | "EW" | "EX" | "DOMESTIC" | "MYTHICAL" | "UNKNOWN";

export interface RegionalAlias {
  text: string;
  region: "north" | "central" | "south" | "standard";
}

export interface AnimalBadges {
  taxonomy_class_vi: string | null;
  habitat_vi: string | null;
  diet_vi: string | null;
  conservation_status: ConservationStatus;
  conservation_label_vi: string;
  is_vietnam_endemic: boolean;
}

export interface AnimalImage {
  url: string;
  thumbnail_url: string | null;
  caption_vi: string | null;
  author: string | null;
  license: string | null;
  source_name: string;
  source_page_url: string | null;
}

export interface AnimalAudio {
  url: string;
  caption_vi: string | null;
  author: string | null;
  license: string | null;
  source_name: string;
  source_page_url: string | null;
}

export interface DisambiguationChip {
  slug: string;
  canonical_name_vi: string;
  english_name: string | null;
  thumbnail_url: string | null;
}

export interface AnimalDetail {
  id: string;
  slug: string;
  canonical_name_vi: string;
  english_name: string | null;
  scientific_name: string | null;
  entity_type: EntityType;
  regional_aliases: RegionalAlias[];
  short_description_vi: string | null;
  fun_fact_vi: string | null;
  badges: AnimalBadges;
  images: AnimalImage[];
  audio_clips: AnimalAudio[];
  disambiguation_chips: DisambiguationChip[];
}

export interface LookupRequest {
  query: string;
  source_lang: SourceLang;
  input_method: InputMethod;
}

export interface LookupResponse {
  result_type: EntityType;
  query: string;
  detected_lang: "vi" | "en" | "other";
  cache_hit: boolean;
  animal: AnimalDetail | null;
  message_vi?: string | null;
  suggestions?: DisambiguationChip[];
}

export interface SuggestItem {
  slug: string;
  canonical_name_vi: string;
  matched_alias: string;
  english_name: string | null;
  entity_type: EntityType;
  thumbnail_url: string | null;
}

export interface SuggestResponse {
  query: string;
  items: SuggestItem[];
}

export interface FeaturedAnimalItem {
  slug: string;
  canonical_name_vi: string;
  english_name: string | null;
  is_vietnam_endemic: boolean;
  thumbnail_url: string | null;
}

export interface FeaturedAnimalsResponse {
  items: FeaturedAnimalItem[];
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message_vi: string;
    details?: Record<string, unknown>;
  };
}

export interface TranscriptionResponse {
  text: string;
  detected_lang: "vi" | "en" | "other";
  confidence: number;
  provider: string;
}

export type UserRole = "user" | "admin";

export interface UserOut {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  role: UserRole;
  auth_provider: string;
}

export interface MagicLinkResponse {
  sent: boolean;
  message_vi: string;
  expires_in_seconds: number;
  dev_magic_token?: string | null;
  dev_login_url?: string | null;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in_seconds: number;
  user: UserOut;
}

export interface VaultSyncItemPayload {
  slug: string;
  saved_at: number;
}

export interface VaultSyncItemResponse {
  slug: string;
  canonical_name_vi: string;
  english_name: string | null;
  scientific_name: string | null;
  thumbnail_url: string | null;
  entity_type: EntityType;
  saved_at: number;
}

export interface VaultStateResponse {
  history: VaultSyncItemResponse[];
  favorites: VaultSyncItemResponse[];
}

export type ReportReason = "broken_image" | "wrong_image" | "wrong_info" | "other";

export interface AnimalReportResponse {
  id: string;
  slug: string;
  status: string;
  message_vi: string;
}

export interface AdminReportItem {
  id: string;
  animal_slug: string;
  animal_name_vi: string;
  reason: ReportReason | string;
  note: string | null;
  status: "open" | "resolved" | "dismissed";
  reporter_email: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface AdminReportListResponse {
  items: AdminReportItem[];
  total: number;
}

export interface AdminAnimalMediaItem {
  id: string;
  media_type: string;
  url: string;
  thumbnail_url: string | null;
  source_name: string;
  license: string | null;
  sort_order: number;
  is_verified: boolean;
}

export interface AdminAnimalSummary {
  id: string;
  slug: string;
  canonical_name_vi: string;
  english_name: string | null;
  scientific_name: string | null;
  entity_type: EntityType;
  conservation_status: ConservationStatus;
  is_vietnam_endemic: boolean;
  is_curated: boolean;
  primary_image_url: string | null;
  open_reports_count: number;
  search_count: number;
}

export interface AdminAnimalListResponse {
  items: AdminAnimalSummary[];
  total: number;
}

export interface AdminAnimalDetail {
  id: string;
  slug: string;
  canonical_name_vi: string;
  english_name: string | null;
  scientific_name: string | null;
  entity_type: EntityType;
  taxonomy_class_vi: string | null;
  habitat_vi: string | null;
  diet_vi: string | null;
  conservation_status: ConservationStatus;
  is_vietnam_endemic: boolean;
  is_curated: boolean;
  short_description_vi: string | null;
  fun_fact_vi: string | null;
  primary_image_url: string | null;
  regional_aliases: RegionalAlias[];
  media: AdminAnimalMediaItem[];
}

export interface AdminAnimalCreatePayload {
  slug?: string | null;
  canonical_name_vi: string;
  english_name?: string | null;
  scientific_name?: string | null;
  entity_type?: Exclude<EntityType, "non_animal">;
  taxonomy_class_vi?: string | null;
  habitat_vi?: string | null;
  diet_vi?: string | null;
  conservation_status?: ConservationStatus;
  is_vietnam_endemic?: boolean;
  is_curated?: boolean;
  short_description_vi?: string | null;
  fun_fact_vi?: string | null;
  primary_image_url?: string | null;
  regional_aliases?: RegionalAlias[];
}

export interface AdminAnimalUpdatePayload {
  canonical_name_vi?: string | null;
  english_name?: string | null;
  scientific_name?: string | null;
  entity_type?: Exclude<EntityType, "non_animal"> | null;
  taxonomy_class_vi?: string | null;
  habitat_vi?: string | null;
  diet_vi?: string | null;
  conservation_status?: ConservationStatus | null;
  is_vietnam_endemic?: boolean | null;
  is_curated?: boolean | null;
  short_description_vi?: string | null;
  fun_fact_vi?: string | null;
  primary_image_url?: string | null;
  pinned_media_id?: string | null;
  regional_aliases?: RegionalAlias[];
}

export interface AdminActionResponse {
  ok: boolean;
  message_vi: string;
  invalidated_keys: number;
}
