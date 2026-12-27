export type FlowStatus = 'Draft' | 'Frontend checked' | 'Fully checked' | 'Recheck needed'
export const FLOW_STATUSES: FlowStatus[] = ['Draft', 'Frontend checked', 'Fully checked', 'Recheck needed']

type Checked = { feCheckedAt: Date | null; feStale: boolean; beCheckedAt: Date | null; beStale: boolean }

export function flowStatus(f: Checked): FlowStatus {
  if (!f.feCheckedAt) return 'Draft'
  if (f.feStale || (f.beCheckedAt && f.beStale)) return 'Recheck needed'
  return f.beCheckedAt ? 'Fully checked' : 'Frontend checked'
}
