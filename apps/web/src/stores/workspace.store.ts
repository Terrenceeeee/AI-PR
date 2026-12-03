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
}

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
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
      const { data } = await api.post<ReviewTask>('/review-tasks', { prUrl: value });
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
    } finally {
      detailLoading.value = false;
    }
  }

  function logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    user.value = null;
    tasks.value = [];
    selectedTask.value = null;
  }

  async function restoreSession(): Promise<void> {
    if (!localStorage.getItem(TOKEN_KEY)) return;

    try {
      const { data } = await api.get<SessionUser>('/auth/me');
      user.value = data;
      await loadTasks();
    } catch {
      logout();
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
    loadTasks,
    authenticate,
    createReview,
    openTask,
    logout,
    restoreSession,
  };
});
