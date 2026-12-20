# Time Events (`waitUntil`)

Use `waitUntil("name")` to create named timing markers directly on the Studio timeline:

```ts
yield* popIn(card, 0.5);
yield* waitUntil("card-ready");
yield* card.position.x(220, 0.8);
```

## Timeline Interactions

- **Drag pill:** adjust the event's wait offset in seconds (recomputes total duration live).
- **Middle-click pill:** seek the playhead directly to the event.
- **Double-click pill:** reset offset back to `0s`.

All offsets are automatically persisted in `localStorage` and written to `src/scenes/<scene>.meta` when `beastCanvasMetaPlugin()` is enabled in `vite.config.ts`.
