# Somakine `0.2.0-alpha.4` upgrade notes

本次发布包含不改变相机的图层可见性控制：

- `@somakine/viewer@0.2.0-alpha.3`
- `@somakine/react@0.2.0-alpha.4`
- `@somakine/vue@0.2.0-alpha.4`

`@somakine/core`、CLI 和数据包继续使用 `0.2.0-alpha.1`。本次没有修改数据
包 schema 或数据资源。

## 图层隐藏与恢复

新增：

```ts
setLayerVisibility(type: StructureType, visible: boolean): void;
```

使用真实的 Three.js 对象可见性隐藏结构，因此隐藏的肌肉不会参与普通点击、
`pickAt()` 或 `setInteractionMode("move")` 的拖动拾取：

```ts
viewer.setLayerStyle("muscle", { opacity: 0.2, transparent: true }); // 半透明
viewer.setLayerVisibility("muscle", false);                          // 完全隐藏
viewer.setLayerVisibility("muscle", true);                           // 恢复
```

图层可见性切换不会：

- 改变相机位置、朝向、target、距离或 framing；
- 触发新的资源加载；
- 清除 selection；
- 改变 explode 或用户手动结构偏移；
- 显示当前语义可见集合之外的结构。

图层可见性与 `setLayerStyle` 独立。隐藏前设置的半透明样式会被保留，恢复后
仍然生效。该隐藏覆盖会持续到显式调用 `setLayerVisibility(type, true)`。

React 和 Vue 的 imperative handle 均同步透传该方法；组件尚未 ready 或已经
销毁时调用仍保持 no-op 行为。

## 安装

```sh
npm install @somakine/viewer@0.2.0-alpha.3 three
npm install @somakine/react@0.2.0-alpha.4 react three
npm install @somakine/vue@0.2.0-alpha.4 vue three
```

## 发布顺序

先发布 `@somakine/viewer@0.2.0-alpha.3`，确认 registry 已可见后，再发布
React/Vue 的 `0.2.0-alpha.4`。已经发布过的版本不要覆盖；如发现版本冲突，
递增 alpha 序号后重新执行预检。
