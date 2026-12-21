import { useEffect, useRef } from 'react'
import * as d3 from 'd3'
import { NODE_RADIUS, type Link, type Node } from '../lib/document'

type GraphViewProps = {
  nodes: Node[]
  links: Link[]
  activeSlug: string
  getColor: (category?: string | null) => string
  onSelect: (node: Node) => void
  // 본문 옆 작은 그래프에서는 한 손가락 동작을 페이지 스크롤에 양보한다.
  yieldsTouchToPage?: boolean
  className?: string
}

// 한글은 넓고 영문과 숫자는 좁다. 12px 글자 기준으로 제목 폭의 절반을 어림한다.
const labelHalfWidth = (title: string) => [...shortTitle(title)].reduce((sum, char) => sum + (char > '\u2E80' ? 12 : 7), 0) / 2
const shortTitle = (title: string) => title.length > 18 ? `${title.slice(0, 17)}…` : title

// 화면을 옮겨 다녀도 노드가 제자리에 있도록 문서별 좌표를 기억한다.
const graphPositions = new Map<string, { x: number; y: number }>()

export default function GraphView({ nodes, links, activeSlug, getColor, onSelect, yieldsTouchToPage = false, className = '' }: GraphViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const activeSlugRef = useRef(activeSlug)
  const onSelectRef = useRef(onSelect)
  const showActiveRef = useRef<() => void>(() => {})

  useEffect(() => { onSelectRef.current = onSelect }, [onSelect])

  // 선택한 노드가 바뀔 때는 그래프를 다시 만들지 않고 강조 표시만 옮긴다.
  useEffect(() => {
    activeSlugRef.current = activeSlug
    showActiveRef.current()
  }, [activeSlug])

  useEffect(() => {
    const graphElement = svgRef.current
    if (!graphElement) return
    const svg = d3.select(graphElement)
    svg.selectAll('*').remove()
    if (nodes.length === 0) return

    const graphBounds = graphElement.getBoundingClientRect()
    const width = Math.round(graphBounds.width) || 310
    const height = Math.round(graphBounds.height) || 290
    graphElement.setAttribute('viewBox', `0 0 ${width} ${height}`)

    // React 상태 객체를 D3가 직접 변경하지 않도록 복사하고, 이전 위치는 slug 기준으로 재사용한다.
    const simulationNodes: Node[] = nodes.map((node, index) => {
      const cached = graphPositions.get(node.slug)
      const seedIndex = graphPositions.size + index
      const seedAngle = seedIndex * Math.PI * (3 - Math.sqrt(5))
      const seedRadius = (NODE_RADIUS * 2 + 18) * Math.sqrt(seedIndex)
      return {
        ...node,
        // 저장된 좌표가 없는 신규 노드도 D3 기본 원점 근처에 겹쳐 생성되지 않도록 분산한다.
        x: cached?.x ?? node.x ?? Math.cos(seedAngle) * seedRadius,
        y: cached?.y ?? node.y ?? Math.sin(seedAngle) * seedRadius,
        vx: 0,
        vy: 0,
        fx: null,
        fy: null
      }
    })
    const simulationLinks: Array<{ source: number | Node; target: number | Node }> = links.map(link => ({
      source: typeof link.source === 'object' ? link.source.id : link.source,
      target: typeof link.target === 'object' ? link.target.id : link.target
    }))

    const nodeCount = simulationNodes.length
    const largeGraph = nodeCount > 1200
    const veryLargeGraph = nodeCount > 2500

    const container = svg.append('g')
    const labelThreshold = 160
    const maxLabelCount = nodeCount > 5000 ? 250 : nodeCount > 2500 ? 400 : nodeCount > 1200 ? 600 : nodeCount
    const labelStep = Math.max(1, Math.ceil(nodeCount / Math.max(1, maxLabelCount)))
    const labelableSlugs = new Set(simulationNodes.filter((_node, index) => index % labelStep === 0).map(node => node.slug))
    let nodeGroups: any = null
    let allLabelsCreated = nodeCount <= labelThreshold

    // 제목은 노드 아래층에 그려 다른 노드를 가리지 않게 한다.
    const linkLayer = container.append('g').attr('class', 'graph-links')
    const labelLayer = container.append('g').attr('class', 'graph-labels')
    const labels = new Map<string, d3.Selection<SVGTextElement, unknown, null, undefined>>()
    const placeLabel = (node: Node) => labels.get(node.slug)?.attr('x', node.x ?? 0).attr('y', (node.y ?? 0) + NODE_RADIUS + 4)
    const ensureLabels = (includeAll: boolean) => {
      simulationNodes.forEach(node => {
        if (labels.has(node.slug) || (node.slug !== activeSlugRef.current && !(includeAll && labelableSlugs.has(node.slug)))) return
        labels.set(node.slug, labelLayer.append('text').attr('dy', '1em').text(shortTitle(node.title)))
        placeLabel(node)
      })
    }

    let showLabels = nodeCount <= labelThreshold
    const updateLabelVisibility = () =>
      labels.forEach((label, slug) => label.style('display', showLabels || slug === activeSlugRef.current ? 'inline' : 'none'))

    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.05, 4])
      .filter(event => (!event.ctrlKey || event.type === 'wheel') && !event.button && !(yieldsTouchToPage && event.touches?.length === 1))
      .on('zoom', event => {
        container.attr('transform', event.transform)
        // 작게 줄여도 제목은 화면에서 11px보다 작아지지 않는다.
        labelLayer.style('font-size', `${Math.max(12, 11 / event.transform.k)}px`)
        showLabels = nodeCount <= labelThreshold || event.transform.k >= 1.25
        if (showLabels && !allLabelsCreated) {
          ensureLabels(true)
          allLabelsCreated = true
        }
        updateLabelVisibility()
      })
    svg.call(zoom as any)

    const connectedNodeIds = new Set<number>()
    simulationLinks.forEach(link => {
      connectedNodeIds.add(typeof link.source === 'object' ? link.source.id : link.source)
      connectedNodeIds.add(typeof link.target === 'object' ? link.target.id : link.target)
    })
    const isolatedNodes = simulationNodes.filter(node => !connectedNodeIds.has(node.id))

    // 연결되지 않은 노드가 기존 연결선 위에 놓이지 않도록 선분과의 간격을 확보한다.
    const avoidLinkOverlap = (alpha: number) => {
      if (!isolatedNodes.length || !simulationLinks.length || isolatedNodes.length * simulationLinks.length > 12000) return
      const clearance = NODE_RADIUS * 2 + 8

      isolatedNodes.forEach(node => {
        const nodeX = node.x ?? width / 2
        const nodeY = node.y ?? height / 2
        let pushX = 0
        let pushY = 0

        simulationLinks.forEach((link: any) => {
          const source = link.source as Node
          const target = link.target as Node
          if (!source || !target || typeof source !== 'object' || typeof target !== 'object') return

          const startX = source.x ?? width / 2
          const startY = source.y ?? height / 2
          const segmentX = (target.x ?? width / 2) - startX
          const segmentY = (target.y ?? height / 2) - startY
          const segmentLengthSquared = segmentX * segmentX + segmentY * segmentY
          const projection = segmentLengthSquared > 0
            ? Math.max(0, Math.min(1, ((nodeX - startX) * segmentX + (nodeY - startY) * segmentY) / segmentLengthSquared))
            : 0
          const closestX = startX + projection * segmentX
          const closestY = startY + projection * segmentY
          let offsetX = nodeX - closestX
          let offsetY = nodeY - closestY
          let distance = Math.sqrt(offsetX * offsetX + offsetY * offsetY)

          if (distance >= clearance) return
          if (distance < 0.001) {
            const angle = ((node.id * 37 + (source.id + target.id) * 13) % 360) * Math.PI / 180
            offsetX = Math.cos(angle)
            offsetY = Math.sin(angle)
            distance = 1
          }

          const strength = (clearance - distance) * alpha * 0.16
          pushX += (offsetX / distance) * strength
          pushY += (offsetY / distance) * strength
        })

        node.vx = (node.vx ?? 0) + pushX
        node.vy = (node.vy ?? 0) + pushY
      })
    }

    // 노드와 그 아래 제목을 한 상자로 보고, 겹친 상자끼리 덜 겹친 방향으로 밀어낸다.
    const labelHalves = nodeCount <= labelThreshold ? simulationNodes.map(node => labelHalfWidth(node.title) * 1.15 + 6) : []
    const avoidLabelOverlap = () => {
      const boxHeight = NODE_RADIUS * 2 + 24
      for (let i = 0; i < labelHalves.length; i += 1) {
        for (let j = i + 1; j < labelHalves.length; j += 1) {
          const a = simulationNodes[i], b = simulationNodes[j]
          const dx = (b.x ?? 0) - (a.x ?? 0), dy = (b.y ?? 0) - (a.y ?? 0)
          const overlapX = labelHalves[i] + labelHalves[j] - Math.abs(dx)
          const overlapY = boxHeight - Math.abs(dy)
          if (overlapX <= 0 || overlapY <= 0) continue
          const axis = overlapX < overlapY ? 'vx' : 'vy'
          const push = axis === 'vx' ? overlapX * (dx < 0 ? -0.25 : 0.25) : overlapY * (dy < 0 ? -0.25 : 0.25)
          a[axis] = (a[axis] ?? 0) - push
          b[axis] = (b[axis] ?? 0) + push
        }
      }
    }

    const nodeDegrees = new Map<number, number>()
    simulationLinks.forEach(link => {
      const sourceId = typeof link.source === 'object' ? link.source.id : link.source
      const targetId = typeof link.target === 'object' ? link.target.id : link.target
      nodeDegrees.set(sourceId, (nodeDegrees.get(sourceId) || 0) + 1)
      nodeDegrees.set(targetId, (nodeDegrees.get(targetId) || 0) + 1)
    })

    const linkStrength = (link: any) => {
      const sourceId = typeof link.source === 'object' ? link.source.id : link.source
      const targetId = typeof link.target === 'object' ? link.target.id : link.target
      const sourceDegree = nodeDegrees.get(sourceId) || 1
      const targetDegree = nodeDegrees.get(targetId) || 1
      const defaultStrength = 1 / Math.min(sourceDegree, targetDegree)
      const softenedStrength = defaultStrength * 0.7
      return largeGraph ? Math.max(0.08, softenedStrength) : softenedStrength
    }

    const simulation = d3.forceSimulation(simulationNodes as d3.SimulationNodeDatum[])
      .alpha(largeGraph ? 0.3 : 0.5)
      .alphaMin(largeGraph ? 0.02 : 0.008)
      .alphaDecay(largeGraph ? 0.1 : 0.12)
      .velocityDecay(largeGraph ? 0.68 : 0.64)
      .force('link', d3.forceLink(simulationLinks as any).id((d: any) => d.id).distance(largeGraph ? 96 : 112).strength(linkStrength).iterations(1))
      .force('charge', d3.forceManyBody().strength(largeGraph ? -28 : -105).distanceMax(largeGraph ? 150 : 220).theta(largeGraph ? 1.15 : 0.9))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collide', d3.forceCollide().radius(NODE_RADIUS + (largeGraph ? 8 : nodeCount <= labelThreshold ? 24 : 11)).iterations(1))
      .force('avoid-links', nodeCount <= 300 ? avoidLinkOverlap as any : null)
      .force('avoid-labels', labelHalves.length ? avoidLabelOverlap : null)

    const linkSelection = linkLayer
      .selectAll('line')
      .data(simulationLinks)
      .join('line')

    nodeGroups = container.append('g')
      .selectAll<SVGGElement, Node>('g')
      .data(simulationNodes)
      .join('g')
      .attr('class', 'graph-node')

    // 노드 수와 관계없이 드래그를 허용하고, 드래그 중에는 주변 링크의 장력도 다시 활성화한다.
    nodeGroups
      .style('pointer-events', 'all')
      .call(d3.drag<SVGGElement, Node>()
        .filter(event => !event.ctrlKey && !event.button && !(yieldsTouchToPage && event.touches))
        .on('start', (event, d) => {
          if (!event.active) simulation.alphaTarget(largeGraph ? 0.06 : 0.1).restart()
          d.fx = d.x ?? 0
          d.fy = d.y ?? 0
          d3.select(event.sourceEvent.target.closest('g') || event.sourceEvent.target.parentNode).raise()
        })
        .on('drag', (event, d) => {
          d.fx = event.x
          d.fy = event.y
          if (typeof d.fx === 'number' && typeof d.fy === 'number') {
            graphPositions.set(d.slug, { x: d.fx, y: d.fy })
          }
        })
        .on('end', (_event, d) => {
          d.fx = null
          d.fy = null
          if (typeof d.x === 'number' && typeof d.y === 'number') graphPositions.set(d.slug, { x: d.x, y: d.y })
          simulation.alphaTarget(0).alpha(Math.max(simulation.alpha(), largeGraph ? 0.05 : 0.07)).restart()
        })
      )

    // 눈에 보이는 원보다 큰 투명 원을 먼저 두어 클릭 가능한 영역을 확보한다.
    nodeGroups.append('circle')
      .attr('r', NODE_RADIUS + 8)
      .attr('fill', 'transparent')
      .style('pointer-events', 'all')

    const nodeCircles = nodeGroups.append('circle')
      .attr('class', 'graph-node-dot')
      .attr('r', NODE_RADIUS)
      .attr('fill', (d: Node) => getColor(d.category))
    if (!veryLargeGraph) {
      nodeCircles.append('title')
        .text((d: Node) => `${d.title} · ${d.category || '카테고리 없음'}`)
    }

    ensureLabels(nodeCount <= labelThreshold)

    const showActive = () => {
      nodeGroups.classed('is-active', (d: Node) => d.slug === activeSlugRef.current)
      ensureLabels(false)
      updateLabelVisibility()
    }
    showActive()
    showActiveRef.current = showActive

    const selectGraphNode = (node: Node) => onSelectRef.current(node)

    // 각 노드의 클릭을 직접 처리해 확대 상태에서도 바로 문서를 선택한다.
    nodeGroups.on('click.graph-node', (event: any, d: Node) => {
      event.stopPropagation()
      selectGraphNode(d)
    })

    // 노드 경계 근처를 클릭한 경우, 현재 좌표로 새 인덱스를 만들어 가장 가까운 노드를 찾는다.
    svg.on('click.graph-node', (event: any) => {
      const target = event.target as Element | null
      if (target?.closest?.('.graph-node')) return
      const screenPoint = d3.pointer(event, graphElement)
      const transform = d3.zoomTransform(graphElement)
      const graphPoint = transform.invert(screenPoint)
      const hitRadius = Math.max(NODE_RADIUS + 9, 16 / Math.max(0.08, transform.k))
      const index = d3.quadtree<Node>()
        .x(node => node.x ?? 0)
        .y(node => node.y ?? 0)
        .addAll(simulationNodes)
      const nearestNode = index.find(graphPoint[0], graphPoint[1], hitRadius)
      if (!nearestNode) return
      event.stopPropagation()
      selectGraphNode(nearestNode)
    })

    const fitView = () => {
      const positioned = simulationNodes.filter(node => Number.isFinite(node.x) && Number.isFinite(node.y))
      if (!positioned.length) return
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
      positioned.forEach(node => {
        // 노드 아래 붙는 제목까지 화면 안에 들어오게 한다.
        const labelHalf = nodeCount <= 40 ? labelHalfWidth(node.title) : 0
        x0 = Math.min(x0, (node.x as number) - labelHalf)
        x1 = Math.max(x1, (node.x as number) + labelHalf)
        y0 = Math.min(y0, node.y as number)
        y1 = Math.max(y1, node.y as number)
      })
      const boundsWidth = Math.max(1, x1 - x0)
      const boundsHeight = Math.max(1, y1 - y0)
      const padding = NODE_RADIUS * 2 + 12
      const availableWidth = Math.max(1, width - padding * 2)
      const availableHeight = Math.max(1, height - padding * 2)
      const scale = Math.min(1.2, Math.max(0.05, 0.9 / Math.max(boundsWidth / availableWidth, boundsHeight / availableHeight)))
      const midX = (x0 + x1) / 2
      const midY = (y0 + y1) / 2
      svg.call(zoom.transform as any, d3.zoomIdentity
        .translate(width / 2 - scale * midX, height / 2 - scale * midY)
        .scale(scale))
    }

    const renderGraphPositions = () => {
      linkSelection
        .attr('x1', (d: any) => d.source.x)
        .attr('y1', (d: any) => d.source.y)
        .attr('x2', (d: any) => d.target.x)
        .attr('y2', (d: any) => d.target.y)
      nodeGroups.attr('transform', (d: Node) => `translate(${d.x ?? width / 2}, ${d.y ?? height / 2})`)
      simulationNodes.forEach(placeLabel)
    }

    simulation.on('tick', renderGraphPositions)
    simulation.on('end', () => {
      simulationNodes.forEach(node => {
        if (typeof node.x === 'number' && typeof node.y === 'number') {
          graphPositions.set(node.slug, { x: node.x, y: node.y })
        }
      })
    })

    // 화면을 전환한 직후 초기 배치와 전체 화면 맞춤을 끝내고, 뒤늦은 자동 확대 변경을 방지한다.
    simulation.stop()
    const initialTicks = nodeCount > 5000 ? 0 : nodeCount > 1200 ? 8 : nodeCount > 300 ? 36 : 120
    simulation.tick(initialTicks)
    renderGraphPositions()
    fitView()
    // 첫 화면을 먼저 그린 뒤 제한된 시간 동안 물리 엔진을 실행해 연결선 장력이 실제 배치를 정돈한다.
    simulation.alpha(largeGraph ? 0.22 : 0.1).restart()

    return () => {
      showActiveRef.current = () => {}
      simulation.stop()
      simulationNodes.forEach(node => {
        if (typeof node.x === 'number' && typeof node.y === 'number') {
          graphPositions.set(node.slug, { x: node.x, y: node.y })
        }
      })
      svg.on('.zoom', null)
      svg.on('click.graph-node', null)
      svg.selectAll('*').remove()
    }
  }, [nodes, links, getColor, yieldsTouchToPage])

  return <svg ref={svgRef} role="img" aria-label={`문서 연결 그래프, 문서 ${nodes.length}개`} className={className} />
}
