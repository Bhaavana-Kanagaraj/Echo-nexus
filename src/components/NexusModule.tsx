import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  AlertTriangle,
  BookCheck,
  FileText,
  FolderOpen,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  Maximize2,
  MessageSquareText,
  Network,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  DecisionRecord,
  GraphEdgeRecord,
  GraphNodeRecord,
  GraphNodeType,
  RadarDiscovery,
  ThemeMode,
  VaultDocument,
} from '../types/echo.ts';
import { fetchConnectionsApi } from '../services/apiService.ts';

export type CanonicalNodeCategory =
  | 'postmortem'
  | 'architecture_decision'
  | 'runbook'
  | 'service'
  | 'document'
  | 'discovery';

interface NexusModuleProps {
  user?: User;
  workspaceId?: string;
  graphNodes: GraphNodeRecord[];
  graphEdges: GraphEdgeRecord[];
  documents: VaultDocument[];
  decisions?: DecisionRecord[];
  discoveries: RadarDiscovery[];
  theme: ThemeMode;
  initialFilter?: { project?: string; search?: string } | null;
  onClearInitialFilter?: () => void;
  onInspectDocument: (doc: VaultDocument) => void;
  onOpenInVault?: (doc?: VaultDocument | null, query?: string, projectName?: string) => void;
  onAskAboutNode?: (question: string, projectName?: string) => void;
}

interface CustomNodeData extends Record<string, unknown> {
  label: string;
  category: CanonicalNodeCategory;
  rawNodeType: GraphNodeType;
  projectName: string;
  summary: string;
  documentId: string;
  confidence: number;
  connectionCount: number;
  dimmed: boolean;
}

interface CustomEdgeData extends Record<string, unknown> {
  relationship: string;
  tone: 'violet' | 'cyan';
  highlighted: boolean;
  dimmed: boolean;
  isDark: boolean;
}

const CATEGORY_META: Record<
  CanonicalNodeCategory,
  {
    label: string;
    shortLabel: string;
    dot: string;
    borderDark: string;
    borderLight: string;
    badge: string;
    chipBg: string;
  }
> = {
  postmortem: {
    label: 'Postmortem',
    shortLabel: 'Postmortem',
    dot: '#F43F5E',
    borderDark: 'border-rose-500/55',
    borderLight: 'border-rose-300',
    badge: 'text-rose-700 dark:text-rose-300',
    chipBg: 'bg-rose-50 dark:bg-rose-500/15',
  },
  architecture_decision: {
    label: 'Architecture Decision',
    shortLabel: 'ADR / Decision',
    dot: '#7C3AED',
    borderDark: 'border-[#7C3AED]/70',
    borderLight: 'border-violet-400',
    badge: 'text-violet-700 dark:text-violet-300',
    chipBg: 'bg-violet-50 dark:bg-[#7C3AED]/20',
  },
  runbook: {
    label: 'Runbook',
    shortLabel: 'Runbook',
    dot: '#10B981',
    borderDark: 'border-emerald-500/55',
    borderLight: 'border-emerald-300',
    badge: 'text-emerald-700 dark:text-emerald-300',
    chipBg: 'bg-emerald-50 dark:bg-emerald-500/15',
  },
  service: {
    label: 'Service',
    shortLabel: 'Service',
    dot: '#06B6D4',
    borderDark: 'border-cyan-500/60',
    borderLight: 'border-cyan-400',
    badge: 'text-cyan-700 dark:text-cyan-300',
    chipBg: 'bg-cyan-50 dark:bg-cyan-500/15',
  },
  document: {
    label: 'Document',
    shortLabel: 'Document',
    dot: '#38BDF8',
    borderDark: 'border-sky-400/55',
    borderLight: 'border-sky-300',
    badge: 'text-sky-700 dark:text-sky-300',
    chipBg: 'bg-sky-50 dark:bg-sky-500/15',
  },
  discovery: {
    label: 'Discovery',
    shortLabel: 'Echo Radar',
    dot: '#D946EF',
    borderDark: 'border-fuchsia-400/60',
    borderLight: 'border-fuchsia-300',
    badge: 'text-fuchsia-700 dark:text-fuchsia-300',
    chipBg: 'bg-fuchsia-50 dark:bg-fuchsia-500/15',
  },
};

const CATEGORY_ORDER: CanonicalNodeCategory[] = [
  'service',
  'postmortem',
  'architecture_decision',
  'runbook',
  'document',
  'discovery',
];

function normalizeCategory(nodeType: GraphNodeType): CanonicalNodeCategory {
  if (nodeType === 'postmortem' || nodeType === 'incident') return 'postmortem';
  if (nodeType === 'architecture_decision' || nodeType === 'decision') {
    return 'architecture_decision';
  }
  if (nodeType === 'runbook' || nodeType === 'solution') return 'runbook';
  if (nodeType === 'service' || nodeType === 'project') return 'service';
  if (nodeType === 'discovery') return 'discovery';
  return 'document';
}

function getEdgeTone(relationship: string): 'violet' | 'cyan' {
  const rel = relationship.toLowerCase();
  if (
    rel === 'prevents' ||
    rel === 'supersedes' ||
    rel === 'echo_radar_match' ||
    rel === 'discovered from' ||
    rel === 'records_decision' ||
    rel === 'updated_by'
  ) {
    return 'violet';
  }
  return 'cyan';
}

function formatRelationshipLabel(relationship: string): string {
  const exactCore = ['prevents', 'supersedes', 'depends_on', 'root_cause_of'];
  const lower = relationship.toLowerCase();
  if (exactCore.includes(lower)) return lower;
  const mapping: Record<string, string> = {
    belongs_to_project: 'belongs_to',
    documents_incident: 'reports_incident',
    documents_solution: 'documents_fix',
    resolved_by: 'resolved_by',
    records_decision: 'records_decision',
    echo_radar_match: 'radar_match',
    supported_by: 'supported_by',
    updated_by: 'updated_by',
  };
  return mapping[lower] || relationship;
}

function CategoryIcon({
  category,
  className = 'w-3.5 h-3.5',
}: {
  category: CanonicalNodeCategory;
  className?: string;
}) {
  if (category === 'postmortem') return <AlertTriangle className={className} />;
  if (category === 'architecture_decision') return <GitCommitHorizontal className={className} />;
  if (category === 'runbook') return <BookCheck className={className} />;
  if (category === 'service') return <Server className={className} />;
  if (category === 'discovery') return <Sparkles className={className} />;
  return <FileText className={className} />;
}

function EchoGraphNode({ data, selected }: NodeProps<Node<CustomNodeData>>) {
  const meta = CATEGORY_META[data.category] || CATEGORY_META.document;
  const projectColor =
    data.projectName === 'Atlas'
      ? 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/30'
      : data.projectName === 'Nova'
        ? 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/30'
        : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';

  return (
    <div
      className={`w-[238px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#11131D] border transition-all duration-150 ${
        selected
          ? 'border-[#7C3AED] ring-2 ring-[#7C3AED]/45 shadow-[0_0_24px_rgba(124,58,237,0.35)]'
          : `${meta.borderLight} dark:${meta.borderDark} shadow-xs hover:shadow-[0_0_16px_rgba(124,58,237,0.18)]`
      } ${data.dimmed ? 'opacity-35' : 'opacity-100'}`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!bg-[#7C3AED] !w-2 !h-2 !border !border-[#090A0F]"
      />
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className={`inline-flex items-center gap-1 text-[10.5px] font-semibold ${meta.badge}`}>
          <CategoryIcon category={data.category} className="w-3 h-3 shrink-0" />
          <span className="truncate">{meta.label}</span>
        </span>
        {data.projectName && (
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium border truncate max-w-[92px] ${projectColor}`}
          >
            {data.projectName}
          </span>
        )}
      </div>
      <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 leading-snug">
        {data.label}
      </p>
      <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-slate-400 dark:text-slate-500">
        <span>{Math.round(data.confidence * 100)}% conf</span>
        <span>
          {data.connectionCount} {data.connectionCount === 1 ? 'link' : 'links'}
        </span>
      </div>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!bg-cyan-400 !w-2 !h-2 !border !border-[#090A0F]"
      />
    </div>
  );
}

function EchoGlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  data,
}: EdgeProps<Edge<CustomEdgeData>>) {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const tone = data?.tone || 'violet';
  const highlighted = Boolean(data?.highlighted);
  const dimmed = Boolean(data?.dimmed);
  const isDark = data?.isDark ?? true;
  const relText = data?.relationship || '';

  const stroke =
    tone === 'violet'
      ? highlighted
        ? '#A78BFA'
        : '#7C3AED'
      : highlighted
        ? '#67E8F9'
        : '#06B6D4';

  const glowFilter =
    tone === 'violet' ? 'url(#echo-glow-violet)' : 'url(#echo-glow-cyan)';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          stroke,
          strokeWidth: highlighted ? 2.5 : 1.5,
          opacity: dimmed ? 0.2 : highlighted ? 1 : 0.72,
          filter: highlighted || !dimmed ? glowFilter : undefined,
        }}
      />
      {relText && !dimmed && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'none',
            }}
            className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-medium border transition-opacity ${
              tone === 'violet'
                ? highlighted
                  ? 'bg-[#7C3AED] text-white border-violet-300 shadow-[0_0_12px_rgba(124,58,237,0.6)]'
                  : isDark
                    ? 'bg-[#090A0F]/95 text-violet-300 border-[#7C3AED]/45'
                    : 'bg-white/95 text-violet-700 border-violet-300'
                : highlighted
                  ? 'bg-cyan-500 text-slate-950 border-cyan-200 shadow-[0_0_12px_rgba(6,182,212,0.55)]'
                  : isDark
                    ? 'bg-[#090A0F]/95 text-cyan-300 border-cyan-500/45'
                    : 'bg-white/95 text-cyan-700 border-cyan-300'
            }`}
          >
            {relText}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = {
  echoNode: EchoGraphNode,
};

const edgeTypes = {
  echoGlowEdge: EchoGlowEdge,
};

function NexusViewportControls({
  visibleNodeCount,
  visibleEdgeCount,
  syncing,
  onSync,
}: {
  visibleNodeCount: number;
  visibleEdgeCount: number;
  syncing: boolean;
  onSync: () => void;
}) {
  const { fitView } = useReactFlow();

  return (
    <Panel position="top-right" className="flex items-center gap-2 !m-3">
      <div className="px-2.5 py-1.5 rounded-lg bg-white/95 dark:bg-[#11131D]/95 border border-slate-200 dark:border-[#1F2436] text-[11px] font-mono text-slate-600 dark:text-slate-300 backdrop-blur-xs">
        {visibleNodeCount} nodes · {visibleEdgeCount} edges
      </div>
      <button
        type="button"
        onClick={() => void fitView({ padding: 0.16, duration: 300 })}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/95 hover:bg-slate-50 dark:bg-[#11131D]/95 dark:hover:bg-[#1A1E2E] border border-slate-200 dark:border-[#1F2436] text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
      >
        <Maximize2 className="w-3 h-3 text-[#7C3AED] dark:text-violet-400" />
        <span>Fit View</span>
      </button>
      <button
        type="button"
        onClick={onSync}
        disabled={syncing}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/95 hover:bg-slate-50 dark:bg-[#11131D]/95 dark:hover:bg-[#1A1E2E] border border-slate-200 dark:border-[#1F2436] text-[11px] font-medium text-slate-700 dark:text-slate-200 disabled:opacity-50 cursor-pointer"
      >
        <RefreshCw className={`w-3 h-3 text-cyan-500 ${syncing ? 'animate-spin' : ''}`} />
        <span>Sync</span>
      </button>
    </Panel>
  );
}

function NexusCanvasInner({
  user,
  workspaceId,
  graphNodes,
  graphEdges,
  documents,
  decisions = [],
  discoveries,
  theme,
  initialFilter,
  onClearInitialFilter,
  onInspectDocument,
  onOpenInVault,
  onAskAboutNode,
}: NexusModuleProps) {
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | CanonicalNodeCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [enabledCategories, setEnabledCategories] = useState<
    Record<CanonicalNodeCategory, boolean>
  >({
    postmortem: true,
    architecture_decision: true,
    runbook: true,
    service: true,
    document: true,
    discovery: true,
  });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [syncedConnections, setSyncedConnections] = useState<{
    nodes: GraphNodeRecord[];
    edges: GraphEdgeRecord[];
  } | null>(null);
  const [syncingConnections, setSyncingConnections] = useState(false);

  const loadConnectionsFromApi = useCallback(async () => {
    if (!user || !workspaceId) return;
    setSyncingConnections(true);
    try {
      const data = await fetchConnectionsApi(user, workspaceId);
      if (Array.isArray(data.nodes) && Array.isArray(data.edges)) {
        setSyncedConnections({ nodes: data.nodes, edges: data.edges });
      }
    } catch {
      // keep prop-supplied workspace snapshot nodes/edges
    } finally {
      setSyncingConnections(false);
    }
  }, [user, workspaceId]);

  useEffect(() => {
    setSyncedConnections(null);
    void loadConnectionsFromApi();
  }, [loadConnectionsFromApi]);

  useEffect(() => {
    if (initialFilter) {
      if (initialFilter.project) setProjectFilter(initialFilter.project);
      if (initialFilter.search !== undefined) setSearchQuery(initialFilter.search);
      setSelectedNodeId(null);
      onClearInitialFilter?.();
    }
  }, [initialFilter, onClearInitialFilter]);

  // Merge API /api/connections data + workspace snapshot + Smart Discovery nodes
  const { allNodes, allEdges, degreeMap } = useMemo(() => {
    const baseNodes =
      syncedConnections && syncedConnections.nodes.length > 0
        ? syncedConnections.nodes
        : graphNodes;
    const baseEdges =
      syncedConnections && syncedConnections.edges.length > 0
        ? syncedConnections.edges
        : graphEdges;

    const nodesMap = new Map<string, GraphNodeRecord>();
    for (const n of baseNodes) {
      nodesMap.set(n.id, n);
    }

    const edgesMap = new Map<string, GraphEdgeRecord>();
    for (const e of baseEdges) {
      edgesMap.set(e.id, e);
    }

    for (const disc of discoveries) {
      const discNodeId = `disc_${disc.id}`;
      if (!nodesMap.has(discNodeId)) {
        nodesMap.set(discNodeId, {
          id: discNodeId,
          workspaceId: disc.workspaceId,
          ownerId: disc.ownerId,
          nodeType: 'discovery',
          label: `Match: ${disc.sourceProjectName} -> ${disc.historicalProjectName}`,
          projectName: disc.historicalProjectName || disc.sourceProjectName,
          documentId: disc.historicalDocumentId || disc.sourceDocumentId,
          summary: `${disc.currentProblem} — Solution: ${disc.documentedSolution}`,
          confidence: disc.similarityScore || 0.88,
        });
      }

      const srcDocNode = `ndoc_${disc.sourceDocumentId}`.slice(0, 120);
      const histDocNode = `ndoc_${disc.historicalDocumentId}`.slice(0, 120);
      if (nodesMap.has(srcDocNode)) {
        const edgeId = `ed_disc_src_${disc.id}`;
        if (!edgesMap.has(edgeId)) {
          edgesMap.set(edgeId, {
            id: edgeId,
            workspaceId: disc.workspaceId,
            ownerId: disc.ownerId,
            sourceNodeId: srcDocNode,
            targetNodeId: discNodeId,
            relationship: 'Discovered From',
            documentId: disc.sourceDocumentId,
            weight: 0.9,
          });
        }
      }
      if (nodesMap.has(histDocNode)) {
        const edgeId = `ed_disc_hist_${disc.id}`;
        if (!edgesMap.has(edgeId)) {
          edgesMap.set(edgeId, {
            id: edgeId,
            workspaceId: disc.workspaceId,
            ownerId: disc.ownerId,
            sourceNodeId: discNodeId,
            targetNodeId: histDocNode,
            relationship: 'prevents',
            documentId: disc.historicalDocumentId,
            weight: 0.9,
          });
        }
      }
    }

    const nodes = Array.from(nodesMap.values());
    const edges = Array.from(edgesMap.values());
    const counts = new Map<string, number>();
    for (const edge of edges) {
      counts.set(edge.sourceNodeId, (counts.get(edge.sourceNodeId) || 0) + 1);
      counts.set(edge.targetNodeId, (counts.get(edge.targetNodeId) || 0) + 1);
    }

    return { allNodes: nodes, allEdges: edges, degreeMap: counts };
  }, [syncedConnections, graphNodes, graphEdges, discoveries]);

  const projects = useMemo(() => {
    const preferred = ['Atlas', 'Nova', 'Core Platform'];
    const discovered = Array.from(new Set(allNodes.map((n) => n.projectName).filter(Boolean)));
    const ordered = [
      ...preferred.filter((p) => discovered.includes(p)),
      ...discovered.filter((p) => !preferred.includes(p)).sort(),
    ];
    return ['ALL', ...ordered];
  }, [allNodes]);

  const selectedNode = useMemo(
    () => (selectedNodeId ? allNodes.find((n) => n.id === selectedNodeId) || null : null),
    [selectedNodeId, allNodes],
  );

  const selectedConnectedIds = useMemo(() => {
    if (!selectedNode) return new Set<string>();
    const ids = new Set<string>([selectedNode.id]);
    for (const e of allEdges) {
      if (e.sourceNodeId === selectedNode.id) ids.add(e.targetNodeId);
      if (e.targetNodeId === selectedNode.id) ids.add(e.sourceNodeId);
    }
    return ids;
  }, [selectedNode, allEdges]);

  const { flowNodes, flowEdges } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const visibleNodes = allNodes.filter((n) => {
      const cat = normalizeCategory(n.nodeType);
      if (!enabledCategories[cat]) return false;
      if (typeFilter !== 'ALL' && cat !== typeFilter) return false;
      if (projectFilter !== 'ALL' && n.projectName !== projectFilter) return false;
      if (!q) return true;
      return (
        n.label.toLowerCase().includes(q) ||
        n.projectName.toLowerCase().includes(q) ||
        n.summary.toLowerCase().includes(q) ||
        cat.replace(/_/g, ' ').includes(q)
      );
    });
    const visibleIds = new Set(visibleNodes.map((n) => n.id));

    // Arrange nodes cleanly into project columns (Atlas, Nova, Core Platform, etc.)
    const projectOrder = Array.from(
      new Set(visibleNodes.map((n) => n.projectName || 'Workspace')),
    ).sort((a, b) => {
      const pref = ['Atlas', 'Nova', 'Core Platform'];
      const ia = pref.indexOf(a);
      const ib = pref.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    const clusterMap = new Map<string, GraphNodeRecord[]>();
    for (const p of projectOrder) clusterMap.set(p, []);
    for (const n of visibleNodes) {
      const key = n.projectName || 'Workspace';
      const arr = clusterMap.get(key) || [];
      arr.push(n);
      clusterMap.set(key, arr);
    }

    const rfNodes: Node<CustomNodeData>[] = [];
    const colGap = 110;
    const nodeDx = 264;
    const nodeDy = 132;
    let cursorX = 0;

    projectOrder.forEach((projName) => {
      const projNodes = (clusterMap.get(projName) || []).sort((a, b) => {
        const ca = CATEGORY_ORDER.indexOf(normalizeCategory(a.nodeType));
        const cb = CATEGORY_ORDER.indexOf(normalizeCategory(b.nodeType));
        if (ca !== cb) return ca - cb;
        return (degreeMap.get(b.id) || 0) - (degreeMap.get(a.id) || 0);
      });

      const colsInCluster = projNodes.length > 5 ? 2 : 1;
      let yOffset = 0;
      let currentCat: CanonicalNodeCategory | null = null;
      let colIndex = 0;

      projNodes.forEach((node) => {
        const cat = normalizeCategory(node.nodeType);
        if (currentCat !== null && cat !== currentCat) {
          if (colIndex > 0) {
            yOffset += nodeDy;
            colIndex = 0;
          }
          yOffset += 22;
        }
        currentCat = cat;

        rfNodes.push({
          id: node.id,
          type: 'echoNode',
          selected: selectedNode?.id === node.id,
          position: {
            x: cursorX + colIndex * nodeDx,
            y: yOffset,
          },
          data: {
            label: node.label,
            category: cat,
            rawNodeType: node.nodeType,
            projectName: node.projectName,
            summary: node.summary,
            documentId: node.documentId,
            confidence: node.confidence ?? 0.92,
            connectionCount: degreeMap.get(node.id) || 0,
            dimmed: Boolean(selectedNode && !selectedConnectedIds.has(node.id)),
          },
        });

        colIndex += 1;
        if (colIndex >= colsInCluster) {
          colIndex = 0;
          yOffset += nodeDy;
        }
      });

      const clusterWidth = colsInCluster * nodeDx;
      cursorX += clusterWidth + colGap;
    });

    const isDark = theme === 'dark';
    const rfEdges: Edge<CustomEdgeData>[] = allEdges
      .filter((e) => visibleIds.has(e.sourceNodeId) && visibleIds.has(e.targetNodeId))
      .map((e) => {
        const tone = getEdgeTone(e.relationship);
        const isConnectedToSelection = Boolean(
          selectedNode &&
            (e.sourceNodeId === selectedNode.id || e.targetNodeId === selectedNode.id),
        );
        const dimmed = Boolean(selectedNode && !isConnectedToSelection);
        const formattedRel = formatRelationshipLabel(e.relationship);
        return {
          id: e.id,
          type: 'echoGlowEdge',
          source: e.sourceNodeId,
          target: e.targetNodeId,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 15,
            height: 15,
            color:
              tone === 'violet'
                ? isConnectedToSelection
                  ? '#A78BFA'
                  : '#7C3AED'
                : isConnectedToSelection
                  ? '#67E8F9'
                  : '#06B6D4',
          },
          data: {
            relationship: formattedRel,
            tone,
            highlighted: isConnectedToSelection,
            dimmed,
            isDark,
          },
        };
      });

    return { flowNodes: rfNodes, flowEdges: rfEdges };
  }, [
    allNodes,
    allEdges,
    degreeMap,
    projectFilter,
    typeFilter,
    searchQuery,
    enabledCategories,
    selectedNode,
    selectedConnectedIds,
    theme,
  ]);

  const connectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return allEdges.filter(
      (e) => e.sourceNodeId === selectedNode.id || e.targetNodeId === selectedNode.id,
    );
  }, [selectedNode, allEdges]);

  const linkedDecisionsForInspector = useMemo(() => {
    if (!selectedNode) return [];
    const items = new Map<string, { title: string; date?: string; nodeId?: string }>();

    if (Array.isArray(selectedNode.linkedDecisions)) {
      selectedNode.linkedDecisions.forEach((decTitle) => {
        if (decTitle) {
          const matchingNode = allNodes.find(
            (n) =>
              normalizeCategory(n.nodeType) === 'architecture_decision' &&
              n.label.toLowerCase() === decTitle.toLowerCase(),
          );
          items.set(decTitle.toLowerCase(), {
            title: decTitle,
            nodeId: matchingNode?.id,
          });
        }
      });
    }

    connectedEdges.forEach((edge) => {
      const otherId =
        edge.sourceNodeId === selectedNode.id ? edge.targetNodeId : edge.sourceNodeId;
      const other = allNodes.find((n) => n.id === otherId);
      if (other && normalizeCategory(other.nodeType) === 'architecture_decision') {
        items.set(other.label.toLowerCase(), {
          title: other.label,
          nodeId: other.id,
        });
      }
    });

    if (selectedNode.documentId) {
      decisions
        .filter((d) => d.documentId === selectedNode.documentId)
        .forEach((d) => {
          const existing = items.get(d.title.toLowerCase());
          const matchingNode = allNodes.find(
            (n) =>
              normalizeCategory(n.nodeType) === 'architecture_decision' &&
              n.label.toLowerCase() === d.title.toLowerCase(),
          );
          items.set(d.title.toLowerCase(), {
            title: d.title,
            date: d.decisionDate,
            nodeId: existing?.nodeId || matchingNode?.id,
          });
        });
    }

    return Array.from(items.values());
  }, [selectedNode, connectedEdges, allNodes, decisions]);

  const selectedSourceDocument = useMemo(() => {
    if (!selectedNode?.documentId) return null;
    return documents.find((d) => d.id === selectedNode.documentId) || null;
  }, [selectedNode, documents]);

  function toggleCategoryChip(cat: CanonicalNodeCategory) {
    setEnabledCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  }

  function handleResetFilters() {
    setProjectFilter('ALL');
    setTypeFilter('ALL');
    setSearchQuery('');
    setEnabledCategories({
      postmortem: true,
      architecture_decision: true,
      runbook: true,
      service: true,
      document: true,
      discovery: true,
    });
    setSelectedNodeId(null);
  }

  const hasActiveFilters =
    projectFilter !== 'ALL' ||
    typeFilter !== 'ALL' ||
    searchQuery.trim().length > 0 ||
    Object.values(enabledCategories).some((v) => !v);

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">
            Echo Graph
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Interactive knowledge graph connecting services, postmortems, architecture decisions,
            and runbooks across your organization&apos;s projects.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search nodes, services, ADRs..."
              aria-label="Search knowledge graph nodes"
              className="w-56 pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#7C3AED]"
            />
          </div>

          <select
            value={projectFilter}
            onChange={(e) => {
              setProjectFilter(e.target.value);
              setSelectedNodeId(null);
            }}
            aria-label="Filter graph by project"
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#7C3AED]"
          >
            {projects.map((p) => (
              <option key={p} value={p}>
                {p === 'ALL' ? 'All Projects' : p}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as 'ALL' | CanonicalNodeCategory);
              setSelectedNodeId(null);
            }}
            aria-label="Filter graph by node type"
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#7C3AED]"
          >
            <option value="ALL">All Node Types</option>
            {(['postmortem', 'architecture_decision', 'runbook', 'service', 'document', 'discovery'] as CanonicalNodeCategory[]).map(
              (cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_META[cat].label}
                </option>
              ),
            )}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Node Type Legend + Edge Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              'postmortem',
              'architecture_decision',
              'runbook',
              'service',
              'document',
              'discovery',
            ] as CanonicalNodeCategory[]
          ).map((cat) => {
            const meta = CATEGORY_META[cat];
            const active = enabledCategories[cat] && (typeFilter === 'ALL' || typeFilter === cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => toggleCategoryChip(cat)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#11131D] border-slate-200 dark:border-[#1F2436] text-slate-800 dark:text-slate-200 shadow-xs'
                    : 'bg-slate-100 dark:bg-white/[0.02] border-slate-200 dark:border-white/5 text-slate-400 opacity-55'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: meta.dot }}
                />
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-[#7C3AED] shadow-[0_0_8px_#7C3AED]" />
            <span>prevents · supersedes</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-4 h-0.5 bg-cyan-400 shadow-[0_0_8px_#06B6D4]" />
            <span>depends_on · root_cause_of</span>
          </span>
        </div>
      </div>

      {allNodes.length === 0 ? (
        <div className="p-12 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] text-center space-y-2">
          {syncingConnections ? (
            <Loader2 className="w-7 h-7 animate-spin text-[#7C3AED] mx-auto" />
          ) : (
            <Network className="w-8 h-8 text-slate-400 mx-auto" />
          )}
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            {syncingConnections ? 'Loading knowledge graph connections...' : 'No knowledge connections yet'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upload documents in Echo Vault to map services, decisions, postmortems, and runbooks.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-4 items-stretch">
          <div
            className={`${
              selectedNode ? 'lg:col-span-8' : 'lg:col-span-12'
            } h-[calc(100vh-270px)] min-h-[540px] rounded-xl bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] overflow-hidden shadow-xs relative`}
          >
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              fitView
              fitViewOptions={{ padding: 0.14 }}
              minZoom={0.2}
              maxZoom={2}
              onPaneClick={() => setSelectedNodeId(null)}
              onNodeClick={(_event, node) => setSelectedNodeId(node.id)}
            >
              <svg style={{ position: 'absolute', width: 0, height: 0 }} aria-hidden="true">
                <defs>
                  <filter id="echo-glow-violet" x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation="2.5" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                  <filter id="echo-glow-cyan" x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation="2.5" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
              </svg>
              <Background
                color={theme === 'dark' ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.16)'}
                gap={24}
              />
              <Controls />
              <MiniMap
                style={{ backgroundColor: theme === 'dark' ? '#11131D' : '#FFFFFF' }}
                nodeColor={(n) => {
                  const cat = (n.data as CustomNodeData | undefined)?.category;
                  return cat ? CATEGORY_META[cat].dot : '#38BDF8';
                }}
                maskColor={
                  theme === 'dark' ? 'rgba(9, 10, 15, 0.74)' : 'rgba(241, 245, 249, 0.74)'
                }
              />
              <NexusViewportControls
                visibleNodeCount={flowNodes.length}
                visibleEdgeCount={flowEdges.length}
                syncing={syncingConnections}
                onSync={() => void loadConnectionsFromApi()}
              />
            </ReactFlow>
          </div>

          {selectedNode && (
            <aside
              aria-label="Node Inspector"
              className="lg:col-span-4 h-[calc(100vh-270px)] min-h-[540px] p-5 rounded-xl bg-white dark:bg-[#11131D] border border-slate-200 dark:border-[#1F2436] shadow-xs flex flex-col justify-between overflow-hidden"
            >
              <div className="space-y-4 overflow-y-auto pr-1">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-[#1F2436]">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          CATEGORY_META[normalizeCategory(selectedNode.nodeType)].chipBg
                        } ${CATEGORY_META[normalizeCategory(selectedNode.nodeType)].badge}`}
                      >
                        <CategoryIcon
                          category={normalizeCategory(selectedNode.nodeType)}
                          className="w-3 h-3"
                        />
                        <span>{CATEGORY_META[normalizeCategory(selectedNode.nodeType)].label}</span>
                      </span>
                      {selectedNode.projectName && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] text-[11px] font-medium text-slate-700 dark:text-slate-300">
                          {selectedNode.projectName}
                        </span>
                      )}
                    </div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                      {selectedNode.label}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedNodeId(null)}
                    aria-label="Close Node Inspector"
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Confidence + Connection Count */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436]">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Confidence</p>
                    <p className="text-lg font-semibold font-mono text-slate-900 dark:text-white tabular-nums">
                      {Math.round((selectedNode.confidence ?? 0.92) * 100)}%
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436]">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Connections</p>
                    <p className="text-lg font-semibold font-mono text-slate-900 dark:text-white tabular-nums">
                      {connectedEdges.length}
                    </p>
                  </div>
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

                {linkedDecisionsForInspector.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <GitBranch className="w-3.5 h-3.5 text-[#7C3AED] dark:text-violet-400" />
                      <span>Linked Decisions ({linkedDecisionsForInspector.length})</span>
                    </p>
                    <div className="space-y-1.5">
                      {linkedDecisionsForInspector.map((dec) => (
                        <button
                          key={dec.title}
                          type="button"
                          disabled={!dec.nodeId}
                          onClick={() => dec.nodeId && setSelectedNodeId(dec.nodeId)}
                          className={`w-full text-left p-2.5 rounded-lg bg-slate-50 dark:bg-[#090A0F] border border-slate-200 dark:border-[#1F2436] text-xs space-y-0.5 ${
                            dec.nodeId
                              ? 'hover:border-[#7C3AED]/60 cursor-pointer'
                              : 'cursor-default'
                          }`}
                        >
                          <p className="font-medium text-slate-800 dark:text-slate-200 leading-snug">
                            {dec.title}
                          </p>
                          {dec.date && (
                            <p className="text-[10.5px] font-mono text-slate-400">{dec.date}</p>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Connected Relationships ({connectedEdges.length})
                  </p>
                  <div className="space-y-1.5">
                    {connectedEdges.map((edge) => {
                      const isOutgoing = edge.sourceNodeId === selectedNode.id;
                      const otherId = isOutgoing ? edge.targetNodeId : edge.sourceNodeId;
                      const otherNode = allNodes.find((n) => n.id === otherId);
                      const relLabel = formatRelationshipLabel(edge.relationship);
                      const tone = getEdgeTone(edge.relationship);
                      return (
                        <button
                          key={edge.id}
                          type="button"
                          onClick={() => otherNode && setSelectedNodeId(otherNode.id)}
                          className="w-full text-left p-2.5 rounded-lg bg-slate-50 hover:bg-violet-50/60 dark:bg-[#090A0F] dark:hover:bg-white/[0.04] border border-slate-200 dark:border-[#1F2436] text-xs space-y-1 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`font-mono text-[10.5px] font-semibold ${
                                tone === 'violet'
                                  ? 'text-violet-700 dark:text-violet-300'
                                  : 'text-cyan-700 dark:text-cyan-300'
                              }`}
                            >
                              {isOutgoing ? `-> ${relLabel}` : `<- ${relLabel}`}
                            </span>
                            {otherNode?.projectName && (
                              <span className="text-[10px] text-slate-400 truncate">
                                {otherNode.projectName}
                              </span>
                            )}
                          </div>
                          <p className="text-slate-800 dark:text-slate-200 font-medium line-clamp-1">
                            {otherNode?.label || otherId}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="pt-4 mt-3 border-t border-slate-100 dark:border-[#1F2436] space-y-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenInVault) {
                      onOpenInVault(
                        selectedSourceDocument,
                        selectedSourceDocument?.title || selectedNode.label,
                        selectedNode.projectName,
                      );
                    } else if (selectedSourceDocument) {
                      onInspectDocument(selectedSourceDocument);
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Open in Echo Vault</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const q = `What do our organizational records say about "${selectedNode.label}" in ${selectedNode.projectName || 'the workspace'}, and how does it connect to related incidents or architecture decisions?`;
                    onAskAboutNode?.(q, selectedNode.projectName || 'ALL');
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-[#090A0F] dark:hover:bg-white/[0.06] border border-slate-200 dark:border-[#1F2436] text-slate-800 dark:text-slate-100 text-xs font-medium transition-colors cursor-pointer"
                >
                  <MessageSquareText className="w-3.5 h-3.5 text-cyan-500" />
                  <span>Ask Echo about this node</span>
                </button>

                {selectedSourceDocument && (
                  <button
                    type="button"
                    onClick={() => onInspectDocument(selectedSourceDocument)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 dark:text-violet-300 dark:hover:text-violet-200 cursor-pointer"
                  >
                    <FileText className="w-3 h-3" />
                    <span>Preview Source Document</span>
                  </button>
                )}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

export function NexusModule(props: NexusModuleProps) {
  return (
    <ReactFlowProvider>
      <NexusCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
