import React, { useState, useRef, useEffect, Component, type ErrorInfo, type ReactNode } from 'react';
import {
  ShieldCheck,
  RotateCcw,
  CheckCircle2,
  Lock,
  UploadCloud,
  FileText,
  Image as ImageIcon,
  X,
  AlertTriangle,
  Copy,
  Check,
  Loader2,
  Building2,
  User,
  Stethoscope,
  Award,
  ArrowRight,
  FileCheck2,
  SlidersHorizontal,
  Server,
  ChevronDown,
  ChevronUp,
  FileWarning,
  ArrowLeft,
  Code2,
  Database,
  Clock,
} from 'lucide-react';

/**
 * ============================================================================
 * PRIVCHECK AI — FRONTEND FOUNDATION & STAGE 1 INTAKE WORKSPACE
 * ============================================================================
 * Target Path: frontend/src/App.tsx
 * Stack: React 18 + TypeScript + Tailwind CSS
 *
 * Expected `.env.local` (Vite / CRA compatible) inside `/frontend`:
 *   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
 *   VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>
 *   VITE_API_BASE_URL=http://localhost:8000
 *
 * Scope:
 *   - Clinical Governance visual design system
 *   - Persistent Header & 3-Stage Workflow Stepper (Stages 2 & 3 locked until prior stage completes)
 *   - Stage 1: Logbook Intake & Triage Form + Dropzone + Processing State + Formality Refusal Banner
 *   - Clean client-state transition handoff into Stage 2 (Audit Table & Benchmark views deferred)
 * ============================================================================
 */

// ----------------------------------------------------------------------------
// 1. ENVIRONMENT CONFIGURATION & TYPES
// ----------------------------------------------------------------------------

export interface AppEnvironmentConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  apiBaseUrl: string;
}

/**
 * Safely reads environment variables across Vite, CRA, and isolated browser sandboxes
 * without throwing ReferenceErrors when `process` or custom env globals are absent.
 */
function resolveEnvValue(keys: string[], fallback: string): string {
  try {
    const globalScope = globalThis as Record<string, any>;
    const injectedEnv = globalScope.__PRIVCHECK_ENV__ || {};
const nodeEnv: Record<string, string | undefined> =   (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
    for (const key of keys) {
      if (typeof injectedEnv[key] === 'string' && injectedEnv[key].trim() !== '') {
        return injectedEnv[key].trim();
      }
      if (typeof nodeEnv[key] === 'string' && nodeEnv[key].trim() !== '') {
        return nodeEnv[key].trim();
      }
    }
  } catch {
    // Gracefully fall back to defaults in restricted environments
  }
  return fallback;
}

const DEFAULT_ENV_CONFIG: AppEnvironmentConfig = {
  supabaseUrl: resolveEnvValue(
    ['VITE_SUPABASE_URL', 'REACT_APP_SUPABASE_URL'],
    'https://your-project-ref.supabase.co'
  ),
  supabaseAnonKey: resolveEnvValue(
    ['VITE_SUPABASE_ANON_KEY', 'REACT_APP_SUPABASE_ANON_KEY'],
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.placeholder-anon-key'
  ),
  apiBaseUrl: resolveEnvValue(
    ['VITE_API_BASE_URL', 'REACT_APP_API_BASE_URL'],
    'http://localhost:8000'
  ),
};

export type WorkflowStageId = 1 | 2 | 3;

export const SPECIALTY_OPTIONS = [
  'General Surgery',
  'Vascular Surgery',
  'Orthopedics',
  'Neurosurgery',
  'Cardiology & EP',
  'Urology',
  'ENT',
  'Gastroenterology',
] as const;

export type ClinicalSpecialty = (typeof SPECIALTY_OPTIONS)[number];

export interface IntakeFormValues {
  candidateName: string;
  clinicalRank: string;
  specialty: ClinicalSpecialty | '';
  institution: string;
}

export type TriageFlagType = 'NON_LOGBOOK' | 'UNREADABLE_SCAN' | 'NETWORK_ERROR';

export interface TriageRejectionAlert {
  flagType: TriageFlagType;
  refusalCode: string;
  headline: string;
  detectedDocumentType: string;
  summary: string;
  diagnosticFindings: string[];
  legibilityScore?: number;
  confidenceScore?: number;
  refusalNoticeText: string;
  timestampIso: string;
}

export interface ExtractedProcedureStub {
  rowIndex: number;
  date: string;
  procedureName: string;
  role: 'Primary Surgeon' | 'First Assistant' | 'Supervised Operator';
  caseCount: number;
  formalityFlags: string[];
}

export interface AssessmentPayload {
  assessmentId: string;
  createdAt: string;
  triageStatus: 'VERIFIED_LOGBOOK';
  candidate: {
    name: string;
    clinicalRank: string | null;
    specialty: ClinicalSpecialty;
    institution: string | null;
  };
  document: {
    fileName: string;
    fileSizeBytes: number;
    mimeType: string;
    pageCount: number;
    ocrConfidence: number;
    documentClassification: string;
  };
  extractionSummary: {
    totalProceduresDetected: number;
    distinctProcedureCategories: number;
    reportingPeriodStart: string;
    reportingPeriodEnd: string;
    preliminaryFormalityWarnings: number;
  };
  extractedRows: ExtractedProcedureStub[];
}

type BackendExecutionMode =
  | 'demo_valid'
  | 'demo_non_logbook'
  | 'demo_unreadable'
  | 'live_fastapi';

// Accepted MIME types and extensions for clinical logbook uploads
const ACCEPTED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const ACCEPTED_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png'];
const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

// ----------------------------------------------------------------------------
// 2. UTILITY HELPERS
// ----------------------------------------------------------------------------

/**
 * Formats byte count into a clinical, fixed-precision human-readable string.
 */
function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Generates a standardized Formality Refusal Notice suitable for Medical Staff
 * Credentialing Committees and HR correspondence.
 */
function buildFormalityRefusalNotice(params: {
  candidateName: string;
  clinicalRank: string;
  specialty: string;
  institution: string;
  fileName: string;
  flagType: 'NON_LOGBOOK' | 'UNREADABLE_SCAN';
  refusalCode: string;
  detectedDocumentType: string;
  findings: string[];
}): string {
  const dateLabel = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const rankSegment = params.clinicalRank ? ` (${params.clinicalRank})` : '';
  const institutionSegment = params.institution || 'Not Specified';

  const reasonHeader =
    params.flagType === 'NON_LOGBOOK'
      ? `Non-Qualifying Document Submitted (${params.detectedDocumentType})`
      : 'Illegible / Sub-Threshold Document Scan Quality';

  const remediationSteps =
    params.flagType === 'NON_LOGBOOK'
      ? [
          '1. Submit an official, itemized surgical/procedural logbook covering the required privileging lookback window.',
          '2. Ensure each entry includes procedure date, procedure title/code, operative role (Primary vs. Assistant), and facility identifier.',
          '3. Include institutional authentication (Department Chair / Medical Director signature and official hospital stamp).',
        ]
      : [
          '1. Re-export the logbook directly as a native digital PDF from the hospital EHR/logbook system whenever possible.',
          '2. If scanning hard copies, use a minimum resolution of 300 DPI in high-contrast monochrome or color with flat page alignment.',
          '3. Verify all procedural tables, dates, and authenticating signatures are unobstructed and legible prior to resubmission.',
        ];

  return [
    'FORMALITY REFUSAL NOTICE — CLINICAL PRIVILEGING TRIAGE',
    '====================================================================',
    `Date of Triage:         ${dateLabel}`,
    `Refusal Reference:      ${params.refusalCode}`,
    `Candidate:              ${params.candidateName}${rankSegment}`,
    `Target Specialty:       ${params.specialty}`,
    `Submitting Institution: ${institutionSegment}`,
    `Submitted File:         ${params.fileName}`,
    '--------------------------------------------------------------------',
    `Triage Determination:   REJECTED AT STAGE 1 INTAKE`,
    `Primary Grounds:        ${reasonHeader}`,
    '',
    'Identified Triage Deficiencies:',
    ...params.findings.map((item) => `  - ${item}`),
    '',
    'Required Remediation for Resubmission:',
    ...remediationSteps.map((step) => `  ${step}`),
    '',
    'Status: Privileging dossier placed on administrative hold pending receipt of a compliant clinical logbook.',
    'Generated by PrivCheck AI Clinical Governance Triage Engine.',
  ].join('\n');
}

/**
 * Copies text to clipboard using the modern Clipboard API with an execCommand fallback
 * so copy works reliably even inside sandboxed preview iframes.
 */
async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Proceed to fallback textarea copy
  }

  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-9999px';
    textArea.style.top = '0';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const succeeded = document.execCommand('copy');
    document.body.removeChild(textArea);
    return succeeded;
  } catch {
    return false;
  }
}

/**
 * Validates that a selected/dropped File satisfies accepted clinical logbook formats and size limits.
 */
function validateLogbookFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const hasValidExt = ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasValidMime = ACCEPTED_MIME_TYPES.includes(file.type);

  if (!hasValidExt && !hasValidMime) {
    return `Unsupported file format ("${file.name}"). Please upload a multi-page PDF, JPG, or PNG logbook file.`;
  }
  if (file.size === 0) {
    return 'The selected file appears to be empty (0 bytes). Please select a valid logbook document.';
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `File exceeds the maximum 50 MB clinical intake limit (${formatFileSize(file.size)}).`;
  }
  return null;
}

// ----------------------------------------------------------------------------
// 3. ERROR BOUNDARY
// ----------------------------------------------------------------------------

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class GovernanceErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[PrivCheck AI] Unhandled UI Error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-rose-200 rounded-xl shadow-sm p-6">
            <div className="flex items-center gap-3 text-rose-700 mb-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="text-lg font-semibold">Application Recovery Required</h1>
            </div>
            <p className="text-sm text-slate-600 mb-4 leading-relaxed">
              PrivCheck AI encountered a rendering interruption. Your clinical session can be safely reinitialized below.
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs font-mono text-slate-700 mb-5 break-words">
              {this.state.errorMessage}
            </div>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Governance Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ----------------------------------------------------------------------------
// 4. PERSISTENT HEADER & 3-STAGE WORKFLOW STEPPER
// ----------------------------------------------------------------------------

interface WorkflowStageMeta {
  id: WorkflowStageId;
  shortLabel: string;
  title: string;
  subtitle: string;
}

const WORKFLOW_STAGES: WorkflowStageMeta[] = [
  {
    id: 1,
    shortLabel: 'Stage 1',
    title: 'Intake & Triage',
    subtitle: 'Candidate metadata & document gate',
  },
  {
    id: 2,
    shortLabel: 'Stage 2',
    title: 'Extraction & Formality Audit',
    subtitle: 'Case verification & sign-off checks',
  },
  {
    id: 3,
    shortLabel: 'Stage 3',
    title: 'Benchmark & HR Deliverable',
    subtitle: 'Threshold scoring & committee memo',
  },
];

interface HeaderStepperProps {
  currentStage: WorkflowStageId;
  completedStages: WorkflowStageId[];
  onSelectStage: (stage: WorkflowStageId) => void;
  onRequestReset: () => void;
  showResetConfirm: boolean;
  onConfirmReset: () => void;
  onCancelReset: () => void;
  hasUnsavedState: boolean;
  envConfig: AppEnvironmentConfig;
  executionMode: BackendExecutionMode;
  onToggleConfigDrawer: () => void;
  isConfigDrawerOpen: boolean;
}

const PersistentHeader: React.FC<HeaderStepperProps> = ({
  currentStage,
  completedStages,
  onSelectStage,
  onRequestReset,
  showResetConfirm,
  onConfirmReset,
  onCancelReset,
  hasUnsavedState,
  executionMode,
  onToggleConfigDrawer,
  isConfigDrawerOpen,
}) => {
  const isStageUnlocked = (stageId: WorkflowStageId): boolean => {
    if (stageId === 1) return true;
    return completedStages.includes((stageId - 1) as WorkflowStageId);
  };

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      {/* Top Identity & Actions Bar */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-3">
          {/* Brand Title */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shadow-sm shrink-0 ring-1 ring-slate-900/10">
              <ShieldCheck className="w-5 h-5 text-sky-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                  PrivCheck AI
                </span>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200">
                  Clinical Governance
                </span>
              </div>
              <p className="text-xs text-slate-500 hidden md:block truncate">
                Privileging Logbook Triage &amp; Formality Verification Platform
              </p>
            </div>
          </div>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Environment / API Connection Indicator */}
            <button
              type="button"
              onClick={onToggleConfigDrawer}
              aria-expanded={isConfigDrawerOpen}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-medium border transition-colors min-h-[38px] ${
                isConfigDrawerOpen
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
              title="Inspect Supabase & FastAPI Environment Configuration"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  executionMode === 'live_fastapi' ? 'bg-emerald-500' : 'bg-sky-500'
                }`}
              />
              <span className="hidden sm:inline">
                {executionMode === 'live_fastapi' ? 'Live FastAPI' : 'Triage Simulator'}
              </span>
              <SlidersHorizontal className="w-3.5 h-3.5 opacity-80" />
            </button>

            {/* Reset / New Assessment Button with Safe Inline Confirmation */}
            <div className="relative">
              {!showResetConfirm ? (
                <button
                  type="button"
                  onClick={onRequestReset}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100 transition-colors min-h-[38px] shadow-2xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>New Assessment</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-1.5 shadow-xs">
                  <span className="text-xs font-medium text-amber-900 hidden sm:inline">
                    {hasUnsavedState ? 'Clear current dossier?' : 'Reset?'}
                  </span>
                  <button
                    type="button"
                    onClick={onConfirmReset}
                    className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={onCancelReset}
                    className="px-2 py-1 rounded-md text-xs font-medium text-slate-700 hover:bg-amber-100 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 3-Stage Workflow Stepper Bar */}
      <div className="border-t border-slate-100 bg-slate-50/70">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
          <nav aria-label="Clinical Privileging Assessment Stages">
            <ol className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {WORKFLOW_STAGES.map((stage) => {
                const isCompleted = completedStages.includes(stage.id);
                const isCurrent = currentStage === stage.id;
                const unlocked = isStageUnlocked(stage.id);

                return (
                  <li key={stage.id} className="min-w-0">
                    <button
                      type="button"
                      disabled={!unlocked}
                      aria-current={isCurrent ? 'step' : undefined}
                      aria-disabled={!unlocked}
                      onClick={() => unlocked && onSelectStage(stage.id)}
                      className={`w-full text-left flex items-center gap-3 px-3.5 py-2.5 rounded-lg border transition-all ${
                        isCurrent
                          ? 'bg-white border-sky-600 ring-1 ring-sky-600/20 shadow-xs'
                          : isCompleted
                          ? 'bg-white border-emerald-200 hover:border-emerald-300 cursor-pointer'
                          : unlocked
                          ? 'bg-white border-slate-200 hover:border-slate-300 cursor-pointer'
                          : 'bg-slate-100/80 border-slate-200/80 opacity-70 cursor-not-allowed'
                      }`}
                    >
                      {/* Stage Icon / Number Pill */}
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold tabular-nums transition-colors ${
                          isCompleted
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : isCurrent
                            ? 'bg-sky-700 text-white shadow-xs'
                            : unlocked
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-slate-200/80 text-slate-500'
                        }`}
                      >
                        {isCompleted ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : !unlocked ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : (
                          stage.id
                        )}
                      </div>

                      {/* Stage Labels */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[11px] font-semibold uppercase tracking-wider ${
                              isCurrent
                                ? 'text-sky-700'
                                : isCompleted
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {stage.shortLabel}
                          </span>
                          {isCompleted ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Completed
                            </span>
                          ) : isCurrent ? (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                              Active
                            </span>
                          ) : !unlocked ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-200/70 text-slate-600">
                              Locked
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700">
                              Ready
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-xs sm:text-sm font-semibold truncate ${
                            unlocked ? 'text-slate-900' : 'text-slate-500'
                          }`}
                        >
                          {stage.title}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>
      </div>
    </header>
  );
};

// ----------------------------------------------------------------------------
// 5. ENVIRONMENT & RUNTIME CONFIGURATION DRAWER
// ----------------------------------------------------------------------------

interface EnvConfigPanelProps {
  config: AppEnvironmentConfig;
  onUpdateConfig: (updated: AppEnvironmentConfig) => void;
  executionMode: BackendExecutionMode;
  onChangeExecutionMode: (mode: BackendExecutionMode) => void;
  onClose: () => void;
}

const EnvironmentConfigPanel: React.FC<EnvConfigPanelProps> = ({
  config,
  onUpdateConfig,
  executionMode,
  onChangeExecutionMode,
  onClose,
}) => {
  return (
    <div className="bg-slate-900 text-slate-100 border-b border-slate-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-sky-400" />
              Frontend Environment &amp; Backend Triage Mode
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Bound to <code className="text-sky-300">VITE_SUPABASE_URL</code>,{' '}
              <code className="text-sky-300">VITE_SUPABASE_ANON_KEY</code>, and{' '}
              <code className="text-sky-300">VITE_API_BASE_URL</code>. Switch between your local FastAPI backend or simulated triage scenarios.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close environment configuration panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Execution Mode Switcher */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mb-4">
          {[
            {
              id: 'demo_valid' as BackendExecutionMode,
              label: 'Simulate: Valid Logbook',
              desc: 'Returns structured payload & advances to Stage 2',
            },
            {
              id: 'demo_non_logbook' as BackendExecutionMode,
              label: 'Simulate: Non-Logbook',
              desc: 'Flags university syllabus & displays refusal notice',
            },
            {
              id: 'demo_unreadable' as BackendExecutionMode,
              label: 'Simulate: Unreadable Scan',
              desc: 'Flags low-DPI/blurry scan & displays refusal notice',
            },
            {
              id: 'live_fastapi' as BackendExecutionMode,
              label: 'Live FastAPI Backend',
              desc: `POST ${config.apiBaseUrl}/api/v1/assessments/intake`,
            },
          ].map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => onChangeExecutionMode(option.id)}
              className={`text-left p-2.5 rounded-lg border transition-colors ${
                executionMode === option.id
                  ? 'bg-sky-950/80 border-sky-500 text-white'
                  : 'bg-slate-800/60 border-slate-700 text-slate-300 hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">{option.label}</span>
                {executionMode === option.id && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">{option.desc}</p>
            </button>
          ))}
        </div>

        {/* Environment Variables Editor */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              VITE_API_BASE_URL (Local FastAPI)
            </label>
            <input
              type="text"
              value={config.apiBaseUrl}
              onChange={(e) => onUpdateConfig({ ...config, apiBaseUrl: e.target.value })}
              className="w-full px-3 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              VITE_SUPABASE_URL
            </label>
            <input
              type="text"
              value={config.supabaseUrl}
              onChange={(e) => onUpdateConfig({ ...config, supabaseUrl: e.target.value })}
              className="w-full px-3 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              VITE_SUPABASE_ANON_KEY
            </label>
            <input
              type="password"
              value={config.supabaseAnonKey}
              onChange={(e) => onUpdateConfig({ ...config, supabaseAnonKey: e.target.value })}
              className="w-full px-3 py-1.5 rounded-md bg-slate-800 border border-slate-700 text-xs font-mono text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// 6. FORMALITY REFUSAL WARNING BANNER
// ----------------------------------------------------------------------------

interface TriageWarningBannerProps {
  alert: TriageRejectionAlert;
  onDismiss: () => void;
  onReplaceFile: () => void;
}

const TriageWarningBanner: React.FC<TriageWarningBannerProps> = ({
  alert,
  onDismiss,
  onReplaceFile,
}) => {
  const [copied, setCopied] = useState(false);
  const [showFullNotice, setShowFullNotice] = useState(false);

  const isNonLogbook = alert.flagType === 'NON_LOGBOOK';
  const isNetworkError = alert.flagType === 'NETWORK_ERROR';

  const handleCopyNotice = async () => {
    const ok = await copyTextToClipboard(alert.refusalNoticeText);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    }
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`rounded-xl border border-l-4 shadow-sm overflow-hidden ${
        isNonLogbook
          ? 'bg-rose-50/90 border-rose-200 border-l-rose-600'
          : isNetworkError
          ? 'bg-slate-100 border-slate-300 border-l-slate-700'
          : 'bg-amber-50/95 border-amber-200 border-l-amber-600'
      }`}
    >
      <div className="p-4 sm:p-5">
        {/* Banner Top Row */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`mt-0.5 p-2 rounded-lg shrink-0 ${
                isNonLogbook
                  ? 'bg-rose-100 text-rose-700'
                  : isNetworkError
                  ? 'bg-slate-200 text-slate-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              <FileWarning className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${
                    isNonLogbook
                      ? 'bg-rose-700 text-white'
                      : isNetworkError
                      ? 'bg-slate-700 text-white'
                      : 'bg-amber-700 text-white'
                  }`}
                >
                  {isNonLogbook
                    ? 'Formality Refusal — Non-Logbook'
                    : isNetworkError
                    ? 'Backend Connection Alert'
                    : 'Formality Refusal — Unreadable Scan'}
                </span>
                <span className="text-xs font-mono font-semibold text-slate-600 tabular-nums">
                  {alert.refusalCode}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                {alert.headline}
              </h3>
              <p className="text-xs sm:text-sm text-slate-700 mt-1 leading-relaxed">
                {alert.summary}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-white/60 transition-colors shrink-0"
            aria-label="Dismiss triage alert"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Diagnostic Metrics & Findings */}
        <div className="mt-4 bg-white/85 rounded-lg border border-slate-200/80 p-3.5">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-700 pb-2.5 mb-2.5 border-b border-slate-100">
            <div>
              <span className="text-slate-500">Classified As: </span>
              <span className="font-semibold text-slate-900">{alert.detectedDocumentType}</span>
            </div>
            {typeof alert.confidenceScore === 'number' && (
              <div className="tabular-nums">
                <span className="text-slate-500">Triage Confidence: </span>
                <span className="font-semibold text-slate-900">
                  {Math.round(alert.confidenceScore * 100)}%
                </span>
              </div>
            )}
            {typeof alert.legibilityScore === 'number' && (
              <div className="tabular-nums">
                <span className="text-slate-500">OCR Legibility Index: </span>
                <span className="font-semibold text-rose-700">
                  {Math.round(alert.legibilityScore * 100)}% (Min. 75% required)
                </span>
              </div>
            )}
          </div>

          <ul className="space-y-1.5">
            {alert.diagnosticFindings.map((finding, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs text-slate-700">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span>{finding}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Action Row: One-Click Copy Refusal Notice + Preview Toggle + Replace File */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          {!isNetworkError && (
            <>
              <button
                type="button"
                onClick={handleCopyNotice}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold shadow-xs transition-all min-h-[42px] ${
                  copied
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" />
                    Formality Refusal Notice Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy Formality Refusal Notice
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowFullNotice((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors min-h-[42px]"
              >
                {showFullNotice ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    Hide Notice Text
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    Preview Notice Text
                  </>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onReplaceFile}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-white/70 transition-colors min-h-[42px]"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            Upload Replacement Document
          </button>
        </div>

        {/* Collapsible Formal Notice Preview */}
        {showFullNotice && !isNetworkError && (
          <div className="mt-3 pt-3 border-t border-slate-200/70">
            <pre className="p-3.5 rounded-lg bg-slate-900 text-slate-100 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre-wrap">
              {alert.refusalNoticeText}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// 7. STAGE 1: LOGBOOK INTAKE & TRIAGE FORM
// ----------------------------------------------------------------------------

interface Stage1IntakeViewProps {
  formValues: IntakeFormValues;
  onChangeFormValues: (updated: IntakeFormValues) => void;
  selectedFile: File | null;
  onSelectFile: (file: File | null) => void;
  isProcessing: boolean;
  processingPhaseIndex: number;
  triageAlert: TriageRejectionAlert | null;
  onDismissAlert: () => void;
  onSubmitAudit: () => void;
  executionMode: BackendExecutionMode;
  onChangeExecutionMode: (mode: BackendExecutionMode) => void;
}

const PROCESSING_PHASES = [
  'Uploading candidate logbook payload...',
  'Running document triage & OCR legibility gate...',
  'Extracting structured procedural entries & formality markers...',
];

const Stage1IntakeView: React.FC<Stage1IntakeViewProps> = ({
  formValues,
  onChangeFormValues,
  selectedFile,
  onSelectFile,
  isProcessing,
  processingPhaseIndex,
  triageAlert,
  onDismissAlert,
  onSubmitAudit,
  executionMode,
  onChangeExecutionMode,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    candidateName?: string;
    specialty?: string;
    file?: string;
  }>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleIncomingFile = (file: File | undefined | null) => {
    if (!file) return;
    const validationErr = validateLogbookFile(file);
    if (validationErr) {
      setFileError(validationErr);
      return;
    }
    setFileError(null);
    setFieldErrors((prev) => ({ ...prev, file: undefined }));
    onDismissAlert();
    onSelectFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isProcessing) return;
    const droppedFile = e.dataTransfer.files?.[0];
    handleIncomingFile(droppedFile);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isProcessing && !isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: { candidateName?: string; specialty?: string; file?: string } = {};

    if (!formValues.candidateName.trim()) {
      nextErrors.candidateName = 'Candidate full name is required.';
    }
    if (!formValues.specialty) {
      nextErrors.specialty = 'Select the clinical specialty for benchmarking.';
    }
    if (!selectedFile) {
      nextErrors.file = 'Please attach a clinical logbook PDF or image file.';
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }
    onSubmitAudit();
  };

  const openFilePicker = () => {
    if (!isProcessing && fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const isPdf =
    selectedFile &&
    (selectedFile.type === 'application/pdf' ||
      selectedFile.name.toLowerCase().endsWith('.pdf'));

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Prominent Triage / Formality Refusal Banner (when triggered) */}
      {triageAlert && (
        <TriageWarningBanner
          alert={triageAlert}
          onDismiss={onDismissAlert}
          onReplaceFile={() => {
            onSelectFile(null);
            onDismissAlert();
            window.setTimeout(openFilePicker, 50);
          }}
        />
      )}

      {/* Centered Clinical Intake Card */}
      <section className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        {/* Card Header */}
        <div className="px-5 sm:px-7 py-5 border-b border-slate-100 bg-gradient-to-b from-slate-50/80 to-white">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-800 border border-sky-200">
              Stage 1 of 3 &middot; Intake &amp; Triage
            </span>
            <span className="text-xs text-slate-500">
              Fields marked <span className="text-rose-600 font-semibold">*</span> are mandatory
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Clinical Logbook Intake &amp; Document Triage
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
            Register candidate credentials and upload a surgical or procedural logbook. PrivCheck AI verifies document authenticity, scan legibility, and extracts structured operative entries before formal audit.
          </p>
        </div>

        {/* Form Body */}
        <form onSubmit={handleFormSubmit} noValidate className="p-5 sm:p-7 space-y-6">
          {/* Candidate Metadata Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
            {/* Candidate Name (Required) */}
            <div>
              <label
                htmlFor="candidate-name"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700 mb-1.5"
              >
                <User className="w-3.5 h-3.5 text-slate-400" />
                Candidate Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="candidate-name"
                type="text"
                required
                disabled={isProcessing}
                value={formValues.candidateName}
                onChange={(e) => {
                  onChangeFormValues({ ...formValues, candidateName: e.target.value });
                  if (fieldErrors.candidateName) {
                    setFieldErrors((prev) => ({ ...prev, candidateName: undefined }));
                  }
                }}
                placeholder="e.g., Dr. Ahmed Mansour"
                aria-invalid={Boolean(fieldErrors.candidateName)}
                className={`w-full px-3.5 py-2.5 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 bg-white border transition-colors min-h-[44px] focus:outline-none focus:ring-2 ${
                  fieldErrors.candidateName
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                    : 'border-slate-300 focus:border-sky-600 focus:ring-sky-600/20'
                } disabled:bg-slate-50 disabled:text-slate-500`}
              />
              {fieldErrors.candidateName && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.candidateName}
                </p>
              )}
            </div>

            {/* Academic / Clinical Rank (Optional) */}
            <div>
              <label
                htmlFor="clinical-rank"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700 mb-1.5"
              >
                <Award className="w-3.5 h-3.5 text-slate-400" />
                Academic / Clinical Rank
                <span className="text-[11px] font-normal normal-case text-slate-400 ml-0.5">
                  (Optional)
                </span>
              </label>
              <input
                id="clinical-rank"
                type="text"
                disabled={isProcessing}
                value={formValues.clinicalRank}
                onChange={(e) =>
                  onChangeFormValues({ ...formValues, clinicalRank: e.target.value })
                }
                placeholder="e.g., Consultant, Lecturer, Specialist"
                className="w-full px-3.5 py-2.5 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20 transition-colors min-h-[44px] disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>

            {/* Specialty (Required Dropdown) */}
            <div>
              <label
                htmlFor="clinical-specialty"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700 mb-1.5"
              >
                <Stethoscope className="w-3.5 h-3.5 text-slate-400" />
                Specialty <span className="text-rose-600">*</span>
              </label>
              <select
                id="clinical-specialty"
                required
                disabled={isProcessing}
                value={formValues.specialty}
                onChange={(e) => {
                  onChangeFormValues({
                    ...formValues,
                    specialty: e.target.value as ClinicalSpecialty | '',
                  });
                  if (fieldErrors.specialty) {
                    setFieldErrors((prev) => ({ ...prev, specialty: undefined }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.specialty)}
                className={`w-full px-3.5 py-2.5 rounded-lg text-sm bg-white border transition-colors min-h-[44px] focus:outline-none focus:ring-2 ${
                  formValues.specialty ? 'text-slate-900' : 'text-slate-500'
                } ${
                  fieldErrors.specialty
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                    : 'border-slate-300 focus:border-sky-600 focus:ring-sky-600/20'
                } disabled:bg-slate-50 disabled:text-slate-500`}
              >
                <option value="">Select clinical specialty...</option>
                {SPECIALTY_OPTIONS.map((spec) => (
                  <option key={spec} value={spec} className="text-slate-900">
                    {spec}
                  </option>
                ))}
              </select>
              {fieldErrors.specialty && (
                <p className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.specialty}
                </p>
              )}
            </div>

            {/* Submitting Institution (Optional) */}
            <div>
              <label
                htmlFor="submitting-institution"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700 mb-1.5"
              >
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                Submitting Institution
                <span className="text-[11px] font-normal normal-case text-slate-400 ml-0.5">
                  (Optional)
                </span>
              </label>
              <input
                id="submitting-institution"
                type="text"
                disabled={isProcessing}
                value={formValues.institution}
                onChange={(e) =>
                  onChangeFormValues({ ...formValues, institution: e.target.value })
                }
                placeholder="e.g., Alexandria University Hospitals"
                className="w-full px-3.5 py-2.5 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-300 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-600/20 transition-colors min-h-[44px] disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>
          </div>

          {/* Logbook File Dropzone */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
                <UploadCloud className="w-3.5 h-3.5 text-slate-400" />
                Logbook Document <span className="text-rose-600">*</span>
              </label>
              <span className="text-[11px] text-slate-500">
                Multi-page PDF, JPG, or PNG &middot; Max 50 MB
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) => handleIncomingFile(e.target.files?.[0])}
              className="hidden"
              disabled={isProcessing}
            />

            {!selectedFile ? (
              <div
                role="button"
                tabIndex={isProcessing ? -1 : 0}
                onClick={openFilePicker}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openFilePicker();
                  }
                }}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`relative rounded-xl border-2 border-dashed px-5 py-8 text-center transition-all cursor-pointer select-none ${
                  isDragging
                    ? 'border-sky-600 bg-sky-50/70 ring-4 ring-sky-500/10'
                    : fieldErrors.file || fileError
                    ? 'border-rose-300 bg-rose-50/30 hover:border-rose-400'
                    : 'border-slate-300 bg-slate-50/60 hover:border-sky-500 hover:bg-slate-50'
                } ${isProcessing ? 'opacity-60 pointer-events-none' : ''}`}
              >
                <div className="mx-auto w-12 h-12 rounded-xl bg-white border border-slate-200 shadow-2xs flex items-center justify-center mb-3">
                  <UploadCloud
                    className={`w-6 h-6 ${isDragging ? 'text-sky-600' : 'text-slate-600'}`}
                  />
                </div>
                <p className="text-sm font-semibold text-slate-900">
                  {isDragging
                    ? 'Drop clinical logbook file here'
                    : 'Drag and drop candidate logbook, or click to browse'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Accepts native EHR PDF exports, scanned multi-page PDFs, or high-resolution JPG/PNG sheets
                </p>
                <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                  {['PDF (Multi-page)', 'JPG / JPEG', 'PNG'].map((badge) => (
                    <span
                      key={badge}
                      className="px-2.5 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-medium text-slate-600"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              /* Selected File Preview Card */
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 border ${
                      isPdf
                        ? 'bg-rose-50 border-rose-200 text-rose-700'
                        : 'bg-sky-50 border-sky-200 text-sky-700'
                    }`}
                  >
                    {isPdf ? (
                      <FileText className="w-5 h-5" />
                    ) : (
                      <ImageIcon className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate" title={selectedFile.name}>
                      {selectedFile.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-500 tabular-nums">
                      <span className="font-medium text-slate-700">
                        {formatFileSize(selectedFile.size)}
                      </span>
                      <span>&middot;</span>
                      <span className="uppercase font-medium">
                        {isPdf ? 'PDF Document' : selectedFile.type || 'Image Scan'}
                      </span>
                      <span>&middot;</span>
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <FileCheck2 className="w-3.5 h-3.5" />
                        Ready for triage
                      </span>
                    </div>
                  </div>
                </div>

                {!isProcessing && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={openFilePicker}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 transition-colors"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectFile(null);
                        setFileError(null);
                      }}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                      aria-label="Remove selected file"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {(fileError || fieldErrors.file) && (
              <p className="mt-1.5 text-xs font-medium text-rose-600 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{fileError || fieldErrors.file}</span>
              </p>
            )}
          </div>

          {/* Active Processing Progress Panel */}
          {isProcessing && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Loader2 className="w-4 h-4 text-sky-700 animate-spin shrink-0" />
                  <span className="text-sm font-semibold text-sky-950">
                    Processing Clinical Logbook...
                  </span>
                </div>
                <span className="text-xs font-mono font-semibold text-sky-800 tabular-nums">
                  Step {Math.min(processingPhaseIndex + 1, PROCESSING_PHASES.length)} /{' '}
                  {PROCESSING_PHASES.length}
                </span>
              </div>

              <div className="space-y-2">
                {PROCESSING_PHASES.map((phase, idx) => {
                  const done = idx < processingPhaseIndex;
                  const active = idx === processingPhaseIndex;
                  return (
                    <div
                      key={phase}
                      className={`flex items-center gap-2.5 text-xs ${
                        done
                          ? 'text-emerald-800 font-medium'
                          : active
                          ? 'text-sky-900 font-semibold'
                          : 'text-slate-400'
                      }`}
                    >
                      {done ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : active ? (
                        <Loader2 className="w-3.5 h-3.5 text-sky-600 animate-spin shrink-0" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0" />
                      )}
                      <span>{phase}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Primary Submit Action & Triage Scenario Selector */}
          <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            {/* Compact Mode Hint for Preview / Live Verification */}
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <label htmlFor="triage-mode-select" className="font-medium text-slate-600 shrink-0">
                Triage Target:
              </label>
              <select
                id="triage-mode-select"
                disabled={isProcessing}
                value={executionMode}
                onChange={(e) => onChangeExecutionMode(e.target.value as BackendExecutionMode)}
                className="px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:border-sky-500"
              >
                <option value="demo_valid">Preview Sim: Valid Logbook</option>
                <option value="demo_non_logbook">Preview Sim: Non-Logbook (Syllabus)</option>
                <option value="demo_unreadable">Preview Sim: Unreadable Scan</option>
                <option value="live_fastapi">Live FastAPI Backend</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={isProcessing}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold shadow-sm hover:bg-slate-800 active:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed transition-all min-h-[46px]"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Running Formality &amp; Extraction Audit...
                </>
              ) : (
                <>
                  Run Formality &amp; Extraction Audit
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Clinical Governance Triage Criteria Footer Note */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600">
        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
          <p className="font-semibold text-slate-900 mb-0.5">Document Gatekeeping</p>
          <p className="leading-relaxed text-slate-500">
            Automatically rejects non-logbook uploads such as curricula, syllabi, or CVs with ready-to-send refusal notices.
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
          <p className="font-semibold text-slate-900 mb-0.5">OCR Legibility Floor</p>
          <p className="leading-relaxed text-slate-500">
            Flags blurred, clipped, or low-contrast scans prior to procedural extraction to protect audit accuracy.
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
          <p className="font-semibold text-slate-900 mb-0.5">Sequential Governance</p>
          <p className="leading-relaxed text-slate-500">
            Stage 2 Audit and Stage 3 Benchmark deliverables remain locked until prior verification gates pass.
          </p>
        </div>
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// 8. STAGE 2 HANDOFF PLACEHOLDER (AUDIT TABLE DEFERRED PER SPECIFICATION)
// ----------------------------------------------------------------------------

interface Stage2HandoffViewProps {
  payload: AssessmentPayload;
  onBackToIntake: () => void;
}

const Stage2HandoffView: React.FC<Stage2HandoffViewProps> = ({
  payload,
  onBackToIntake,
}) => {
  const [showRawPayload, setShowRawPayload] = useState(false);

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Triage Success Confirmation Banner */}
      <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700 shrink-0 mt-0.5">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider bg-emerald-700 text-white">
                Stage 1 Triage Cleared
              </span>
              <span className="text-xs font-mono text-emerald-900 font-semibold tabular-nums">
                ID: {payload.assessmentId}
              </span>
            </div>
            <h2 className="text-base font-bold text-slate-900 mt-1">
              Structured Extraction Payload Stored &mdash; Ready for Stage 2 Audit
            </h2>
            <p className="text-xs sm:text-sm text-slate-700 mt-0.5">
              Document passed logbook verification ({Math.round(payload.document.ocrConfidence * 100)}% OCR confidence across{' '}
              {payload.document.pageCount} pages). Client state has transitioned cleanly to Stage 2.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToIntake}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors shrink-0 min-h-[40px]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Return to Stage 1
        </button>
      </div>

      {/* Stored Assessment Metadata Card */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Stage 2: Extraction &amp; Formality Audit Workspace (Foundation Handoff)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Split-screen audit table and Stage 3 benchmark deliverable views are intentionally deferred to the next build phase.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            <Lock className="w-3 h-3" />
            Stage 3 Locked Until Audit Sign-Off
          </span>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Candidate & Document Summary Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Candidate
              </p>
              <p className="text-sm font-bold text-slate-900 mt-1 truncate">
                {payload.candidate.name}
              </p>
              <p className="text-xs text-slate-600 truncate">
                {payload.candidate.clinicalRank || 'Rank not specified'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Specialty &amp; Institution
              </p>
              <p className="text-sm font-bold text-slate-900 mt-1 truncate">
                {payload.candidate.specialty}
              </p>
              <p className="text-xs text-slate-600 truncate">
                {payload.candidate.institution || 'Institution not specified'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Source Logbook
              </p>
              <p className="text-sm font-bold text-slate-900 mt-1 truncate" title={payload.document.fileName}>
                {payload.document.fileName}
              </p>
              <p className="text-xs text-slate-600 tabular-nums">
                {formatFileSize(payload.document.fileSizeBytes)} &middot; {payload.document.pageCount} pages
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Extracted Footprint
              </p>
              <p className="text-sm font-bold text-slate-900 mt-1 tabular-nums">
                {payload.extractionSummary.totalProceduresDetected} Procedures
              </p>
              <p className="text-xs text-slate-600 tabular-nums">
                {payload.extractionSummary.distinctProcedureCategories} categories &middot;{' '}
                {payload.extractionSummary.preliminaryFormalityWarnings} formality flags
              </p>
            </div>
          </div>

          {/* Client State Payload Verification Inspector */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-700">
                <Database className="w-4 h-4 text-sky-700" />
                <span className="font-semibold text-slate-900">
                  Structured Assessment Payload Stored in Client State
                </span>
                <span className="hidden sm:inline text-slate-400">&middot;</span>
                <span className="inline-flex items-center gap-1 text-slate-500 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  {new Date(payload.createdAt).toLocaleTimeString()}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowRawPayload((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 transition-colors"
              >
                <Code2 className="w-3.5 h-3.5" />
                {showRawPayload ? 'Hide Payload JSON' : 'Inspect Payload JSON'}
              </button>
            </div>

            {showRawPayload && (
              <pre className="mt-3 p-3.5 rounded-lg bg-slate-900 text-sky-100 text-[11px] font-mono overflow-x-auto leading-relaxed max-h-80">
                {JSON.stringify(payload, null, 2)}
              </pre>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

// ----------------------------------------------------------------------------
// 9. MAIN APPLICATION COMPONENT (DEFAULT EXPORT)
// ----------------------------------------------------------------------------

function PrivCheckApp() {
  // Environment Configuration State
  const [envConfig, setEnvConfig] = useState<AppEnvironmentConfig>(DEFAULT_ENV_CONFIG);
  const [isConfigDrawerOpen, setIsConfigDrawerOpen] = useState(false);
  const [executionMode, setExecutionMode] = useState<BackendExecutionMode>('demo_valid');

  // Workflow & Stepper State
  const [currentStage, setCurrentStage] = useState<WorkflowStageId>(1);
  const [completedStages, setCompletedStages] = useState<WorkflowStageId[]>([]);

  // Stage 1 Intake State
  const [formValues, setFormValues] = useState<IntakeFormValues>({
    candidateName: '',
    clinicalRank: '',
    specialty: '',
    institution: '',
  });
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Processing & Triage Rejection Alert State
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingPhaseIndex, setProcessingPhaseIndex] = useState(0);
  const [triageAlert, setTriageAlert] = useState<TriageRejectionAlert | null>(null);

  // Structured Payload Returned by Backend & Stored in Client State
  const [assessmentPayload, setAssessmentPayload] = useState<AssessmentPayload | null>(null);

  // Safe Reset Confirmation State (never uses window.confirm)
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  const hasUnsavedState = Boolean(
    formValues.candidateName.trim() ||
      formValues.clinicalRank.trim() ||
      formValues.specialty ||
      formValues.institution.trim() ||
      selectedFile ||
      assessmentPayload
  );

  // Auto-dismiss reset confirmation if user interacts elsewhere after timeout
  useEffect(() => {
    if (!showResetConfirm) return;
    const timer = window.setTimeout(() => setShowResetConfirm(false), 8000);
    return () => window.clearTimeout(timer);
  }, [showResetConfirm]);

  const handleRequestReset = () => {
    if (!hasUnsavedState) {
      performFullReset();
      return;
    }
    setShowResetConfirm(true);
  };

  const performFullReset = () => {
    setShowResetConfirm(false);
    setCurrentStage(1);
    setCompletedStages([]);
    setFormValues({
      candidateName: '',
      clinicalRank: '',
      specialty: '',
      institution: '',
    });
    setSelectedFile(null);
    setIsProcessing(false);
    setProcessingPhaseIndex(0);
    setTriageAlert(null);
    setAssessmentPayload(null);
  };

  /**
   * Executes Stage 1 Formality & Extraction Audit either against the configured
   * local FastAPI backend (`POST {VITE_API_BASE_URL}/api/v1/assessments/intake`)
   * or using the deterministic clinical triage simulator for immediate testing.
   */
  const runFormalityAndExtractionAudit = async () => {
    if (!selectedFile || !formValues.specialty) return;

    setIsProcessing(true);
    setProcessingPhaseIndex(0);
    setTriageAlert(null);

    // Progressive UI phase ticker for responsive feedback during multi-page OCR parsing
    const phaseTimer1 = window.setTimeout(() => setProcessingPhaseIndex(1), 550);
    const phaseTimer2 = window.setTimeout(() => setProcessingPhaseIndex(2), 1150);

    try {
      if (executionMode === 'live_fastapi') {
        const endpoint = `${envConfig.apiBaseUrl.replace(/\/+$/, '')}/api/v1/assessments/intake`;
        const body = new FormData();
        body.append('candidate_name', formValues.candidateName.trim());
        if (formValues.clinicalRank.trim()) {
          body.append('clinical_rank', formValues.clinicalRank.trim());
        }
        body.append('specialty', formValues.specialty);
        if (formValues.institution.trim()) {
          body.append('submitting_institution', formValues.institution.trim());
        }
        body.append('file', selectedFile);

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            // Pass configured Supabase project reference metadata if expected by gateway
            'X-Supabase-Url': envConfig.supabaseUrl,
          },
          body,
        });

        const data = await response.json().catch(() => ({}));

        // Handle backend non-logbook or unreadable scan rejections (HTTP 422 or flagged JSON)
        if (
          !response.ok ||
          data?.triage_status === 'NON_LOGBOOK' ||
          data?.triage_status === 'UNREADABLE_SCAN'
        ) {
          const flagType: 'NON_LOGBOOK' | 'UNREADABLE_SCAN' =
            data?.triage_status === 'UNREADABLE_SCAN' ? 'UNREADABLE_SCAN' : 'NON_LOGBOOK';
          const refusalCode =
            data?.refusal_code ||
            `PRIV-REF-${Math.floor(100000 + Math.random() * 900000)}`;
          const detectedDocType =
            data?.detected_document_type ||
            (flagType === 'NON_LOGBOOK'
              ? 'Unrecognized / Non-Logbook Document'
              : 'Low-Legibility Scan');
          const findings: string[] = Array.isArray(data?.diagnostic_findings)
            ? data.diagnostic_findings
            : [
                data?.detail ||
                  'Document failed automated Stage 1 clinical logbook formality screening.',
              ];

          setTriageAlert({
            flagType,
            refusalCode,
            headline:
              flagType === 'NON_LOGBOOK'
                ? 'Uploaded file does not qualify as a clinical procedural logbook'
                : 'Document scan quality is below the clinical OCR legibility threshold',
            detectedDocumentType: detectedDocType,
            summary:
              data?.summary ||
              'Stage 1 intake triage halted extraction. Review the diagnostic findings below and issue a Formality Refusal notice if appropriate.',
            diagnosticFindings: findings,
            confidenceScore: typeof data?.confidence === 'number' ? data.confidence : 0.94,
            legibilityScore:
              typeof data?.legibility_score === 'number' ? data.legibility_score : undefined,
            refusalNoticeText:
              data?.refusal_notice_text ||
              buildFormalityRefusalNotice({
                candidateName: formValues.candidateName.trim(),
                clinicalRank: formValues.clinicalRank.trim(),
                specialty: formValues.specialty,
                institution: formValues.institution.trim(),
                fileName: selectedFile.name,
                flagType,
                refusalCode,
                detectedDocumentType: detectedDocType,
                findings,
              }),
            timestampIso: new Date().toISOString(),
          });
          return;
        }

        // Normalize valid backend extraction payload
        const structuredPayload: AssessmentPayload = {
          assessmentId:
            data.assessment_id ||
            `PRIV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
          createdAt: data.created_at || new Date().toISOString(),
          triageStatus: 'VERIFIED_LOGBOOK',
          candidate: {
            name: formValues.candidateName.trim(),
            clinicalRank: formValues.clinicalRank.trim() || null,
            specialty: formValues.specialty,
            institution: formValues.institution.trim() || null,
          },
          document: {
            fileName: selectedFile.name,
            fileSizeBytes: selectedFile.size,
            mimeType: selectedFile.type || 'application/pdf',
            pageCount: data.document?.page_count ?? 12,
            ocrConfidence: data.document?.ocr_confidence ?? 0.96,
            documentClassification:
              data.document?.classification || 'Institutional Operative Logbook',
          },
          extractionSummary: {
            totalProceduresDetected: data.extraction_summary?.total_procedures ?? 48,
            distinctProcedureCategories: data.extraction_summary?.distinct_categories ?? 11,
            reportingPeriodStart:
              data.extraction_summary?.period_start || '2024-01-01',
            reportingPeriodEnd: data.extraction_summary?.period_end || '2026-10-31',
            preliminaryFormalityWarnings:
              data.extraction_summary?.formality_warnings ?? 2,
          },
          extractedRows: Array.isArray(data.extracted_rows) ? data.extracted_rows : [],
        };

        setAssessmentPayload(structuredPayload);
        setCompletedStages((prev) => (prev.includes(1) ? prev : [...prev, 1]));
        setCurrentStage(2);
        return;
      }

      // ----------------------------------------------------------------------
      // SIMULATED CLINICAL TRIAGE MODES (for immediate interactive verification)
      // Also inspects filename keywords ("syllabus", "curriculum", "blur", "unreadable")
      // ----------------------------------------------------------------------
      await new Promise((resolve) => window.setTimeout(resolve, 1650));

      const lowerFileName = selectedFile.name.toLowerCase();
      const effectiveMode: BackendExecutionMode =
        executionMode === 'demo_valid' &&
        (lowerFileName.includes('syllabus') || lowerFileName.includes('curriculum'))
          ? 'demo_non_logbook'
          : executionMode === 'demo_valid' &&
            (lowerFileName.includes('blur') || lowerFileName.includes('unreadable'))
          ? 'demo_unreadable'
          : executionMode;

      if (effectiveMode === 'demo_non_logbook') {
        const refusalCode = `PRIV-NLB-${Math.floor(100000 + Math.random() * 900000)}`;
        const findings = [
          'Document header and section taxonomy match a University Residency Curriculum Syllabus rather than an itemized patient procedure log.',
          'Zero dated operative encounters, patient MRN/anonymized case IDs, or surgeon role columns were detected across parsed pages.',
          'Institutional operative theatre verification stamp and Department Chair sign-off block are absent.',
        ];
        setTriageAlert({
          flagType: 'NON_LOGBOOK',
          refusalCode,
          headline: 'Non-Logbook Document Detected (University Curriculum Syllabus)',
          detectedDocumentType: 'Academic Curriculum / Training Syllabus',
          summary:
            'PrivCheck AI triage blocked extraction because the submitted file contains training syllabus descriptions rather than a verifiable procedural logbook. You may copy the standardized Formality Refusal notice below for HR/candidate correspondence.',
          diagnosticFindings: findings,
          confidenceScore: 0.97,
          refusalNoticeText: buildFormalityRefusalNotice({
            candidateName: formValues.candidateName.trim(),
            clinicalRank: formValues.clinicalRank.trim(),
            specialty: formValues.specialty,
            institution: formValues.institution.trim(),
            fileName: selectedFile.name,
            flagType: 'NON_LOGBOOK',
            refusalCode,
            detectedDocumentType: 'University Curriculum Syllabus',
            findings,
          }),
          timestampIso: new Date().toISOString(),
        });
        return;
      }

      if (effectiveMode === 'demo_unreadable') {
        const refusalCode = `PRIV-OCR-${Math.floor(100000 + Math.random() * 900000)}`;
        const findings = [
          'Estimated image resolution is below 140 DPI with severe motion blur across procedural count columns.',
          'Key formality authentication elements (dates, operative role indicators, and signatory block) could not be reliably resolved by OCR.',
          'Resubmission of a native digital PDF or 300+ DPI clean scan is mandatory before formal audit.',
        ];
        setTriageAlert({
          flagType: 'UNREADABLE_SCAN',
          refusalCode,
          headline: 'Unreadable Scan — Below Clinical OCR Legibility Threshold',
          detectedDocumentType: 'Degraded / Low-Contrast Scanned Document',
          summary:
            'The uploaded logbook scan fell below the 75% minimum OCR legibility threshold required for defensible clinical privileging extraction. Copy the Formality Refusal notice below to request a clean resubmission.',
          diagnosticFindings: findings,
          legibilityScore: 0.41,
          confidenceScore: 0.93,
          refusalNoticeText: buildFormalityRefusalNotice({
            candidateName: formValues.candidateName.trim(),
            clinicalRank: formValues.clinicalRank.trim(),
            specialty: formValues.specialty,
            institution: formValues.institution.trim(),
            fileName: selectedFile.name,
            flagType: 'UNREADABLE_SCAN',
            refusalCode,
            detectedDocumentType: 'Low-Legibility Scanned Document',
            findings,
          }),
          timestampIso: new Date().toISOString(),
        });
        return;
      }

      // Simulated Valid Clinical Logbook Payload
      const mockPayload: AssessmentPayload = {
        assessmentId: `PRIV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
        createdAt: new Date().toISOString(),
        triageStatus: 'VERIFIED_LOGBOOK',
        candidate: {
          name: formValues.candidateName.trim(),
          clinicalRank: formValues.clinicalRank.trim() || null,
          specialty: formValues.specialty,
          institution: formValues.institution.trim() || null,
        },
        document: {
          fileName: selectedFile.name,
          fileSizeBytes: selectedFile.size,
          mimeType: selectedFile.type || 'application/pdf',
          pageCount: selectedFile.type === 'application/pdf' ? 14 : 1,
          ocrConfidence: 0.96,
          documentClassification: 'Authenticated Institutional Procedural Logbook',
        },
        extractionSummary: {
          totalProceduresDetected: 118,
          distinctProcedureCategories: 16,
          reportingPeriodStart: '2024-06-01',
          reportingPeriodEnd: '2026-10-31',
          preliminaryFormalityWarnings: 2,
        },
        extractedRows: [
          {
            rowIndex: 1,
            date: '2026-08-14',
            procedureName: `${formValues.specialty} Index Procedure A`,
            role: 'Primary Surgeon',
            caseCount: 14,
            formalityFlags: [],
          },
          {
            rowIndex: 2,
            date: '2026-09-02',
            procedureName: `${formValues.specialty} Complex Intervention B`,
            role: 'Primary Surgeon',
            caseCount: 9,
            formalityFlags: ['Awaiting counter-signature verification'],
          },
        ],
      };

      setAssessmentPayload(mockPayload);
      setCompletedStages((prev) => (prev.includes(1) ? prev : [...prev, 1]));
      setCurrentStage(2);
    } catch (err) {
      const errorMsg =
        err instanceof Error ? err.message : 'Unable to reach FastAPI backend.';
      setTriageAlert({
        flagType: 'NETWORK_ERROR',
        refusalCode: 'PRIV-NET-503',
        headline: 'Could not reach FastAPI intake endpoint',
        detectedDocumentType: 'Connection Refused / Offline',
        summary: `Request to ${envConfig.apiBaseUrl}/api/v1/assessments/intake failed (${errorMsg}). Verify your local FastAPI server is running with CORS enabled, or switch Triage Target to Preview Simulation.`,
        diagnosticFindings: [
          `Configured API Base URL: ${envConfig.apiBaseUrl}`,
          'Ensure FastAPI allows cross-origin requests from your frontend origin.',
          'Tip: Use the Triage Target dropdown below to test Valid, Non-Logbook, and Unreadable Scan flows offline.',
        ],
        refusalNoticeText: '',
        timestampIso: new Date().toISOString(),
      });
    } finally {
      window.clearTimeout(phaseTimer1);
      window.clearTimeout(phaseTimer2);
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col antialiased selection:bg-sky-200 selection:text-slate-900">
      {/* Persistent Top Header & 3-Stage Workflow Stepper */}
      <PersistentHeader
        currentStage={currentStage}
        completedStages={completedStages}
        onSelectStage={(stage) => setCurrentStage(stage)}
        onRequestReset={handleRequestReset}
        showResetConfirm={showResetConfirm}
        onConfirmReset={performFullReset}
        onCancelReset={() => setShowResetConfirm(false)}
        hasUnsavedState={hasUnsavedState}
        envConfig={envConfig}
        executionMode={executionMode}
        onToggleConfigDrawer={() => setIsConfigDrawerOpen((prev) => !prev)}
        isConfigDrawerOpen={isConfigDrawerOpen}
      />

      {/* Collapsible Environment Variables & Mode Drawer */}
      {isConfigDrawerOpen && (
        <EnvironmentConfigPanel
          config={envConfig}
          onUpdateConfig={setEnvConfig}
          executionMode={executionMode}
          onChangeExecutionMode={(mode) => {
            setExecutionMode(mode);
            setTriageAlert(null);
          }}
          onClose={() => setIsConfigDrawerOpen(false)}
        />
      )}

      {/* Main Content Stage Canvas */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9">
        {currentStage === 1 && (
          <Stage1IntakeView
            formValues={formValues}
            onChangeFormValues={setFormValues}
            selectedFile={selectedFile}
            onSelectFile={setSelectedFile}
            isProcessing={isProcessing}
            processingPhaseIndex={processingPhaseIndex}
            triageAlert={triageAlert}
            onDismissAlert={() => setTriageAlert(null)}
            onSubmitAudit={runFormalityAndExtractionAudit}
            executionMode={executionMode}
            onChangeExecutionMode={(mode) => {
              setExecutionMode(mode);
              setTriageAlert(null);
            }}
          />
        )}

        {currentStage === 2 && assessmentPayload && (
          <Stage2HandoffView
            payload={assessmentPayload}
            onBackToIntake={() => setCurrentStage(1)}
          />
        )}
      </main>

      {/* Subtle Clinical Governance Footer */}
      <footer className="border-t border-slate-200/80 bg-white mt-auto">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-400" />
            <span>PrivCheck AI &mdash; Clinical Privileging Governance Foundation</span>
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400">
            <span className="truncate max-w-[200px]">API: {envConfig.apiBaseUrl}</span>
            <span>&middot;</span>
            <span>Stage {currentStage} / 3</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <GovernanceErrorBoundary>
      <PrivCheckApp />
    </GovernanceErrorBoundary>
  );
}
