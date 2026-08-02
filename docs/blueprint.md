# Azur Album 开发蓝图

> 本文档是项目的顶层蓝图。每个程序员领取任务前，请先阅读本文，理解最终产品目标、架构原则、阶段划分与验收方式。

---

## 1. 产品愿景

Azur Album 是一个**自托管的个人媒体相册管理工具**。核心设计理念：

- **用户掌控文件**：照片和视频以 `用户名/相册名/文件名` 的真实目录结构存储在文件系统中，用户可随时用任意文件工具访问、备份、迁移。
- **两层相册语义**：顶层相册是分类容器；**作品集**（作品目录）是父相册内的收录单元，以卡片展示、点击进入 `SeriesDetail`，**不出现在顶层相册列表**。
- **创建作品集 = 新建文件夹**：UI 创建作品集时在磁盘建立子目录，后续图片上传或移入该目录；scan 见到的同级子目录亦视为作品集。
- **媒体均有详情页**：单图 → `PhotoDetail`，视频 → `VideoDetail`，作品集 → `SeriesDetail`；Lightbox 仅作快速连览。
- **标签辅助聚合**：标签用于跨相册筛选，不替代作品集结构。
- **低功耗友好**：视频关键帧等重计算任务串行、低并发，适合家庭 NAS/树莓派部署。
- **全平台可用**：Web 为主入口，CLI 用于运维，React Native 覆盖移动端。

---

## 2. 目标用户与使用场景

| 用户 | 场景 |
|---|---|
| 个人用户 | 备份手机/相机照片，按相册+标签整理，家庭内共享相册。 |
| 创作者 / 摄影师 | 在相册内创建作品集收纳套图；单张图片进入 `PhotoDetail` 查看元数据。 |
| 漫画读者 | 顶层「漫画」相册下多部作品集；点击进入 `SeriesDetail` 顺序阅读。 |
| 家庭管理员 | 通过 Web 管理家庭成员账号、查看存储统计、批量导入历史照片。 |
| 运维人员 | 通过 CLI 执行扫描、导入、生成关键帧、查看统计等批量操作。 |

---

## 3. 架构原则

1. **文件路径即真相，重建索引作为最终一致性兜底**  
   数据库记录与文件系统路径应保持一致。任何重命名/移动优先保证“先更新 DB，再移动文件”。若文件系统操作失败（如用户手动改目录、导入冲突、磁盘满），通过 scan worker 重建索引：DB 有记录但文件缺失的资产标为 orphaned，文件存在但 DB 无记录的文件重新导入。

2. **相册是真实目录，不是虚拟概念**  
   相册对应 `/data/users/{username}/{album_path}`，删除相册会清理目录（需用户确认）。

3. **作品集是作品目录，不是顶层导航**  
   仅支持一层（顶层 → 作品集）。`parent_id` 非空的相册 = 磁盘子文件夹 = 作品集，只在父相册详情页展示；UI 可创建作品集（mkdir + DB），图片上传/移入该目录即收录。不做任意深度相册树。

4. **异步任务队列**  
   缩略图、关键帧、扫描导入均走 BullMQ，worker 独立部署，API 进程不阻塞。

5. **统一 API 响应格式**  
   所有接口返回 `{ success: boolean, data?: any, error?: { code: string, message: string } }`。

6. **渐进式体验**  
   优先保证 Web 端主流程可用，再补齐管理后台、CLI、移动端。

---

## 4. 当前状态快照

| 模块 | 完成度 | 主要缺口 |
|---|---|---|
| 认证 | 85% | token 刷新、401 统一处理、注册审批提示 |
| 相册 CRUD | 后端 90%，前端 60% | 顶层列表可用；**作品集卡片、创建作品集、SeriesDetail 未实现** |
| 上传（tus） | 75% | Redis session、配额、同名保护、filename 校验 |
| 资源浏览 | 70% | 视频有 `VideoDetail`；**PhotoDetail、SeriesDetail** 待做 |
| 标签 | 85% | 标签页图片/视频详情页跳转待统一 |
| 搜索 | 80% | 搜索页面已存在，可继续增强筛选能力 |
| 下载 | 90% | 相册打包下载已实现，共享用户下载已支持 |
| 媒体处理 | 80% | 视频黑帧兜底、ffmpeg 超时、关键帧分辨率 |
| 管理后台 | 85% | 用户管理、存储统计、扫描导入均可用 |
| 相册共享 | 80% | readonly/editor 表与 API 已落地，editor 上传/删除细节待完整 |
| CLI | 80% | 用户/导入/扫描/关键帧/统计命令可用 |
| 移动端 | 0% | 包未创建 |
| 测试 | 70% | 核心服务与关键路由已有测试，覆盖率可继续提升 |
| 文档 | 80% | 蓝图与阶段计划已建立，README 可补充 |

---

## 5. 开发阶段路线图

### Phase 1：基础稳定化（2–3 周）
修复阻断性缺陷与工程底线问题。

- 修复 `docker-compose.yml` 语法错误。
- 视频播放支持 HTTP Range/seek。
- 认证 token 刷新与 401 统一处理。
- 文件系统与数据库操作原子化。
- 引入基础测试。
- 全局错误处理与错误边界。

**阶段产出**：主流程稳定，`pnpm test` 通过。

---

### Phase 2：核心功能闭环（3–4 周）
让普通用户的日常核心路径完整可用。

- 相册管理前端完整化（重命名/删除/封面）。
- **作品集**：创建作品目录、父相册内卡片展示、`SeriesDetail` 阅读页。
- **图片详情页** `PhotoDetail`，网格点击默认进详情而非 Lightbox。
- 独立搜索端点与搜索页面。
- 相册打包下载。
- 上传可靠性提升（filename 校验、配额、同名保护）。
- 媒体处理健壮性（视频缩略图、ffmpeg 超时、关键帧分辨率）。
- 标签体验完善。

**阶段产出**：用户可完整管理相册、搜索、下载、稳定上传。

---

### Phase 3：管理后台与生态工具（3–4 周）
补齐管理员能力、CLI、共享权限。

- 用户管理前端页面 + `DELETE /api/users/:id`。
- 存储统计前端页面。
- Admin 扫描/导入增强（递归、路径限制、mtime 检测）。
- CLI 工具 `packages/cli`。
- 相册共享权限。
- 结构化日志与可观测性。

**阶段产出**：系统可运维、可批量管理、可共享。

---

### Phase 4：跨平台客户端与高级特性（4–6 周）
扩展为个人媒体中心。

- React Native Android 客户端。
- EXIF 深度提取与地图（`PhotoDetail` 基础元数据已在 Phase 2）。
- 回收站与软删除。
- PWA 支持。
- 桌面端拖拽与键盘快捷键。

**阶段产出**：全平台可用，具备高级媒体管理能力。

---

## 6. 任务索引

| 任务编号 | 任务名称 | 所在计划文档 | 负责模块 | 优先级 |
|---|---|---|---|---|
| 1.1 | 修复 docker-compose.yml 语法 | `phase-1-foundation.md` | DevOps | P0 |
| 1.2 | 视频播放支持 Range | `phase-1-foundation.md` | Server/Web | P0 |
| 1.3 | 认证会话可靠性 | `phase-1-foundation.md` | Web | P0 |
| 1.4 | 文件操作原子化 | `phase-1-foundation.md` | Server | P0 |
| 1.5 | 引入基础测试 | `phase-1-foundation.md` | Engineering | P0 |
| 1.6 | 全局错误处理 | `phase-1-foundation.md` | Server/Web | P0 |
| 2.1 | 相册管理完整化 | `phase-2-core-features.md` | Web | P1 |
| 2.2 | 独立搜索端点/页面 | `phase-2-core-features.md` | Server/Web | P1 |
| 2.3 | 相册打包下载 | `phase-2-core-features.md` | Server/Web | P1 |
| 2.4 | 上传可靠性提升 | `phase-2-core-features.md` | Server/Web | P1 |
| 2.5 | 媒体处理健壮性 | `phase-2-core-features.md` | Server | P1 |
| 2.6 | 标签体验完善 | `phase-2-core-features.md` | Web | P1 |
| 2.7 | 作品集浏览与创建 | `phase-2-core-features.md` | Server/Web | P1 |
| 2.8 | 图片详情页 PhotoDetail | `phase-2-core-features.md` | Web | P1 |
| 3.1 | 用户管理前端 | `phase-3-admin-and-ecosystem.md` | Server/Web | P2 |
| 3.2 | 存储统计前端 | `phase-3-admin-and-ecosystem.md` | Server/Web | P2 |
| 3.3 | Admin 扫描/导入增强 | `phase-3-admin-and-ecosystem.md` | Server | P2 |
| 3.4 | CLI 工具 | `phase-3-admin-and-ecosystem.md` | CLI | P2 |
| 3.5 | 相册共享权限 | `phase-3-admin-and-ecosystem.md` | Server/Web | P2 |
| 3.6 | 结构化日志 | `phase-3-admin-and-ecosystem.md` | Server | P2 |
| 4.1 | React Native 客户端 | `phase-4-cross-platform.md` | Mobile | P3 |
| 4.2 | EXIF 深度提取与地图 | `phase-4-cross-platform.md` | Server/Web | P3 |
| 4.3 | 回收站 | `phase-4-cross-platform.md` | Server/Web | P3 |
| 4.4 | PWA | `phase-4-cross-platform.md` | Web | P3 |
| 4.5 | 桌面端拖拽与快捷键 | `phase-4-cross-platform.md` | Web | P3 |

---

## 7. 验收通用标准

每个任务必须满足以下通用标准，方可视为完成：

1. **代码通过类型检查**：`pnpm typecheck` 无错误。
2. **不影响现有测试**：`pnpm test` 通过（或新增测试解释失败原因）。
3. **文档同步**：如果任务改变了 API、脚本或配置，同步更新 `AGENTS.md`、对应计划文档或 `README.md`。
4. **自测通过**：开发者在本地至少手动跑通一次与该任务相关的主流程。
5. **无安全漏洞（显性）**：不引入明显的 XSS/SQL 注入/路径遍历问题（后续会统一安全审计，但基础防护不能缺）。

---

## 8. 团队协作约定

- **分支策略**：每个任务从 `main` 切出 `feat/{任务编号}-{简短描述}`，完成后通过 PR/MR 合并。
- **提交信息**：遵循 `<type>(<scope>): <subject>`，例如 `feat(server): support range request for video streaming`。
- **代码审查**：P0/P1 任务必须经过至少一人 review；P2/P3 可由任务负责人自测后合并，但需留痕。
- **每日同步**：在任务对应计划文档的“进展”区域记录阻塞点与完成百分比。

---

## 9. 关键约束（不可违背）

- **作品集语义**：`parent_id` 非空 = 作品集（作品目录）= 磁盘子文件夹；仅在父相册详情页展示；可 UI 创建；图片上传/移入该目录即收录。
- **媒体详情页**：单图、视频、作品集均有点击进入的独立详情/阅读页，Lightbox 非唯一入口。
- **文件路径规则**：`/data/users/{username}/{album_path}/{filename}`，缓存路径与原始资源路径保持一致（或遵循文档明确约定的替代方案）。
- **关键帧队列并发固定为 1**：保持低功耗模式。
- **新用户注册后 status=pending**：首个用户自动 admin/active 是例外，需在前端正确提示。

---

## 10. 风险与假设

| 风险 | 影响 | 缓解措施 |
|---|---|---|
| 零测试导致回归风险高 | 高 | Phase 1 必须引入基础测试，后续每个任务补充对应测试。 |
| 文件系统与数据库不一致 | 高 | 所有文件移动必须基于已提交的数据库事务；失败时通过 scan worker 重建索引恢复一致。 |
| 大视频处理拖垮 worker | 中 | ffmpeg 调用统一加超时，关键帧队列并发为 1。 |
| 移动端开发成本超预期 | 中 | Phase 4 可与 Phase 3 并行，优先保证 Web 体验。 |
| 多人同时操作同一相册 | 中 | 后续考虑在共享权限任务中加入乐观锁或文件锁。 |

---

## 11. 相关文档

- `docs/plan/phase-1-foundation.md`
- `docs/plan/phase-2-core-features.md`
- `docs/plan/phase-3-admin-and-ecosystem.md`
- `docs/plan/phase-4-cross-platform.md`
- `PRD.md`（产品需求文档）
- `TECH_DESIGN.md`（技术方案设计）
- `AGENTS.md`（开发规范与本地环境搭建）

---

*蓝图版本：v1.2*  
*维护者：产品经理 + 技术负责人*  
*更新频率：每阶段结束后回顾更新*
