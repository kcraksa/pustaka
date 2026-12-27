'use client'
import '@xyflow/react/dist/style.css'
import { Background, BaseEdge, Controls, Handle, MarkerType, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type EdgeProps, type Node } from '@xyflow/react'
import { useEffect, useState } from 'react'

export type DNode = { id: string; kind: string; tone?: string; title: string; sub?: string; note?: string; behind?: boolean; lit?: boolean; first?: boolean }
export type DEdge = { id: string; from: string; to: string; dashed?: boolean; label?: string }
type Data = DNode & { on: boolean; pick: (id: string) => void }

function Box({ data: d }: { data: Data }) {
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <button type="button" className={`node nopan${d.behind ? ' behind' : ''}${d.lit ? ' lit' : ''}${d.on ? ' on' : ''}`} aria-pressed={d.on} data-tone={d.tone} style={{ height: heightOf(d) }} onClick={() => d.pick(d.id)}>
        <span className="kind">{d.kind}{d.behind && ' · Background'}</span>
        <strong>{d.title}</strong>
        {d.sub && <span className="tech">{d.sub}</span>}
        {d.note && <span className="tag warn" style={{ whiteSpace: 'normal' }}>{d.note}</span>}
      </button>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </>
  )
}
const nodeTypes = { box: Box }

type Point = { x: number; y: number }
type Route = { points: Point[]; label?: Point }
/** Garis mengikuti rute ELK, supaya tidak menembus kotak lain dan garis bolak-balik tidak bertumpuk. */
function Routed({ id, data, label, markerEnd, style, interactionWidth }: EdgeProps) {
  const { points, label: at } = data as Route
  const mid = at ?? points[Math.floor(points.length / 2)]
  return <BaseEdge id={id} path={points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('')} label={label} labelX={mid.x} labelY={mid.y} markerEnd={markerEnd} style={style} interactionWidth={interactionWidth} />
}
const edgeTypes = { routed: Routed }

// ELK besar (±1,5 MB); dimuat saat diagram pertama kali dibutuhkan.
let elk: Promise<{ layout: (g: any) => Promise<any> }> | undefined
const getElk = () => (elk ??= import('elkjs/lib/elk.bundled.js').then((m) => new m.default()))

const heightOf = (n: DNode) => 34 + Math.ceil((n.kind.length + (n.behind ? 14 : 0)) / 36) * 15 - 15 + Math.ceil(n.title.length / 25) * 17 + (n.sub ? Math.ceil(n.sub.length / 25) * 16 : 0) + (n.note ? 28 : 0) + 4

function Canvas({ nodes, edges, selected, onSelect, onEdge, label }: Props) {
  const [placed, setPlaced] = useState<{ nodes: Map<string, Point>; edges: Map<string, Route> }>()
  const { fitView } = useReactFlow()
  const shape = JSON.stringify([nodes.map((n) => [n.id, heightOf(n)]), edges.map((e) => [e.from, e.to])])
  useEffect(() => {
    let live = true
    void getElk().then((e) => e.layout({
      id: 'root', layoutOptions: { 'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.layered.spacing.nodeNodeBetweenLayers': '60', 'elk.spacing.nodeNode': '18', 'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES', 'elk.separateConnectedComponents': 'false', 'elk.edgeRouting': 'ORTHOGONAL', 'elk.layered.spacing.edgeNodeBetweenLayers': '20' },
      children: nodes.map((n) => ({ id: n.id, width: 210, height: heightOf(n), ...(n.first && { layoutOptions: { 'elk.layered.layering.layerConstraint': 'FIRST' } }) })),
      edges: edges.map((x) => ({ id: x.id, sources: [x.from], targets: [x.to], ...(x.label && { labels: [{ text: x.label, width: x.label.length * 7 + 8, height: 18 }] }) })),
    })).then((g) => {
      if (!live) return
      setPlaced({
        nodes: new Map(g.children.map((c: any) => [c.id, { x: c.x, y: c.y }])),
        edges: new Map(g.edges.map((x: any) => {
          const r = x.sections[0], l = x.labels?.[0]
          return [x.id, { points: [r.startPoint, ...(r.bendPoints ?? []), r.endPoint], label: l && { x: l.x + l.width / 2, y: l.y + l.height / 2 } }]
        })),
      })
      requestAnimationFrame(() => void fitView({ padding: '24px', maxZoom: 1, minZoom: 0.45 }))
    })
    return () => { live = false }
  }, [shape]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!placed) return <p className="quiet" style={{ padding: '.75rem' }}>Loading…</p>
  return (
    <ReactFlow
      aria-label={label} nodeTypes={nodeTypes} edgeTypes={edgeTypes} minZoom={0.1} fitView fitViewOptions={{ padding: '24px', maxZoom: 1, minZoom: 0.45 }} nodesDraggable={false} nodesFocusable={false} edgesFocusable={!!onEdge} nodesConnectable={false} proOptions={{ hideAttribution: false }}
      nodes={nodes.filter((n) => placed.nodes.has(n.id)).map((n): Node => ({ id: n.id, type: 'box', position: placed.nodes.get(n.id)!, data: { ...n, on: n.id === selected, pick: onSelect } }))}
      edges={edges.filter((e) => placed.edges.has(e.id)).map((e): Edge => ({ id: e.id, type: 'routed', data: placed.edges.get(e.id), source: e.from, target: e.to, label: e.label, interactionWidth: 24, markerEnd: { type: MarkerType.ArrowClosed, color: '#5c656d' }, style: { stroke: '#5c656d', strokeWidth: 1.4, strokeDasharray: e.dashed ? '6 4' : undefined }, ariaLabel: e.label }))}
      onEdgeClick={(_, e) => onEdge?.(e.id)}
      onSelectionChange={onEdge ? ({ edges: s }) => { if (s[0]) onEdge(s[0].id) } : undefined}
    >
      <Background gap={24} color="#e4e5e1" /><Controls showInteractive={false} />
    </ReactFlow>
  )
}

type Props = { nodes: DNode[]; edges: DEdge[]; selected?: string; onSelect: (id: string) => void; onEdge?: (id: string) => void; label: string }
export function Diagram(p: Props) {
  if (!p.nodes.length) return <p className="quiet" style={{ padding: '.75rem' }}>Nothing to show yet.</p>
  return <div className="diagram"><ReactFlowProvider><Canvas {...p} /></ReactFlowProvider></div>
}
