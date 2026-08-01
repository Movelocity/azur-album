import { Box, Button, Stack, Typography } from '@mui/material';
import {
  FolderOutlined,
  MovieCreationOutlined,
  SearchOutlined,
  StorageOutlined,
} from '@mui/icons-material';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import heroIllustration from '@/assets/landing-hero-illustration_1672x942.webp';

const layoutBleed = {
  mx: { xs: -2, sm: -3, md: -4 },
  width: { xs: 'calc(100% + 32px)', sm: 'calc(100% + 48px)', md: 'calc(100% + 64px)' },
};

const fullViewportBleed = {
  width: '100vw',
  maxWidth: '100vw',
  position: 'relative',
  left: '50%',
  right: '50%',
  marginLeft: '-50vw',
  marginRight: '-50vw',
  mt: { xs: -2, md: -4 },
};

const features = [
  {
    icon: StorageOutlined,
    title: '本地存储',
    description: '文件保存在服务器目录，不经过第三方云盘，随时可直接访问原文件。',
    tint: 'primary' as const,
    gridArea: 'storage',
  },
  {
    icon: FolderOutlined,
    title: '目录即相册',
    description: '用户名与多级目录对应真实文件夹，结构清晰，备份和迁移都简单。',
    tint: 'neutral' as const,
    gridArea: 'albums',
  },
  {
    icon: MovieCreationOutlined,
    title: '视频关键帧',
    description: '自动提取关键帧，不用逐个播放也能快速浏览视频内容。',
    tint: 'neutral' as const,
    gridArea: 'video',
  },
  {
    icon: SearchOutlined,
    title: '标签与搜索',
    description: '彩色标签配合文件名、日期和类型筛选，大量素材也能迅速定位。',
    tint: 'secondary' as const,
    gridArea: 'search',
  },
];

const tintStyles = {
  primary: {
    bgcolor: 'rgba(21, 101, 192, 0.06)',
    borderColor: 'rgba(21, 101, 192, 0.14)',
    iconColor: 'primary.main',
  },
  secondary: {
    bgcolor: 'rgba(0, 137, 123, 0.07)',
    borderColor: 'rgba(0, 137, 123, 0.16)',
    iconColor: 'secondary.main',
  },
  neutral: {
    bgcolor: 'background.paper',
    borderColor: 'divider',
    iconColor: 'text.primary',
  },
};

function FeatureCell({
  icon: Icon,
  title,
  description,
  tint,
}: (typeof features)[number]): React.JSX.Element {
  const style = tintStyles[tint];

  return (
    <Box
      sx={{
        gridArea: undefined,
        p: { xs: 2.5, md: 3 },
        borderRadius: 2,
        border: '1px solid',
        bgcolor: style.bgcolor,
        borderColor: style.borderColor,
        height: '100%',
        transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.25s ease',
        '@media (prefers-reduced-motion: no-preference)': {
          '&:hover': {
            transform: 'translateY(-2px)',
            boxShadow: '0 12px 32px rgba(21, 101, 192, 0.08)',
          },
          '&:active': {
            transform: 'translateY(0) scale(0.995)',
          },
        },
      }}
    >
      <Icon sx={{ fontSize: 28, color: style.iconColor, mb: 1.5 }} />
      <Typography variant="h6" component="h3" sx={{ fontWeight: 600, mb: 1 }}>
        {title}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65, maxWidth: '42ch' }}>
        {description}
      </Typography>
    </Box>
  );
}

export function Home(): React.JSX.Element {
  const { isAuthenticated } = useAuth();
  const ctaPath = isAuthenticated ? '/albums' : '/register';
  const ctaLabel = isAuthenticated ? '进入相册' : '开始使用';

  return (
    <Box>
      <Box
        component="section"
        aria-labelledby="home-hero-heading"
        sx={{
          ...fullViewportBleed,
          position: 'relative',
          overflow: 'hidden',
          minHeight: 'calc(100dvh - 64px)',
        }}
      >
        <Box
          component="img"
          src={heroIllustration}
          alt=""
          aria-hidden
          loading="eager"
          fetchPriority="high"
          sx={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: 'center',
            display: 'block',
          }}
        />

        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            inset: 0,
            background: {
              xs: 'linear-gradient(180deg, rgba(247, 249, 252, 0.94) 0%, rgba(247, 249, 252, 0.82) 42%, rgba(247, 249, 252, 0.35) 100%)',
              md: 'linear-gradient(90deg, rgba(247, 249, 252, 0.96) 0%, rgba(247, 249, 252, 0.88) 34%, rgba(247, 249, 252, 0.45) 58%, rgba(247, 249, 252, 0.12) 100%)',
            },
            pointerEvents: 'none',
          }}
        />

        <Box
          sx={{
            position: 'relative',
            zIndex: 1,
            minHeight: 'calc(100dvh - 64px)',
            display: 'flex',
            alignItems: 'center',
            px: { xs: 2.5, sm: 4, md: 6, lg: 10 },
            py: { xs: 5, md: 6 },
          }}
        >
          <Stack
            spacing={2.5}
            sx={{
              maxWidth: 520,
              '@media (prefers-reduced-motion: no-preference)': {
                animation: 'homeHeroIn 0.7s cubic-bezier(0.16, 1, 0.3, 1) both',
              },
              '@keyframes homeHeroIn': {
                from: { opacity: 0, transform: 'translateY(16px)' },
                to: { opacity: 1, transform: 'translateY(0)' },
              },
            }}
          >
            <Typography
              id="home-hero-heading"
              component="h1"
              sx={{
                fontWeight: 700,
                letterSpacing: '-0.03em',
                lineHeight: 1.08,
                fontSize: { xs: '2rem', sm: '2.5rem', md: '2.75rem', lg: '3.25rem' },
                color: 'text.primary',
              }}
            >
              照片与视频，
              <Box component="span" sx={{ display: 'block', color: 'primary.main' }}>
                留在你自己的硬盘里
              </Box>
            </Typography>

            <Typography
              variant="body1"
              color="text.secondary"
              sx={{ lineHeight: 1.7, maxWidth: '36ch', fontSize: { xs: '1rem', md: '1.0625rem' } }}
            >
              在服务器上搭建私有相册。目录就是相册结构，文件始终在你掌控之中。
            </Typography>

            <Box sx={{ pt: 0.5 }}>
              <Button
                variant="contained"
                size="large"
                component={RouterLink}
                to={ctaPath}
                sx={{
                  px: 3.5,
                  py: 1.35,
                  fontSize: '1rem',
                  boxShadow: '0 8px 24px rgba(21, 101, 192, 0.22)',
                  whiteSpace: 'nowrap',
                  '@media (prefers-reduced-motion: no-preference)': {
                    transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                    '&:hover': {
                      boxShadow: '0 12px 28px rgba(21, 101, 192, 0.28)',
                    },
                    '&:active': {
                      transform: 'scale(0.98)',
                    },
                  },
                }}
              >
                {ctaLabel}
              </Button>
            </Box>
          </Stack>
        </Box>
      </Box>

      <Box sx={layoutBleed}>
        <Box
          component="section"
          aria-labelledby="home-features-heading"
          sx={{
            px: { xs: 2.5, sm: 4, md: 6, lg: 8 },
            py: { xs: 6, md: 9 },
            bgcolor: 'background.default',
          }}
        >
        <Typography
          id="home-features-heading"
          component="h2"
          sx={{
            fontWeight: 700,
            fontSize: { xs: '1.5rem', md: '1.75rem' },
            letterSpacing: '-0.02em',
            mb: { xs: 3, md: 4 },
            maxWidth: '20ch',
          }}
        >
          为自托管场景设计的能力
        </Typography>

        <Box
          sx={{
            display: 'grid',
            gap: 2,
            gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' },
            gridTemplateAreas: {
              xs: `
                "storage"
                "albums"
                "video"
                "search"
              `,
              md: `
                "storage albums"
                "video search"
              `,
            },
          }}
        >
          {features.map((feature) => (
            <Box key={feature.title} sx={{ gridArea: feature.gridArea }}>
              <FeatureCell {...feature} />
            </Box>
          ))}
        </Box>
        </Box>

        <Box
          component="section"
          aria-labelledby="home-path-heading"
          sx={{
            px: { xs: 2.5, sm: 4, md: 6, lg: 8 },
            pb: { xs: 6, md: 8 },
          }}
        >
        <Box
          sx={{
            borderRadius: 2,
            border: '1px solid',
            borderColor: 'divider',
            bgcolor: '#0f172a',
            color: '#e2e8f0',
            overflow: 'hidden',
          }}
        >
          <Box
            sx={{
              px: { xs: 2.5, md: 3 },
              py: 2,
              borderBottom: '1px solid rgba(148, 163, 184, 0.18)',
              display: 'flex',
              flexDirection: { xs: 'column', sm: 'row' },
              alignItems: { sm: 'baseline' },
              justifyContent: { sm: 'space-between' },
              gap: { xs: 1, sm: 2 },
            }}
          >
            <Typography
              id="home-path-heading"
              component="h2"
              sx={{ fontWeight: 600, fontSize: '1.0625rem', color: '#f8fafc' }}
            >
              文件始终对应真实路径
            </Typography>
            <Typography variant="body2" sx={{ color: '#94a3b8', maxWidth: '48ch' }}>
              相册不是虚拟分组，而是磁盘上的目录。备份、迁移、脚本处理都可以直接操作文件。
            </Typography>
          </Box>

          <Box
            component="pre"
            sx={{
              m: 0,
              px: { xs: 2.5, md: 3 },
              py: { xs: 2.5, md: 3 },
              fontFamily: '"Roboto Mono", "SFMono-Regular", Consolas, monospace',
              fontSize: { xs: '0.8125rem', sm: '0.875rem' },
              lineHeight: 1.7,
              overflowX: 'auto',
              color: '#cbd5e1',
            }}
          >
            {`/data/users/{username}/{album_path}/{filename}

alice/
├── 旅行/
│   ├── 2024/
│   │   ├── IMG_1042.jpg
│   │   └── clip.mp4
│   └── 封面.jpg
└── 家庭/`}
          </Box>
        </Box>
        </Box>
      </Box>
    </Box>
  );
}
