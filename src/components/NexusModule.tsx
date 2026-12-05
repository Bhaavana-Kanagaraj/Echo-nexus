import { useEffect, useMemo, useState } from 'react';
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
import { FileText, Network, Search, X } from 'lucide-react';
import type {
  GraphEdgeRecord,
  GraphNodeRecord,
  RadarDiscovery,
  ThemeMode,
  VaultDocument,
} from '../types/echo.ts';

interface NexusModuleProps {
  graphNodes: GraphNodeRecord[];
  graphEdges: GraphEdgeRecord[];
  documents: VaultDocument[];
  discoveries: RadarDiscovery[];
  theme: ThemeMode;
  initialFilter?: { project?: string; search?: string } | null;
  onClearInitialFilter?: () => void;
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
  { border: string; badge: string; label: string; dot: string }
> = {
  project: {
    border: 'border-indigo-400 dark:border-indigo-500/70',
    badge: 'text-indigo-700 dark:text-indigo-300',
    label: 'Project',
    dot: '#6366F1',
  },
  document: {
    border: 'border-sky-400 dark:border-sky-400/60',
    badge: 'text-sky-700 dark:text-sky-300',
    label: 'Document',
    dot: '#0EA5E9',
  },
  incident: {
    border: 'border-amber-400 dark:border-amber-400/60',
    badge: 'text-amber-700 dark:text-amber-300',
    label: 'Problem',
    dot: '#F59E0B',
  },
  solution: {
    border: 'border-emerald-400 dark:border-emerald-400/60',
    badge: 'text-emerald-700 dark:text-emerald-300',
    label: 'Solution',
    dot: '#10B981',
  },
  decision: {
    border: 'border-violet-400 dark:border-violet-400/60',
    badge: 'text-violet-700 dark:text-violet-300',
    label: 'Decision',
    dot: '#8B5CF6',
  },
  discovery: {
    border: 'border-fuchsia-400 dark:border-fuchsia-400/60',
    badge: 'text-fuchsia-700 dark:text-fuchsia-300',
    label: 'Echo Radar Discovery',
    dot: '#D946EF',
  },
};

const RELATION_LABELS: Record<string, string> = {
  belongs_to_project: 'Related To',
  documents_incident: 'Reports Problem',
  documents_solution: 'Documents Solution',
  resolved_by: 'Solved By',
  records_decision: 'Decided In',
  echo_radar_match: 'Discovered From',
  supported_by: 'Supported By',
  updated_by: 'Updated By',
};

function EchoGraphNode({ data, selected }: NodeProps<Node<CustomNodeData>>) {
  const style = NODE_STYLE[data.nodeType] || NODE_STYLE.document;
  return (
    <div
      className={`w-[224px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#11131D] border shadow-xs transition-colors ${
        selected ? 'border-indigo-500 ring-2 ring-indigo-500/25' : style.border
      }`}
    >
      <Handle type="target" position={Position.Top} className="!bg-indigo-500 !w-2 !h-2 !border-0" />
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 mb-1">
        <span className={`font-semibold ${style.badge}`}>{style.label}</span>
        {data.projectName && <span className="truncate">{data.projectName}</span>}
      </div>
      <p className="text-xs font-medium text-slate-900 dark:text-white line-clamp-2 leading-snug">
        {data.label}
      </p>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!bg-indigo-500 !w-2 !h-2 !border-0"
      />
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
  discoveries,
  theme,
  initialFilter,
  onClearInitialFilter,
  onInspectDocument,
}: NexusModuleProps) {
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [enabledTypes, setEnabledTypes] = useState<Record<GraphNodeRecord['nodeType'], boolean>>({
    project: true,
    document: true,
    incident: true,
    solution: true,
    decision: true,
    discovery: true,
  });
  const [selectedNode, setSelectedNode] = useState<GraphNodeRecord | null>(null);

  useEffect(() => {
    if (initialFilter) {
      if (initialFilter.project) setProjectFilter(initialFilter.project);
      if (initialFilter.search !== undefined) setSearchQuery(initialFilter.search);
      setSelectedNode(null);
      onClearInitialFilter?.();
    }
  }, [initialFilter, onClearInitialFilter]);

  // Enrich stored nodes & edges with explicit Smart Discovery nodes so users can explore discovery paths directly
  const { allNodes, allEdges } = useMemo(() => {
    const nodes = [...graphNodes];
    const edges = [...graphEdges];
    const existingIds = new Set(nodes.map((n) => n.id));

    for (const disc of discoveries) {
      const discNodeId = `disc_${disc.id}`;
      if (!existingIds.has(discNodeId)) {
        existingIds.add(discNodeId);
        nodes.push({
          id: discNodeId,
          workspaceId: disc.workspaceId,
          ownerId: disc.ownerId,
          nodeType: 'discovery',
          label: `Match: ${disc.sourceProjectName} -> ${disc.historicalProjectName}`,
          projectName: disc.historicalProjectName || disc.sourceProjectName,
          documentId: disc.historicalDocumentId || disc.sourceDocumentId,
          summary: `${disc.currentProblem} — Solution: ${disc.documentedSolution}`,
        });

        const srcDocNode = `ndoc_${disc.sourceDocumentId}`.slice(0, 120);
        const histDocNode = `ndoc_${disc.historicalDocumentId}`.slice(0, 120);
        if (existingIds.has(srcDocNode)) {
          edges.push({
            id: `ed_disc_src_${disc.id}`,
            workspaceId: disc.workspaceId,
            ownerId: disc.ownerId,
            sourceNodeId: srcDocNode,
            targetNodeId: discNodeId,
            relationship: 'Discovered From',
            documentId: disc.sourceDocumentId,
            weight: 0.9,
          });
        }
        if (existingIds.has(histDocNode)) {
          edges.push({
            id: `ed_disc_hist_${disc.id}`,
            workspaceId: disc.workspaceId,
            ownerId: disc.ownerId,
            sourceNodeId: discNodeId,
            targetNodeId: histDocNode,
            relationship: 'Supported By',
            documentId: disc.historicalDocumentId,
            weight: 0.9,
          });
        }
      }
    }

    return { allNodes: nodes, allEdges: edges };
  }, [graphNodes, graphEdges, discoveries]);

  const projects = useMemo(() => {
    return [
      'ALL',
      ...Array.from(new Set(allNodes.map((n) => n.projectName).filter(Boolean))).sort(),
    ];
  }, [allNodes]);

  const { flowNodes, flowEdges } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const visibleNodes = allNodes.filter((n) => {
      if (!enabledTypes[n.nodeType]) return false;
      if (projectFilter !== 'ALL' && n.projectName !== projectFilter) return false;
      if (!q) return true;
      return (
        n.label.toLowerCase().includes(q) ||
        n.projectName.toLowerCase().includes(q) ||
        n.summary.toLowerCase().includes(q)
      );
    });
    const visibleIds = new Set(visibleNodes.map((n) => n.id));

    const tierOrder: GraphNodeRecord['nodeType'][] = [
      'project',
      'document',
      'incident',
      'solution',
      'decision',
      'discovery',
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

    const isDark = theme === 'dark';
    const rfEdges: Edge[] = allEdges
      .filter((e) => visibleIds.has(e.sourceNodeId) && visibleIds.has(e.targetNodeId))
      .map((e) => {
        const isDiscovery =
          e.relationship === 'echo_radar_match' ||
          e.relationship === 'Discovered From' ||
          e.relationship === 'Supported By';
        const friendlyLabel =
          RELATION_LABELS[e.relationship] || e.relationship.replace(/_/g, ' ');
        return {
          id: e.id,
          source: e.sourceNodeId,
          target: e.targetNodeId,
          label: friendlyLabel,
          animated: isDiscovery,
          style: {
            stroke: isDiscovery
              ? '#7C3AED'
              : isDark
                ? 'rgba(148, 163, 184, 0.35)'
                : 'rgba(100, 116, 139, 0.4)',
            strokeWidth: isDiscovery ? 2.2 : 1.3,
          },
          labelStyle: {
            fill: isDiscovery ? (isDark ? '#DDD6FE' : '#6D28D9') : isDark ? '#94A3B8' : '#475569',
            fontSize: 10,
            fontWeight: 500,
          },
          labelBgStyle: {
            fill: isDark ? '#090A0F' : '#FFFFFF',
            fillOpacity: 0.9,
          },
        };
      });

    return { flowNodes: rfNodes, flowEdges: rfEdges };
  }, [allNodes, allEdges, projectFilter, searchQuery, enabledTypes, theme]);

  const connectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return allEdges.filter(
      (e) => e.sourceNodeId === selectedNode.id || e.targetNodeId === selectedNode.id,
    );
  }, [selectedNode, allEdges]);

  function openSourceDocument(documentId: string) {
    const found = documents.find((d) => d.id === documentId);
    if (found) onInspectDocument(found);
  }

  function toggleType(type: GraphNodeRecord['nodeType']) {
    setEnabledTypes((prev) => ({ ...prev, [type]: !prev[type] }));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">Echo Nexus</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Visualize connections between organizational knowledge—projects, documents, problems,
            solutions, decisions, and Echo Radar discoveries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find node..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={projectFilter}
            onChange={(e) => {
              setProjectFilter(e.target.value);
              setSelectedNode(null);
            }}
            aria-label="Filter map by project"
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            {projects.map((p) => (
              <option key={p} value={p}>
                {p === 'ALL' ? 'All Projects' : p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Node Type Filter Legend */}
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(NODE_STYLE) as GraphNodeRecord['nodeType'][]).map((nodeType) => {
          const style = NODE_STYLE[nodeType];
          const active = enabledTypes[nodeType];
          return (
            <button
              key={nodeType}
              type="button"
              onClick={() => toggleType(nodeType)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-white dark:bg-[#11131D] border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-200 shadow-xs'
                  : 'bg-slate-100 dark:bg-white/[0.02] border-slate-200 dark:border-white/5 text-slate-400 opacity-60'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: style.dot }}
              />
              <span>{style.label}</span>
            </button>
          );
        })}
      </div>

      {allNodes.length === 0 ? (
        <div className="p-12 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-center space-y-2">
          <Network className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No knowledge connections yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upload documents in Echo Vault to build your organization&apos;s interactive Echo Nexus
            knowledge graph.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-4">
          <div
            className={`${
              selectedNode ? 'lg:col-span-8' : 'lg:col-span-12'
            } h-[calc(100vh-260px)] min-h-[500px] rounded-xl bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] overflow-hidden shadow-xs`}
          >
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={nodeTypes}
              fitView
              onNodeClick={(_event, node) => {
                const match = allNodes.find((gn) => gn.id === node.id) || null;
                setSelectedNode(match);
              }}
            >
              <Background
                color={theme === 'dark' ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.16)'}
                gap={24}
              />
              <Controls />
              <MiniMap
                style={{ backgroundColor: theme === 'dark' ? '#11131D' : '#FFFFFF' }}
                nodeColor={(n) => {
                  const t = (n.data as CustomNodeData | undefined)?.nodeType;
                  return t ? NODE_STYLE[t].dot : '#0EA5E9';
                }}
                maskColor={
                  theme === 'dark' ? 'rgba(9, 10, 15, 0.72)' : 'rgba(241, 245, 249, 0.72)'
                }
              />
            </ReactFlow>
          </div>

          {selectedNode && (
            <div className="lg:col-span-4 p-5 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-[#1F2436]">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                      {NODE_STYLE[selectedNode.nodeType]?.label || selectedNode.nodeType} ·{' '}
                      {selectedNode.projectName || 'Workspace'}
                    </p>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      {selectedNode.label}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedNode(null)}
                    aria-label="Close details"
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {selectedNode.summary && (
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      Summary
                    </p>
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {selectedNode.summary}
                    </p>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Connected Items ({connectedEdges.length})
                  </p>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {connectedEdges.map((edge) => {
                      const otherId =
                        edge.sourceNodeId === selectedNode.id
                          ? edge.targetNodeId
                          : edge.sourceNodeId;
                      const otherNode = allNodes.find((n) => n.id === otherId);
                      const relText =
                        RELATION_LABELS[edge.relationship] || edge.relationship.replace(/_/g, ' ');
                      return (
                        <button
                          key={edge.id}
                          type="button"
                          onClick={() => otherNode && setSelectedNode(otherNode)}
                          className="w-full text-left p-2.5 rounded-lg bg-slate-50 hover:bg-indigo-50/60 dark:bg-[#090A0F] dark:hover:bg-white/[0.04] border border-slate-200 dark:border-[#1F2436] text-xs space-y-0.5 cursor-pointer"
                        >
                          <p className="font-medium text-indigo-600 dark:text-indigo-300">
                            {relText}
                          </p>
                          <p className="text-slate-800 dark:text-slate-200 truncate">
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
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Open Connected Document</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
