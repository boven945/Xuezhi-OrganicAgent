<script setup lang="ts">
/**
 * 后端健康状态条。
 *
 * ## 为什么值得单独一个组件
 *
 * 本机实测发现 RDKit 被应用控制策略拦截，此时服务仍能启动但
 * `chem: ready=false`。**如实展示这一点比让用户以为"全好"更重要**——
 * 否则学生会发现分子解析不能用，却不知道原因。
 */
import { computed } from 'vue'

import type { useHealthStore } from '../stores'

const props = withDefaults(defineProps<{
  health: ReturnType<typeof useHealthStore>
  showDetails?: boolean
}>(), {
  showDetails: true,
})

const badge = computed(() => {
  if (props.health.reachable === false) return { text: '后端未连接', cls: 'err' }
  switch (props.health.status) {
    // **取值必须与后端实际返回的一致**（见 types/api.ts HealthResponse）。
    // 后端产出 `ok` / `degraded` / `not_ready`。
    // 实测踩过：原先这里写 `healthy`，而后端从不返回它——
    // 一切正常时反而落到 default 显示「检查中」，状态灯永远不熄。
    case 'ok':
      // **`ok` 只说明「组件都构造成功」，不保证「每项实测可用」**。
      // 本项目当天连踩四次「health 说就绪、实际不可用」，故这里额外查
      // `*_verified`（后端真做过一次合成/检索/连接的实测证据）。
      // 报「实测未通过」而不是继续说「服务正常」——
      // 与本组件既有原则一致：**如实展示比让人以为全好更重要**。
      if (props.health.hasUnverifiedCapability) {
        return { text: '部分能力实测未通过', cls: 'warn' }
      }
      return { text: '服务正常', cls: 'ok' }
    case 'degraded':
      if (props.health.isLocalKnowledgeMode) {
        return { text: '本地知识模式', cls: 'ok' }
      }
      return { text: '部分降级', cls: 'warn' }
    case 'not_ready':
    case 'unhealthy':
      return { text: '服务异常', cls: 'err' }
    default:
      // **未知取值不静默显示「检查中」**：那会被误读成"还在加载"，
      // 于是真的坏了也不报警。改为显式暴露原值，便于一眼看出契约又变了。
      return { text: `未知状态(${props.health.status})`, cls: 'err' }
  }
})

/**
 * 列出「配置说启用但实测未通过」的能力。
 *
 * **刻意同时显示两态**（配置态与实测态）——
 * 只说「实测未通过」会让人以为是 bug，
 * 两者并列才看得出「配置开了，但实际没通」。
 */
const unverified = computed(() => {
  const speech = props.health.component('speech')
  const rag = props.health.component('rag')
  const out: { name: string; configured: boolean; reason: string }[] = []
  if (speech?.caps?.tts === true && !props.health.ttsVerified) {
    out.push({ name: '语音合成', configured: true, reason: speech.detail || '实测未通过' })
  }
  if (speech?.caps?.fay === true && !props.health.fayVerified) {
    out.push({ name: '数字人推送', configured: true, reason: speech.detail || '实测未通过' })
  }
  if (rag !== undefined && !props.health.ragVerified) {
    out.push({ name: '知识检索', configured: true, reason: rag.detail || '实测未通过' })
  }
  return out
})
</script>

<template>
  <div class="health" :data-status="badge.cls">
    <span class="health__dot" aria-hidden="true" />
    <span class="health__text">{{ badge.text }}</span>

    <!-- 实测未通过的能力：**ready=true 但实测失败**，组件列表里看不出来，
         故单独一段。默认折叠，避免干扰正常演示。 -->
    <details v-if="showDetails && unverified.length > 0" class="health__detail">
      <summary class="health__summary">实测未通过 {{ unverified.length }} 项</summary>
      <ul class="health__list">
        <li v-for="u in unverified" :key="u.name" class="health__item">
          <span class="health__name">{{ u.name }}</span>
          <span class="health__state err">实测未通过</span>
          <span class="health__reason">{{ u.reason }}</span>
        </li>
      </ul>
    </details>

    <details v-if="showDetails && health.components.length > 0" class="health__detail">
      <summary class="health__summary">组件</summary>
      <ul class="health__list">
        <li v-for="c in health.components" :key="c.name" class="health__item">
          <span class="health__name">{{ c.name }}</span>
          <span class="health__state" :class="c.ready ? 'ok' : 'err'">
            {{ c.ready ? '可用' : '不可用' }}
          </span>
          <span v-if="!c.ready" class="health__reason">{{ c.detail }}</span>
        </li>
      </ul>
    </details>
  </div>
</template>

<style scoped>
.health {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  font-size: 0.75rem;
  color: var(--text-secondary);
  padding: 0.25rem 0.5rem;
  border: 1px solid var(--border);
  border-radius: 0.25rem;
  background: var(--surface-2);
}

.health__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--text-muted);
  flex-shrink: 0;
}

.health[data-status='ok'] .health__dot {
  background: var(--success);
}
.health[data-status='warn'] .health__dot {
  background: var(--warning);
}
.health[data-status='err'] .health__dot {
  background: var(--danger);
}

.health__detail {
  margin-left: 0.25rem;
}

.health__summary {
  cursor: pointer;
  color: var(--text-muted);
  font-size: 0.6875rem;
}

.health__list {
  list-style: none;
  margin: 0.375rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.1875rem;
  position: absolute;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 0.25rem;
  padding: 0.5rem;
  min-width: 14rem;
  z-index: 20;
  box-shadow: 0 4px 12px rgb(0 0 0 / 12%);
}

.health__item {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  font-size: 0.6875rem;
}

.health__name {
  font-family: var(--font-mono);
  color: var(--text);
  min-width: 2.5rem;
}

.health__state.ok {
  color: var(--success);
}
.health__state.err {
  color: var(--danger);
}

.health__reason {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 0.625rem;
}
</style>
