import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api, TOKEN_KEY } from '../lib/api';

export interface ReviewFinding {
  id: string;
  severity: string;
  category: string;
  title: string;
  description: string;
  filePath: string;
  startLine: number | null;
  codeSnippet: string | null;
  suggestion: string | null;
  confidence: string | number;
}

export interface ReviewReport {
  id: string;
  summary: string;
  overallScore: number;
  findingCount: number;
  model: string | null;
  promptTokens: number;
  completionTokens: number;
  reviewStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'NEEDS_CHANGES';
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  findings: ReviewFinding[];
}

export interface ReviewTask {
  id: string;
  prUrl: string;
  repositoryOwner: string;
  repositoryName: string;
  pullRequestNumber: number;
  title: string | null;
  status: string;
  failureReason: string | null;
  createdAt: string;
  reports?: ReviewReport[];
  runs?: AgentRun[];
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
}

export interface AgentEvent {
  sequence: number;
  type: string;
  step: number | null;
  payload: unknown;
  createdAt: string;
}

export interface AgentRun {
  id: string;
  attempt: number;
  status: string;
  currentStep: number;
  maxSteps: number;
  tokensUsed: number;
  errorMessage: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  events: AgentEvent[];
}

export const useWorkspaceStore = defineStore('workspace', () => {
  const user = ref<SessionUser | null>(null);
  const isRegister = ref(false);
  const authLoading = ref(false);
  const taskLoading = ref(false);
  const listLoading = ref(false);
  const detailLoading = ref(false);
  const tasks = ref<ReviewTask[]>([]);
  const selectedTask = ref<ReviewTask | null>(null);
  const authForm = ref({ email: '', password: '', displayName: '' });
  const prUrl = ref('');
  const apiStatus = ref<'checking' | 'connected' | 'degraded' | 'offline'>('checking');
  const apiLatencyMs = ref<number | null>(null);
  let eventSource: EventSource | null = null;

  async function loadTasks(): Promise<void> {
    listLoading.value = true;
    try {
      const { data } = await api.get<{ items: ReviewTask[]; total: number }>('/review-tasks');
      tasks.value = data.items;
    } finally {
      listLoading.value = false;
    }
  }

  async function authenticate(): Promise<void> {
    authLoading.value = true;
    try {
      if (isRegister.value) {
        await api.post('/auth/register', authForm.value);
      }

      const { data } = await api.post<{ accessToken: string; user: SessionUser }>('/auth/login', {
        email: authForm.value.email,
        password: authForm.value.password,
      });

      localStorage.setItem(TOKEN_KEY, data.accessToken);
      user.value = data.user;
      authForm.value.password = '';
      await loadTasks();
    } finally {
      authLoading.value = false;
    }
  }

  async function createReview(): Promise<ReviewTask | null> {
    const value = prUrl.value.trim();
    if (!value) return null;

    taskLoading.value = true;
    selectedTask.value = null;
    try {
      const idempotencyKey = `web-${crypto.randomUUID()}`;
      const { data } = await api.post<ReviewTask>(
        '/review-tasks',
        { prUrl: value },
        { headers: { 'Idempotency-Key': idempotencyKey } },
      );
      prUrl.value = '';
      await loadTasks();
      await openTask(data.id);
      return data;
    } finally {
      taskLoading.value = false;
    }
  }

  async function openTask(id: string): Promise<void> {
    detailLoading.value = true;
    try {
      const { data } = await api.get<ReviewTask>(`/review-tasks/${id}`);
      selectedTask.value = data;
      eventSource?.close();
      const baseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api';
      const token = localStorage.getItem(TOKEN_KEY);
      eventSource = new EventSource(
        `${baseUrl}/review-tasks/${id}/events?access_token=${encodeURIComponent(token ?? '')}`,
      );
      eventSource.onmessage = (event) => {
        const streamTask = JSON.parse(event.data as string) as ReviewTask;
        selectedTask.value = streamTask;
        if (
          streamTask.status === 'SUCCEEDED' ||
          streamTask.status === 'FAILED' ||
          streamTask.status === 'CANCELLED'
        ) {
          eventSource?.close();
          eventSource = null;
        }
      };
    } finally {
      detailLoading.value = false;
    }
  }

  async function reviewReport(
    reportId: string,
    status: 'APPROVED' | 'REJECTED' | 'NEEDS_CHANGES',
    note?: string,
  ): Promise<void> {
    await api.patch(`/review-tasks/reports/${reportId}/review`, { status, note });
    if (selectedTask.value) await openTask(selectedTask.value.id);
  }

  function logout(): void {
    eventSource?.close();
    eventSource = null;
    localStorage.removeItem(TOKEN_KEY);
    user.value = null;
    tasks.value = [];
    selectedTask.value = null;
  }

  async function restoreSession(): Promise<void> {
    await loadApiStatus();
    if (!localStorage.getItem(TOKEN_KEY)) return;

    try {
      const { data } = await api.get<SessionUser>('/auth/me');
      user.value = data;
      await loadTasks();
    } catch {
      logout();
    }
  }

  async function loadApiStatus(): Promise<void> {
    apiStatus.value = 'checking';
    const startedAt = performance.now();
    try {
      await api.get('/health/live');
      apiLatencyMs.value = Math.round(performance.now() - startedAt);
      apiStatus.value = 'connected';
    } catch {
      apiLatencyMs.value = null;
      apiStatus.value = 'offline';
    }
  }

  return {
    user,
    isRegister,
    authLoading,
    taskLoading,
    listLoading,
    detailLoading,
    tasks,
    selectedTask,
    authForm,
    prUrl,
    apiStatus,
    apiLatencyMs,
    loadTasks,
    authenticate,
    createReview,
    openTask,
    logout,
    restoreSession,
    loadApiStatus,
    reviewReport,
  };
});
