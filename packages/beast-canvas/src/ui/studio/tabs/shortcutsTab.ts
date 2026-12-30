import { makeGroupTitle } from "../widgets";

export interface ShortcutsTabContext {
  drawerTitle: HTMLElement;
  drawerSub: HTMLElement;
  drawerBody: HTMLElement;
}

const SHORTCUT_SECTIONS: { title: string; items: [string, string][] }[] = [
  {
    title: "Playback",
    items: [
      ["Play / Pause", "Space"],
      ["Previous Frame", "←"],
      ["Next Frame", "→"],
      ["Jump -1s / +1s", "Shift + ← / →"],
      ["Restart", "R / Home"],
      ["Go to End", "End"],
    ],
  },
  {
    title: "Timeline",
    items: [
      ["Scrub Frame", "Drag"],
      ["Zoom Ruler", "Wheel"],
      ["Pan Timeline", "Middle-drag / Shift+Wheel"],
      ["Set Range (Mouse)", "Shift + Drag"],
      ["Set Range Start (In)", "B / I"],
      ["Set Range End (Out)", "N / O"],
      ["Clear Range", "X"],
      ["Focus Playhead", "F"],
      ["Reset Zoom & Range", "Double-click"],
      ["Adjust Event Offset", "Drag Pill"],
      ["Seek to Event", "Middle-click Pill"],
      ["Reset Event Offset", "Double-click Pill"],
    ],
  },
  {
    title: "Viewport",
    items: [
      ["Toggle Edit Mode", "E"],
      ["Exit Edit Mode", "Esc"],
      ["Select / Move Shape", "Left-click / Drag"],
      ["Lock Axis (Move/Rot/Scale)", "Hold X / Y / Z"],
      ["Delete Selected Shape", "Delete / Backspace"],
      ["Drag Bezier Handles", "Edit Mode"],
      ["Zoom Viewport", "Wheel"],
      ["Pan Viewport", "Middle-drag / Alt+Drag"],
      ["Reset View", "Double-click"],
    ],
  },
  {
    title: "Panels",
    items: [
      ["Toggle Shortcuts", "?"],
      ["Collapse Drawer", "Click Active Icon"],
    ],
  },
];

export function renderShortcutsTab({ drawerTitle, drawerSub, drawerBody }: ShortcutsTabContext): void {
  drawerTitle.textContent = "Shortcuts";
  drawerSub.textContent = "?";

  for (const sec of SHORTCUT_SECTIONS) {
    drawerBody.appendChild(makeGroupTitle(sec.title));
    for (const [label, key] of sec.items) {
      const row = document.createElement("div");
      row.className = "mc-shortcut-row";
      const lbl = document.createElement("span");
      lbl.textContent = label;
      const kbd = document.createElement("kbd");
      kbd.className = "mc-kbd";
      kbd.textContent = key;
      row.append(lbl, kbd);
      drawerBody.appendChild(row);
    }
  }
}
