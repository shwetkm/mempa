import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Compass,
  ExternalLink,
  Globe,
  Link2,
  List,
  Maximize2,
  Mic,
  Minimize2,
  Network,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  Book,
  GraphNodeKind,
  KnowledgeEdge,
  KnowledgeGraphState,
  KnowledgeNode,
  OntologyRelation,
  RecallSession,
  ReviewEvent,
} from '../types/mempa';
import {
  classifyOntologyLinkWithPrism,
  generateLinkRationale,
  suggestGraphTargetWithPrism,
} from '../lib/sarvamApi';
import { formatTimestamp, RECALL_PASS_THRESHOLD } from '../lib/srs';
import { collectLibraryTags, getAllTagsForBook } from '../lib/tags';

type IdeaConstellationProps = {
  books: Book[];
  recalls: RecallSession[];
  reviewEvents: ReviewEvent[];
  graph: KnowledgeGraphState;
  selectedBookFilterId: string;
  onSelectBookFilter: (bookId: string) => void;
  onOpenBook: (bookId: string) => void;
  onStartRecall: (book: Book) => void;
  onUpdateGraph: (updater: (prev: KnowledgeGraphState) => KnowledgeGraphState) => void;
};

type PendingBridge = {
  id: string;
  sourceId: string;
  targetId: string;
  relation: OntologyRelation;
  strength: number;
  confidence: number;
  note: string;
};

const RELATION_META: Record<
  OntologyRelation,
  { label: string; short: string; color: string; dash?: string; hint: string }
> = {
  reinforces: {
    label: 'Echoes / Supports',
    short: 'Echoes',
    color: '#4ad39b',
    hint: 'Reinforces or gives evidence for the same core insight',
  },
  contradicts: {
    label: 'Creative Tension',
    short: 'Tension',
    color: '#f08069',
    dash: '6 4',
    hint: 'Challenges, qualifies, or offers a contrasting mental model',
  },
  extends: {
    label: 'Builds Upon',
    short: 'Builds Upon',
    color: '#7ca3f5',
    hint: 'Takes an idea one step further into a deeper layer',
  },
  applies_to: {
    label: 'Applies To',
    short: 'Applies To',
    color: '#f5bc62',
    dash: '3 4',
    hint: 'Connects a book concept to a real-life theme or decision',
  },
  example_of: {
    label: 'Real Example',
    short: 'Example',
    color: '#d28ae2',
    dash: '2 3',
    hint: 'Concrete story, experiment, or case illustrating a principle',
  },
  learned_from: {
    label: 'Learned From',
    short: 'Learned From',
    color: '#73e4f2',
    dash: '4 3',
    hint: 'A concept or idea is attributed to an originating source',
  },
};

const TONE_COLOR: Record<Book['coverTone'], string> = {
  forest: '#4ad39b',
  amber: '#f5bc62',
  terracotta: '#f08069',
  indigo: '#7ca3f5',
  plum: '#d28ae2',
};

const CANVAS_W = 1020;
const CANVAS_H = 470;

// Deterministic deep-space starfield (108 crisp pinprick stars across the void)
const COSMIC_STARFIELD: Array<{ x: number; y: number; r: number; delay: number; dur: number; tint: string; baseOpacity: number }> =
  Array.from({ length: 108 }, (_, i) => {
    const seed = (i + 1) * 9301 + 49297;
    const x = ((seed * 37 + i * 19) % (CANVAS_W - 16)) + 8;
    const y = ((seed * 73 + i * 53) % (CANVAS_H - 16)) + 8;
    const r = i % 17 === 0 ? 1.65 : i % 5 === 0 ? 1.15 : 0.72;
    const delay = Number(((i * 0.29) % 5.2).toFixed(2));
    const dur = Number((2.4 + (i % 6) * 0.7).toFixed(2));
    const tint = i % 11 === 0 ? '#7de8f5' : i % 13 === 0 ? '#f6d88a' : i % 9 === 0 ? '#c3b5ff' : '#eef4ff';
    const baseOpacity = i % 4 === 0 ? 0.85 : 0.45;
    return { x, y, r, delay, dur, tint, baseOpacity };
  });

// Sparkling asteroid belt micro-dots around the background solar system
const ASTEROID_BELT: Array<{ x: number; y: number; r: number; opacity: number }> = Array.from({ length: 68 }, (_, i) => {
  const angle = (i / 68) * Math.PI * 2 + (i % 3) * 0.04;
  const rx = 64 + (i % 5) * 4.5;
  const ry = 20 + (i % 5) * 1.4;
  return {
    x: Number((Math.cos(angle) * rx).toFixed(1)),
    y: Number((Math.sin(angle) * ry).toFixed(1)),
    r: i % 4 === 0 ? 1.05 : 0.65,
    opacity: i % 3 === 0 ? 0.72 : 0.42,
  };
});

/**
 * Computes curved quadratic path + collision-free label placement for every visible edge
 * so relationship pills never stack on top of each other at center intersections.
 */
function layoutEdgesWithAntiCollision(
  edges: KnowledgeEdge[],
  nodeMap: Map<string, KnowledgeNode>,
) {
  const placedBoxes: Array<{ x: number; y: number }> = [];
  const LABEL_W = 78;
  const LABEL_H = 22;

  const collides = (lx: number, ly: number) =>
    placedBoxes.some((b) => Math.abs(b.x - lx) < LABEL_W && Math.abs(b.y - ly) < LABEL_H);

  return edges
    .map((edge, idx) => {
      const src = nodeMap.get(edge.sourceId);
      const tgt = nodeMap.get(edge.targetId);
      if (!src || !tgt || src.x === undefined || tgt.x === undefined) return null;

      const x1 = src.x;
      const y1 = src.y!;
      const x2 = tgt.x;
      const y2 = tgt.y!;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.max(1, Math.hypot(dx, dy));
      // Perpendicular unit normal
      const nx = -dy / len;
      const ny = dx / len;

      // Subtle alternating curve so crossing chords separate visually
      const curveSign = idx % 2 === 0 ? 1 : -1;
      const curveOffset = Math.min(42, Math.max(18, len * 0.08)) * curveSign;
      const cx = (x1 + x2) / 2 + nx * curveOffset;
      const cy = (y1 + y2) / 2 + ny * curveOffset;

      // Evaluate quadratic Bezier point at t in [0, 1]
      const quadAt = (t: number) => {
        const mt = 1 - t;
        return {
          x: mt * mt * x1 + 2 * mt * t * cx + t * t * x2,
          y: mt * mt * y1 + 2 * mt * t * cy + t * t * y2,
        };
      };

      // Try several parameter positions & perpendicular nudges to avoid label collisions
      const candidates: Array<{ x: number; y: number }> = [];
      for (const t of [0.5, 0.36, 0.64, 0.28, 0.72]) {
        const pt = quadAt(t);
        candidates.push(pt);
        candidates.push({ x: pt.x + nx * 24, y: pt.y + ny * 24 });
        candidates.push({ x: pt.x - nx * 24, y: pt.y - ny * 24 });
      }

      let chosen = candidates[0];
      for (const cand of candidates) {
        const clampedX = Math.max(52, Math.min(CANVAS_W - 52, cand.x));
        const clampedY = Math.max(22, Math.min(CANVAS_H - 22, cand.y));
        if (!collides(clampedX, clampedY)) {
          chosen = { x: clampedX, y: clampedY };
          break;
        }
      }
      placedBoxes.push(chosen);

      return {
        edge,
        pathD: `M ${x1} ${y1} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2} ${y2}`,
        labelX: chosen.x,
        labelY: chosen.y,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}

export function IdeaConstellation({
  books,
  recalls,
  reviewEvents,
  graph,
  selectedBookFilterId,
  onSelectBookFilter,
  onOpenBook,
  onStartRecall,
  onUpdateGraph,
}: IdeaConstellationProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef<{ nodeId: string; moved: boolean } | null>(null);

  const isSparseKnowledgeBase =
    books.length + (graph.customNodes || []).length < 4 || (graph.edges || []).length === 0;
  const [viewMode, setViewMode] = useState<'graph' | 'list'>(isSparseKnowledgeBase ? 'list' : 'graph');
  const [showAdvancedControls, setShowAdvancedControls] = useState(false);
  const [relationFilter, setRelationFilter] = useState<OntologyRelation | 'all'>('all');
  const [activeTagFilter, setActiveTagFilter] = useState<string | null>(null);
  const [showTagNebulae, setShowTagNebulae] = useState(true);
  const [floatingLabels, setFloatingLabels] = useState(true);
  const [hoverNames, setHoverNames] = useState(true);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [mapZoom, setMapZoom] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedTagNebula, setSelectedTagNebula] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<'none' | 'add-node' | 'connect'>('none');

  // Add Node form state
  const [newKind, setNewKind] = useState<GraphNodeKind>('theme');
  const [newLabel, setNewLabel] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [placementSuggestion, setPlacementSuggestion] = useState<{
    newNodeId: string;
    newNodeLabel: string;
    targetId: string;
    targetLabel: string;
    relation: OntologyRelation;
    confidence: number;
    strength: number;
  } | null>(null);

  // Connect form state
  const [connectSourceId, setConnectSourceId] = useState('');
  const [connectTargetId, setConnectTargetId] = useState('');
  const [connectRelation, setConnectRelation] = useState<OntologyRelation>('reinforces');
  const [connectNote, setConnectNote] = useState('');
  const [connectSuggestion, setConnectSuggestion] = useState<{
    relation: OntologyRelation | 'unrelated';
    confidence: number;
    strength: number;
    worth: number;
  } | null>(null);
  const [classifying, setClassifying] = useState(false);

  // Discover Links pending approval queue (never silently saves without user approval)
  const [discovering, setDiscovering] = useState(false);
  const [pendingBridges, setPendingBridges] = useState<PendingBridge[]>([]);
  const [statusMessage, setStatusMessage] = useState('');

  useEffect(() => {
    if (!selectedNodeId && !selectedEdgeId && !selectedTagNebula && !isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedNodeId || selectedEdgeId || selectedTagNebula) {
          setSelectedNodeId(null);
          setSelectedEdgeId(null);
          setSelectedTagNebula(null);
        } else if (isFullscreen) {
          setIsFullscreen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNodeId, selectedEdgeId, selectedTagNebula, isFullscreen]);

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const tagsByBookId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const b of books) {
      map.set(
        b.id,
        getAllTagsForBook(
          b,
          recalls.filter((r) => r.bookId === b.id),
        ),
      );
    }
    return map;
  }, [books, recalls]);

  const libraryTags = useMemo(() => collectLibraryTags(books, recalls), [books, recalls]);

  const totalTakeaways = useMemo(() => {
    const reflectionsCount = books.reduce(
      (sum, b) => sum + b.notes.filter((n) => n.blockId === 'reflection-journal' && !n.deleted).length,
      0,
    );
    return recalls.length + reflectionsCount;
  }, [books, recalls]);

  // Combine live Books + Articles + user custom Idea/Theme nodes with spacious default positions
  const allNodes = useMemo(() => {
    const bookNodes: KnowledgeNode[] = books.slice(0, 14).map((b) => ({
      id: b.id,
      kind: 'book',
      label: b.title,
      summary: b.highlights[0] || b.coverQuote || `${b.title} by ${b.author}`,
      bookId: b.id,
      tone: b.coverTone,
      createdAt: b.lastOpenedAt || '',
    }));

    const combined: KnowledgeNode[] = [...bookNodes, ...(graph.customNodes || [])];
    const booksOnly = combined.filter((n) => n.kind === 'book');
    const customOnly = combined.filter((n) => n.kind !== 'book');

    return combined.map((node) => {
      const savedPos = graph.nodePositions?.[node.id];
      if (savedPos) {
        return { ...node, x: savedPos.x, y: savedPos.y };
      }

      if (node.kind === 'book') {
        const idx = booksOnly.findIndex((b) => b.id === node.id);
        const angle = (idx / Math.max(1, booksOnly.length)) * Math.PI * 2 - Math.PI / 2;
        const x = booksOnly.length === 1 ? CANVAS_W / 2 : Math.round(CANVAS_W / 2 + Math.cos(angle) * 355);
        const y = booksOnly.length === 1 ? CANVAS_H / 2 : Math.round(CANVAS_H / 2 + Math.sin(angle) * 132);
        return { ...node, x, y };
      }

      const cIdx = customOnly.findIndex((c) => c.id === node.id);
      const spreadX =
        customOnly.length === 1
          ? CANVAS_W / 2
          : Math.round(330 + (cIdx / Math.max(1, customOnly.length - 1)) * 360);
      const spreadY = cIdx % 2 === 0 ? 148 : 252;
      return { ...node, x: spreadX, y: spreadY };
    });
  }, [books, graph.customNodes, graph.nodePositions]);

  const nodeMap = useMemo(() => new Map(allNodes.map((n) => [n.id, n])), [allNodes]);

  const validEdges = useMemo(
    () =>
      (graph.edges || []).filter(
        (e) =>
          nodeMap.has(e.sourceId) &&
          nodeMap.has(e.targetId) &&
          (relationFilter === 'all' || e.relation === relationFilter),
      ),
    [graph.edges, nodeMap, relationFilter],
  );

  const edgeLayouts = useMemo(
    () => layoutEdgesWithAntiCollision(validEdges, nodeMap),
    [validEdges, nodeMap],
  );

  // Build Tag Nebula hubs positioned smoothly near the books that share each #tag
  const tagHubs = useMemo(() => {
    if (!showTagNebulae || libraryTags.length === 0) return [];
    const topTags = libraryTags.slice(0, 8);
    return topTags.map(({ tag, count }, idx) => {
      const linkedBookIds = books
        .filter((b) => (tagsByBookId.get(b.id) || []).includes(tag) && nodeMap.has(b.id))
        .map((b) => b.id);
      const linkedNodes = linkedBookIds
        .map((id) => nodeMap.get(id))
        .filter((n): n is NonNullable<typeof n> => Boolean(n));

      let x: number;
      let y: number;
      if (linkedNodes.length >= 2) {
        const cx = linkedNodes.reduce((s, n) => s + (n.x ?? CANVAS_W / 2), 0) / linkedNodes.length;
        const cy = linkedNodes.reduce((s, n) => s + (n.y ?? CANVAS_H / 2), 0) / linkedNodes.length;
        const angle = (idx / Math.max(1, topTags.length)) * Math.PI * 2 + 0.5;
        x = Math.max(85, Math.min(CANVAS_W - 85, Math.round(cx + Math.cos(angle) * 58)));
        y = Math.max(52, Math.min(CANVAS_H - 52, Math.round(cy + Math.sin(angle) * 44)));
      } else if (linkedNodes.length === 1) {
        const n = linkedNodes[0];
        const angle = (idx / Math.max(1, topTags.length)) * Math.PI * 2 - 0.8;
        x = Math.max(85, Math.min(CANVAS_W - 85, Math.round((n.x ?? CANVAS_W / 2) + Math.cos(angle) * 92)));
        y = Math.max(52, Math.min(CANVAS_H - 52, Math.round((n.y ?? CANVAS_H / 2) + Math.sin(angle) * 64)));
      } else {
        const angle = (idx / Math.max(1, topTags.length)) * Math.PI * 2;
        x = Math.round(CANVAS_W / 2 + Math.cos(angle) * 240);
        y = Math.round(CANVAS_H / 2 + Math.sin(angle) * 145);
      }

      return { tag, count, x, y, linkedBookIds };
    });
  }, [showTagNebulae, libraryTags, books, tagsByBookId, nodeMap]);

  const activeTagBookIds = useMemo(() => {
    if (!activeTagFilter) return null;
    const set = new Set<string>();
    for (const [bookId, list] of tagsByBookId.entries()) {
      if (list.includes(activeTagFilter)) set.add(bookId);
    }
    return set;
  }, [activeTagFilter, tagsByBookId]);

  // Dragging handlers on SVG
  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: CANVAS_W / 2, y: CANVAS_H / 2 };
    const rect = svg.getBoundingClientRect();
    const x = Math.max(64, Math.min(CANVAS_W - 64, ((clientX - rect.left) / rect.width) * CANVAS_W));
    const y = Math.max(40, Math.min(CANVAS_H - 44, ((clientY - rect.top) / rect.height) * CANVAS_H));
    return { x: Math.round(x), y: Math.round(y) };
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = draggingRef.current;
    if (!drag) return;
    drag.moved = true;
    const pt = toSvgCoords(e.clientX, e.clientY);
    onUpdateGraph((prev) => ({
      ...prev,
      nodePositions: { ...prev.nodePositions, [drag.nodeId]: pt },
    }));
  };

  const handleSvgPointerUp = () => {
    draggingRef.current = null;
  };

  const runClassifyLink = async (srcId: string, tgtId: string) => {
    const src = nodeMap.get(srcId);
    const tgt = nodeMap.get(tgtId);
    if (!src || !tgt || src.id === tgt.id) return;
    setClassifying(true);
    setConnectSuggestion(null);
    try {
      const res = await classifyOntologyLinkWithPrism({
        source: { kind: src.kind, label: src.label, summary: src.summary },
        target: { kind: tgt.kind, label: tgt.label, summary: tgt.summary },
      });
      const rel = res.answers.relation_type?.choice || 'reinforces';
      const conf = Math.round((res.answers.relation_type?.confidence ?? 0.75) * 100);
      const strength = Math.min(1, Math.max(0.25, (res.answers.connection_strength?.score ?? 2.8) / 4));
      const worth = Math.round((res.answers.worth_connecting?.noul ?? 0.75) * 100);
      setConnectSuggestion({ relation: rel, confidence: conf, strength, worth });
      if (rel !== 'unrelated') {
        setConnectRelation(rel);
        try {
          const rat = await generateLinkRationale({
            sourceLabel: src.label,
            sourceSummary: src.summary,
            targetLabel: tgt.label,
            targetSummary: tgt.summary,
            relation: rel,
          });
          if (rat.note) setConnectNote(rat.note);
        } catch {
          // user can write their own note
        }
      }
    } finally {
      setClassifying(false);
    }
  };

  const handleOpenConnectDrawer = (preselectSource?: string) => {
    const first = preselectSource || allNodes[0]?.id || '';
    const second = allNodes.find((n) => n.id !== first)?.id || '';
    setConnectSourceId(first);
    setConnectTargetId(second);
    setConnectNote('');
    setConnectSuggestion(null);
    setDrawer('connect');
    setSelectedEdgeId(null);
    if (first && second) void runClassifyLink(first, second);
  };

  const handleSaveConnection = () => {
    if (!connectSourceId || !connectTargetId || connectSourceId === connectTargetId) return;
    const exists = (graph.edges || []).some(
      (e) =>
        (e.sourceId === connectSourceId && e.targetId === connectTargetId) ||
        (e.sourceId === connectTargetId && e.targetId === connectSourceId),
    );
    if (exists) {
      setStatusMessage('Those two nodes are already connected — click the bridge to edit it.');
      return;
    }
    const newEdge: KnowledgeEdge = {
      id: `edge-${Date.now()}`,
      sourceId: connectSourceId,
      targetId: connectTargetId,
      relation: connectRelation,
      strength: connectSuggestion?.strength ?? 0.78,
      confidence: connectSuggestion ? connectSuggestion.confidence / 100 : undefined,
      note:
        connectNote.trim() ||
        `${nodeMap.get(connectSourceId)?.label || 'Source'} ${RELATION_META[connectRelation].short.toLowerCase()} ${nodeMap.get(connectTargetId)?.label || 'Target'}.`,
      custom: true,
      createdAt: new Date().toISOString(),
    };
    onUpdateGraph((prev) => ({ ...prev, edges: [...prev.edges, newEdge] }));
    setSelectedEdgeId(newEdge.id);
    setSelectedNodeId(null);
    setDrawer('none');
    setStatusMessage('');
  };

  const handleCreateCustomNode = async () => {
    const cleaned = newLabel.trim();
    if (!cleaned) return;
    const created: KnowledgeNode = {
      id: `${newKind}-${Date.now()}`,
      kind: newKind,
      label: cleaned,
      summary: newSummary.trim() || `Personal ${newKind}: ${cleaned}`,
      custom: true,
      createdAt: new Date().toISOString(),
    };
    onUpdateGraph((prev) => ({
      ...prev,
      customNodes: [...prev.customNodes, created],
    }));
    setNewLabel('');
    setNewSummary('');
    setSelectedNodeId(created.id);
    setDrawer('none');

    if (allNodes.length > 0) {
      try {
        const res = await suggestGraphTargetWithPrism({
          newNode: { kind: created.kind, label: created.label, summary: created.summary },
          candidates: allNodes.slice(0, 10).map((n) => ({
            id: n.id,
            kind: n.kind,
            label: n.label,
            summary: n.summary,
          })),
        });
        const tgtId = res.answers.best_target?.choice;
        const tgt = tgtId ? nodeMap.get(tgtId) : null;
        if (tgt) {
          setPlacementSuggestion({
            newNodeId: created.id,
            newNodeLabel: created.label,
            targetId: tgt.id,
            targetLabel: tgt.label,
            relation: res.answers.relation_type?.choice || (created.kind === 'theme' ? 'applies_to' : 'reinforces'),
            confidence: Math.round((res.answers.best_target?.confidence ?? 0.74) * 100),
            strength: Math.min(1, Math.max(0.4, (res.answers.connection_strength?.score ?? 3) / 4)),
          });
        }
      } catch {
        // non-blocking
      }
    }
  };

  const handleAcceptPlacement = async () => {
    if (!placementSuggestion) return;
    const p = placementSuggestion;
    let note = `${p.newNodeLabel} ${RELATION_META[p.relation].short.toLowerCase()} ${p.targetLabel}.`;
    try {
      const rat = await generateLinkRationale({
        sourceLabel: p.newNodeLabel,
        sourceSummary: nodeMap.get(p.newNodeId)?.summary || p.newNodeLabel,
        targetLabel: p.targetLabel,
        targetSummary: nodeMap.get(p.targetId)?.summary || p.targetLabel,
        relation: p.relation,
      });
      if (rat.note) note = rat.note;
    } catch {
      // keep default note
    }
    const edge: KnowledgeEdge = {
      id: `edge-${Date.now()}`,
      sourceId: p.newNodeId,
      targetId: p.targetId,
      relation: p.relation,
      strength: p.strength,
      confidence: p.confidence / 100,
      note,
      createdAt: new Date().toISOString(),
    };
    onUpdateGraph((prev) => ({ ...prev, edges: [...prev.edges, edge] }));
    setPlacementSuggestion(null);
    setSelectedEdgeId(edge.id);
  };

  // Discover Links across all saved books/articles — queues suggestions for explicit user Approve / Dismiss!
  const handleAutoDiscoverLinks = async () => {
    if (allNodes.length < 2) return;
    setDiscovering(true);
    setStatusMessage('');
    try {
      const existingPairKeys = new Set(
        [...(graph.edges || []), ...pendingBridges].flatMap((e) => [
          `${e.sourceId}|${e.targetId}`,
          `${e.targetId}|${e.sourceId}`,
        ]),
      );
      const candidates: Array<[KnowledgeNode, KnowledgeNode]> = [];
      for (let i = 0; i < allNodes.length && candidates.length < 6; i += 1) {
        for (let j = i + 1; j < allNodes.length && candidates.length < 6; j += 1) {
          const key = `${allNodes[i].id}|${allNodes[j].id}`;
          if (!existingPairKeys.has(key)) {
            candidates.push([allNodes[i], allNodes[j]]);
          }
        }
      }
      if (candidates.length === 0) {
        setStatusMessage('All pairs on your constellation are already connected — add a new book, article, or Idea to grow it.');
        return;
      }

      const scored = await Promise.all(
        candidates.map(async ([a, b]) => {
          const res = await classifyOntologyLinkWithPrism({
            source: { kind: a.kind, label: a.label, summary: a.summary },
            target: { kind: b.kind, label: b.label, summary: b.summary },
          });
          return { a, b, res };
        }),
      );

      const strong = scored
        .filter((item) => {
          const rel = item.res.answers.relation_type?.choice;
          const worth = item.res.answers.worth_connecting?.noul ?? 0;
          const conf = item.res.answers.relation_type?.confidence ?? 0;
          return rel && rel !== 'unrelated' && (worth >= 0.3 || conf >= 0.6);
        })
        .sort(
          (x, y) =>
            (y.res.answers.connection_strength?.score ?? 0) +
            (y.res.answers.relation_type?.confidence ?? 0) -
            ((x.res.answers.connection_strength?.score ?? 0) +
              (x.res.answers.relation_type?.confidence ?? 0)),
        )
        .slice(0, 3);

      if (strong.length === 0) {
        setStatusMessage('No strong hidden bridges found right now — try adding a custom Theme or connecting two nodes manually.');
        return;
      }

      const proposed: PendingBridge[] = [];
      for (const item of strong) {
        const rel = item.res.answers.relation_type!.choice as OntologyRelation;
        let note = `${item.a.label} ${RELATION_META[rel].short.toLowerCase()} ${item.b.label}.`;
        try {
          const rat = await generateLinkRationale({
            sourceLabel: item.a.label,
            sourceSummary: item.a.summary,
            targetLabel: item.b.label,
            targetSummary: item.b.summary,
            relation: rel,
          });
          if (rat.note) note = rat.note;
        } catch {
          // fallback note
        }
        proposed.push({
          id: `pending-${Date.now()}-${proposed.length}`,
          sourceId: item.a.id,
          targetId: item.b.id,
          relation: rel,
          strength: Math.min(1, Math.max(0.45, (item.res.answers.connection_strength?.score ?? 3) / 4)),
          confidence: Math.round((item.res.answers.relation_type?.confidence ?? 0.78) * 100),
          note,
        });
      }

      setPendingBridges((prev) => [...proposed, ...prev]);
      setStatusMessage(`Found ${proposed.length} suggested bridge${proposed.length > 1 ? 's' : ''} — approve or dismiss below.`);
    } finally {
      setDiscovering(false);
    }
  };

  const approvePendingBridge = (bridge: PendingBridge) => {
    const newEdge: KnowledgeEdge = {
      id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      sourceId: bridge.sourceId,
      targetId: bridge.targetId,
      relation: bridge.relation,
      strength: bridge.strength,
      confidence: bridge.confidence / 100,
      note: bridge.note,
      createdAt: new Date().toISOString(),
    };
    onUpdateGraph((prev) => ({ ...prev, edges: [...prev.edges, newEdge] }));
    setPendingBridges((prev) => prev.filter((p) => p.id !== bridge.id));
    setSelectedEdgeId(newEdge.id);
    setSelectedNodeId(null);
  };

  const dismissPendingBridge = (id: string) => {
    setPendingBridges((prev) => prev.filter((p) => p.id !== id));
  };

  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) || null : null;
  const selectedEdge = selectedEdgeId
    ? (graph.edges || []).find((e) => e.id === selectedEdgeId) || null
    : null;
  const inspectorOpen = Boolean(selectedNode || selectedEdge || selectedTagNebula);

  const selectedTagBooks = selectedTagNebula
    ? books.filter((b) => (tagsByBookId.get(b.id) || []).includes(selectedTagNebula))
    : [];
  const selectedTagRecalls = selectedTagNebula
    ? recalls.filter((r) => (r.tags || []).includes(selectedTagNebula))
    : [];

  const selectedBook = selectedNode?.kind === 'book' ? bookMap.get(selectedNode.id) || null : null;
  const selectedNodeEdges = selectedNode
    ? (graph.edges || []).filter((e) => e.sourceId === selectedNode.id || e.targetId === selectedNode.id)
    : [];
  const selectedBookRecalls = selectedBook
    ? recalls.filter((r) => r.bookId === selectedBook.id)
    : [];
  const selectedBookEvents = selectedBook
    ? reviewEvents.filter((ev) => ev.bookId === selectedBook.id).slice(0, 6)
    : [];

  return (
    <section className={`constellation-stage ${isFullscreen ? 'is-fullscreen' : ''}`}>
      {/* Header + Action Controls + Graph/List Toggle */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.65rem' }}>
        <div>
          <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#f5bc62' }}>
            Living Idea Constellation · Customizable Knowledge Graph
          </div>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.14rem', color: '#faf7f0' }}>
            Drag stars to arrange · Click any node or bridge to open the inspector
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <div
            role="group"
            aria-label="Constellation view mode"
            style={{
              display: 'inline-flex',
              padding: '0.14rem',
              borderRadius: '9px',
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.14)',
              gap: '0.12rem',
            }}
          >
            <button
              type="button"
              className="btn btn-sm"
              style={{
                padding: '0.24rem 0.55rem',
                fontSize: '0.73rem',
                background: viewMode === 'graph' ? '#faf7f0' : 'transparent',
                color: viewMode === 'graph' ? '#142420' : '#d5e4dc',
                borderColor: 'transparent',
              }}
              onClick={() => setViewMode('graph')}
            >
              <Network size={12} /> Graph
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{
                padding: '0.24rem 0.55rem',
                fontSize: '0.73rem',
                background: viewMode === 'list' ? '#faf7f0' : 'transparent',
                color: viewMode === 'list' ? '#142420' : '#d5e4dc',
                borderColor: 'transparent',
              }}
              onClick={() => setViewMode('list')}
            >
              <List size={12} /> List
            </button>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.22)', color: '#faf7f0' }}
            onClick={() => setDrawer(drawer === 'add-node' ? 'none' : 'add-node')}
          >
            <Plus size={13} /> Add Idea / Theme
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.22)', color: '#faf7f0' }}
            disabled={allNodes.length < 2}
            onClick={() => (drawer === 'connect' ? setDrawer('none') : handleOpenConnectDrawer())}
          >
            <Link2 size={13} /> Connect
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: showAdvancedControls ? '#faf7f0' : 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.22)', color: showAdvancedControls ? '#142420' : '#faf7f0' }}
            aria-expanded={showAdvancedControls}
            onClick={() => setShowAdvancedControls((v) => !v)}
          >
            <SlidersHorizontal size={13} /> Filters
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: '#f5bc62', borderColor: '#f5bc62', color: '#1b1a16' }}
            disabled={discovering || allNodes.length < 2}
            onClick={handleAutoDiscoverLinks}
          >
            <Compass size={13} className={discovering ? 'spin' : ''} />{' '}
            {discovering ? 'Discovering…' : 'Discover Links'}
          </button>
          {viewMode === 'graph' && Object.keys(graph.nodePositions || {}).length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ color: '#c4d6cc', padding: '0.3rem' }}
              title="Reset custom star positions"
              aria-label="Reset layout"
              onClick={() => onUpdateGraph((prev) => ({ ...prev, nodePositions: {} }))}
            >
              <RotateCcw size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Gentle Empty/Early-Stage Guidance when fewer than 3 takeaways exist */}
      {totalTakeaways < 3 && (
        <div
          style={{
            padding: '0.62rem 0.85rem',
            borderRadius: '10px',
            background: 'rgba(250, 247, 240, 0.08)',
            border: '1px solid rgba(250, 247, 240, 0.14)',
            fontSize: '0.78rem',
            color: 'rgba(250, 247, 240, 0.88)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <span>
            <Sparkles size={13} style={{ display: 'inline', verticalAlign: '-2px', color: '#f5bc62', marginInlineEnd: '0.35rem' }} />
            You have {totalTakeaways} saved {totalTakeaways === 1 ? 'takeaway' : 'takeaways'} so far. Capture 3+ takeaways across your books &amp; articles to watch richer cross-book bridges light up — or click <strong>Discover Links</strong> to suggest bridges now.
          </span>
        </div>
      )}

      {/* Progressively Disclosed Ontology Filters & Tag Clusters */}
      {(showAdvancedControls || relationFilter !== 'all' || activeTagFilter) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', padding: '0.65rem 0.8rem', borderRadius: '11px', background: 'rgba(10, 18, 22, 0.36)', border: '1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`mood-chip ${relationFilter === 'all' ? 'active' : ''}`}
              style={{ fontSize: '0.7rem', padding: '0.22rem 0.58rem' }}
              onClick={() => setRelationFilter('all')}
            >
              All Links ({(graph.edges || []).length})
            </button>
            {(Object.keys(RELATION_META) as OntologyRelation[]).map((rel) => {
              const meta = RELATION_META[rel];
              const count = (graph.edges || []).filter((e) => e.relation === rel).length;
              return (
                <button
                  key={rel}
                  type="button"
                  className={`mood-chip ${relationFilter === rel ? 'active' : ''}`}
                  style={{ fontSize: '0.7rem', padding: '0.22rem 0.58rem', display: 'inline-flex', alignItems: 'center', gap: '0.32rem' }}
                  onClick={() => setRelationFilter(relationFilter === rel ? 'all' : rel)}
                >
                  <span style={{ inlineSize: '7px', blockSize: '7px', borderRadius: '999px', background: meta.color }} />
                  {meta.short}{count > 0 ? ` (${count})` : ''}
                </button>
              );
            })}

            {libraryTags.length > 0 && (
              <button
                type="button"
                className={`mood-chip ${showTagNebulae ? 'active' : ''}`}
                style={{ fontSize: '0.7rem', padding: '0.22rem 0.58rem', marginInlineStart: 'auto', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                onClick={() => setShowTagNebulae((v) => !v)}
              >
                <Tag size={11} /> {showTagNebulae ? 'Tag Nebulae On' : 'Tag Nebulae Off'}
              </button>
            )}
          </div>

          {libraryTags.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', fontSize: '0.71rem' }}>
              <span style={{ color: 'rgba(244,240,230,0.68)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontWeight: 600 }}>
                <Tag size={11} color="#7de0b2" /> Tag Clusters:
              </span>
              {activeTagFilter && (
                <button
                  type="button"
                  className="mood-chip"
                  style={{ fontSize: '0.68rem', padding: '0.16rem 0.48rem' }}
                  onClick={() => {
                    setActiveTagFilter(null);
                    setSelectedTagNebula(null);
                  }}
                >
                  All stars ×
                </button>
              )}
              {libraryTags.slice(0, 10).map(({ tag, count }) => {
                const active = activeTagFilter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    className={`mood-chip ${active ? 'active' : ''}`}
                    style={{ fontSize: '0.69rem', padding: '0.18rem 0.52rem' }}
                    onClick={() => {
                      const next = active ? null : tag;
                      setActiveTagFilter(next);
                      if (next) {
                        setSelectedTagNebula(next);
                        setSelectedNodeId(null);
                        setSelectedEdgeId(null);
                      } else {
                        setSelectedTagNebula(null);
                      }
                    }}
                  >
                    #{tag} <span style={{ opacity: 0.65 }}>{count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Pending Discovered Bridges (Explicit Approve / Dismiss Queue) */}
      {pendingBridges.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', padding: '0.75rem 0.9rem', borderRadius: '12px', background: 'rgba(245, 188, 98, 0.12)', border: '1px solid rgba(245, 188, 98, 0.34)' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#f5bc62' }}>
            Suggested Bridges — Review &amp; Approve ({pendingBridges.length})
          </div>
          {pendingBridges.map((bridge) => {
            const meta = RELATION_META[bridge.relation];
            return (
              <div
                key={bridge.id}
                style={{
                  padding: '0.62rem 0.78rem',
                  borderRadius: '10px',
                  background: 'rgba(13, 22, 25, 0.65)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.6rem',
                }}
              >
                <div style={{ flex: 1, minInlineSize: '220px' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#faf7f0' }}>
                    {nodeMap.get(bridge.sourceId)?.label} →{' '}
                    <span style={{ color: meta.color }}>{meta.label}</span> →{' '}
                    {nodeMap.get(bridge.targetId)?.label}{' '}
                    <span style={{ fontSize: '0.72rem', color: 'rgba(250,247,240,0.65)', fontWeight: 400 }}>
                      ({bridge.confidence}% fit)
                    </span>
                  </div>
                  <div style={{ fontSize: '0.77rem', color: 'rgba(244,240,230,0.82)', marginBlockStart: '0.18rem', lineHeight: 1.45 }}>
                    {bridge.note}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#4ad39b', borderColor: '#4ad39b', color: '#10241d' }}
                    onClick={() => approvePendingBridge(bridge)}
                  >
                    <Check size={12} /> Approve
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: '#c4d6cc' }}
                    onClick={() => dismissPendingBridge(bridge.id)}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 1: Deep-Space Star Map + Right-Side Mastery Rail */}
      {viewMode === 'graph' ? (
        <div className="starmap-workspace">
          {/* Left: Star Map Frame */}
          <div className="starmap-frame">
            <div className="starmap-frame-bar">
              <span style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#7b8fa6' }}>
                CONSTELLATION
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
                <label className="starmap-toggle">
                  <input
                    type="checkbox"
                    checked={floatingLabels}
                    onChange={(e) => setFloatingLabels(e.target.checked)}
                  />
                  <span className="starmap-switch" aria-hidden="true" />
                  <span>FLOATING LABELS</span>
                </label>
                <label className="starmap-toggle">
                  <input
                    type="checkbox"
                    checked={hoverNames}
                    onChange={(e) => setHoverNames(e.target.checked)}
                  />
                  <span className="starmap-switch" aria-hidden="true" />
                  <span>HOVER NAMES</span>
                </label>
                <button
                  type="button"
                  className="starmap-zoom-btn"
                  style={{ inlineSize: 'auto', padding: '0 0.55rem', gap: '0.32rem', fontSize: '0.68rem', fontFamily: 'var(--font-mono)' }}
                  onClick={() => setIsFullscreen((v) => !v)}
                  aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
                  title={isFullscreen ? 'Exit full screen (Esc)' : 'Expand Star Map to full screen'}
                >
                  {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                  <span>{isFullscreen ? 'EXIT' : 'FULL SCREEN'}</span>
                </button>
              </div>
            </div>

            <div style={{ position: 'relative', overflow: 'hidden', borderRadius: '12px', border: '1px solid rgba(125, 224, 245, 0.1)' }}>
              <svg
                ref={svgRef}
                className="cosmic-constellation-svg"
                viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
                onPointerMove={handleSvgPointerMove}
                onPointerUp={handleSvgPointerUp}
                onPointerLeave={() => {
                  handleSvgPointerUp();
                  setHoveredNodeId(null);
                }}
                style={{
                  inlineSize: '100%',
                  blockSize: isFullscreen ? 'calc(100dvh - 230px)' : 'auto',
                  minBlockSize: isFullscreen ? '460px' : '400px',
                  maxBlockSize: isFullscreen ? 'none' : '510px',
                  touchAction: 'none',
                  userSelect: 'none',
                  display: 'block',
                }}
                role="img"
                aria-label="Interactive cosmic Star Map of books, articles, tags, ideas, themes, and typed links"
              >
                <defs>
                  <radialGradient id="cosmos-void" cx="52%" cy="48%" r="72%">
                    <stop offset="0%" stopColor="#09111f" />
                    <stop offset="55%" stopColor="#050912" />
                    <stop offset="100%" stopColor="#03050a" />
                  </radialGradient>
                  <radialGradient id="sun-core" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#fff9db" />
                    <stop offset="45%" stopColor="#fde49c" />
                    <stop offset="78%" stopColor="#f2b655" stopOpacity="0.6" />
                    <stop offset="100%" stopColor="#f2b655" stopOpacity="0" />
                  </radialGradient>
                  <radialGradient id="galaxy-core" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
                    <stop offset="35%" stopColor="#c9a8ff" stopOpacity="0.65" />
                    <stop offset="70%" stopColor="#6a52b8" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#6a52b8" stopOpacity="0" />
                  </radialGradient>
                  <filter id="cosmic-glow" x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="3.4" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                  <filter id="soft-halo" x="-60%" y="-60%" width="220%" height="220%">
                    <feGaussianBlur stdDeviation="6" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* Ultra-Deep Space Void */}
                <rect x="0" y="0" width={CANVAS_W} height={CANVAS_H} fill="url(#cosmos-void)" />

                {/* 108 Crisp Pinprick Twinkling Stars */}
                {COSMIC_STARFIELD.map((s, i) => (
                  <circle
                    key={`bg-${i}`}
                    className="cosmic-star"
                    cx={s.x}
                    cy={s.y}
                    r={s.r}
                    fill={s.tint}
                    opacity={s.baseOpacity}
                    style={{
                      animationDelay: `${s.delay}s`,
                      animationDuration: `${s.dur}s`,
                    }}
                  />
                ))}

                {/* Distant Spiral Galaxy (upper-left cosmic void) */}
                <g transform="translate(118, 138) rotate(-18)" opacity="0.82">
                  <g className="cosmic-galaxy-spin">
                    <ellipse cx="0" cy="0" rx="34" ry="13" fill="url(#galaxy-core)" />
                    <path
                      d="M -26 2 C -14 -10, 12 -9, 25 -2"
                      fill="none"
                      stroke="#d7c2ff"
                      strokeWidth="1.2"
                      strokeOpacity="0.55"
                      strokeDasharray="2 3"
                    />
                    <path
                      d="M 26 -2 C 14 10, -12 9, -25 2"
                      fill="none"
                      stroke="#b594ff"
                      strokeWidth="1.1"
                      strokeOpacity="0.48"
                      strokeDasharray="1.5 3"
                    />
                    <circle cx="0" cy="0" r="3.4" fill="#fffaf0" filter="url(#cosmic-glow)" />
                    <circle cx="-13" cy="-3" r="0.9" fill="#e6dcff" />
                    <circle cx="14" cy="3" r="0.9" fill="#e6dcff" />
                    <circle cx="-21" cy="1" r="0.7" fill="#c3a6ff" />
                    <circle cx="20" cy="-2" r="0.8" fill="#c3a6ff" />
                  </g>
                </g>

                {/* 3D-Tilted Solar System Diorama (right-center background scenery) */}
                <g transform="translate(710, 218) rotate(8)" opacity="0.86">
                  {/* Tilted Planetary Orbits */}
                  <ellipse cx="0" cy="0" rx="38" ry="12" fill="none" stroke="#4a6b8a" strokeWidth="0.6" strokeOpacity="0.45" />
                  <ellipse cx="0" cy="0" rx="64" ry="20" fill="none" stroke="#4a6b8a" strokeWidth="0.65" strokeOpacity="0.42" />
                  <ellipse cx="0" cy="0" rx="102" ry="32" fill="none" stroke="#4a6b8a" strokeWidth="0.7" strokeOpacity="0.4" />
                  <ellipse cx="0" cy="0" rx="146" ry="46" fill="none" stroke="#53789c" strokeWidth="0.7" strokeOpacity="0.36" />
                  <ellipse cx="0" cy="0" rx="192" ry="60" fill="none" stroke="#53789c" strokeWidth="0.65" strokeOpacity="0.3" />

                  {/* Sparkling Asteroid Belt */}
                  {ASTEROID_BELT.map((rock, idx) => (
                    <circle key={`ast-${idx}`} cx={rock.x} cy={rock.y} r={rock.r} fill="#d8c8a8" opacity={rock.opacity} />
                  ))}

                  {/* Glowing Golden Sun */}
                  <circle cx="0" cy="0" r="34" fill="url(#sun-core)" opacity="0.55" />
                  <circle cx="0" cy="0" r="14.5" fill="#fff3c4" filter="url(#soft-halo)" />

                  {/* Orbiting Inner Warm Planet */}
                  <g className="cosmic-planet-1">
                    <circle cx="-86" cy="-4" r="6.8" fill="#cf8a42" stroke="#f6c786" strokeWidth="0.6" />
                  </g>

                  {/* Ringed Saturn-Like Planet */}
                  <g transform="translate(-44, -27) rotate(-14)">
                    <ellipse cx="0" cy="0" rx="12" ry="3.4" fill="none" stroke="#d9c29c" strokeWidth="1.2" strokeOpacity="0.75" />
                    <circle cx="0" cy="0" r="5" fill="#d9a566" />
                  </g>

                  {/* Outer Cyan Ice Planet with Delicate Ring */}
                  <g transform="translate(158, 22) rotate(-12)">
                    <ellipse cx="0" cy="0" rx="12.5" ry="3.8" fill="none" stroke="#8de8f5" strokeWidth="1" strokeOpacity="0.72" />
                    <circle cx="0" cy="0" r="6.2" fill="#6ad5e8" filter="url(#cosmic-glow)" />
                  </g>
                </g>

                {/* Zoomable Constellation Layer (Nodes, Bridges, Tag Nebulae) */}
                <g
                  transform={`translate(${CANVAS_W / 2}, ${CANVAS_H / 2}) scale(${mapZoom}) translate(${-CANVAS_W / 2}, ${-CANVAS_H / 2})`}
                  style={{ transition: 'transform 180ms ease-out' }}
                >
                  {/* Tag Gravity Filaments */}
                  {showTagNebulae &&
                    tagHubs.map((hub) => {
                      const isTagHighlighted = activeTagFilter === hub.tag || selectedTagNebula === hub.tag;
                      const dimmed = Boolean(activeTagFilter && activeTagFilter !== hub.tag);
                      return hub.linkedBookIds.map((bookId) => {
                        const bNode = nodeMap.get(bookId);
                        if (!bNode) return null;
                        const bx = bNode.x ?? CANVAS_W / 2;
                        const by = bNode.y ?? CANVAS_H / 2;
                        return (
                          <line
                            key={`tag-link-${hub.tag}-${bookId}`}
                            className={isTagHighlighted ? 'cosmic-tag-filament active' : 'cosmic-tag-filament'}
                            x1={hub.x}
                            y1={hub.y}
                            x2={bx}
                            y2={by}
                            stroke="#73e4f2"
                            strokeOpacity={dimmed ? 0.06 : isTagHighlighted ? 0.72 : 0.22}
                            strokeWidth={isTagHighlighted ? 1.6 : 0.9}
                            strokeDasharray="2 5"
                          />
                        );
                      });
                    })}

                  {/* Crisp Luminous Constellation Bridges + Traveling Light Pulses */}
                  {edgeLayouts.map(({ edge, pathD, labelX, labelY }, eIdx) => {
                    const meta = RELATION_META[edge.relation] || RELATION_META.reinforces;
                    const isSelected = selectedEdgeId === edge.id;
                    const touchesFilteredTag =
                      !activeTagBookIds ||
                      activeTagBookIds.has(edge.sourceId) ||
                      activeTagBookIds.has(edge.targetId);
                    const strokeW = isSelected ? 2.4 : 1.15;
                    const pillW = Math.max(56, meta.short.length * 6 + 16);

                    return (
                      <g
                        key={edge.id}
                        style={{ cursor: 'pointer', opacity: touchesFilteredTag ? 1 : 0.16 }}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setSelectedEdgeId(isSelected ? null : edge.id);
                          setSelectedNodeId(null);
                          setSelectedTagNebula(null);
                        }}
                      >
                        <path d={pathD} fill="none" stroke="transparent" strokeWidth="18" />
                        <path
                          d={pathD}
                          fill="none"
                          stroke={isSelected ? meta.color : '#8da9b8'}
                          strokeOpacity={isSelected ? 0.96 : 0.58}
                          strokeWidth={strokeW}
                          strokeDasharray={meta.dash}
                          strokeLinecap="round"
                        />
                        {touchesFilteredTag && (
                          <circle className="cosmic-pulse-orb" r={isSelected ? 2.8 : 2.0} fill={meta.color} filter="url(#cosmic-glow)">
                            <animateMotion
                              dur={`${4.4 + (eIdx % 4) * 0.9}s`}
                              begin={`${(eIdx * 0.7) % 3}s`}
                              repeatCount="indefinite"
                              path={pathD}
                            />
                          </circle>
                        )}
                        {(floatingLabels || isSelected) && (
                          <>
                            <rect
                              x={labelX - pillW / 2}
                              y={labelY - 9}
                              width={pillW}
                              height="18"
                              rx="9"
                              fill={isSelected ? meta.color : 'rgba(6, 12, 22, 0.86)'}
                              stroke={meta.color}
                              strokeWidth={isSelected ? 0 : 0.85}
                            />
                            <text
                              x={labelX}
                              y={labelY + 3}
                              textAnchor="middle"
                              fontSize="8.8"
                              fontFamily="var(--font-mono)"
                              fontWeight="600"
                              fill={isSelected ? '#071018' : meta.color}
                            >
                              {meta.short}
                            </text>
                          </>
                        )}
                      </g>
                    );
                  })}

                  {/* Glowing #Tag Nebula Hubs */}
                  {showTagNebulae &&
                    tagHubs.map((hub) => {
                      const isSelected = selectedTagNebula === hub.tag || activeTagFilter === hub.tag;
                      const isHovered = hoveredNodeId === `tag:${hub.tag}`;
                      const dimmed = Boolean(activeTagFilter && activeTagFilter !== hub.tag);
                      const showLabel = floatingLabels || isSelected || (hoverNames && isHovered);
                      return (
                        <g
                          key={`tag-hub-${hub.tag}`}
                          style={{ cursor: 'pointer', opacity: dimmed ? 0.2 : 1, transition: 'opacity 200ms ease' }}
                          onMouseEnter={() => setHoveredNodeId(`tag:${hub.tag}`)}
                          onMouseLeave={() => setHoveredNodeId(null)}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            const next = selectedTagNebula === hub.tag ? null : hub.tag;
                            setSelectedTagNebula(next);
                            setActiveTagFilter(next);
                            setSelectedNodeId(null);
                            setSelectedEdgeId(null);
                          }}
                        >
                          <circle
                            className="star-corona"
                            cx={hub.x}
                            cy={hub.y}
                            r={isSelected ? 19 : 13}
                            fill="#a78bfa"
                            opacity={isSelected ? 0.28 : 0.14}
                          />
                          <circle
                            cx={hub.x}
                            cy={hub.y}
                            r={isSelected ? 7.5 : 5.8}
                            fill="#0c1324"
                            stroke="#c4b5fd"
                            strokeWidth={isSelected ? 1.8 : 1.15}
                          />
                          <text x={hub.x} y={hub.y + 2.8} textAnchor="middle" fontSize="7.8" fontWeight="700" fill="#ddd6fe">
                            #
                          </text>
                          {showLabel && (
                            <text
                              x={hub.x + 12}
                              y={hub.y + 3.5}
                              textAnchor="start"
                              fontSize="10"
                              fontFamily="var(--font-mono)"
                              fontWeight={isSelected ? '700' : '500'}
                              fill={isSelected ? '#ddd6fe' : 'rgba(196, 181, 253, 0.88)'}
                            >
                              #{hub.tag}
                            </text>
                          )}
                        </g>
                      );
                    })}

                  {/* Mastery-Scaled Translucent Star Nodes (star size ≈ mastery) */}
                  {allNodes.map((node, nIdx) => {
                    const x = node.x ?? CANVAS_W / 2;
                    const y = node.y ?? CANVAS_H / 2;
                    const isSelected =
                      selectedNodeId === node.id || (node.kind === 'book' && selectedBookFilterId === node.id);
                    const isHovered = hoveredNodeId === node.id;
                    const dimmed = Boolean(
                      activeTagBookIds && node.kind === 'book' && !activeTagBookIds.has(node.id),
                    );
                    const linkedBook = node.kind === 'book' ? bookMap.get(node.id) : null;
                    const masteryPct = linkedBook?.retentionPct ?? null;
                    const bookStars =
                      node.kind === 'book'
                        ? Math.min(
                            5,
                            recalls.filter((r) => r.bookId === node.id).length +
                              (linkedBook?.notes.filter((n) => n.blockId === 'reflection-journal' && !n.deleted).length || 0),
                          )
                        : 0;

                    // star size ≈ mastery (radius scales smoothly from 9px to 15.5px)
                    const coreRadius =
                      node.kind === 'book'
                        ? masteryPct !== null
                          ? Math.round(9 + (masteryPct / 100) * 6.5)
                          : 9.5 + Math.min(3, bookStars)
                        : 10.5;
                    const haloRadius = coreRadius + (isSelected ? 12 : 8);

                    const starColor =
                      node.kind === 'book'
                        ? masteryPct !== null && masteryPct >= 75
                          ? '#8ef3ff'
                          : '#58c9d8'
                        : node.kind === 'theme'
                          ? '#f5bc62'
                          : '#c4b5fd';

                    const shortLabel = node.label.length > 26 ? `${node.label.slice(0, 26)}…` : node.label;
                    const showLabel = floatingLabels || isSelected || (hoverNames && isHovered);
                    // Place label cleanly on the side with more room so it never overlaps center
                    const labelOnLeft = x > CANVAS_W - 210;

                    return (
                      <g
                        key={node.id}
                        className="constellation-node"
                        style={{ cursor: 'grab', opacity: dimmed ? 0.18 : 1, transition: 'opacity 200ms ease' }}
                        onMouseEnter={() => setHoveredNodeId(node.id)}
                        onMouseLeave={() => setHoveredNodeId(null)}
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          draggingRef.current = { nodeId: node.id, moved: false };
                        }}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          if (draggingRef.current?.moved) return;
                          setSelectedNodeId(selectedNodeId === node.id ? null : node.id);
                          setSelectedEdgeId(null);
                          setSelectedTagNebula(null);
                          if (node.kind === 'book') {
                            onSelectBookFilter(selectedBookFilterId === node.id ? 'all' : node.id);
                          }
                        }}
                      >
                        {/* Translucent Atmospheric Halo Orb */}
                        <circle
                          className="star-corona"
                          cx={x}
                          cy={y}
                          r={haloRadius}
                          fill={starColor}
                          opacity={isSelected ? 0.34 : 0.18}
                          style={{ animationDelay: `${(nIdx * 0.45) % 3}s` }}
                        />

                        {/* Inner Core Star or Translucent Cluster Sphere */}
                        {node.kind === 'book' ? (
                          <>
                            <circle
                              cx={x}
                              cy={y}
                              r={coreRadius}
                              fill={masteryPct !== null ? starColor : 'rgba(88, 178, 194, 0.38)'}
                              stroke={isSelected ? '#ffffff' : starColor}
                              strokeWidth={isSelected ? 2 : 1.1}
                              filter={masteryPct !== null || isSelected ? 'url(#cosmic-glow)' : undefined}
                            />
                            {/* Satellite dots inside halo for saved takeaways */}
                            {Array.from({ length: Math.max(1, bookStars) }, (_, sIdx) => {
                              const a = (sIdx / Math.max(1, bookStars)) * Math.PI * 2 + 0.5;
                              const dist = masteryPct !== null ? coreRadius + 5 : Math.max(3.5, coreRadius * 0.45);
                              return (
                                <circle
                                  key={`sat-${sIdx}`}
                                  cx={x + Math.cos(a) * dist}
                                  cy={y + Math.sin(a) * dist}
                                  r={masteryPct !== null ? 2.1 : 1.9}
                                  fill="#c8fbff"
                                  opacity="0.92"
                                />
                              );
                            })}
                          </>
                        ) : node.kind === 'theme' ? (
                          <polygon
                            points={`${x},${y - 11} ${x + 11},${y} ${x},${y + 11} ${x - 11},${y}`}
                            fill={starColor}
                            stroke="#fff8e6"
                            strokeWidth={isSelected ? 2 : 1.1}
                            filter="url(#cosmic-glow)"
                          />
                        ) : (
                          <polygon
                            points={`${x},${y - 11} ${x + 3.5},${y - 3.5} ${x + 11},${y} ${x + 3.5},${y + 3.5} ${x},${y + 11} ${x - 3.5},${y + 3.5} ${x - 11},${y} ${x - 3.5},${y - 3.5}`}
                            fill={starColor}
                            stroke="#faf7f0"
                            strokeWidth={isSelected ? 1.8 : 1}
                            filter="url(#cosmic-glow)"
                          />
                        )}

                        {showLabel && (
                          <text
                            x={labelOnLeft ? x - haloRadius - 6 : x + haloRadius + 6}
                            y={y + 4}
                            textAnchor={labelOnLeft ? 'end' : 'start'}
                            fontSize="11"
                            fontFamily="var(--font-mono)"
                            fontWeight={isSelected ? '700' : '500'}
                            fill={isSelected ? '#9ff6ff' : '#cfdbe8'}
                          >
                            {shortLabel}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              </svg>

              {/* Floating Bottom-Right Zoom Controls (+ / -) */}
              <div className="starmap-zoom-stack" role="group" aria-label="Star map zoom controls">
                <button
                  type="button"
                  className="starmap-zoom-btn"
                  aria-label="Zoom in"
                  onClick={() => setMapZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
                >
                  <ZoomIn size={14} />
                </button>
                <button
                  type="button"
                  className="starmap-zoom-btn"
                  aria-label="Zoom out"
                  onClick={() => setMapZoom((z) => Math.max(0.75, Number((z - 0.15).toFixed(2))))}
                >
                  <ZoomOut size={14} />
                </button>
              </div>
            </div>

            {/* Crisp Star Map Legend Bar */}
            <div className="starmap-legend-bar">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ inlineSize: '7px', blockSize: '7px', borderRadius: '999px', background: '#7eeef9' }} /> book / article
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ inlineSize: '7px', blockSize: '7px', borderRadius: '999px', background: '#c4b5fd' }} /> #tag
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <span style={{ inlineSize: '7px', blockSize: '7px', borderRadius: '999px', background: '#f5bc62' }} /> theme
              </span>
              <span style={{ opacity: 0.4 }}>|</span>
              <span>star size ≈ mastery</span>
              <span style={{ opacity: 0.4 }}>|</span>
              {(Object.keys(RELATION_META) as OntologyRelation[]).slice(0, 4).map((rel) => (
                <span key={rel} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem' }}>
                  <span style={{ inlineSize: '10px', blockSize: '2px', background: RELATION_META[rel].color, borderRadius: '2px' }} />
                  {RELATION_META[rel].short.toLowerCase()}
                </span>
              ))}
              {(selectedBookFilterId !== 'all' || activeTagFilter || mapZoom !== 1) && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ marginInlineStart: 'auto', color: '#8ef3ff', padding: '0.1rem 0.45rem', fontSize: '0.7rem' }}
                  onClick={() => {
                    onSelectBookFilter('all');
                    setSelectedNodeId(null);
                    setActiveTagFilter(null);
                    setSelectedTagNebula(null);
                    setMapZoom(1);
                  }}
                >
                  Reset view
                </button>
              )}
            </div>
          </div>

          {/* Right: Sleek Dark ALL NODES Mastery Rail */}
          <aside className="starmap-node-rail" aria-label="All constellation nodes">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginBlockEnd: '0.35rem' }}>
              <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#7b8fa6' }}>
                ALL NODES ({allNodes.length})
              </div>
              <div style={{ fontSize: '0.72rem', color: '#6b7e94', lineHeight: 1.35 }}>
                Click a star to inspect takeaways &amp; recall mastery.
              </div>
            </div>

            <div className="starmap-node-rail-list">
              {allNodes.map((node) => {
                const linkedBook = node.kind === 'book' ? bookMap.get(node.id) : null;
                const mastery = linkedBook?.retentionPct ?? null;
                const nodeTags = linkedBook ? (tagsByBookId.get(linkedBook.id) || []).slice(0, 2) : [];
                const isSelected = selectedNodeId === node.id;
                const kindLabel =
                  linkedBook?.sourceKind === 'web-article'
                    ? 'WEB ARTICLE'
                    : linkedBook?.format === 'physical_book'
                      ? 'PHYSICAL BOOK'
                      : node.kind === 'book'
                        ? 'BOOK'
                        : node.kind === 'theme'
                          ? 'THEME'
                          : 'IDEA';

                return (
                  <button
                    key={node.id}
                    type="button"
                    className={`starmap-rail-card ${isSelected ? 'active' : ''}`}
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onClick={() => {
                      setSelectedNodeId(node.id);
                      setSelectedEdgeId(null);
                      setSelectedTagNebula(null);
                      if (node.kind === 'book') onSelectBookFilter(node.id);
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: '0.84rem', color: '#eef4ff', lineHeight: 1.28 }}>
                      {node.label}
                    </div>
                    <div style={{ fontSize: '0.65rem', letterSpacing: '0.09em', textTransform: 'uppercase', color: '#7b8fa6', fontFamily: 'var(--font-mono)' }}>
                      {kindLabel}
                      {nodeTags.length > 0 ? ` · #${nodeTags[0]}` : ''}
                    </div>
                    <div className="starmap-mastery-track">
                      <div
                        className="starmap-mastery-fill"
                        style={{
                          width: `${mastery !== null ? Math.max(8, mastery) : 4}%`,
                          background: mastery !== null ? '#67e8f9' : '#3a4b5f',
                        }}
                      />
                    </div>
                    <div style={{ fontSize: '0.7rem', color: mastery !== null ? '#9adce8' : '#6c7e93', fontFamily: 'var(--font-mono)' }}>
                      {mastery !== null ? `${mastery}% mastery` : node.kind === 'book' ? 'Not tested yet' : 'Custom anchor'}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      ) : (
        /* VIEW 2: Structured List View of Bridges & Nodes */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          {validEdges.length === 0 ? (
            <div style={{ padding: '1.25rem', borderRadius: '12px', background: 'rgba(10,18,21,0.34)', fontSize: '0.84rem', color: 'rgba(244,240,230,0.8)', textAlign: 'center' }}>
              No bridges match this filter yet. Click <strong>Discover Links</strong> or <strong>Connect</strong> to link ideas across your library.
            </div>
          ) : (
            validEdges.map((edge) => {
              const meta = RELATION_META[edge.relation] || RELATION_META.reinforces;
              return (
                <button
                  key={edge.id}
                  type="button"
                  onClick={() => {
                    setSelectedEdgeId(edge.id);
                    setSelectedNodeId(null);
                  }}
                  style={{
                    textAlign: 'left',
                    padding: '0.78rem 0.95rem',
                    borderRadius: '11px',
                    background: selectedEdgeId === edge.id ? 'rgba(250,247,240,0.14)' : 'rgba(10,18,21,0.38)',
                    border: `1px solid ${selectedEdgeId === edge.id ? meta.color : 'rgba(255,255,255,0.1)'}`,
                    color: '#faf7f0',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.28rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', fontSize: '0.84rem', fontWeight: 600 }}>
                    <span>{nodeMap.get(edge.sourceId)?.label}</span>
                    <span style={{ padding: '0.1rem 0.5rem', borderRadius: '999px', background: 'rgba(255,255,255,0.08)', color: meta.color, fontSize: '0.72rem' }}>
                      {meta.label}
                    </span>
                    <span>{nodeMap.get(edge.targetId)?.label}</span>
                  </div>
                  <div style={{ fontSize: '0.79rem', color: 'rgba(244,240,230,0.8)', lineHeight: 1.45 }}>
                    {edge.note}
                  </div>
                </button>
              );
            })
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBlockStart: '0.25rem' }}>
            {allNodes.map((n) => (
              <button
                key={n.id}
                type="button"
                className={`mood-chip ${selectedNodeId === n.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedNodeId(n.id);
                  setSelectedEdgeId(null);
                }}
              >
                {n.kind === 'theme' ? '◆ ' : n.kind === 'idea' ? '✦ ' : '● '}
                {n.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {statusMessage && (
        <div style={{ padding: '0.55rem 0.8rem', borderRadius: '9px', background: 'rgba(74,211,155,0.14)', border: '1px solid rgba(74,211,155,0.3)', fontSize: '0.8rem', color: '#b7f0d4' }}>
          {statusMessage}
        </div>
      )}

      {placementSuggestion && (
        <div style={{ padding: '0.75rem 0.9rem', borderRadius: '11px', background: 'rgba(245,188,98,0.14)', border: '1px solid rgba(245,188,98,0.36)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', fontSize: '0.82rem' }}>
          <span>
            <Sparkles size={13} style={{ display: 'inline', verticalAlign: '-2px', color: '#f5bc62', marginInlineEnd: '0.3rem' }} />
            Suggested link ({placementSuggestion.confidence}% fit):{' '}
            <strong>{placementSuggestion.newNodeLabel}</strong> →{' '}
            <span style={{ color: RELATION_META[placementSuggestion.relation].color, fontWeight: 700 }}>
              {RELATION_META[placementSuggestion.relation].short}
            </span>{' '}
            → <strong>{placementSuggestion.targetLabel}</strong>
          </span>
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#f5bc62', borderColor: '#f5bc62', color: '#1b1a16' }}
              onClick={handleAcceptPlacement}
            >
              Connect Now
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ color: '#c4d6cc' }}
              onClick={() => setPlacementSuggestion(null)}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Drawer 1: Add Custom Idea or Life Theme Node */}
      {drawer === 'add-node' && (
        <div className="hero-catchup-drawer" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '0.84rem', color: '#f5bc62' }}>Add Custom Node to Your Graph</strong>
            <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#c4d6cc', padding: '0.15rem' }} onClick={() => setDrawer('none')}>
              <X size={14} />
            </button>
          </div>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button type="button" className={`mood-chip ${newKind === 'theme' ? 'active' : ''}`} onClick={() => setNewKind('theme')}>
              ◆ Life Theme / Goal
            </button>
            <button type="button" className={`mood-chip ${newKind === 'idea' ? 'active' : ''}`} onClick={() => setNewKind('idea')}>
              ✦ Personal Idea / Mental Model
            </button>
          </div>
          <input
            type="text"
            placeholder={newKind === 'theme' ? 'e.g., Calm Leadership, Deep Focus, Investing…' : 'e.g., Inversion Thinking, Barbell Strategy…'}
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            style={{ padding: '0.48rem 0.7rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(10,18,21,0.7)', color: '#faf7f0', fontSize: '0.84rem' }}
          />
          <input
            type="text"
            placeholder="Optional 1-line note about what this means to you…"
            value={newSummary}
            onChange={(e) => setNewSummary(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && newLabel.trim()) void handleCreateCustomNode(); }}
            style={{ padding: '0.48rem 0.7rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(10,18,21,0.7)', color: '#faf7f0', fontSize: '0.82rem' }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#4ad39b', borderColor: '#4ad39b', color: '#10241d' }}
              disabled={!newLabel.trim()}
              onClick={handleCreateCustomNode}
            >
              Add to Constellation
            </button>
          </div>
        </div>
      )}

      {/* Drawer 2: Connect Any Two Nodes */}
      {drawer === 'connect' && (
        <div className="hero-catchup-drawer" style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '0.84rem', color: '#8be6be' }}>Connect Two Nodes</strong>
            <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#c4d6cc', padding: '0.15rem' }} onClick={() => setDrawer('none')}>
              <X size={14} />
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.5rem' }}>
            <select
              aria-label="Source node"
              value={connectSourceId}
              onChange={(e) => {
                setConnectSourceId(e.target.value);
                void runClassifyLink(e.target.value, connectTargetId);
              }}
              style={{ padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)', background: '#121d21', color: '#faf7f0', fontSize: '0.8rem' }}
            >
              {allNodes.map((n) => (
                <option key={n.id} value={n.id}>From: {n.label}</option>
              ))}
            </select>
            <select
              aria-label="Target node"
              value={connectTargetId}
              onChange={(e) => {
                setConnectTargetId(e.target.value);
                void runClassifyLink(connectSourceId, e.target.value);
              }}
              style={{ padding: '0.45rem 0.6rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)', background: '#121d21', color: '#faf7f0', fontSize: '0.8rem' }}
            >
              {allNodes.filter((n) => n.id !== connectSourceId).map((n) => (
                <option key={n.id} value={n.id}>To: {n.label}</option>
              ))}
            </select>
          </div>

          {classifying ? (
            <div style={{ fontSize: '0.78rem', color: '#a5dcc0' }}>Analyzing conceptual relationship…</div>
          ) : connectSuggestion ? (
            <div style={{ fontSize: '0.78rem', color: '#d8f0e4' }}>
              {connectSuggestion.relation === 'unrelated' ? (
                <span>These look loosely related ({connectSuggestion.worth}% fit) — you can still pick a custom relation below.</span>
              ) : (
                <span>
                  Suggested relation:{' '}
                  <strong style={{ color: RELATION_META[connectSuggestion.relation].color }}>
                    {RELATION_META[connectSuggestion.relation].label}
                  </strong>{' '}
                  ({connectSuggestion.confidence}% confidence)
                </span>
              )}
            </div>
          ) : null}

          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {(Object.keys(RELATION_META) as OntologyRelation[]).map((rel) => (
              <button
                key={rel}
                type="button"
                className={`mood-chip ${connectRelation === rel ? 'active' : ''}`}
                style={{ fontSize: '0.72rem' }}
                onClick={() => setConnectRelation(rel)}
                title={RELATION_META[rel].hint}
              >
                {RELATION_META[rel].label}
              </button>
            ))}
          </div>

          <input
            type="text"
            placeholder="Why do these connect? (editable 1-line insight)"
            value={connectNote}
            onChange={(e) => setConnectNote(e.target.value)}
            style={{ padding: '0.48rem 0.7rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(10,18,21,0.7)', color: '#faf7f0', fontSize: '0.82rem' }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#4ad39b', borderColor: '#4ad39b', color: '#10241d' }}
              disabled={!connectSourceId || !connectTargetId || connectSourceId === connectTargetId}
              onClick={handleSaveConnection}
            >
              Save Bridge
            </button>
          </div>
        </div>
      )}

      {/* Slide-Over Inspector Drawer (Node, Bridge, or #Tag Nebula) */}
      {inspectorOpen && (
        <>
          <div
            className="constellation-drawer-backdrop"
            onClick={() => {
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
              setSelectedTagNebula(null);
            }}
          />
          <aside className="constellation-slide-drawer" aria-label="Constellation inspector">
            <div className="constellation-drawer-header">
              <div>
                <div className="section-kicker" style={{ color: 'var(--brand-forest)' }}>
                  {selectedTagNebula
                    ? 'Tag Nebula Cluster'
                    : selectedEdge
                      ? 'Ontology Bridge'
                      : selectedBook?.sourceKind === 'web-article'
                        ? 'Web Article Node'
                        : selectedBook?.format === 'physical_book'
                          ? 'Physical Book Node'
                          : selectedNode?.kind === 'book'
                            ? 'Book Node'
                            : selectedNode?.kind === 'theme'
                              ? 'Life Theme'
                              : 'Personal Idea'}
                </div>
                <h2 style={{ margin: '0.15rem 0 0', fontFamily: 'var(--font-serif)', fontSize: '1.22rem', color: 'var(--ink-primary)' }}>
                  {selectedTagNebula
                    ? `#${selectedTagNebula}`
                    : selectedEdge
                      ? `${nodeMap.get(selectedEdge.sourceId)?.label} ↔ ${nodeMap.get(selectedEdge.targetId)?.label}`
                      : selectedNode?.label}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Close inspector"
                onClick={() => {
                  setSelectedNodeId(null);
                  setSelectedEdgeId(null);
                  setSelectedTagNebula(null);
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div className="constellation-drawer-body">
              {selectedTagNebula ? (
                <>
                  <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                    Showing all reads, pages, and takeaways connected by <strong>#{selectedTagNebula}</strong>.
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    {selectedTagBooks.map((b) => {
                      const matchingPages = Object.entries(b.pageTags || {})
                        .filter(([, list]) => list.includes(selectedTagNebula))
                        .map(([k]) => k.replace(/^page:/, 'Page ').replace(/^section:/, 'Section '));
                      return (
                        <div key={b.id} className="surface-card" style={{ padding: '0.75rem 0.9rem', background: 'var(--bg-paper)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <strong style={{ fontFamily: 'var(--font-serif)', fontSize: '0.96rem' }}>{b.title}</strong>
                          <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                            {b.author}
                            {matchingPages.length > 0 ? ` · Tagged on ${matchingPages.join(', ')}` : ''}
                          </div>
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBlockStart: '0.15rem' }}>
                            <button type="button" className="btn btn-sm" onClick={() => onOpenBook(b.id)}>
                              <BookOpen size={12} /> Open
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setSelectedTagNebula(null);
                                onStartRecall(b);
                              }}
                            >
                              <Mic size={12} /> Practice This Now
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {selectedTagRecalls.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                        Tagged Takeaways ({selectedTagRecalls.length})
                      </div>
                      {selectedTagRecalls.map((rec) => (
                        <div key={rec.id} style={{ padding: '0.65rem 0.8rem', borderRadius: '9px', background: 'var(--bg-sage-soft)', fontSize: '0.8rem', color: '#184432' }}>
                          “{rec.memoryCrystal}”
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : selectedEdge ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
                    <span className="pill" style={{ fontSize: '0.68rem' }}>
                      {selectedEdge.provenance === 'inferred' || !selectedEdge.custom
                        ? `Suggested connection${selectedEdge.confidence ? ` · ${Math.round(selectedEdge.confidence * 100)}% confidence` : ''}`
                        : 'Created by you'}
                    </span>
                    {selectedEdge.inferredReason && <span>Why: {selectedEdge.inferredReason}</span>}
                  </div>

                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {(Object.keys(RELATION_META) as OntologyRelation[]).map((rel) => (
                      <button
                        key={rel}
                        type="button"
                        className={`btn btn-sm ${selectedEdge.relation === rel ? 'btn-primary' : ''}`}
                        onClick={() =>
                          onUpdateGraph((prev) => ({
                            ...prev,
                            edges: prev.edges.map((e) => (e.id === selectedEdge.id ? { ...e, relation: rel } : e)),
                          }))
                        }
                      >
                        {RELATION_META[rel].label}
                      </button>
                    ))}
                  </div>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: '0.28rem', fontSize: '0.76rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                    Bridge Insight (editable)
                    <textarea
                      rows={3}
                      value={selectedEdge.note}
                      onChange={(e) =>
                        onUpdateGraph((prev) => ({
                          ...prev,
                          edges: prev.edges.map((ed) => (ed.id === selectedEdge.id ? { ...ed, note: e.target.value } : ed)),
                        }))
                      }
                      style={{ padding: '0.55rem 0.7rem', borderRadius: '9px', border: '1px solid var(--border-strong)', background: 'var(--bg-paper)', fontSize: '0.84rem', lineHeight: 1.5 }}
                    />
                  </label>

                  {/* Connected Endpoint Cards */}
                  {[selectedEdge.sourceId, selectedEdge.targetId].map((endId) => {
                    const endNode = nodeMap.get(endId);
                    const endBook = bookMap.get(endId);
                    if (!endNode) return null;
                    return (
                      <div key={endId} className="surface-card" style={{ padding: '0.75rem 0.9rem', background: 'var(--bg-paper)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem' }}>
                          <strong style={{ fontSize: '0.88rem' }}>{endNode.label}</strong>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ fontSize: '0.72rem' }}
                            onClick={() => {
                              setSelectedEdgeId(null);
                              setSelectedNodeId(endNode.id);
                            }}
                          >
                            Inspect →
                          </button>
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
                          “{endNode.summary}”
                        </div>
                        {endBook && (
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBlockStart: '0.2rem' }}>
                            <button type="button" className="btn btn-sm" onClick={() => onOpenBook(endBook.id)}>
                              <BookOpen size={12} /> Open Source
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                setSelectedEdgeId(null);
                                onStartRecall(endBook);
                              }}
                            >
                              <Mic size={12} /> Practice This Now
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ color: '#b93829', alignSelf: 'flex-start' }}
                    onClick={() => {
                      onUpdateGraph((prev) => ({
                        ...prev,
                        edges: prev.edges.filter((e) => e.id !== selectedEdge.id),
                      }));
                      setSelectedEdgeId(null);
                    }}
                  >
                    <Trash2 size={13} /> Remove Bridge
                  </button>
                </>
              ) : selectedNode ? (
                <>
                  {/* Source Link & Actions */}
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    {selectedBook && (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            setSelectedNodeId(null);
                            onStartRecall(selectedBook);
                          }}
                        >
                          <Mic size={13} /> Practice This Now
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => onOpenBook(selectedBook.id)}>
                          <BookOpen size={13} /> Open in Reader
                        </button>
                        {selectedBook.sourceUrl && (
                          <a
                            href={selectedBook.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-ghost btn-sm"
                            style={{ textDecoration: 'none' }}
                          >
                            <Globe size={12} /> Source URL <ExternalLink size={11} />
                          </a>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setSelectedNodeId(null);
                        handleOpenConnectDrawer(selectedNode.id);
                      }}
                    >
                      <Link2 size={12} /> Connect…
                    </button>
                  </div>

                  {/* Book / Article + Page-level Tags */}
                  {selectedBook && (tagsByBookId.get(selectedBook.id) || []).length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.32rem', alignItems: 'center' }}>
                      <Tag size={12} color="var(--brand-forest)" />
                      {(tagsByBookId.get(selectedBook.id) || []).map((t) => (
                        <button
                          key={t}
                          type="button"
                          className="pill pill-sage"
                          style={{ fontSize: '0.7rem', padding: '0.1rem 0.45rem', cursor: 'pointer' }}
                          onClick={() => {
                            setSelectedNodeId(null);
                            setSelectedTagNebula(t);
                            setActiveTagFilter(t);
                          }}
                        >
                          #{t}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Original Quote / Summary */}
                  <div className="surface-card" style={{ padding: '0.8rem 0.95rem', background: 'var(--bg-paper)' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)', marginBlockEnd: '0.25rem' }}>
                      {selectedBook ? 'Original Quote / Highlight' : 'Node Summary'}
                    </div>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: '0.94rem', lineHeight: 1.5, color: 'var(--ink-primary)' }}>
                      “{selectedBook?.highlights[0] || selectedNode.summary}”
                    </div>
                  </div>

                  {/* User's Latest Explanation */}
                  {selectedBookRecalls[0] && (
                    <div className="surface-card" style={{ padding: '0.8rem 0.95rem', background: 'var(--bg-sage-soft)', borderColor: 'rgba(23,107,83,0.22)' }}>
                      <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--brand-forest)', marginBlockEnd: '0.25rem' }}>
                        Your Explanation ({selectedBookRecalls[0].retentionPct}% recall)
                      </div>
                      <div style={{ fontSize: '0.84rem', lineHeight: 1.5, color: 'var(--ink-primary)' }}>
                        {selectedBookRecalls[0].transcript}
                      </div>
                      {selectedBookRecalls[0].userApplicationExample && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginBlockStart: '0.35rem' }}>
                          <strong>My application:</strong> {selectedBookRecalls[0].userApplicationExample}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Connected Bridges */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                      Connected Bridges ({selectedNodeEdges.length})
                    </div>
                    {selectedNodeEdges.length === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>No bridges yet — click Connect above.</div>
                    ) : (
                      selectedNodeEdges.map((edge) => {
                        const otherId = edge.sourceId === selectedNode.id ? edge.targetId : edge.sourceId;
                        const other = nodeMap.get(otherId);
                        const meta = RELATION_META[edge.relation] || RELATION_META.reinforces;
                        return (
                          <button
                            key={edge.id}
                            type="button"
                            className="surface-card"
                            onClick={() => {
                              setSelectedNodeId(null);
                              setSelectedEdgeId(edge.id);
                            }}
                            style={{ padding: '0.6rem 0.78rem', textAlign: 'left', background: 'var(--bg-paper)', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}
                          >
                            <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                              <span style={{ color: 'var(--brand-forest)' }}>{meta.label}</span> → {other?.label}
                            </div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', lineHeight: 1.4 }}>{edge.note}</div>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Recall History */}
                  {selectedBook && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--ink-muted)' }}>
                        Recall History ({selectedBookEvents.length})
                      </div>
                      {selectedBookEvents.length === 0 ? (
                        <div style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>No reviews logged for this item yet.</div>
                      ) : (
                        selectedBookEvents.map((ev) => (
                          <div
                            key={ev.id}
                            style={{
                              padding: '0.5rem 0.7rem',
                              borderRadius: '9px',
                              background: 'var(--bg-paper)',
                              border: '1px solid var(--border-hairline)',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: '0.78rem',
                            }}
                          >
                            <span>
                              <strong>{ev.retentionPct}%</strong> · {ev.reviewSurface.replace(/_/g, ' ')}
                            </span>
                            <span className={`pill ${ev.retentionPct >= RECALL_PASS_THRESHOLD ? 'pill-sage' : 'pill-amber'}`} style={{ fontSize: '0.67rem' }}>
                              {formatTimestamp(ev.reviewedAt)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {selectedNode.custom && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ color: '#b93829', alignSelf: 'flex-start' }}
                      onClick={() => {
                        onUpdateGraph((prev) => ({
                          ...prev,
                          customNodes: prev.customNodes.filter((n) => n.id !== selectedNode.id),
                          edges: prev.edges.filter((e) => e.sourceId !== selectedNode.id && e.targetId !== selectedNode.id),
                        }));
                        setSelectedNodeId(null);
                      }}
                    >
                      <Trash2 size={13} /> Remove Custom Node
                    </button>
                  )}
                </>
              ) : null}
            </div>
          </aside>
        </>
      )}
    </section>
  );
}
