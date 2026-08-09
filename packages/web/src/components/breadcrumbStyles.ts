/** Breadcrumb 布局：避免末项在 nowrap 下遮挡前序链接的 hover/点击区域 */
export const breadcrumbNavSx = {
  '& .MuiBreadcrumbs-ol': {
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: 0.5,
  },
  '& .MuiBreadcrumbs-li': {
    display: 'inline-flex',
    alignItems: 'center',
    maxWidth: '100%',
  },
  '& .MuiBreadcrumbs-li:not(:last-of-type)': {
    position: 'relative',
    zIndex: 1,
  },
  '& .MuiBreadcrumbs-li:last-of-type': {
    minWidth: 0,
    maxWidth: '100%',
    pointerEvents: 'none',
    '& > *': {
      pointerEvents: 'auto',
    },
  },
} as const;

export const breadcrumbLinkSx = {
  display: 'inline-flex',
  alignItems: 'center',
  py: 0.25,
  lineHeight: 1.5,
  color: 'inherit',
  flexShrink: 0,
  position: 'relative',
  zIndex: 2,
} as const;

export const breadcrumbCurrentSx = {
  minWidth: 0,
  fontWeight: 600,
} as const;
