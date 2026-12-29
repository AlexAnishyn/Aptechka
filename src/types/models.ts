export type PillFormType =
  | 'tablet_round'
  | 'tablet_oval'
  | 'capsule'
  | 'effervescent'
  | 'drops'
  | 'syrup'
  | 'spray'
  | 'ointment'
  | 'inhaler'
  | 'sachet'
  | 'ampoule'
  | 'patch'
  | 'herbs'
  | 'infusion'
  | 'food_remedy';

export type RemedyCategory = 'medication' | 'natural_remedy';

export type MealRelation = 'before_meal' | 'with_meal' | 'after_meal' | 'anytime';

export type IntakeStatus = 'pending' | 'taken' | 'skipped' | 'snoozed';

export type DayPeriod = 'morning' | 'day' | 'evening' | 'night';

export type DiaryEntryType = 'bp' | 'temp' | 'spo2' | 'symptom';

export type ThemeMode = 'light' | 'dark';

export type ThemeStyle =
  | 'mosaic'
  | 'apple'
  | 'material'
  | 'neobrutal'
  | 'editorial'
  | 'contrast';

export type VoiceEngine = 'ai_natural' | 'device_offline';

export type VoicePresetId =
  | 'kore_warm'
  | 'zephyr_soft'
  | 'aoede_velvet'
  | 'puck_friendly'
  | 'charon_calm'
  | 'fenrir_doctor';

export type AlarmSoundId =
  | 'gentle_bell'
  | 'morning_chime'
  | 'clear_pulse'
  | 'urgent_classic'
  | 'voice_only';

export type AlarmScreenTheme =
  | 'calm'
  | 'high_contrast'
  | 'night_dark'
  | 'warm_sunrise';

export type SectionAccessLevel = 'none' | 'view' | 'edit';

export interface RelativeSectionPermissions {
  schedule: SectionAccessLevel;
  pharmacy: SectionAccessLevel;
  courses: SectionAccessLevel;
  health: SectionAccessLevel;
}

export interface RelativeShareGrant {
  id: string;
  name: string;
  relation: string;
  phone?: string;
  invite_code: string;
  permissions: RelativeSectionPermissions;
  created_at: string;
  last_synced_at?: string;
}

export interface SharedProfileSnapshot {
  invite_code: string;
  owner_name: string;
  owner_phone?: string;
  relative_name: string;
  permissions: RelativeSectionPermissions;
  updated_at: string;
  profile?: {
    name: string;
    birth_year: number | null;
    sex?: ProfileSex;
    blood_type?: string;
    height_cm?: number | null;
    weight_kg?: number | null;
    chronic_conditions: string;
    allergies: string;
    lifestyle_notes?: string;
  };
  medications?: Medication[];
  courses?: Course[];
  intake_logs?: IntakeLog[];
  health_diary?: HealthDiaryEntry[];
  medical_conditions?: MedicalCondition[];
}

export interface MedicationLookupResult {
  name: string;
  inn: string;
  category: RemedyCategory;
  form_type: PillFormType;
  available_forms: PillFormType[];
  dosage: string;
  dosage_options: string[];
  unit: string;
  default_dose_amount: number;
  dose_text: string;
  meal_relation: MealRelation;
  suggested_color: string;
  quantity_in_pack: number;
  indications: string;
  preparation_note?: string;
  matched_by_meaning?: boolean;
  simple_guide: SimpleGuide;
  source: 'ai' | 'local';
}

export type ConditionStatus = 'chronic' | 'active' | 'remission' | 'past';

export type ConditionSource =
  | 'manual'
  | 'voice'
  | 'document_photo'
  | 'prescription'
  | 'diary'
  | 'schedule_ai';

export interface MedicalCondition {
  id: string;
  member_id: string;
  name: string;
  icd_code?: string;
  status: ConditionStatus;
  diagnosed_date?: string;
  doctor_info?: string;
  source: ConditionSource;
  notes?: string;
  ai_inferred?: boolean;
  inferred_from?: string;
  created_at: string;
}

export interface ExtractedDiagnosisCandidate {
  name: string;
  icd_code?: string;
  status: ConditionStatus;
  notes?: string;
  confidence: number;
}

export interface DiagnosisExtractionResult {
  diagnoses: ExtractedDiagnosisCandidate[];
  allergies: string[];
  doctor_info?: string;
  date_issued?: string;
  summary?: string;
}

export type MemberRelation =
  | 'self'
  | 'spouse'
  | 'mother'
  | 'father'
  | 'grandmother'
  | 'grandfather'
  | 'child'
  | 'relative'
  | 'ward';

/** Access level between the user and a family member */
export type MemberAccessLevel = 'none' | 'schedule' | 'full_card';

export type ProfileSex = '' | 'female' | 'male';

export interface FamilyMember {
  id: string;
  name: string;
  relation: MemberRelation;
  birth_year: number | null;
  sex?: ProfileSex;
  blood_type?: string;
  height_cm?: number | null;
  weight_kg?: number | null;
  chronic_conditions: string;
  allergies: string;
  lifestyle_notes?: string;
  phone?: string;
  /** Legacy fields kept optional for backward-compatible JSON import */
  my_access_granted_to_them?: MemberAccessLevel;
  their_access_granted_to_me?: MemberAccessLevel;
  avatar_color: string;
  created_at: string;
}

export interface SimpleGuide {
  purpose: string;
  with_food: string;
  avoid: string;
  see_doctor: string;
}

export interface Medication {
  id: string;
  name: string;
  inn: string;
  dosage: string;
  form_type: PillFormType;
  color_primary: string;
  color_secondary?: string;
  has_score_line: boolean;
  quantity_current: number;
  quantity_total: number;
  unit: string;
  expiry_date: string; // YYYY-MM-DD
  barcode?: string;
  photo_path?: string;
  photo_source?: 'user' | 'internet' | 'ai_generated' | 'catalog';
  indications: string;
  simple_guide: SimpleGuide;
  category?: RemedyCategory;
  /** False for schedule-only daily habits/drinks/remedies (e.g. tea with honey) that should not clutter Home Pharmacy inventory */
  in_pharmacy?: boolean;
  preparation_note?: string;
  storage_notes?: string;
  owner_member_id?: string; // undefined = shared household pharmacy
  created_at: string;
}

export interface Course {
  id: string;
  member_id?: string; // defaults to primary member
  medication_id: string;
  prescription_id?: string;
  dose_amount: number;
  dose_text: string;
  meal_relation: MealRelation;
  times: string[]; // e.g. ["08:00", "20:00"]
  days_of_week: number[]; // 1..7 (Mon..Sun)
  start_date: string; // YYYY-MM-DD
  end_date?: string; // YYYY-MM-DD or undefined for ongoing
  is_critical: boolean;
  is_active: boolean;
}

export interface IntakeLog {
  id: string;
  member_id?: string;
  course_id: string;
  medication_id: string;
  scheduled_at: string; // YYYY-MM-DDTHH:mm
  taken_at?: string;
  status: IntakeStatus;
  snoozed_until?: string;
  note?: string;
}

export interface Prescription {
  id: string;
  member_id?: string;
  title: string;
  doctor_info: string;
  date_issued: string;
  image_path: string;
  raw_ai_json?: string;
  notes: string;
  created_at: string;
}

export interface HealthDiaryEntry {
  id: string;
  member_id?: string;
  type: DiaryEntryType;
  value_primary: number;
  value_secondary?: number;
  pulse?: number;
  spo2?: number;
  note: string;
  recorded_at: string;
}

export interface ChatMessage {
  id: string;
  member_id?: string;
  role: 'user' | 'assistant';
  content: string;
  has_warning: boolean;
  is_emergency?: boolean;
  created_at: string;
}

export interface UserProfile {
  name: string;
  birth_year: number | null;
  sex?: ProfileSex;
  chronic_conditions: string;
  allergies: string;
  lifestyle_notes?: string;
}

export type PreferredMessenger = 'telegram' | 'whatsapp' | 'viber';

export interface CareSettings {
  contact_name: string;
  contact_phone: string;
  emergency_phone?: string;
  preferred_messenger?: PreferredMessenger;
  auto_alert_enabled: boolean;
  missed_minutes_threshold: number;
  /** Legacy fields kept optional only for old JSON backup compatibility */
  telegram_bot_token?: string;
  telegram_chat_id?: string;
}

export interface AppSettings {
  senior_mode: boolean;
  theme_mode: ThemeMode;
  theme_style: ThemeStyle;
  voice_engine: VoiceEngine;
  voice_preset: VoicePresetId;
  speech_rate: number; // 0.85 | 1.0 | 1.15
  voice_readout: boolean;
  fullscreen_alarm_override: boolean;
  alarm_sound: AlarmSoundId;
  alarm_voice_enabled?: boolean;
  alarm_theme: AlarmScreenTheme;
  alarm_notifications_enabled: boolean;
  low_stock_threshold: number;
  expiry_warning_days: number;
  demo_mode: boolean;
  api_base_url: string;
  onboarding_completed: boolean;
  care: CareSettings;
}

export interface BoxScanItem {
  name: string;
  inn: string;
  dosage: string;
  dosage_options?: string[];
  category?: RemedyCategory;
  form_type: PillFormType;
  available_forms?: PillFormType[];
  suggested_color: string;
  quantity_in_pack: number;
  unit: string;
  expiry_date?: string | null;
  indications: string;
  simple_guide: SimpleGuide;
  confidence: number;
}

export interface PrescribedItemDraft {
  name: string;
  inn: string;
  dosage: string;
  dose_text: string;
  times_per_day: number;
  suggested_times: string[];
  meal_relation: MealRelation;
  duration_days: number;
  confidence: number;
  uncertainty_note?: string;
}

export interface PrescriptionScanResult {
  doctor_info?: string | null;
  date_issued?: string | null;
  overall_notes?: string;
  detected_diagnoses?: ExtractedDiagnosisCandidate[];
  prescribed_items: PrescribedItemDraft[];
  safety_warnings: string[];
}

export interface SafetyAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: 'inn_duplicate' | 'interaction' | 'food_alcohol' | 'schedule_advice' | 'emergency';
  title: string;
  description: string;
  medications?: string[];
}

export interface AptetchkaDatabase {
  version: number;
  exported_at?: string;
  active_member_id: string;
  family_members: FamilyMember[];
  profile: UserProfile;
  settings: AppSettings;
  medications: Medication[];
  courses: Course[];
  intake_logs: IntakeLog[];
  prescriptions: Prescription[];
  medical_conditions: MedicalCondition[];
  health_diary: HealthDiaryEntry[];
  chat_messages: ChatMessage[];
  relative_shares?: RelativeShareGrant[];
  dismissed_ai_condition_keys?: string[];
}

export interface ScheduledDoseItem {
  key: string; // `${course.id}__${date}__${time}`
  course: Course;
  medication: Medication;
  time: string;
  scheduled_at: string;
  period: DayPeriod;
  log?: IntakeLog;
  status: IntakeStatus;
}
