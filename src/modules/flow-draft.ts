import type { FlowDraft } from '@/components/flow-editor'
import type { FlowDetail } from './flows'

/** Isi awal form flow. addScreen ditaruh sebagai langkah terakhir bila belum ada di flow itu. */
export function flowDraft(f: FlowDetail, addScreen?: number): FlowDraft {
  const steps = f.steps.map((s) => ({ key: String(s.id), screenId: s.screenId as number | null, label: s.label, markerIds: s.markers.map((m) => m.markerId).filter((id) => s.screen.markers.some((m) => m.id === id)) }))
  if (addScreen && !steps.some((s) => s.screenId === addScreen)) steps.push({ key: 'baru-0', screenId: addScreen, label: null, markerIds: [] })
  return {
    id: f.id, version: f.version, appId: f.appId, data: { name: f.name, moduleId: f.moduleId, goal: f.goal, startCondition: f.startCondition, endCondition: f.endCondition },
    roles: f.roles.map((r) => ({ appRoleId: r.appRoleId, access: r.access })), steps,
    branches: f.steps.flatMap((s) => s.branches.map((b) => ({ from: String(s.id), to: b.toStepId ? String(b.toStepId) : null, conditionText: b.conditionText, resultText: b.resultText }))),
  }
}
