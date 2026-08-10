# Somakine `0.2.0-alpha.2` upgrade notes

本次增量版本只更新两个 wrapper 包：

- `@somakine/react@0.2.0-alpha.2`
- `@somakine/vue@0.2.0-alpha.2`

其余框架包继续使用 `0.2.0-alpha.1`。这两个 wrapper 依赖的
`@somakine/core` 与 `@somakine/viewer` 也保持 `0.2.0-alpha.1`，需要先在
npm registry 中可用。

## 变化性质

这是向后兼容的增量 API 更新，不要求下游修改已有初始化代码，也不改变
数据包 schema 或资源加载协议。

## 新增 wrapper handle API

React 的 `ref` 和 Vue 的模板 `ref` 现在完整透传以下 viewer 能力：

```ts
setLayerStyle(type: StructureType, style: StructureStyle | null): void;
pickAt(clientX: number, clientY: number): readonly StructurePick[];
```

### Layer ghost

对一个结构类型统一设置样式，可以让肌肉层半透明，从而查看下方骨骼或其他
组织：

```ts
viewerRef.current?.setLayerStyle("muscle", {
  opacity: 0.2,
  transparent: true,
});

// 恢复该层中每个结构自己的默认样式
viewerRef.current?.setLayerStyle("muscle", null);
```

Vue 使用 `viewerRef.value?.setLayerStyle(...)`，其参数和行为相同。

### 深层拾取

`pickAt` 接收浏览器 viewport 坐标，即 Pointer/Mouse Event 的
`clientX`/`clientY`，返回该位置下所有可见结构，按距离从近到远排列；被前景
结构遮挡的结构也会返回。

```ts
function handlePointer(event: PointerEvent) {
  const picks = viewerRef.current?.pickAt(event.clientX, event.clientY) ?? [];
  const nearest = picks[0];
  const covered = picks.slice(1);
  console.log(nearest?.label, covered.map((pick) => pick.label));
}
```

返回项 `StructurePick` 包含：

- `structure`：结构元数据；
- `label`：当前 locale 的显示名称；
- `coverage`：`direct` / `compound` / `context`；
- `side`：解析后的 `none` / `left` / `right` / `bilateral`；
- `distance`：射线命中距离，越小越靠近相机。

组件尚未 ready 时，wrapper 的 `pickAt` 返回空数组；其他 imperative 方法保持
现有的 no-op 行为。

## 新增公共类型导出

React/Vue 入口现在也导出 wrapper 使用到的 viewer 类型，避免下游为了声明
handle 或拾取结果而绕回 `@somakine/viewer`：

`LateralSide`、`StructureSelectionEntry`、`StructureSelectionOptions`、
`StructurePick`、`ViewerPhase`、`ViewerAssetLoadingPhase` 和
`ViewerLoadingMode`。

## 安装与升级

React：

```sh
npm install @somakine/react@0.2.0-alpha.2 react three
```

Vue：

```sh
npm install @somakine/vue@0.2.0-alpha.2 vue three
```

如果项目还没有安装 Somakine 的底层包，请确保对应依赖版本可用：

```sh
npm install @somakine/core@0.2.0-alpha.1 @somakine/viewer@0.2.0-alpha.1
```

## 生命周期说明

wrapper 仍然拥有 viewer 的创建和销毁。`dispose` 不会通过 React/Vue handle
暴露；React 通过卸载 `<SomakineViewer />`，Vue 通过 `v-if` 卸载组件来释放
WebGL 和加载资源。需要自行管理 `dispose` 时，请直接使用框架无关的
`createSomakine()`。

## 验证建议

下游升级后建议确认：

1. 半透明 layer 不会阻止下方结构被 `pickAt` 返回；
2. `pickAt` 使用的是 `clientX/clientY`，不是 canvas 内部局部坐标；
3. `picks[0]` 是最近结构，后续项是被遮挡结构；
4. 组件 ready 前调用 `pickAt` 不会抛错，只返回 `[]`；
5. 卸载组件后没有遗留 WebGL context 或加载请求。
