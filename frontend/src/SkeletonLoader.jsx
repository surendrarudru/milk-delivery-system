export function SkeletonBox({ width = '100%', height = '18px', style = {} }) {
  return <div className="skeleton-box" style={{ width, height, ...style }} />
}

export function BentoSkeleton() {
  return (
    <div className="bento-grid" style={{ marginTop: '12px' }}>
      <div className="glass-card bento-span-6" style={{ padding: '22px', borderRadius: '20px', display: 'grid', gap: '12px' }}>
        <SkeletonBox width="40%" height="14px" />
        <SkeletonBox width="65%" height="34px" />
        <SkeletonBox width="85%" height="14px" />
      </div>
      <div className="glass-card bento-span-3" style={{ padding: '20px', borderRadius: '20px', display: 'grid', gap: '12px' }}>
        <SkeletonBox width="55%" height="14px" />
        <SkeletonBox width="70%" height="28px" />
        <SkeletonBox width="50%" height="12px" />
      </div>
      <div className="glass-card bento-span-3" style={{ padding: '20px', borderRadius: '20px', display: 'grid', gap: '12px' }}>
        <SkeletonBox width="55%" height="14px" />
        <SkeletonBox width="70%" height="28px" />
        <SkeletonBox width="50%" height="12px" />
      </div>
      <div className="glass-card bento-span-4" style={{ padding: '20px', borderRadius: '20px', display: 'grid', gap: '10px' }}>
        <SkeletonBox width="60%" height="16px" />
        <SkeletonBox width="100%" height="44px" />
      </div>
      <div className="glass-card bento-span-4" style={{ padding: '20px', borderRadius: '20px', display: 'grid', gap: '10px' }}>
        <SkeletonBox width="60%" height="16px" />
        <SkeletonBox width="100%" height="44px" />
      </div>
      <div className="glass-card bento-span-4" style={{ padding: '20px', borderRadius: '20px', display: 'grid', gap: '10px' }}>
        <SkeletonBox width="60%" height="16px" />
        <SkeletonBox width="100%" height="44px" />
      </div>
    </div>
  )
}