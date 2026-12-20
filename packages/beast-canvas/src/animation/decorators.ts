import { Color, SolidColorInput } from "../core/Color";
import { CallableSignal, createSignal } from "./signal";

const INITIAL_META = new WeakMap<object, Map<PropertyKey, unknown>>();
const SIGNAL_META = new WeakMap<object, Set<PropertyKey>>();

interface Stage3FieldContext {
  kind: "field" | "getter" | "setter" | "method" | "accessor" | "class";
  name: PropertyKey;
  static?: boolean;
  private?: boolean;
  addInitializer?: (fn: (this: object) => void) => void;
}

function isStage3Context(arg: unknown): arg is Stage3FieldContext {
  return (
    typeof arg === "object" &&
    arg !== null &&
    "kind" in arg &&
    "name" in arg &&
    typeof (arg as Stage3FieldContext).name !== "undefined"
  );
}

function setInitialOnProto(proto: object, key: PropertyKey, value: unknown): void {
  let map = INITIAL_META.get(proto);
  if (!map) {
    map = new Map();
    INITIAL_META.set(proto, map);
  }
  map.set(key, value);
}

function registerSignalOnProto(proto: object, key: PropertyKey): void {
  let set = SIGNAL_META.get(proto);
  if (!set) {
    set = new Set();
    SIGNAL_META.set(proto, set);
  }
  set.add(key);
}

function defineCallableSignal(
  host: object,
  key: PropertyKey,
  fallback: unknown,
): CallableSignal<unknown> {
  const proto = Object.getPrototypeOf(host) as object | null;
  const initMap = proto ? INITIAL_META.get(proto) : undefined;
  const initVal = initMap && initMap.has(key) ? initMap.get(key) : fallback;
  const sig = createSignal(initVal as never) as unknown as CallableSignal<unknown>;
  Object.defineProperty(host, key, {
    configurable: true,
    enumerable: true,
    get: () => sig,
    set: (next: unknown) => {
      sig(next as never);
    },
  });
  return sig;
}

/**
 * Sets the default initial value for a `@signal()` property on a custom `Shape` subclass.
 *
 * Works with **both** TC39 Stage 3 decorators (Vite 7 / esbuild) and legacy
 * TypeScript `experimentalDecorators`.
 *
 * ```ts
 * class EnergyTorus extends Torus {
 *   @initial(0)
 *   @signal()
 *   public readonly spinBoost!: CallableSignal<number>;
 * }
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function initial<T>(value: T): any {
  return (targetOrValue: unknown, keyOrContext: PropertyKey | Stage3FieldContext) => {
    // TC39 Stage 3 standard field decorator (Vite / esbuild)
    if (isStage3Context(keyOrContext)) {
      const key = keyOrContext.name;
      keyOrContext.addInitializer?.(function (this: object) {
        const proto = Object.getPrototypeOf(this) as object | null;
        if (proto) setInitialOnProto(proto, key, value);
        const current = (this as Record<PropertyKey, unknown>)[key];
        if (typeof current === "function" && "save" in current) {
          (current as CallableSignal<T>)(value);
        }
      });
      return (current: unknown) => {
        if (typeof current === "function" && "save" in current) {
          (current as CallableSignal<T>)(value);
          return current;
        }
        return value;
      };
    }

    // Legacy TypeScript experimental decorator
    if (typeof targetOrValue === "object" && targetOrValue !== null) {
      setInitialOnProto(targetOrValue, keyOrContext, value);
    }
  };
}

/**
 * Marks a class property as a reactive Beast Canvas callable signal (`CallableSignal<T>`).
 *
 * Works with **both** TC39 Stage 3 decorators (Vite 7 / esbuild) and legacy
 * TypeScript `experimentalDecorators`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function signal<T = unknown>(fallback?: T): any {
  return (targetOrValue: unknown, keyOrContext: PropertyKey | Stage3FieldContext) => {
    // TC39 Stage 3 standard field decorator (Vite / esbuild)
    if (isStage3Context(keyOrContext)) {
      const key = keyOrContext.name;
      keyOrContext.addInitializer?.(function (this: object) {
        const proto = Object.getPrototypeOf(this) as object | null;
        if (proto) registerSignalOnProto(proto, key);
        const existing = (this as Record<PropertyKey, unknown>)[key];
        if (typeof existing === "function" && "save" in existing) return;
        defineCallableSignal(this, key, existing !== undefined ? existing : fallback);
      });
      return (val: unknown) => {
        const initVal = val !== undefined ? val : fallback;
        return createSignal(initVal as never) as unknown as CallableSignal<T>;
      };
    }

    // Legacy TypeScript experimental decorator
    if (typeof targetOrValue === "object" && targetOrValue !== null) {
      const propertyKey = keyOrContext;
      registerSignalOnProto(targetOrValue, propertyKey);
      const backing = new WeakMap<object, CallableSignal<T>>();

      Object.defineProperty(targetOrValue, propertyKey, {
        configurable: true,
        enumerable: true,
        get(this: object) {
          let sig = backing.get(this);
          if (!sig) {
            const proto = Object.getPrototypeOf(this) as object | null;
            const initMap = proto ? INITIAL_META.get(proto) : undefined;
            const initVal =
              initMap && initMap.has(propertyKey)
                ? (initMap.get(propertyKey) as T)
                : (fallback as T);
            sig = createSignal<T>(initVal as never) as unknown as CallableSignal<T>;
            backing.set(this, sig);
          }
          return sig;
        },
        set(this: object, next: T) {
          const sig = (this as Record<PropertyKey, CallableSignal<T>>)[propertyKey];
          sig(next);
        },
      });
    }
  };
}

/**
 * Convenience decorator for color signals (stores a normalized `SolidColorInput` value).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function colorSignal(defaultColor: SolidColorInput = "#ffffff"): any {
  const rgba = Color.toRGBA(defaultColor);
  return signal<Color>(Color.rgba(rgba[0], rgba[1], rgba[2], rgba[3]));
}

/**
 * Marks a class getter as a derived/computed reactive property.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function computed(): any {
  return (
    targetOrGetter: unknown,
    keyOrContext: PropertyKey | Stage3FieldContext,
    descriptor?: PropertyDescriptor,
  ) => {
    // TC39 Stage 3 getter decorator
    if (isStage3Context(keyOrContext) && typeof targetOrGetter === "function") {
      return targetOrGetter;
    }
    // Legacy decorator
    if (descriptor?.get) {
      const original = descriptor.get;
      descriptor.get = function (this: object) {
        return original.call(this);
      };
      return descriptor;
    }
  };
}

/**
 * Convenience decorator that clamps a numeric `@signal()` property to `[min, max]` whenever written.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function clamp(min: number, max: number): any {
  return (targetOrValue: unknown, keyOrContext: PropertyKey | Stage3FieldContext) => {
    if (isStage3Context(keyOrContext)) {
      return (v: unknown) => {
        const num = typeof v === "number" ? Math.max(min, Math.min(max, v)) : min;
        return createSignal<number>(num);
      };
    }

    if (typeof targetOrValue === "object" && targetOrValue !== null) {
      const propertyKey = keyOrContext;
      const existing = Object.getOwnPropertyDescriptor(targetOrValue, propertyKey);
      const backing = new WeakMap<object, CallableSignal<number>>();

      Object.defineProperty(targetOrValue, propertyKey, {
        configurable: true,
        enumerable: true,
        get(this: object) {
          if (existing?.get) return existing.get.call(this);
          let sig = backing.get(this);
          if (!sig) {
            sig = createSignal<number>(Math.max(min, Math.min(max, 0)));
            backing.set(this, sig);
          }
          return sig;
        },
        set(this: object, next: number) {
          const clamped = Math.max(min, Math.min(max, next));
          if (existing?.set) {
            existing.set.call(this, clamped);
            return;
          }
          const sig = (this as Record<PropertyKey, CallableSignal<number>>)[propertyKey];
          sig(clamped);
        },
      });
    }
  };
}

/**
 * Returns the list of `@signal()`-decorated property names defined on an instance's prototype.
 */
export function getDecoratedSignals(instance: object): PropertyKey[] {
  const names = new Set<PropertyKey>();
  let proto: object | null = Object.getPrototypeOf(instance) as object | null;
  while (proto && proto !== Object.prototype) {
    const set = SIGNAL_META.get(proto);
    if (set) {
      for (const k of set) names.add(k);
    }
    proto = Object.getPrototypeOf(proto) as object | null;
  }
  return Array.from(names);
}
