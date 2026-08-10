# Somakine `0.2.0-alpha.5` upgrade notes

本次发布修复 viewer 的 `reset()` 语义，并同步更新 React/Vue wrapper：

- `@somakine/viewer@0.2.0-alpha.4`
- `@somakine/react@0.2.0-alpha.5`
- `@somakine/vue@0.2.0-alpha.5`
- `@somakine/bodyparts3d-musculoskeletal@0.2.0-alpha.2`

`@somakine/core`、CLI、基础 BodyParts3D 包和 synthetic 数据包继续使用
`0.2.0-alpha.1`。本次没有修改 schema 或 core API。

## BodyParts3D mesh ownership

`@somakine/bodyparts3d-musculoskeletal@0.2.0-alpha.2` 包含去重后的 GLB、manifest
和生成代码。每个源网格现在只有一个 canonical direct owner；聚合/别名结构改为
context 表示，因此按单个结构选择时不会在同一位置渲染两份完全重叠的网格。

## Reset 契约

`reset()` 现在恢复实例创建时记录的场景状态：

- `initialVisibleStructureIds` 指定的结构，未指定时为全身；
- 初始化时为该结构集合计算出的相机视图；
- 原始结构位置和默认材质样式；
- 清除图层隐藏、侧别过滤、explode、手动位移和选择。

`reset()` 不会触发新的资源加载，也不会清除已加载资源。初始化后动态加载的
资源会被隐藏但保留在缓存中，后续再次操作时直接复用。资源在 reset 期间异步
完成也不会扩大 reset 后的可见集合。

`resetView()` 只恢复相机和 authored transforms，保留当前语义可见集合、图层/样式
状态和已加载资源。`showBody()` 仍是显式加载并显示全身的操作。

## 安装

```sh
npm install @somakine/viewer@0.2.0-alpha.4 three
npm install @somakine/react@0.2.0-alpha.5 react three
npm install @somakine/vue@0.2.0-alpha.5 vue three
npm install @somakine/bodyparts3d-musculoskeletal@0.2.0-alpha.2
```

## 发布顺序

先发布 `@somakine/bodyparts3d-musculoskeletal@0.2.0-alpha.2` 和
`@somakine/viewer@0.2.0-alpha.4`，确认 registry 已可见后，再发布 React/Vue
的 `0.2.0-alpha.5`。已经发布过的版本不要覆盖；如发现版本冲突，递增 alpha
序号后重新执行预检。
