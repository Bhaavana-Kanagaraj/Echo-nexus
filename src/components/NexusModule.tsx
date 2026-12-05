import { useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { FileText, Network, X } from 'lucide-react';
import type { GraphEdgeRecord, GraphNodeRecord, VaultDocument } from '../types/echo.ts';

interface NexusModuleProps {
  graphNodes: GraphNodeRecord[];
  graphEdges: GraphEdgeRecord[];
  documents: VaultDocument[];
  onInspectDocument: (doc: VaultDocument) => void;
}

interface CustomNodeData extends Record<string, unknown> {
  label: string;
  nodeType: GraphNodeRecord['nodeType'];
  projectName: string;
  summary: string;
  documentId: string;
}

const NODE_STYLE: Record<
  GraphNodeRecord['nodeType'],
  { border: string; typeText: string; label: string }
> = {
  project: { border: 'border-violet-500/70', typeText: 'text-violet-300', label: 'Project' },
  document: { border: 'border-sky-400/60', typeText: 'text-sky-300', label: 'Document' },
  decision: { border: 'border-indigo-400/60', typeText: 'text-indigo-300', label: 'Decision' },
  incident: { border: 'border-amber-400/60', typeText: 'text-amber-300', label: 'Incident' },
  solution: { border: 'border-emerald-400/60', typeText: 'text-emerald-300', label: 'Solution' },
};

function EchoGraphNode({ data, selected }: NodeProps<Node<CustomNodeData>>) {
  const style = NODE_STYLE[data.nodeType] || NODE_STYLE.document;
  return (
    <div
      className={`w-[220px] px-3.5 py-2.5 rounded-xl bg-[#0D1326] border transition-colors ${
        selected ? 'border-violet-400 ring-2 ring-violet-500/30' : style.border
      }`}
    >
      <Handle type="target" position={Position.Top} className="!bg-violet-400 !w-2 !h-2 !border-0" />
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-1">
        <span className={style.typeText}>{style.label}</span>
        {data.projectName && <span className="truncate">{data.projectName}</span>}
      </div>
      <p className="text-xs font-medium text-white line-clamp-2 leading-snug">{data.label}</p>
      <Handle type="source" position={Position.Bottom} className="!bg-violet-400 !w-2 !h-2 !border-0" />
    </div>
  );
}

const nodeTypes = {
  echoNode: EchoGraphNode,
};

export function NexusModule({
  graphNodes,
  graphEdges,
  documents,
  onInspectDocument,
}: NexusModuleProps) {
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [selectedNode, setSelectedNode] = useState<GraphNodeRecord | null>(null);

  const projects = useMemo(() => {
    return ['ALL', ...Array.from(new Set(graphNodes.map((n) => n.projectName).filter(Boolean))).sort()];
  }, [graphNodes]);

  const { flowNodes, flowEdges } = useMemo(() => {
    const visibleNodes = graphNodes.filter(
      (n) => projectFilter === 'ALL' || n.projectName === projectFilter,
    );
    const visibleIds = new Set(visibleNodes.map((n) => n.id));

    // Deterministic layered layout by nodeType
    const tierOrder: GraphNodeRecord['nodeType'][] = [
      'project',
      'document',
      'incident',
      'solution',
      'decision',
    ];
    const buckets = new Map<GraphNodeRecord['nodeType'], GraphNodeRecord[]>();
    for (const t of tierOrder) buckets.set(t, []);
    for (const n of visibleNodes) {
      const arr = buckets.get(n.nodeType) || [];
      arr.push(n);
      buckets.set(n.nodeType, arr);
    }

    const rfNodes: Node<CustomNodeData>[] = [];
    tierOrder.forEach((tier, rowIdx) => {
      const items = buckets.get(tier) || [];
      const rowWidth = items.length * 260;
      const startX = -rowWidth / 2 + 130;
      items.forEach((n, colIdx) => {
        rfNodes.push({
          id: n.id,
          type: 'echoNode',
          position: {
            x: startX + colIdx * 260,
            y: rowIdx * 145,
          },
          data: {
            label: n.label,
            nodeType: n.nodeType,
            projectName: n.projectName,
            summary: n.summary,
            documentId: n.documentId,
          },
        });
      });
    });

    const rfEdges: Edge[] = graphEdges
      .filter((e) => visibleIds.has(e.sourceNodeId) && visibleIds.has(e.targetNodeId))
      .map((e) => {
        const isRadar = e.relationship === 'echo_radar_match';
        return {
          id: e.id,
          source: e.sourceNodeId,
          target: e.targetNodeId,
          label: e.relationship.replace(/_/g, ' '),
          animated: isRadar,
          style: {
            stroke: isRadar ? '#8B5CF6' : 'rgba(148, 163, 184, 0.35)',
            strokeWidth: isRadar ? 2.2 : 1.2,
          },
          labelStyle: {
            fill: isRadar ? '#DDD6FE' : '#94A3B8',
            fontSize: 10,
          },
          labelBgStyle: {
            fill: '#070B16',
            fillOpacity: 0.85,
          },
        };
      });

    return { flowNodes: rfNodes, flowEdges: rfEdges };
  }, [graphNodes, graphEdges, projectFilter]);

  const connectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return graphEdges.filter(
      (e) => e.sourceNodeId === selectedNode.id || e.targetNodeId === selectedNode.id,
    );
  }, [selectedNode, graphEdges]);

  function openSourceDocument(documentId: string) {
    const found = documents.find((d) => d.id === documentId);
    if (found) onInspectDocument(found);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Echo Nexus</h1>
          <p className="text-sm text-slate-400">
            Interactive knowledge graph constructed from stored projects, documents, incidents,
            solutions, decisions, and Echo Radar links.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0D1326] border border-white/10 self-start overflow-x-auto">
          {projects.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                setProjectFilter(p);
                setSelectedNode(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                projectFilter === p ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {p === 'ALL' ? 'All Projects' : p}
            </button>
          ))}
        </div>
      </div>

      {graphNodes.length === 0 ? (
        <div className="p-12 rounded-xl bg-[#0D1326] border border-white/10 text-center space-y-2">
          <Network className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-medium text-white">No stored knowledge relationships yet</p>
          <p className="text-xs text-slate-400">
            Ingest documents in Echo Vault to build your interactive knowledge graph.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-4">
          <div
            className={`${
              selectedNode ? 'lg:col-span-8' : 'lg:col-span-12'
            } h-[calc(100vh-230px)] min-h-[520px] rounded-xl bg-[#070B16] border border-white/10 overflow-hidden`}
          >
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={nodeTypes}
              fitView
              onNodeClick={(_event, node) => {
                const match = graphNodes.find((gn) => gn.id === node.id) || null;
                setSelectedNode(match);
              }}
            >
              <Background color="rgba(148, 163, 184, 0.12)" gap={24} />
              <Controls />
              <MiniMap
                nodeColor={(n) => {
                  const t = (n.data as CustomNodeData | undefined)?.nodeType;
                  if (t === 'project') return '#8B5CF6';
                  if (t === 'incident') return '#F59E0B';
                  if (t === 'solution') return '#10B981';
                  if (t === 'decision') return '#6366F1';
                  return '#38BDF8';
                }}
                maskColor="rgba(7, 11, 22, 0.7)"
              />
            </ReactFlow>
          </div>

          {selectedNode && (
            <div className="lg:col-span-4 p-5 rounded-xl bg-[#0D1326] border border-white/10 space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
                  <div className="space-y-1">
                    <p className="text-xs text-violet-300 capitalize">
                      {selectedNode.nodeType} · {selectedNode.projectName || 'Workspace'}
                    </p>
                    <h2 className="text-base font-semibold text-white">{selectedNode.label}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedNode(null)}
                    aria-label="Close node details"
                    className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {selectedNode.summary && (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-slate-400">Summary</p>
                    <p className="text-xs text-slate-200 leading-relaxed">{selectedNode.summary}</p>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-400">
                    Connected Relationships ({connectedEdges.length})
                  </p>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {connectedEdges.map((edge) => {
                      const otherId =
                        edge.sourceNodeId === selectedNode.id
                          ? edge.targetNodeId
                          : edge.sourceNodeId;
                      const otherNode = graphNodes.find((n) => n.id === otherId);
                      return (
                        <button
                          key={edge.id}
                          type="button"
                          onClick={() => otherNode && setSelectedNode(otherNode)}
                          className="w-full text-left p-2.5 rounded-lg bg-[#070B16] hover:bg-white/[0.04] border border-white/10 text-xs space-y-0.5 cursor-pointer"
                        >
                          <p className="text-violet-300">{edge.relationship.replace(/_/g, ' ')}</p>
                          <p className="text-slate-200 truncate">
                            {otherNode?.label || otherId}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {selectedNode.documentId && (
                <button
                  type="button"
                  onClick={() => openSourceDocument(selectedNode.documentId)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Inspect Connected Source Document</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
