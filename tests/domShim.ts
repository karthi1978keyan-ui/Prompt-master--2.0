export interface StorageCall {
  op: 'setItem' | 'removeItem';
  key: string;
  value?: string;
}

export class MemoryStorage {
  private map = new Map<string, string>();
  public calls: StorageCall[] = [];

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  clearCalls(): void {
    this.calls = [];
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }

  setItem(key: string, value: string): void {
    const str = String(value);
    this.calls.push({ op: 'setItem', key, value: str });
    this.map.set(key, str);
  }

  removeItem(key: string): void {
    this.calls.push({ op: 'removeItem', key });
    this.map.delete(key);
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
}

class ShimNode {
  public nodeType: number;
  public nodeName: string;
  public parentNode: ShimNode | null = null;
  public childNodes: ShimNode[] = [];
  public ownerDocument: ShimDocument | null = null;
  private listeners = new Map<string, Set<(...args: unknown[]) => void>>();

  constructor(nodeType: number, nodeName: string, ownerDocument: ShimDocument | null = null) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get firstChild(): ShimNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): ShimNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling(): ShimNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    if (idx === -1 || idx + 1 >= this.parentNode.childNodes.length) return null;
    return this.parentNode.childNodes[idx + 1];
  }

  get previousSibling(): ShimNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    if (idx <= 0) return null;
    return this.parentNode.childNodes[idx - 1];
  }

  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(val: string) {
    for (const c of this.childNodes) {
      c.parentNode = null;
    }
    this.childNodes = [];
    if (val) {
      this.appendChild(new ShimText(String(val), this.ownerDocument));
    }
  }

  appendChild(child: ShimNode): ShimNode {
    if (child.nodeType === 11) {
      const items = [...child.childNodes];
      child.childNodes = [];
      for (const item of items) {
        this.appendChild(item);
      }
      return child;
    }
    if (child.parentNode) {
      child.parentNode.removeChild(child);
    }
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore(newNode: ShimNode, refNode: ShimNode | null): ShimNode {
    if (!refNode) return this.appendChild(newNode);
    if (newNode.nodeType === 11) {
      const items = [...newNode.childNodes];
      newNode.childNodes = [];
      for (const item of items) {
        this.insertBefore(item, refNode);
      }
      return newNode;
    }
    if (newNode.parentNode) {
      newNode.parentNode.removeChild(newNode);
    }
    const idx = this.childNodes.indexOf(refNode);
    if (idx === -1) {
      return this.appendChild(newNode);
    }
    newNode.parentNode = this;
    this.childNodes.splice(idx, 0, newNode);
    return newNode;
  }

  removeChild(child: ShimNode): ShimNode {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  replaceChild(newChild: ShimNode, oldChild: ShimNode): ShimNode {
    this.insertBefore(newChild, oldChild);
    return this.removeChild(oldChild);
  }

  contains(other: ShimNode | null): boolean {
    if (!other) return false;
    if (other === this) return true;
    return this.childNodes.some((c) => c.contains(other));
  }

  addEventListener(type: string, fn: (...args: unknown[]) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: (...args: unknown[]) => void): void {
    this.listeners.get(type)?.delete(fn);
  }

  dispatchEvent(event: { type: string }): boolean {
    const set = this.listeners.get(event.type);
    if (set) {
      for (const fn of set) {
        fn(event);
      }
    }
    return true;
  }
}

class ShimText extends ShimNode {
  private _data: string;

  constructor(data: string, ownerDocument: ShimDocument | null) {
    super(3, '#text', ownerDocument);
    this._data = String(data);
  }

  get data(): string {
    return this._data;
  }

  set data(v: string) {
    this._data = String(v);
  }

  get nodeValue(): string {
    return this._data;
  }

  set nodeValue(v: string) {
    this._data = String(v);
  }

  override get textContent(): string {
    return this._data;
  }

  override set textContent(v: string) {
    this._data = String(v);
  }
}

class ShimComment extends ShimNode {
  public data: string;
  constructor(data: string, ownerDocument: ShimDocument | null) {
    super(8, '#comment', ownerDocument);
    this.data = String(data);
  }
  override get textContent(): string {
    return '';
  }
}

class ShimDocumentFragment extends ShimNode {
  constructor(ownerDocument: ShimDocument | null) {
    super(11, '#document-fragment', ownerDocument);
  }
}

class ShimElement extends ShimNode {
  public tagName: string;
  public namespaceURI: string;
  public attributesMap = new Map<string, string>();
  public style: Record<string, string> = {};
  public value = '';
  public defaultValue = '';
  public checked = false;
  public selected = false;
  public defaultSelected = false;
  public multiple = false;
  public type = '';
  public disabled = false;
  public readOnly = false;
  public tabIndex = 0;

  constructor(tagName: string, ownerDocument: ShimDocument | null, ns = 'http://www.w3.org/1999/xhtml') {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
    this.namespaceURI = ns;
  }

  get children(): ShimElement[] {
    return this.childNodes.filter((c): c is ShimElement => c instanceof ShimElement);
  }

  get options(): ShimElement[] {
    const out: ShimElement[] = [];
    const collect = (node: ShimNode) => {
      for (const child of node.childNodes) {
        if (child instanceof ShimElement) {
          if (child.tagName === 'OPTION') out.push(child);
          collect(child);
        }
      }
    };
    collect(this);
    return out;
  }

  get className(): string {
    return this.attributesMap.get('class') ?? '';
  }

  set className(val: string) {
    this.attributesMap.set('class', String(val));
  }

  get innerHTML(): string {
    return this.textContent;
  }

  set innerHTML(val: string) {
    this.textContent = val;
  }

  setAttribute(name: string, val: string): void {
    this.attributesMap.set(name, String(val));
  }

  setAttributeNS(_ns: string | null, name: string, val: string): void {
    this.attributesMap.set(name, String(val));
  }

  getAttribute(name: string): string | null {
    return this.attributesMap.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributesMap.has(name);
  }

  removeAttribute(name: string): void {
    this.attributesMap.delete(name);
  }

  focus(): void {
    if (this.ownerDocument) {
      this.ownerDocument.activeElement = this;
    }
  }

  blur(): void {
    if (this.ownerDocument && this.ownerDocument.activeElement === this) {
      this.ownerDocument.activeElement = this.ownerDocument.body;
    }
  }

  scrollIntoView(): void {
    // No-op in headless Node test DOM
  }

  getBoundingClientRect() {
    return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
}

class ShimHTMLElement extends ShimElement {}
class ShimHTMLIFrameElement extends ShimHTMLElement {}
class ShimHTMLInputElement extends ShimHTMLElement {}
class ShimHTMLTextAreaElement extends ShimHTMLElement {}
class ShimHTMLSelectElement extends ShimHTMLElement {}
class ShimHTMLButtonElement extends ShimHTMLElement {}
class ShimHTMLDivElement extends ShimHTMLElement {}
class ShimSVGElement extends ShimElement {}

class ShimDocument extends ShimNode {
  public documentElement: ShimElement;
  public head: ShimElement;
  public body: ShimElement;
  public activeElement: ShimElement;
  public defaultView: unknown = globalThis;

  constructor() {
    super(9, '#document', null);
    this.ownerDocument = this;
    this.documentElement = new ShimHTMLElement('html', this);
    this.head = new ShimHTMLElement('head', this);
    this.body = new ShimHTMLElement('body', this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
    this.activeElement = this.body;
  }

  createElement(tag: string): ShimHTMLElement {
    return new ShimHTMLElement(tag, this);
  }

  createElementNS(ns: string, tag: string): ShimElement {
    return ns.includes('svg')
      ? new ShimSVGElement(tag, this, ns)
      : new ShimHTMLElement(tag, this, ns);
  }

  createTextNode(text: string): ShimText {
    return new ShimText(text, this);
  }

  createComment(text: string): ShimComment {
    return new ShimComment(text, this);
  }

  createDocumentFragment(): ShimDocumentFragment {
    return new ShimDocumentFragment(this);
  }

  createEvent(type: string) {
    return {
      type,
      initEvent() {},
    };
  }
}

export function installDomShim(): {
  storage: MemoryStorage;
  document: ShimDocument;
  cleanup: () => void;
} {
  const storage = new MemoryStorage();
  const doc = new ShimDocument();

  const windowListeners = new Map<string, Set<(...args: unknown[]) => void>>();

  const g = globalThis as Record<string, unknown>;
  const prevKeys = new Map<string, unknown>();
  const setGlobal = (key: string, val: unknown) => {
    if (!prevKeys.has(key)) {
      prevKeys.set(key, g[key]);
    }
    g[key] = val;
  };

  setGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  setGlobal('window', globalThis);
  setGlobal('document', doc);
  setGlobal('localStorage', storage);
  setGlobal('Node', ShimNode);
  setGlobal('Element', ShimElement);
  setGlobal('HTMLElement', ShimHTMLElement);
  setGlobal('HTMLIFrameElement', ShimHTMLIFrameElement);
  setGlobal('HTMLInputElement', ShimHTMLInputElement);
  setGlobal('HTMLTextAreaElement', ShimHTMLTextAreaElement);
  setGlobal('HTMLSelectElement', ShimHTMLSelectElement);
  setGlobal('HTMLButtonElement', ShimHTMLButtonElement);
  setGlobal('HTMLDivElement', ShimHTMLDivElement);
  setGlobal('SVGElement', ShimSVGElement);
  setGlobal('Text', ShimText);
  setGlobal('Comment', ShimComment);
  setGlobal('DocumentFragment', ShimDocumentFragment);
  setGlobal('Document', ShimDocument);

  if (!g.navigator) {
    setGlobal('navigator', { userAgent: 'node-test', clipboard: { writeText: async () => {} } });
  }
  setGlobal('location', {
    href: 'http://127.0.0.1:3000/',
    pathname: '/',
    origin: 'http://127.0.0.1:3000',
  });
  setGlobal('history', {
    pushState: () => {},
    replaceState: () => {},
  });
  setGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  setGlobal('requestAnimationFrame', (cb: (ts: number) => void) => setTimeout(() => cb(Date.now()), 0));
  setGlobal('cancelAnimationFrame', (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  setGlobal('addEventListener', (type: string, fn: (...args: unknown[]) => void) => {
    let set = windowListeners.get(type);
    if (!set) {
      set = new Set();
      windowListeners.set(type, set);
    }
    set.add(fn);
  });
  setGlobal('removeEventListener', (type: string, fn: (...args: unknown[]) => void) => {
    windowListeners.get(type)?.delete(fn);
  });
  setGlobal('IntersectionObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  setGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });

  return {
    storage,
    document: doc,
    cleanup: () => {
      for (const [k, v] of prevKeys.entries()) {
        if (v === undefined) {
          delete g[k];
        } else {
          g[k] = v;
        }
      }
    },
  };
}
