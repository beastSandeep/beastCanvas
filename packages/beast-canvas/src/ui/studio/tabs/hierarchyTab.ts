import { Scene } from "../../../scene/Scene";
import { Shape } from "../../../shapes/Shape";
import { getShapeIcon, ICONS } from "../icons";

export interface HierarchyTabContext {
  drawerTitle: HTMLElement;
  drawerSub: HTMLElement;
  drawerBody: HTMLElement;
  sceneName: string;
  scene: Scene;
  collapsedNodes: Set<Shape>;
  getSelectedShape: () => Shape | null;
  setSelectedShape: (shape: Shape | null) => void;
  syncBezierHandles: () => void;
  renderCurrent: () => void;
  renderDrawer: () => void;
}

export function renderHierarchyTab({
  drawerTitle,
  drawerSub,
  drawerBody,
  sceneName,
  scene,
  collapsedNodes,
  getSelectedShape,
  setSelectedShape,
  syncBezierHandles,
  renderCurrent,
  renderDrawer,
}: HierarchyTabContext): void {
  drawerTitle.textContent = "Scene Graph";
  drawerSub.textContent = sceneName;

  const bar = document.createElement("div");
  bar.style.cssText = "display:flex;gap:6px;margin-bottom:8px;";
  const collapseAllBtn = document.createElement("button");
  collapseAllBtn.className = "mc-stage-toggle";
  collapseAllBtn.textContent = "Collapse All";
  collapseAllBtn.onclick = () => {
    const mark = (n: Shape) => {
      if (n.children.length > 0) collapsedNodes.add(n);
      for (const c of n.children) mark(c);
    };
    for (const s of scene.shapes) mark(s);
    renderDrawer();
  };
  const expandAllBtn = document.createElement("button");
  expandAllBtn.className = "mc-stage-toggle";
  expandAllBtn.textContent = "Expand All";
  expandAllBtn.onclick = () => {
    collapsedNodes.clear();
    renderDrawer();
  };
  bar.append(collapseAllBtn, expandAllBtn);
  drawerBody.appendChild(bar);

  const tree = document.createElement("div");
  tree.className = "mc-tree";
  const removeShapeFromScene = (target: Shape) => {
    if (target.parent) target.parent.remove(target);
    else scene.remove(target);
    collapsedNodes.delete(target);
    console.log(`[studio] Removed ${target.constructor.name} "${target.name || "unnamed"}"`);
    if (getSelectedShape() === target) setSelectedShape(null);
    renderCurrent();
    renderDrawer();
  };

  const appendNode = (shape: Shape, depth: number) => {
    const hasChildren = shape.children.length > 0;
    const isCollapsed = hasChildren && collapsedNodes.has(shape);

    const item = document.createElement("div");
    item.className = `mc-tree-item${shape === getSelectedShape() ? " mc-selected" : ""}`;
    item.style.paddingLeft = `${6 + depth * 14}px`;

    const name = document.createElement("div");
    name.className = "mc-tree-name";

    if (hasChildren) {
      const arrow = document.createElement("button");
      arrow.type = "button";
      arrow.textContent = isCollapsed ? "▸" : "▾";
      arrow.title = isCollapsed ? "Expand children" : "Collapse children";
      arrow.style.cssText =
        "background:none;border:none;color:var(--mc-text-muted);cursor:pointer;padding:0 3px;font-size:11px;line-height:1;";
      arrow.onclick = (e) => {
        e.stopPropagation();
        if (isCollapsed) collapsedNodes.delete(shape);
        else collapsedNodes.add(shape);
        renderDrawer();
      };
      name.appendChild(arrow);
    } else {
      const spacer = document.createElement("span");
      spacer.style.cssText = "display:inline-block;width:12px;flex-shrink:0;";
      name.appendChild(spacer);
    }

    item.title = `${shape.name || shape.constructor.name} (${shape.constructor.name})`;
    const labelSpan = document.createElement("span");
    labelSpan.style.cssText =
      "display:inline-flex;align-items:center;gap:5px;min-width:0;overflow:hidden;";
    const countTag = hasChildren
      ? `<span style="font-size:9px;opacity:0.55;font-family:'JetBrains Mono',monospace;flex-shrink:0;">(${shape.children.length})</span>`
      : "";
    const displayName = shape.name || shape.constructor.name;
    labelSpan.innerHTML = `${getShapeIcon(shape.constructor.name)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${displayName}</span>${countTag}`;
    name.appendChild(labelSpan);

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.alignItems = "center";
    actions.style.gap = "2px";

    const eye = document.createElement("button");
    eye.className = `mc-eye-btn${shape.visible ? "" : " mc-hidden"}`;
    eye.title = "Toggle visibility";
    eye.innerHTML = shape.visible ? ICONS.eyeOpen : ICONS.eyeClosed;
    eye.onclick = (e) => {
      e.stopPropagation();
      shape.visible = !shape.visible;
      eye.className = `mc-eye-btn${shape.visible ? "" : " mc-hidden"}`;
      eye.innerHTML = shape.visible ? ICONS.eyeOpen : ICONS.eyeClosed;
      renderCurrent();
    };

    const del = document.createElement("button");
    del.className = "mc-del-btn";
    del.title = `Remove "${shape.name || shape.constructor.name}" from scene`;
    del.textContent = "×";
    del.onclick = (e) => {
      e.stopPropagation();
      removeShapeFromScene(shape);
    };

    actions.append(eye, del);
    item.onclick = () => {
      setSelectedShape(shape);
      syncBezierHandles();
      renderDrawer();
    };
    item.append(name, actions);
    tree.appendChild(item);

    if (hasChildren && !isCollapsed) {
      for (const child of shape.children) appendNode(child, depth + 1);
    }
  };
  for (const s of scene.shapes) appendNode(s, 0);
  drawerBody.appendChild(tree);
}
