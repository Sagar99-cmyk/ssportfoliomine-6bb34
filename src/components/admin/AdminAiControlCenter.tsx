import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Database,
  FileText,
  FlaskConical,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../../services/api';

type Pane =
  | 'overview'
  | 'providers'
  | 'credentials'
  | 'models'
  | 'usage'
  | 'memory'
  | 'research'
  | 'documents'
  | 'skills';

interface AdminAiControlCenterProps {
  isDark?: boolean;
  onClose: () => void;
  onToast?: (message: string, type?: 'success' | 'error') => void;
}

interface ProviderRow {
  id: string;
  name: string;
  configured: boolean;
  enabled: boolean;
  capabilities: string[];
  models: Array<{ key: string; displayName: string }>;
  freeTierNote: string;
  envKeys: string[];
  lastStatus?: string;
  lastError?: string;
  lastCheckedAt?: string;
}

interface ModelRow {
  key: string;
  providerId: string;
  modelId: string;
  displayName: string;
  capabilities: string[];
  contextWindow?: number;
  supportsTools: boolean;
  supportsVision: boolean;
  billingTier: string;
  isFree: boolean;
  status: string;
  inputCost?: number;
  outputCost?: number;
}

interface MemoryRow {
  id: number;
  memoryType: string;
  title: string;
  content: string;
  source?: string;
  confidence: number;
  tags: string[];
  isActive: boolean;
  updatedAt: string;
}

interface DocumentRow {
  id: number;
  filename: string;
  mime_type: string;
  size_bytes: number;
  doc_type: string;
  status: string;
  created_at: string;
  text_length: number;
}

interface SkillRow {
  id: number;
  slug: string;
  name: string;
  description?: string;
  instructions?: string;
  tools: string[];
  permissions: string[];
  memoryScope: string[];
  isActive: boolean;
  providerId?: string;
  modelId?: string;
}

interface CredentialRow {
  id: number;
  providerId: string;
  label: string;
  maskedKey: string;
  status: 'active' | 'disabled';
  lastValidatedAt: string | null;
  lastValidationStatus: string | null;
  lastValidationError: string | null;
  lastUsedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

const PANES: Array<{ key: Pane; label: string; icon: React.ReactNode }> = [
  { key: 'overview', label: 'Overview', icon: <Activity className="w-4 h-4" /> },
  { key: 'providers', label: 'Providers', icon: <Cpu className="w-4 h-4" /> },
  { key: 'credentials', label: 'API Keys', icon: <KeyRound className="w-4 h-4" /> },
  { key: 'models', label: 'Models', icon: <Layers className="w-4 h-4" /> },
  { key: 'usage', label: 'Usage & Costs', icon: <Zap className="w-4 h-4" /> },
  { key: 'memory', label: 'Memory', icon: <Brain className="w-4 h-4" /> },
  { key: 'research', label: 'Web Research', icon: <Globe className="w-4 h-4" /> },
  { key: 'documents', label: 'Documents', icon: <FileText className="w-4 h-4" /> },
  { key: 'skills', label: 'Skills & Agents', icon: <FlaskConical className="w-4 h-4" /> },
];

function formatNumber(value: number, digits = 0): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value || 0);
}

function formatDate(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function tierBadge(tier: string, isDark: boolean): string {
  if (tier === 'free') return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
  if (tier === 'free_tier') return 'bg-sky-500/15 text-sky-400 border-sky-500/30';
  if (tier === 'paid') return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
  return isDark ? 'bg-white/5 text-slate-400 border-white/10' : 'bg-slate-100 text-slate-500 border-slate-200';
}

export const AdminAiControlCenter: React.FC<AdminAiControlCenterProps> = ({
  isDark = true,
  onClose,
  onToast,
}) => {
  const [pane, setPane] = useState<Pane>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<any>(null);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [models, setModels] = useState<ModelRow[]>([]);
  const [providerBusy, setProviderBusy] = useState<string | null>(null);

  const [credentials, setCredentials] = useState<CredentialRow[]>([]);
  const [auditEvents, setAuditEvents] = useState<any[]>([]);
  const [credentialBusy, setCredentialBusy] = useState<string | null>(null);
  const [credentialDraft, setCredentialDraft] = useState({
    providerId: 'gemini',
    label: 'Primary',
    apiKey: '',
    reauthPassword: '',
  });
  const [rotatingId, setRotatingId] = useState<number | null>(null);
  const [rotateKey, setRotateKey] = useState('');

  const [memories, setMemories] = useState<MemoryRow[]>([]);
  const [memorySearch, setMemorySearch] = useState('');
  const [memoryFilter, setMemoryFilter] = useState('');
  const [memoryDraft, setMemoryDraft] = useState({ memoryType: 'personal', title: '', content: '', tags: '' });
  const [memoryBusy, setMemoryBusy] = useState(false);

  const [researchQuery, setResearchQuery] = useState('');
  const [researchDeep, setResearchDeep] = useState(false);
  const [researchResult, setResearchResult] = useState<any>(null);
  const [researchBusy, setResearchBusy] = useState(false);

  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [documentBusy, setDocumentBusy] = useState(false);
  const [documentAnalysis, setDocumentAnalysis] = useState<any>(null);
  const [docType, setDocType] = useState('resume');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [skills, setSkills] = useState<SkillRow[]>([]);
  const [activeSkill, setActiveSkill] = useState<SkillRow | null>(null);
  const [skillInput, setSkillInput] = useState('');
  const [skillOutput, setSkillOutput] = useState<any>(null);
  const [skillBusy, setSkillBusy] = useState(false);

  const card = isDark ? 'bg-[#11131a] border-white/10 text-slate-200' : 'bg-white border-slate-200 text-slate-800';
  const panel = isDark ? 'bg-[#0c0e14] border-white/10' : 'bg-slate-50 border-slate-200';
  const subtle = isDark ? 'text-slate-400' : 'text-slate-500';
  const heading = isDark ? 'text-white' : 'text-slate-900';
  const inputClass = isDark
    ? 'bg-black/30 border-white/10 text-slate-100 placeholder:text-slate-500'
    : 'bg-white border-slate-300 text-slate-800 placeholder:text-slate-400';
  const btnClass = isDark
    ? 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-200'
    : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700';

  const request = useCallback(async (path: string, options: RequestInit = {}) => {
    const token = api.getAuthToken();
    const res = await fetch(path, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
    return data;
  }, []);

  const loadCore = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, prov, modelData] = await Promise.all([
        request('/api/admin/ai/overview'),
        request('/api/admin/ai/providers'),
        request('/api/admin/ai/models'),
      ]);
      setOverview(ov);
      setProviders(prov.providers || []);
      setModels(modelData.models || []);
    } catch (err: any) {
      setError(err.message || 'Could not load AI control center');
    } finally {
      setLoading(false);
    }
  }, [request]);

  const loadMemories = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (memorySearch.trim()) params.set('search', memorySearch.trim());
      if (memoryFilter) params.set('type', memoryFilter);
      const data = await request(`/api/admin/ai/memory${params.toString() ? `?${params.toString()}` : ''}`);
      setMemories(data.memories || []);
    } catch (err: any) {
      setError(err.message);
    }
  }, [memoryFilter, memorySearch, request]);

  const loadDocuments = useCallback(async () => {
    try {
      const data = await request('/api/admin/ai/documents');
      setDocuments(data.documents || []);
    } catch (err: any) {
      setError(err.message);
    }
  }, [request]);

  const loadSkills = useCallback(async () => {
    try {
      const data = await request('/api/admin/ai/skills');
      setSkills(data.skills || []);
    } catch (err: any) {
      setError(err.message);
    }
  }, [request]);

  const loadCredentials = useCallback(async () => {
    try {
      const [credData, auditData] = await Promise.all([
        request('/api/admin/ai/credentials'),
        request('/api/admin/ai/audit?limit=40'),
      ]);
      setCredentials(credData.credentials || []);
      setAuditEvents(auditData.events || []);
    } catch (err: any) {
      setError(err.message);
    }
  }, [request]);

  useEffect(() => {
    void loadCore();
  }, [loadCore]);

  useEffect(() => {
    if (pane === 'memory') void loadMemories();
    if (pane === 'documents') void loadDocuments();
    if (pane === 'skills') void loadSkills();
    if (pane === 'credentials') void loadCredentials();
    if (pane === 'usage') void loadCore();
  }, [pane, loadMemories, loadDocuments, loadSkills, loadCredentials, loadCore]);

  const toast = (message: string, type: 'success' | 'error' = 'success') => {
    onToast?.(message, type);
  };

  const updateProvider = async (provider: ProviderRow, action: 'test' | 'refresh' | 'toggle') => {
    setProviderBusy(`${provider.id}:${action}`);
    try {
      if (action === 'test') {
        const data = await request(`/api/admin/ai/providers/${provider.id}/test`, { method: 'POST', body: '{}' });
        toast(
          data.success ? `${provider.name}: connection OK` : `${provider.name}: ${data.health?.error || 'test failed'}`,
          data.success ? 'success' : 'error'
        );
      } else if (action === 'refresh') {
        const data = await request(`/api/admin/ai/providers/${provider.id}/refresh`, { method: 'POST', body: '{}' });
        toast(data.success ? `${provider.name}: ${data.models} models refreshed` : data.error || 'Refresh failed', data.success ? 'success' : 'error');
      } else {
        await request(`/api/admin/ai/providers/${provider.id}/toggle`, {
          method: 'POST',
          body: JSON.stringify({ enabled: !provider.enabled }),
        });
        toast(`${provider.name} ${provider.enabled ? 'disabled' : 'enabled'}`);
      }
      await loadCore();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setProviderBusy(null);
    }
  };

  const credentialProviderOptions = providers.length
    ? providers.map((p) => p.id)
    : ['gemini', 'openrouter', 'groq', 'huggingface', 'sarvam', 'cohere'];

  const addCredential = async () => {
    const apiKey = credentialDraft.apiKey.trim();
    if (!apiKey) {
      toast('Paste the API key first', 'error');
      return;
    }
    setCredentialBusy('add');
    try {
      await request('/api/admin/ai/credentials', {
        method: 'POST',
        body: JSON.stringify({ ...credentialDraft, apiKey }),
      });
      // Never keep the raw key in component state after submission.
      setCredentialDraft((prev) => ({ ...prev, apiKey: '' }));
      await Promise.all([loadCredentials(), loadCore()]);
      toast('API key encrypted and saved');
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setCredentialBusy(null);
    }
  };

  const toggleCredential = async (cred: CredentialRow) => {
    setCredentialBusy(`${cred.id}:toggle`);
    try {
      await request(`/api/admin/ai/credentials/${cred.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: cred.status === 'active' ? 'disabled' : 'active' }),
      });
      await Promise.all([loadCredentials(), loadCore()]);
      toast(`Key ${cred.status === 'active' ? 'disabled' : 'enabled'}`);
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setCredentialBusy(null);
    }
  };

  const validateCredential = async (cred: CredentialRow) => {
    setCredentialBusy(`${cred.id}:validate`);
    try {
      const result = await request(`/api/admin/ai/credentials/${cred.id}/validate`, {
        method: 'POST',
        body: '{}',
      });
      if (result.ok) toast(`${cred.providerId}: key validated`);
      else toast(`${cred.providerId}: ${result.detail || 'validation failed'}`, 'error');
      await loadCredentials();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setCredentialBusy(null);
    }
  };

  const saveRotation = async (cred: CredentialRow) => {
    if (!rotateKey.trim()) {
      toast('Enter the replacement key', 'error');
      return;
    }
    setCredentialBusy(`${cred.id}:rotate`);
    try {
      await request(`/api/admin/ai/credentials/${cred.id}/rotate`, {
        method: 'POST',
        body: JSON.stringify({ apiKey: rotateKey.trim(), reauthPassword: credentialDraft.reauthPassword }),
      });
      setRotateKey('');
      setRotatingId(null);
      await loadCredentials();
      toast('Key rotated');
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setCredentialBusy(null);
    }
  };

  const removeCredential = async (cred: CredentialRow) => {
    if (!window.confirm(`Delete the ${cred.maskedKey} key for ${cred.providerId}? This cannot be undone.`)) return;
    setCredentialBusy(`${cred.id}:delete`);
    try {
      await request(`/api/admin/ai/credentials/${cred.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reauthPassword: credentialDraft.reauthPassword }),
      });
      await Promise.all([loadCredentials(), loadCore()]);
      toast('Key deleted');
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setCredentialBusy(null);
    }
  };

  const saveServerSettings = async (patch: any) => {
    try {
      await request('/api/admin/ai/settings', { method: 'PUT', body: JSON.stringify(patch) });
      await loadCore();
      toast('Usage settings updated');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const addMemory = async () => {
    if (!memoryDraft.title.trim() || !memoryDraft.content.trim()) {
      toast('Memory title and content are required', 'error');
      return;
    }
    setMemoryBusy(true);
    try {
      await request('/api/admin/ai/memory', {
        method: 'POST',
        body: JSON.stringify({
          ...memoryDraft,
          tags: memoryDraft.tags.split(',').map((t) => t.trim()).filter(Boolean),
        }),
      });
      setMemoryDraft({ memoryType: 'personal', title: '', content: '', tags: '' });
      await loadMemories();
      toast('Memory saved');
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setMemoryBusy(false);
    }
  };

  const deleteMemory = async (id: number) => {
    try {
      await request(`/api/admin/ai/memory/${id}`, { method: 'DELETE' });
      await loadMemories();
      toast('Memory deleted');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const toggleMemory = async (memory: MemoryRow) => {
    try {
      await request(`/api/admin/ai/memory/${memory.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !memory.isActive }),
      });
      await loadMemories();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const exportMemories = async () => {
    try {
      const data = await request('/api/admin/ai/memory/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ai-memories.json';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const runResearch = async () => {
    if (!researchQuery.trim()) return;
    setResearchBusy(true);
    setResearchResult(null);
    try {
      const data = await request('/api/admin/ai/research', {
        method: 'POST',
        body: JSON.stringify({ query: researchQuery, deep: researchDeep }),
      });
      setResearchResult(data);
      toast('Research completed with live sources');
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setResearchBusy(false);
    }
  };

  const uploadDocument = async (file: File) => {
    setDocumentBusy(true);
    setDocumentAnalysis(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
        reader.onerror = () => reject(new Error('Could not read the selected file'));
        reader.readAsDataURL(file);
      });
      const saved = await request('/api/admin/ai/documents', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type,
          base64,
          docType,
        }),
      });
      const analysis = await request(`/api/admin/ai/documents/${saved.document.id}/analyze`, {
        method: 'POST',
        body: '{}',
      });
      setDocumentAnalysis({ document: saved.document, analysis: analysis.analysis });
      await loadDocuments();
      toast('Document parsed and analysed');
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setDocumentBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const analyzeExisting = async (id: number) => {
    setDocumentBusy(true);
    try {
      const data = await request(`/api/admin/ai/documents/${id}/analyze`, { method: 'POST', body: '{}' });
      setDocumentAnalysis({ document: documents.find((d) => d.id === id), analysis: data.analysis });
      await loadDocuments();
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setDocumentBusy(false);
    }
  };

  const deleteDocument = async (id: number) => {
    try {
      await request(`/api/admin/ai/documents/${id}`, { method: 'DELETE' });
      setDocumentAnalysis(null);
      await loadDocuments();
      toast('Document deleted');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const saveSkill = async (skill: SkillRow, patch: any) => {
    try {
      const data = await request(`/api/admin/ai/skills/${skill.slug}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      setSkills((prev) => prev.map((s) => (s.slug === skill.slug ? data.skill : s)));
      setActiveSkill((prev) => (prev?.slug === skill.slug ? data.skill : prev));
      toast('Skill updated');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const runSkill = async () => {
    if (!activeSkill || !skillInput.trim()) return;
    setSkillBusy(true);
    setSkillOutput(null);
    try {
      const data = await request(`/api/admin/ai/skills/${activeSkill.slug}/run`, {
        method: 'POST',
        body: JSON.stringify({ input: skillInput }),
      });
      setSkillOutput(data);
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setSkillBusy(false);
    }
  };

  const usage = overview?.usage;
  const providerOptions = useMemo(() => Array.from(new Set(models.map((m) => m.providerId))), [models]);
  const [modelFilter, setModelFilter] = useState('');
  const [modelSearch, setModelSearch] = useState('');
  const filteredModels = useMemo(() => {
    return models
      .filter((m) => !modelFilter || m.providerId === modelFilter)
      .filter(
        (m) =>
          !modelSearch.trim() ||
          `${m.displayName} ${m.modelId} ${m.providerId}`.toLowerCase().includes(modelSearch.toLowerCase())
      )
      .slice(0, 150);
  }, [models, modelFilter, modelSearch]);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-2 sm:p-5 bg-black/70 backdrop-blur-sm">
      <div className={`w-full max-w-7xl h-[94vh] rounded-2xl border shadow-2xl overflow-hidden flex flex-col ${card}`}>
        <div className={`px-4 py-3 border-b flex items-center justify-between gap-3 ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center text-white shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className={`text-sm font-bold truncate ${heading}`}>AI Control Center</h2>
              <p className={`text-[10px] ${subtle}`}>Providers, models, memory, research, documents and skills</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadCore()}
              className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 ${btnClass}`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`h-8 w-8 rounded-lg border flex items-center justify-center ${btnClass}`}
              aria-label="Close AI Control Center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className={`px-2 py-1.5 border-b overflow-x-auto ${isDark ? 'border-white/10' : 'border-slate-200'}`}>
          <div className="flex items-center gap-1 min-w-max">
            {PANES.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setPane(item.key)}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  pane === item.key
                    ? 'bg-cyan-500/15 text-cyan-400'
                    : isDark
                      ? 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
                      : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {error && (
            <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {pane === 'overview' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: 'Connected providers', value: `${overview?.providers?.connected || 0}/${overview?.providers?.total || 0}`, icon: <Cpu className="w-4 h-4" /> },
                  { label: 'Available models', value: formatNumber(overview?.models?.total || 0), icon: <Layers className="w-4 h-4" /> },
                  { label: 'Memory records', value: formatNumber(overview?.memory?.total || 0), icon: <Brain className="w-4 h-4" /> },
                  { label: 'Active skills', value: `${overview?.skills?.active || 0}/${overview?.skills?.total || 0}`, icon: <FlaskConical className="w-4 h-4" /> },
                  { label: 'Requests today', value: formatNumber(usage?.todayRequests || 0), icon: <Zap className="w-4 h-4" /> },
                  { label: 'Requests this month', value: formatNumber(usage?.monthRequests || 0), icon: <Activity className="w-4 h-4" /> },
                  { label: 'Estimated month cost', value: `$${(usage?.monthCost || 0).toFixed(4)}`, icon: <Database className="w-4 h-4" /> },
                  { label: 'Documents', value: formatNumber(overview?.documents?.total || 0), icon: <FileText className="w-4 h-4" /> },
                ].map((metric) => (
                  <div key={metric.label} className={`rounded-xl border p-3 ${panel}`}>
                    <div className="flex items-center gap-2 text-cyan-400">{metric.icon}<span className={`text-[10px] font-mono ${subtle}`}>{metric.label}</span></div>
                    <div className={`mt-1.5 text-xl font-bold ${heading}`}>{metric.value}</div>
                  </div>
                ))}
              </div>

              <div className={`rounded-xl border p-3 ${panel}`}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className={`text-xs font-bold ${heading}`}>Free-first routing</h3>
                    <p className={`text-[10px] ${subtle}`}>Free and free-tier models are preferred. Paid models are excluded unless explicitly enabled.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => saveServerSettings({ freeFirst: !usage?.settings?.freeFirst })}
                      className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold ${btnClass}`}
                    >
                      Free-first: {usage?.settings?.freeFirst ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => saveServerSettings({ allowPaidFallback: !usage?.settings?.allowPaidFallback })}
                      className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold ${
                        usage?.settings?.allowPaidFallback
                          ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                          : btnClass
                      }`}
                    >
                      Paid fallback: {usage?.settings?.allowPaidFallback ? 'On' : 'Off'}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 mt-3">
                  <label className="text-[10px] font-mono">
                    <span className={subtle}>Daily request limit</span>
                    <input
                      type="number"
                      min={10}
                      defaultValue={usage?.settings?.dailyRequestLimit || 300}
                      onBlur={(e) => saveServerSettings({ dailyRequestLimit: Number(e.target.value) })}
                      className={`mt-1 w-full h-8 px-2 rounded-lg border text-xs ${inputClass}`}
                    />
                  </label>
                  <label className="text-[10px] font-mono">
                    <span className={subtle}>Monthly request limit</span>
                    <input
                      type="number"
                      min={50}
                      defaultValue={usage?.settings?.monthlyRequestLimit || 4000}
                      onBlur={(e) => saveServerSettings({ monthlyRequestLimit: Number(e.target.value) })}
                      className={`mt-1 w-full h-8 px-2 rounded-lg border text-xs ${inputClass}`}
                    />
                  </label>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                <div className={`rounded-xl border p-3 ${panel}`}>
                  <h3 className={`text-xs font-bold mb-2 ${heading}`}>Model mix</h3>
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    <span className="px-2 py-0.5 rounded-full border bg-emerald-500/15 text-emerald-400 border-emerald-500/30">Free: {overview?.models?.free || 0}</span>
                    <span className="px-2 py-0.5 rounded-full border bg-sky-500/15 text-sky-400 border-sky-500/30">Free tier: {overview?.models?.freeTier || 0}</span>
                    <span className="px-2 py-0.5 rounded-full border bg-amber-500/15 text-amber-400 border-amber-500/30">Paid: {overview?.models?.paid || 0}</span>
                  </div>
                </div>
                <div className={`rounded-xl border p-3 ${panel}`}>
                  <h3 className={`text-xs font-bold mb-2 ${heading}`}>Recent activity</h3>
                  <div className={`space-y-1 text-[10px] ${subtle}`}>
                    {(usage?.recent || []).slice(0, 4).map((event: any, index: number) => (
                      <div key={index} className="flex items-center justify-between gap-2">
                        <span className="truncate">{event.provider_id} · {event.model_id || '—'}</span>
                        <span className={event.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}>{event.status}</span>
                      </div>
                    ))}
                    {!usage?.recent?.length && <span>No requests recorded yet.</span>}
                  </div>
                </div>
              </div>
            </div>
          )}

          {pane === 'providers' && (
            <div className="grid sm:grid-cols-2 gap-2.5">
              {providers.map((provider) => (
                <div key={provider.id} className={`rounded-xl border p-3 ${panel}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className={`text-sm font-bold truncate ${heading}`}>{provider.name}</h3>
                      <p className={`text-[10px] ${subtle}`}>{provider.capabilities.join(' · ')}</p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[9px] font-mono shrink-0 ${
                        !provider.configured
                          ? 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                          : provider.lastStatus === 'ok'
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                            : provider.lastStatus === 'error'
                              ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                              : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                      }`}
                    >
                      {provider.configured ? provider.lastStatus || 'untested' : 'no key'}
                    </span>
                  </div>
                  <p className={`mt-2 text-[10px] ${subtle}`}>{provider.freeTierNote}</p>
                  <div className="mt-2 flex flex-wrap gap-1 text-[9px]">
                    {provider.envKeys.map((key) => (
                      <span key={key} className={`px-1.5 py-0.5 rounded border font-mono ${isDark ? 'border-white/10 text-slate-500' : 'border-slate-200 text-slate-500'}`}>{key}</span>
                    ))}
                    <span className={`px-1.5 py-0.5 rounded border font-mono ${isDark ? 'border-white/10 text-slate-500' : 'border-slate-200 text-slate-500'}`}>{provider.models.length} models</span>
                  </div>
                  {provider.lastError && <p className="mt-1 text-[10px] text-rose-400 line-clamp-2">{provider.lastError}</p>}
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={!provider.configured || providerBusy === `${provider.id}:test`}
                      onClick={() => updateProvider(provider, 'test')}
                      className={`h-7 px-2 rounded-lg border text-[10px] font-semibold flex items-center gap-1 disabled:opacity-40 ${btnClass}`}
                    >
                      {providerBusy === `${provider.id}:test` ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                      Test
                    </button>
                    <button
                      type="button"
                      disabled={!provider.configured || providerBusy === `${provider.id}:refresh`}
                      onClick={() => updateProvider(provider, 'refresh')}
                      className={`h-7 px-2 rounded-lg border text-[10px] font-semibold flex items-center gap-1 disabled:opacity-40 ${btnClass}`}
                    >
                      <RefreshCw className={`w-3 h-3 ${providerBusy === `${provider.id}:refresh` ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                    <button
                      type="button"
                      onClick={() => updateProvider(provider, 'toggle')}
                      className={`h-7 px-2 rounded-lg border text-[10px] font-semibold ${btnClass}`}
                    >
                      {provider.enabled ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {pane === 'credentials' && (
            <div className="space-y-3">
              <div className={`rounded-xl border p-3 ${panel}`}>
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <h3 className={`text-xs font-bold ${heading}`}>Encrypted credential vault</h3>
                    <p className={`text-[10px] ${subtle}`}>
                      Keys are AES-256-GCM encrypted at rest, never returned to the browser, and never placed in AI
                      prompts. Add, rotate or delete requires your admin password. Only the last four characters are
                      ever displayed.
                    </p>
                  </div>
                </div>
                <label className="block mt-3 text-[10px] font-mono">
                  <span className={subtle}>Admin password (required for add / rotate / delete)</span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={credentialDraft.reauthPassword}
                    onChange={(e) => setCredentialDraft((prev) => ({ ...prev, reauthPassword: e.target.value }))}
                    placeholder="••••••••"
                    className={`mt-1 w-full h-8 px-2 rounded-lg border text-xs ${inputClass}`}
                  />
                </label>
              </div>

              <div className={`rounded-xl border p-3 ${panel}`}>
                <h3 className={`text-xs font-bold mb-2 ${heading}`}>Add a provider key</h3>
                <div className="grid sm:grid-cols-2 gap-2">
                  <label className="text-[10px] font-mono">
                    <span className={subtle}>Provider</span>
                    <select
                      value={credentialDraft.providerId}
                      onChange={(e) => setCredentialDraft((prev) => ({ ...prev, providerId: e.target.value }))}
                      className={`mt-1 w-full h-8 px-2 rounded-lg border text-xs ${inputClass}`}
                    >
                      {credentialProviderOptions.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[10px] font-mono">
                    <span className={subtle}>Label</span>
                    <input
                      value={credentialDraft.label}
                      onChange={(e) => setCredentialDraft((prev) => ({ ...prev, label: e.target.value }))}
                      placeholder="Primary"
                      className={`mt-1 w-full h-8 px-2 rounded-lg border text-xs ${inputClass}`}
                    />
                  </label>
                  <label className="sm:col-span-2 text-[10px] font-mono">
                    <span className={subtle}>API key / secret</span>
                    <input
                      type="password"
                      autoComplete="off"
                      spellCheck={false}
                      value={credentialDraft.apiKey}
                      onChange={(e) => setCredentialDraft((prev) => ({ ...prev, apiKey: e.target.value }))}
                      placeholder="Paste the secret — it is encrypted before storage"
                      className={`mt-1 w-full h-8 px-2 rounded-lg border text-xs ${inputClass}`}
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between mt-2 gap-2">
                  <p className={`text-[10px] ${subtle}`}>Never paste keys into the chatbot. Use this dedicated form.</p>
                  <button
                    type="button"
                    onClick={addCredential}
                    disabled={credentialBusy === 'add'}
                    className="h-8 px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-white text-[11px] font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {credentialBusy === 'add' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                    Save key
                  </button>
                </div>
              </div>

              {credentials.length === 0 ? (
                <div className={`rounded-xl border p-6 text-center ${panel} ${subtle}`}>
                  <KeyRound className="w-7 h-7 mx-auto mb-2 opacity-40" />
                  <p className="text-xs">No admin-managed keys yet. Environment keys still work and are listed under Providers.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {credentials.map((cred) => (
                    <div key={cred.id} className={`rounded-xl border p-3 ${panel}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <KeyRound className="w-4 h-4 text-cyan-400 shrink-0" />
                          <div className="min-w-0">
                            <p className={`text-xs font-bold truncate ${heading}`}>
                              {cred.providerId} · {cred.label}
                            </p>
                            <p className={`text-[10px] font-mono ${subtle}`}>
                              {cred.maskedKey}
                              {cred.lastValidationStatus ? ` · ${cred.lastValidationStatus}` : ''}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                            cred.status === 'active'
                              ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                              : 'bg-slate-500/15 text-slate-400 border-slate-500/30'
                          }`}
                        >
                          {cred.status}
                        </span>
                      </div>

                      {cred.lastValidationError && (
                        <p className="mt-1.5 text-[10px] text-rose-400 line-clamp-2">{cred.lastValidationError}</p>
                      )}
                      <p className={`mt-1 text-[10px] ${subtle}`}>
                        Added {formatDate(cred.createdAt)}
                        {cred.lastValidatedAt ? ` · validated ${formatDate(cred.lastValidatedAt)}` : ''}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <button
                          type="button"
                          onClick={() => validateCredential(cred)}
                          disabled={Boolean(credentialBusy)}
                          className={`h-7 px-2 rounded-lg border text-[10px] font-semibold flex items-center gap-1 ${btnClass} disabled:opacity-50`}
                        >
                          {credentialBusy === `${cred.id}:validate` ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3 h-3" />
                          )}
                          Validate
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCredential(cred)}
                          disabled={Boolean(credentialBusy)}
                          className={`h-7 px-2 rounded-lg border text-[10px] font-semibold ${btnClass} disabled:opacity-50`}
                        >
                          {cred.status === 'active' ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRotatingId(cred.id);
                            setRotateKey('');
                          }}
                          disabled={Boolean(credentialBusy)}
                          className={`h-7 px-2 rounded-lg border text-[10px] font-semibold ${btnClass} disabled:opacity-50`}
                        >
                          Rotate
                        </button>
                        <button
                          type="button"
                          onClick={() => removeCredential(cred)}
                          disabled={Boolean(credentialBusy)}
                          className="h-7 px-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 text-[10px] font-semibold flex items-center gap-1 disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" /> Delete
                        </button>
                      </div>

                      {rotatingId === cred.id && (
                        <div className="mt-2 flex flex-col sm:flex-row gap-1.5">
                          <input
                            type="password"
                            autoComplete="off"
                            spellCheck={false}
                            value={rotateKey}
                            onChange={(e) => setRotateKey(e.target.value)}
                            placeholder="New key"
                            className={`flex-1 h-8 px-2 rounded-lg border text-xs ${inputClass}`}
                          />
                          <button
                            type="button"
                            onClick={() => saveRotation(cred)}
                            disabled={credentialBusy === `${cred.id}:rotate`}
                            className="h-8 px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-white text-[11px] font-bold disabled:opacity-50"
                          >
                            {credentialBusy === `${cred.id}:rotate` ? 'Saving…' : 'Save rotation'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRotatingId(null);
                              setRotateKey('');
                            }}
                            className={`h-8 px-3 rounded-lg border text-[11px] font-semibold ${btnClass}`}
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className={`rounded-xl border p-3 ${panel}`}>
                <h3 className={`text-xs font-bold mb-2 ${heading}`}>Recent credential activity</h3>
                {auditEvents.length === 0 ? (
                  <p className={`text-[10px] ${subtle}`}>No audit events recorded yet.</p>
                ) : (
                  <div className="space-y-1">
                    {auditEvents.slice(0, 10).map((event) => (
                      <div key={event.id} className="flex items-center justify-between gap-2 text-[10px]">
                        <span className={`font-mono truncate ${subtle}`}>
                          {event.action} · {event.resourceType}
                          {event.resourceId ? `#${event.resourceId}` : ''}
                        </span>
                        <span className={`font-mono shrink-0 ${subtle}`}>{formatDate(event.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {pane === 'models' && (
            <div className="space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${subtle}`} />
                  <input
                    value={modelSearch}
                    onChange={(e) => setModelSearch(e.target.value)}
                    placeholder="Search models"
                    className={`w-full h-8 pl-8 pr-2 rounded-lg border text-xs ${inputClass}`}
                  />
                </div>
                <select value={modelFilter} onChange={(e) => setModelFilter(e.target.value)} className={`h-8 px-2 rounded-lg border text-xs ${inputClass}`}>
                  <option value="">All providers</option>
                  {providerOptions.map((id) => <option key={id} value={id}>{id}</option>)}
                </select>
              </div>
              <div className={`rounded-xl border overflow-hidden ${panel}`}>
                <div className="max-h-[58vh] overflow-y-auto divide-y divide-white/5">
                  {filteredModels.map((model) => (
                    <div key={model.key} className="px-3 py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-xs font-semibold truncate ${heading}`}>{model.displayName}</span>
                          <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono ${tierBadge(model.billingTier, isDark)}`}>{model.billingTier}</span>
                          {model.supportsVision && <span className={`px-1.5 py-0.5 rounded border text-[9px] ${isDark ? 'border-white/10 text-slate-500' : 'border-slate-200 text-slate-500'}`}>vision</span>}
                          {model.supportsTools && <span className={`px-1.5 py-0.5 rounded border text-[9px] ${isDark ? 'border-white/10 text-slate-500' : 'border-slate-200 text-slate-500'}`}>tools</span>}
                        </div>
                        <p className={`text-[10px] font-mono truncate ${subtle}`}>{model.providerId} · {model.modelId}{model.contextWindow ? ` · ${formatNumber(model.contextWindow)} ctx` : ''}</p>
                      </div>
                      <span className={`text-[9px] font-mono shrink-0 ${model.status === 'available' ? 'text-emerald-400' : 'text-amber-400'}`}>{model.status}</span>
                    </div>
                  ))}
                  {!filteredModels.length && <div className={`p-6 text-center text-xs ${subtle}`}>No models match this filter.</div>}
                </div>
              </div>
            </div>
          )}

          {pane === 'usage' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  ['Today', formatNumber(usage?.todayRequests || 0)],
                  ['This month', formatNumber(usage?.monthRequests || 0)],
                  ['Today cost', `$${(usage?.todayCost || 0).toFixed(4)}`],
                  ['Month cost', `$${(usage?.monthCost || 0).toFixed(4)}`],
                ].map(([label, value]) => (
                  <div key={label} className={`rounded-xl border p-3 ${panel}`}>
                    <div className={`text-[10px] font-mono ${subtle}`}>{label}</div>
                    <div className={`text-lg font-bold ${heading}`}>{value}</div>
                  </div>
                ))}
              </div>
              <div className={`rounded-xl border p-3 ${panel}`}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className={`text-xs font-bold ${heading}`}>Request limits</h3>
                    <p className={`text-[10px] ${subtle}`}>Requests are blocked at the limit. Paid fallback is {usage?.settings?.allowPaidFallback ? 'enabled' : 'disabled'}.</p>
                  </div>
                  <span className={`text-[10px] font-mono ${subtle}`}>{formatNumber(usage?.totalRequests || 0)} total</span>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <input type="number" defaultValue={usage?.settings?.dailyRequestLimit || 300} onBlur={(e) => saveServerSettings({ dailyRequestLimit: Number(e.target.value) })} className={`h-8 px-2 rounded-lg border text-xs ${inputClass}`} />
                  <input type="number" defaultValue={usage?.settings?.monthlyRequestLimit || 4000} onBlur={(e) => saveServerSettings({ monthlyRequestLimit: Number(e.target.value) })} className={`h-8 px-2 rounded-lg border text-xs ${inputClass}`} />
                </div>
              </div>
              <div className={`rounded-xl border p-3 ${panel}`}>
                <h3 className={`text-xs font-bold mb-2 ${heading}`}>By provider</h3>
                <div className="space-y-1">
                  {(usage?.byProvider || []).map((row: any) => (
                    <div key={row.providerId} className="flex items-center justify-between text-[11px]">
                      <span className="capitalize">{row.providerId}</span>
                      <span className={subtle}>{row.requests} req · {formatNumber(row.tokens)} tok · ${row.cost.toFixed(4)}</span>
                    </div>
                  ))}
                  {!usage?.byProvider?.length && <p className={`text-[11px] ${subtle}`}>No usage recorded this month.</p>}
                </div>
              </div>
              <div className={`rounded-xl border overflow-hidden ${panel}`}>
                <div className="px-3 py-2 text-[10px] font-mono border-b border-white/5 flex justify-between"><span>Recent requests</span><span>{usage?.recent?.length || 0}</span></div>
                <div className="max-h-[32vh] overflow-y-auto divide-y divide-white/5">
                  {(usage?.recent || []).map((event: any, index: number) => (
                    <div key={index} className="px-3 py-1.5 flex items-center justify-between gap-2 text-[10px]">
                      <span className="truncate">{event.provider_id} · {event.model_id || '—'} · {event.task_type}</span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span className={subtle}>{formatNumber(event.total_tokens)} tok</span>
                        <span className={event.status === 'success' ? 'text-emerald-400' : 'text-rose-400'}>{event.status}</span>
                        <span className={subtle}>{formatDate(event.created_at)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {pane === 'memory' && (
            <div className="space-y-2.5">
              <div className={`rounded-xl border p-3 ${panel}`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className={`text-xs font-bold ${heading}`}>Add a memory</h3>
                  <span className={`text-[10px] ${subtle}`}>{overview?.memory?.total || memories.length} stored</span>
                </div>
                <div className="grid sm:grid-cols-[130px_1fr] gap-2 mt-2">
                  <select value={memoryDraft.memoryType} onChange={(e) => setMemoryDraft((d) => ({ ...d, memoryType: e.target.value }))} className={`h-8 px-2 rounded-lg border text-xs ${inputClass}`}>
                    {['personal', 'preference', 'professional', 'project', 'decision', 'conversation'].map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                  <input value={memoryDraft.title} onChange={(e) => setMemoryDraft((d) => ({ ...d, title: e.target.value }))} placeholder="Short title" className={`h-8 px-2 rounded-lg border text-xs ${inputClass}`} />
                  <textarea value={memoryDraft.content} onChange={(e) => setMemoryDraft((d) => ({ ...d, content: e.target.value }))} placeholder="Durable fact or preference" rows={2} className={`sm:col-span-2 px-2 py-1.5 rounded-lg border text-xs resize-y ${inputClass}`} />
                  <input value={memoryDraft.tags} onChange={(e) => setMemoryDraft((d) => ({ ...d, tags: e.target.value }))} placeholder="tags, comma separated" className={`sm:col-span-2 h-8 px-2 rounded-lg border text-xs ${inputClass}`} />
                </div>
                <div className="flex justify-end mt-2">
                  <button type="button" onClick={addMemory} disabled={memoryBusy} className={`h-7 px-2.5 rounded-lg border text-[10px] font-semibold flex items-center gap-1 ${btnClass}`}>
                    {memoryBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />} Save memory
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${subtle}`} />
                  <input value={memorySearch} onChange={(e) => setMemorySearch(e.target.value)} placeholder="Search memories" className={`w-full h-8 pl-8 pr-2 rounded-lg border text-xs ${inputClass}`} />
                </div>
                <select value={memoryFilter} onChange={(e) => setMemoryFilter(e.target.value)} className={`h-8 px-2 rounded-lg border text-xs ${inputClass}`}>
                  <option value="">All types</option>
                  {['personal', 'preference', 'professional', 'project', 'decision', 'conversation'].map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
                <button type="button" onClick={() => void loadMemories()} className={`h-8 px-2.5 rounded-lg border text-[10px] font-semibold ${btnClass}`}>Search</button>
                <button type="button" onClick={exportMemories} className={`h-8 px-2.5 rounded-lg border text-[10px] font-semibold ${btnClass}`}>Export</button>
              </div>

              <div className={`rounded-xl border overflow-hidden ${panel}`}>
                <div className="max-h-[42vh] overflow-y-auto divide-y divide-white/5">
                  {memories.map((memory) => (
                    <div key={memory.id} className={`px-3 py-2 ${memory.isActive ? '' : 'opacity-50'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`text-xs font-semibold ${heading}`}>{memory.title}</span>
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono ${isDark ? 'border-white/10 text-slate-500' : 'border-slate-200 text-slate-500'}`}>{memory.memoryType}</span>
                            <span className={`text-[9px] ${subtle}`}>{Math.round(memory.confidence * 100)}%</span>
                          </div>
                          <p className={`text-[11px] mt-0.5 ${subtle}`}>{memory.content}</p>
                          <p className={`text-[9px] mt-0.5 ${subtle}`}>{memory.source || 'manual'} · {formatDate(memory.updatedAt)}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={() => toggleMemory(memory)} className={`h-6 px-1.5 rounded border text-[9px] ${btnClass}`}>{memory.isActive ? 'Disable' : 'Enable'}</button>
                          <button type="button" onClick={() => deleteMemory(memory.id)} className="h-6 w-6 rounded border border-rose-500/30 text-rose-400 flex items-center justify-center" aria-label="Delete memory"><Trash2 className="w-3 h-3" /></button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {!memories.length && <div className={`p-6 text-center text-xs ${subtle}`}>No memories yet. Add one or let the assistant remember durable facts automatically.</div>}
                </div>
              </div>
            </div>
          )}

          {pane === 'research' && (
            <div className="space-y-2.5">
              <div className={`rounded-xl border p-3 ${panel}`}>
                <h3 className={`text-xs font-bold ${heading}`}>Live web research</h3>
                <p className={`text-[10px] ${subtle}`}>Searches DuckDuckGo and Wikipedia, fetches pages, summarises with citations and caches results for 6 hours.</p>
                <div className="flex flex-col sm:flex-row gap-2 mt-2">
                  <input value={researchQuery} onChange={(e) => setResearchQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && runResearch()} placeholder="What should I research?" className={`flex-1 h-9 px-2.5 rounded-lg border text-xs ${inputClass}`} />
                  <label className={`flex items-center gap-1.5 text-[10px] ${subtle}`}>
                    <input type="checkbox" checked={researchDeep} onChange={(e) => setResearchDeep(e.target.checked)} /> Deep
                  </label>
                  <button type="button" onClick={runResearch} disabled={researchBusy} className={`h-9 px-3 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 ${btnClass}`}>
                    {researchBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />} Research
                  </button>
                </div>
              </div>
              {researchResult && (
                <div className={`rounded-xl border p-3 ${panel}`}>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={`text-xs font-bold ${heading}`}>{researchResult.query}</h3>
                    <span className={`text-[9px] font-mono ${subtle}`}>{researchResult.fromCache ? 'cached' : 'live'} · {(researchResult.engines || []).join(', ')}</span>
                  </div>
                  <p className={`mt-2 text-[11px] whitespace-pre-wrap ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{researchResult.summary}</p>
                  <div className="mt-2 space-y-1">
                    {(researchResult.sources || []).map((source: any, index: number) => (
                      <a key={source.url} href={source.url} target="_blank" rel="noreferrer" className="flex items-start gap-1.5 text-[10px] text-cyan-400 hover:underline">
                        <span className="font-mono">[{index + 1}]</span>
                        <span className="line-clamp-2">{source.title}</span>
                        <ArrowUpRight className="w-3 h-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {pane === 'documents' && (
            <div className="space-y-2.5">
              <div className={`rounded-xl border p-3 ${panel}`}>
                <h3 className={`text-xs font-bold ${heading}`}>Upload resume or document</h3>
                <p className={`text-[10px] ${subtle}`}>PDF, DOCX, TXT, MD, CSV or JSON up to 10 MB. Text is extracted, compared with verified records and never overwrites data without confirmation.</p>
                <div className="flex flex-col sm:flex-row gap-2 mt-2">
                  <select value={docType} onChange={(e) => setDocType(e.target.value)} className={`h-8 px-2 rounded-lg border text-xs ${inputClass}`}>
                    {['resume', 'certificate', 'project', 'other'].map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                  <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,.md,.csv,.json" onChange={(e) => { const file = e.target.files?.[0]; if (file) void uploadDocument(file); }} className={`flex-1 text-[10px] file:mr-2 file:h-8 file:px-2 file:rounded-lg file:border file:text-[10px] file:font-semibold ${isDark ? 'file:bg-white/5 file:text-slate-200 file:border-white/10' : 'file:bg-white file:text-slate-700 file:border-slate-200'} ${subtle}`} />
                  {documentBusy && <span className={`flex items-center gap-1 text-[10px] ${subtle}`}><Loader2 className="w-3 h-3 animate-spin" /> Parsing…</span>}
                </div>
              </div>

              {documentAnalysis && (
                <div className={`rounded-xl border p-3 ${panel}`}>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={`text-xs font-bold ${heading}`}>{documentAnalysis.document?.filename || documentAnalysis.document?.filename}</h3>
                    <button type="button" onClick={() => setDocumentAnalysis(null)} className={`text-[10px] ${subtle}`}>Close</button>
                  </div>
                  <p className={`mt-1 text-[11px] ${subtle}`}>{documentAnalysis.analysis?.summary}</p>
                  <div className="grid sm:grid-cols-2 gap-2 mt-2 text-[10px]">
                    <div><span className={`font-mono ${subtle}`}>Skills</span><p>{(documentAnalysis.analysis?.skills || []).join(', ') || '—'}</p></div>
                    <div><span className={`font-mono ${subtle}`}>Certifications</span><p>{(documentAnalysis.analysis?.certifications || []).join(', ') || '—'}</p></div>
                    <div><span className={`font-mono ${subtle}`}>Conflicts</span><p className="text-amber-400">{(documentAnalysis.analysis?.conflicts || []).join(' · ') || 'None detected'}</p></div>
                    <div><span className={`font-mono ${subtle}`}>Suggestions</span><p>{(documentAnalysis.analysis?.suggestions || []).join(' · ') || '—'}</p></div>
                  </div>
                </div>
              )}

              <div className={`rounded-xl border overflow-hidden ${panel}`}>
                <div className="max-h-[44vh] overflow-y-auto divide-y divide-white/5">
                  {documents.map((doc) => (
                    <div key={doc.id} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <FileText className={`w-3.5 h-3.5 ${subtle}`} />
                          <span className={`text-xs font-semibold truncate ${heading}`}>{doc.filename}</span>
                          <span className={`px-1.5 py-0.5 rounded border text-[9px] ${isDark ? 'border-white/10 text-slate-500' : 'border-slate-200 text-slate-500'}`}>{doc.doc_type}</span>
                        </div>
                        <p className={`text-[9px] ${subtle}`}>{formatNumber(doc.size_bytes / 1024, 1)} KB · {formatNumber(doc.text_length)} chars · {doc.status} · {formatDate(doc.created_at)}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button type="button" onClick={() => analyzeExisting(doc.id)} className={`h-6 px-1.5 rounded border text-[9px] ${btnClass}`}>Analyze</button>
                        <button type="button" onClick={() => deleteDocument(doc.id)} className="h-6 w-6 rounded border border-rose-500/30 text-rose-400 flex items-center justify-center" aria-label="Delete document"><Trash2 className="w-3 h-3" /></button>
                      </div>
                    </div>
                  ))}
                  {!documents.length && <div className={`p-6 text-center text-xs ${subtle}`}>No documents uploaded yet.</div>}
                </div>
              </div>
            </div>
          )}

          {pane === 'skills' && (
            <div className="grid lg:grid-cols-[280px_1fr] gap-2.5">
              <div className={`rounded-xl border overflow-hidden ${panel}`}>
                <div className="max-h-[58vh] overflow-y-auto divide-y divide-white/5">
                  {skills.map((skill) => (
                    <button
                      key={skill.slug}
                      type="button"
                      onClick={() => { setActiveSkill(skill); setSkillOutput(null); }}
                      className={`w-full text-left px-3 py-2 flex items-start justify-between gap-2 ${activeSkill?.slug === skill.slug ? 'bg-cyan-500/10' : ''}`}
                    >
                      <div className="min-w-0">
                        <div className={`text-xs font-semibold truncate ${heading}`}>{skill.name}</div>
                        <p className={`text-[9px] line-clamp-2 ${subtle}`}>{skill.description}</p>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {skill.tools.slice(0, 3).map((tool) => <span key={tool} className={`px-1 py-0.5 rounded border text-[8px] ${isDark ? 'border-white/10 text-slate-500' : 'border-slate-200 text-slate-500'}`}>{tool}</span>)}
                        </div>
                      </div>
                      <span className={`w-1.5 h-1.5 rounded-full mt-1 shrink-0 ${skill.isActive ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                    </button>
                  ))}
                </div>
              </div>

              <div className={`rounded-xl border p-3 ${panel}`}>
                {activeSkill ? (
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className={`text-sm font-bold ${heading}`}>{activeSkill.name}</h3>
                        <p className={`text-[10px] ${subtle}`}>{activeSkill.slug} · {activeSkill.permissions.join(', ')}</p>
                      </div>
                      <button type="button" onClick={() => saveSkill(activeSkill, { isActive: !activeSkill.isActive })} className={`h-7 px-2 rounded-lg border text-[10px] font-semibold ${activeSkill.isActive ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' : btnClass}`}>
                        {activeSkill.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </div>
                    <textarea
                      defaultValue={activeSkill.instructions || ''}
                      onBlur={(e) => saveSkill(activeSkill, { instructions: e.target.value })}
                      rows={4}
                      className={`w-full px-2 py-1.5 rounded-lg border text-xs resize-y ${inputClass}`}
                      placeholder="Skill instructions"
                    />
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input value={skillInput} onChange={(e) => setSkillInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && runSkill()} placeholder={`Run ${activeSkill.name}…`} className={`flex-1 h-9 px-2.5 rounded-lg border text-xs ${inputClass}`} />
                      <button type="button" onClick={runSkill} disabled={skillBusy || !activeSkill.isActive} className={`h-9 px-3 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 disabled:opacity-40 ${btnClass}`}>
                        {skillBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />} Run
                      </button>
                    </div>
                    {skillOutput && (
                      <div className={`rounded-lg border p-2.5 ${isDark ? 'bg-black/20 border-white/10' : 'bg-white border-slate-200'}`}>
                        <div className={`text-[9px] font-mono mb-1 ${subtle}`}>{skillOutput.providerId} · {skillOutput.model}</div>
                        <p className={`text-[11px] whitespace-pre-wrap ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>{skillOutput.text}</p>
                        {(skillOutput.sources || []).length > 0 && (
                          <div className="mt-1 space-y-0.5">
                            {skillOutput.sources.map((source: any, index: number) => (
                              <a key={source.url} href={source.url} target="_blank" rel="noreferrer" className="block text-[9px] text-cyan-400 hover:underline">[{index + 1}] {source.title}</a>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className={`h-full min-h-[240px] flex flex-col items-center justify-center text-center ${subtle}`}>
                    <FlaskConical className="w-8 h-8 mb-2 opacity-40" />
                    <p className="text-xs">Select a skill to inspect its tools and run it against the real providers.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
