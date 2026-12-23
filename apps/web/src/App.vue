<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { ElMessage } from 'element-plus';
import { getApiError } from './lib/api';
import { useWorkspaceStore } from './stores/workspace.store';

const workspace = useWorkspaceStore();
const {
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
} = storeToRefs(workspace);

const succeededCount = computed(
  () => tasks.value.filter((task) => task.status === 'SUCCEEDED').length,
);
const runningCount = computed(
  () => tasks.value.filter((task) => task.status === 'RUNNING' || task.status === 'QUEUED').length,
);
const findingCount = computed(() =>
  tasks.value.reduce((total, task) => total + (task.reports?.[0]?.findingCount ?? 0), 0),
);

function showError(error: unknown) {
  ElMessage.error(getApiError(error));
}

async function loadTasks() {
  try {
    await workspace.loadTasks();
  } catch (error) {
    showError(error);
  }
}

async function authenticate() {
  try {
    await workspace.authenticate();
  } catch (error) {
    showError(error);
  }
}

async function createReview() {
  try {
    const data = await workspace.createReview();
    if (data) {
      ElMessage.success(data.status === 'SUCCEEDED' ? '审核完成' : '任务已创建，请查看状态');
    }
  } catch (error) {
    showError(error);
  }
}

async function openTask(id: string) {
  try {
    await workspace.openTask(id);
  } catch (error) {
    showError(error);
  }
}

function logout() {
  workspace.logout();
}

function statusType(status: string): 'success' | 'danger' | 'warning' | 'info' {
  if (status === 'SUCCEEDED') return 'success';
  if (status === 'FAILED') return 'danger';
  if (status === 'RUNNING' || status === 'QUEUED') return 'warning';
  return 'info';
}

function severityType(severity: string): 'danger' | 'warning' | 'info' | 'success' {
  if (severity === 'CRITICAL' || severity === 'HIGH') return 'danger';
  if (severity === 'MEDIUM') return 'warning';
  if (severity === 'LOW') return 'info';
  return 'success';
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value),
  );
}

const reviewStatus = ref<'APPROVED' | 'REJECTED' | 'NEEDS_CHANGES'>('APPROVED');
const reviewNote = ref('');
let taskPollTimer: number | null = null;

onMounted(() => {
  void workspace.restoreSession();
  taskPollTimer = window.setInterval(() => {
    if (workspace.user) {
      void loadTasks();
      if (workspace.selectedTask) void openTask(workspace.selectedTask.id);
    }
  }, 3000);
});

onUnmounted(() => {
  if (taskPollTimer !== null) window.clearInterval(taskPollTimer);
});

async function submitReview(reportId: string) {
  try {
    await workspace.reviewReport(reportId, reviewStatus.value, reviewNote.value || undefined);
    ElMessage.success('人工复核已保存');
  } catch (error) {
    showError(error);
  }
}
</script>

<template>
  <main v-if="!user" class="auth-layout">
    <section class="auth-story">
      <div class="brand-mark">PR</div>
      <p class="eyebrow">ENGINEERING REVIEW WORKSPACE</p>
      <h1>Ship safer code,<br />one pull request at a time.</h1>
      <p class="story-copy">
        PR Sentinel reads GitHub changes, checks common risk patterns, and turns findings into a
        review report you can inspect.
      </p>
      <div class="story-points">
        <span><i>01</i> GitHub PR context</span><span><i>02</i> Structured findings</span
        ><span><i>03</i> Traceable review runs</span>
      </div>
    </section>
    <section class="auth-card">
      <div class="mobile-brand"><span class="brand-mark">PR</span> PR Sentinel</div>
      <p class="eyebrow">YOUR REVIEW WORKSPACE</p>
      <h2>{{ isRegister ? 'Create your account' : 'Welcome back' }}</h2>
      <p class="muted">
        {{ isRegister ? 'Start reviewing pull requests.' : 'Sign in to continue.' }}
      </p>
      <el-form class="auth-form" @submit.prevent="authenticate">
        <el-form-item v-if="isRegister" label="Display name">
          <el-input v-model="authForm.displayName" placeholder="Your name" autocomplete="name" />
        </el-form-item>
        <el-form-item label="Email">
          <el-input v-model="authForm.email" placeholder="you@example.com" autocomplete="email" />
        </el-form-item>
        <el-form-item label="Password">
          <el-input
            v-model="authForm.password"
            type="password"
            show-password
            :autocomplete="isRegister ? 'new-password' : 'current-password'"
            placeholder="At least 8 characters"
            @keyup.enter="authenticate"
          />
        </el-form-item>
        <el-button
          class="primary-button full-button"
          type="primary"
          :loading="authLoading"
          @click="authenticate"
        >
          {{ isRegister ? 'Create account' : 'Sign in' }}
        </el-button>
      </el-form>
      <p class="auth-switch">
        {{ isRegister ? 'Already have an account?' : 'New to PR Sentinel?' }}
        <button type="button" @click="isRegister = !isRegister">
          {{ isRegister ? 'Sign in' : 'Create account' }}
        </button>
      </p>
      <p class="privacy-note">Your password is hashed before it is stored.</p>
    </section>
  </main>

  <main v-else class="app-shell">
    <aside class="sidebar">
      <div class="brand"><span class="brand-mark">PR</span><span>PR Sentinel</span></div>
      <div class="workspace-label">WORKSPACE</div>
      <button class="nav-item active"><span class="nav-icon">▦</span> Reviews</button>
      <div class="sidebar-bottom">
        <div class="sidebar-note">
          <span class="note-dot" />
          <div><strong>Review engine</strong><small>Configured per API environment</small></div>
        </div>
        <div class="user-profile">
          <div class="avatar">{{ user.displayName.slice(0, 1).toUpperCase() }}</div>
          <div class="user-copy">
            <strong>{{ user.displayName }}</strong
            ><small>{{ user.email }}</small>
          </div>
          <el-button text @click="logout">Log out</el-button>
        </div>
      </div>
    </aside>

    <section class="main-area">
      <header class="topbar">
        <div>
          <span class="breadcrumb-muted">Workspace</span
          ><span class="breadcrumb-sep">/</span> Reviews
        </div>
        <div class="topbar-right">
          <span class="online-dot" :class="apiStatus" />
          <template v-if="apiStatus === 'connected'">
            API healthy <span v-if="apiLatencyMs !== null">· {{ apiLatencyMs }} ms</span>
          </template>
          <template v-else-if="apiStatus === 'checking'">Checking API</template>
          <template v-else>API offline</template>
        </div>
      </header>
      <div class="content-wrap">
        <section class="page-heading">
          <div>
            <p class="eyebrow">PULL REQUEST INTELLIGENCE</p>
            <h1>Code reviews</h1>
            <p class="muted">Track your reviews and surface issues before they reach production.</p>
          </div>
          <div class="heading-count">
            <strong>{{ tasks.length }}</strong>
            <span
              >{{ succeededCount }} completed · {{ runningCount }} running ·
              {{ findingCount }} findings</span
            >
          </div>
        </section>

        <section class="create-card">
          <div class="create-icon">＋</div>
          <div class="create-copy">
            <h2>Review a pull request</h2>
            <p>Paste a public GitHub pull request URL to begin.</p>
          </div>
          <div class="create-form">
            <el-input
              v-model="prUrl"
              placeholder="https://github.com/owner/repository/pull/123"
              @keyup.enter="createReview"
            /><el-button
              type="primary"
              class="primary-button"
              :loading="taskLoading"
              @click="createReview"
            >
              Start review <span class="button-arrow">→</span>
            </el-button>
          </div>
          <p class="create-hint">
            Private repositories require a GitHub token configured on the API server.
          </p>
        </section>

        <div class="section-heading">
          <div>
            <h2>Recent reviews</h2>
            <p>Your latest pull request analysis runs</p>
          </div>
          <el-button text @click="loadTasks">Refresh ↻</el-button>
        </div>
        <section v-loading="listLoading" class="task-card">
          <div v-if="tasks.length" class="task-table-wrap">
            <table class="task-table">
              <thead>
                <tr>
                  <th>Pull request</th>
                  <th>Status</th>
                  <th>Findings</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="task in tasks"
                  :key="task.id"
                  class="task-row"
                  @click="openTask(task.id)"
                >
                  <td>
                    <div class="pr-title">
                      {{
                        task.title ||
                        `${task.repositoryOwner}/${task.repositoryName} #${task.pullRequestNumber}`
                      }}
                    </div>
                    <div class="repo-name">
                      {{ task.repositoryOwner }}/{{ task.repositoryName }} <span>·</span> #{{
                        task.pullRequestNumber
                      }}
                    </div>
                  </td>
                  <td>
                    <el-tag :type="statusType(task.status)" effect="light" round>
                      {{ task.status }}
                    </el-tag>
                  </td>
                  <td>
                    <span class="finding-count">{{ task.reports?.[0]?.findingCount ?? '—' }}</span>
                  </td>
                  <td class="date-cell">{{ formatDate(task.createdAt) }}</td>
                  <td class="open-cell">→</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="empty-state">
            <div class="empty-illustration">⌘</div>
            <h3>No reviews yet</h3>
            <p>Paste a GitHub pull request URL above to create your first review.</p>
          </div>
        </section>

        <section v-if="selectedTask" v-loading="detailLoading" class="detail-card">
          <div class="detail-topline">
            <div>
              <p class="eyebrow">REVIEW DETAIL</p>
              <h2>
                {{
                  selectedTask.title ||
                  `${selectedTask.repositoryOwner}/${selectedTask.repositoryName} #${selectedTask.pullRequestNumber}`
                }}
              </h2>
              <a :href="selectedTask.prUrl" target="_blank" rel="noreferrer"
                >{{ selectedTask.prUrl }} ↗</a
              >
            </div>
            <el-tag :type="statusType(selectedTask.status)" effect="light" round>
              {{ selectedTask.status }}
            </el-tag>
          </div>
          <el-alert
            v-if="selectedTask.failureReason"
            :title="selectedTask.failureReason"
            type="error"
            :closable="false"
            show-icon
          />
          <template v-for="report in selectedTask.reports" :key="report.id">
            <div class="report-summary">
              <div class="score-block">
                <strong>{{ report.overallScore }}</strong
                ><span>QUALITY SCORE</span>
              </div>
              <div class="summary-copy">
                <div class="summary-meta">
                  <span>{{ report.findingCount }} findings</span><span class="meta-dot">·</span
                  ><span>Engine: {{ report.model || 'unknown' }}</span>
                </div>
                <p>{{ report.summary }}</p>
              </div>
            </div>
            <div class="review-controls">
              <div>
                <strong>人工复核</strong>
                <span
                  >状态：{{ report.reviewStatus
                  }}<template v-if="report.reviewedAt">
                    · {{ formatDate(report.reviewedAt) }}</template
                  ></span
                >
              </div>
              <el-radio-group v-model="reviewStatus" size="small">
                <el-radio-button value="APPROVED">通过</el-radio-button>
                <el-radio-button value="NEEDS_CHANGES">需修改</el-radio-button>
                <el-radio-button value="REJECTED">驳回</el-radio-button>
              </el-radio-group>
              <el-input v-model="reviewNote" placeholder="复核说明（可选）" maxlength="5000" />
              <el-button size="small" type="primary" @click="submitReview(report.id)"
                >保存复核</el-button
              >
            </div>
            <div v-if="selectedTask.runs?.[0]" class="trace-panel">
              <div class="trace-head">
                <strong>Agent step trace</strong>
                <span
                  >步骤 {{ selectedTask.runs[0].currentStep }}/{{ selectedTask.runs[0].maxSteps }} ·
                  Tokens {{ selectedTask.runs[0].tokensUsed }}</span
                >
              </div>
              <div
                v-for="event in selectedTask.runs[0].events"
                :key="event.sequence"
                class="trace-event"
              >
                <span>{{ event.sequence }}</span
                ><code>{{ event.type }}</code>
                <small v-if="event.step !== null">Step {{ event.step }}</small>
              </div>
            </div>
            <div class="finding-list">
              <div v-if="!report.findings.length" class="no-findings">
                No findings from this review run.
              </div>
              <article v-for="finding in report.findings" :key="finding.id" class="finding-item">
                <div class="finding-head">
                  <el-tag :type="severityType(finding.severity)" effect="light" size="small">
                    {{ finding.severity }} </el-tag
                  ><span class="category-label">{{ finding.category }}</span
                  ><span class="finding-location"
                    >{{ finding.filePath
                    }}<template v-if="finding.startLine"> : {{ finding.startLine }}</template></span
                  >
                </div>
                <h3>{{ finding.title }}</h3>
                <p>{{ finding.description }}</p>
                <pre
                  v-if="finding.codeSnippet"
                  class="code-snippet"
                ><code>{{ finding.codeSnippet }}</code></pre>
                <div v-if="finding.suggestion" class="suggestion">
                  <strong>Suggestion</strong><span>{{ finding.suggestion }}</span>
                </div>
              </article>
            </div>
          </template>
          <div
            v-if="!selectedTask.reports?.length && selectedTask.status === 'SUCCEEDED'"
            class="no-findings"
          >
            Review finished without a saved report.
          </div>
        </section>
        <footer class="page-footer">
          PR Sentinel <span>·</span> AI-assisted review, human-owned decisions.
        </footer>
      </div>
    </section>
  </main>
</template>
