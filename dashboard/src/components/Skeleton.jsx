export function SkeletonLine({ w = 'w-full', h = 'h-4' }) {
  return <div className={`skeleton ${w} ${h}`} />
}

export function SkeletonCard() {
  return (
    <div className="bg-surface border border-edge rounded-xl p-5 space-y-3">
      <SkeletonLine w="w-24" h="h-3" />
      <SkeletonLine w="w-16" h="h-8" />
    </div>
  )
}

export function SkeletonTable({ rows = 5, cols = 4 }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex gap-4">
          {Array.from({ length: cols }).map((_, j) => (
            <SkeletonLine key={j} w={j === 0 ? 'w-20' : 'flex-1'} h="h-5" />
          ))}
        </div>
      ))}
    </div>
  )
}

export function SkeletonChart() {
  return (
    <div className="flex items-center gap-6">
      <div className="skeleton w-[180px] h-[180px] !rounded-full" />
      <div className="space-y-2 flex-1">
        <SkeletonLine w="w-32" h="h-8" />
        <SkeletonLine w="w-20" h="h-3" />
        <div className="space-y-1.5 mt-3">
          {[1, 2, 3].map((i) => <SkeletonLine key={i} w="w-full" h="h-4" />)}
        </div>
      </div>
    </div>
  )
}
