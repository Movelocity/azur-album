import { useRef } from 'react';
import { Box, useMediaQuery, useTheme } from '@mui/material';
import { useWindowVirtualizer } from '@tanstack/react-virtual';

export interface VirtualAssetGridProps<T> {
  items: T[];
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => React.ReactNode;
  /** Dense manga-style grid uses more columns / shorter aspect. */
  dense?: boolean;
  /** Estimated row height in px (card + gap). */
  estimateRowHeight?: number;
}

function useResponsiveColumns(dense: boolean): number {
  const theme = useTheme();
  const xl = useMediaQuery(theme.breakpoints.up('xl'));
  const lg = useMediaQuery(theme.breakpoints.up('lg'));
  const md = useMediaQuery(theme.breakpoints.up('md'));
  const sm = useMediaQuery(theme.breakpoints.up('sm'));

  if (dense) {
    if (lg) return 6;
    if (md) return 6;
    if (sm) return 4;
    return 3;
  }
  if (xl) return 6;
  if (lg) return 4;
  if (md) return 3;
  if (sm) return 2;
  return 1;
}

/**
 * Window-scrolled virtual grid for album / series media cards.
 * Keeps DOM cost proportional to the viewport even when a page has many items.
 */
export function VirtualAssetGrid<T>({
  items,
  getKey,
  renderItem,
  dense = false,
  estimateRowHeight,
}: VirtualAssetGridProps<T>): React.JSX.Element {
  const listRef = useRef<HTMLDivElement>(null);
  const columns = useResponsiveColumns(dense);
  const rowCount = Math.max(1, Math.ceil(items.length / columns));
  const gap = dense ? 8 : 16;
  const rowHeight = estimateRowHeight ?? (dense ? 220 : 280);

  const virtualizer = useWindowVirtualizer({
    count: items.length === 0 ? 0 : rowCount,
    estimateSize: () => rowHeight + gap,
    overscan: 3,
    scrollMargin: listRef.current?.offsetTop ?? 0,
  });

  const virtualRows = virtualizer.getVirtualItems();

  return (
    <Box
      ref={listRef}
      style={{
        height: `${virtualizer.getTotalSize()}px`,
        width: '100%',
        position: 'relative',
      }}
    >
      {virtualRows.map((virtualRow) => {
        const startIndex = virtualRow.index * columns;
        const rowItems = items.slice(startIndex, startIndex + columns);

        return (
          <Box
            key={virtualRow.key}
            data-index={virtualRow.index}
            ref={virtualizer.measureElement}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              transform: `translateY(${virtualRow.start - virtualizer.options.scrollMargin}px)`,
              display: 'grid',
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              gap: `${gap}px`,
              paddingBottom: `${gap}px`,
            }}
          >
            {rowItems.map((item, colIndex) => {
              const index = startIndex + colIndex;
              return (
                <Box key={getKey(item, index)} sx={{ minWidth: 0 }}>
                  {renderItem(item, index)}
                </Box>
              );
            })}
          </Box>
        );
      })}
    </Box>
  );
}
