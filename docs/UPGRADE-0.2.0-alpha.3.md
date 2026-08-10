# Somakine `0.2.0-alpha.3` upgrade notes

本次发布包含三个运行时包：

- `@somakine/viewer@0.2.0-alpha.2`
- `@somakine/react@0.2.0-alpha.3`
- `@somakine/vue@0.2.0-alpha.3`

`@somakine/core`、CLI 和数据包继续使用 `0.2.0-alpha.1`。本次没有修改数据
包 schema 或数据资源。

## 按结构类型打散

框架无关 viewer 新增可选的 `ExplodeOptions`：

```ts
interface ExplodeOptions {
  types?: readonly StructureType[];
}
```

省略 `types` 时，行为与原来的 `setExplode(amount)` 相同；指定类型后，只有
这些类型的可见结构会移动，其他可见结构保持数据包中的原始位置，并继续作为
空间锚点和阻挡几何：

```ts
viewer.setExplode(0.6, { types: ["muscle"] });
viewer.setExplode(0.6, { types: ["bone"] });
viewer.setExplode(0); // 恢复原始布局
```

React 和 Vue 的 imperative handle 同步支持第二个参数，并导出
`ExplodeOptions` 类型。旧调用方式无需修改：

```ts
viewerRef.current?.setExplode(0.6);
// Vue: viewerRef.value?.setExplode(0.6, { types: ["muscle"] });
```

## 安装

```sh
npm install @somakine/viewer@0.2.0-alpha.2 three
npm install @somakine/react@0.2.0-alpha.3 react three
npm install @somakine/vue@0.2.0-alpha.3 vue three
```

如果下游直接使用数据包，请保持底层依赖：

```sh
npm install @somakine/core@0.2.0-alpha.1
```

## 发布顺序

先发布 `@somakine/viewer@0.2.0-alpha.2`，确认 registry 已可见后，再发布
React/Vue 的 `0.2.0-alpha.3`。已经发布过的版本不要覆盖；如发现版本冲突，
递增 alpha 序号后重新执行预检。
