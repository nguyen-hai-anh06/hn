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
