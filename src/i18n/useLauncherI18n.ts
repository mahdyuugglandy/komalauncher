import { useEffect } from 'react';
import { translateLauncherTextToFa } from './launcherFaDict';

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'SVG', 'PATH', 'NOSCRIPT']);
const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'] as const;

// Preserve original English strings so switching back from FA -> EN restores cleanly with zero drift
const origTextMap = new WeakMap<Text, string>();
const origAttrMap = new WeakMap<Element, Partial<Record<(typeof TRANSLATABLE_ATTRS)[number], string>>>();

function shouldSkipElement(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.hasAttribute('data-no-i18n')) return true;
    cur = cur.parentElement;
  }
  return false;
}

function applyTextNode(node: Text, isFa: boolean) {
  const parent = node.parentElement;
  if (!parent || shouldSkipElement(parent)) return;

  if (isFa) {
    const current = node.nodeValue ?? '';
    if (!current.trim()) return;
    if (!origTextMap.has(node)) {
      origTextMap.set(node, current);
    }
    const base = origTextMap.get(node) ?? current;
    const translated = translateLauncherTextToFa(base);
    if (translated) {
      const lead = base.match(/^\s*/)?.[0] ?? '';
      const trail = base.match(/\s*$/)?.[0] ?? '';
      const nextVal = `${lead}${translated}${trail}`;
      if (node.nodeValue !== nextVal) {
        node.nodeValue = nextVal;
      }
    }
  } else {
    const saved = origTextMap.get(node);
    if (saved !== undefined && node.nodeValue !== saved) {
      node.nodeValue = saved;
    }
  }
}

function applyElementAttrs(el: Element, isFa: boolean) {
  if (shouldSkipElement(el)) return;
  for (const attr of TRANSLATABLE_ATTRS) {
    const curVal = el.getAttribute(attr);
    if (curVal === null && !isFa) {
      const saved = origAttrMap.get(el)?.[attr];
      if (saved !== undefined) el.setAttribute(attr, saved);
      continue;
    }
    if (isFa && curVal) {
      let bucket = origAttrMap.get(el);
      if (!bucket) {
        bucket = {};
        origAttrMap.set(el, bucket);
      }
      if (bucket[attr] === undefined) {
        bucket[attr] = curVal;
      }
      const translated = translateLauncherTextToFa(bucket[attr]!);
      if (translated && curVal !== translated) {
        el.setAttribute(attr, translated);
      }
    } else if (!isFa) {
      const saved = origAttrMap.get(el)?.[attr];
      if (saved !== undefined && curVal !== saved) {
        el.setAttribute(attr, saved);
      }
    }
  }
}

function walkAndApply(root: Node, isFa: boolean) {
  if (root.nodeType === Node.TEXT_NODE) {
    applyTextNode(root as Text, isFa);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (SKIP_TAGS.has(el.tagName) || el.hasAttribute('data-no-i18n')) return;
  applyElementAttrs(el, isFa);

  const walker = document.createTreeWalker(
    el,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT
  );
  let node: Node | null = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) {
      applyTextNode(node as Text, isFa);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      applyElementAttrs(node as Element, isFa);
    }
    node = walker.nextNode();
  }
}

/**
 * Automatically translates visible KOMA Launcher UI labels into Persian when `isFa` is enabled,
 * and restores the original English strings cleanly when toggled back.
 */
export function useLauncherI18n(isFa: boolean, rootRef?: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef?.current ?? document.body;
    if (!root) return;

    let rafId = 0;
    let applying = false;

    const runPass = (target: Node) => {
      if (applying) return;
      applying = true;
      try {
        walkAndApply(target, isFa);
      } finally {
        applying = false;
      }
    };

    runPass(root);

    if (!isFa) {
      return;
    }

    const pendingNodes = new Set<Node>();
    const flush = () => {
      rafId = 0;
      if (pendingNodes.size === 0) return;
      const batch = Array.from(pendingNodes);
      pendingNodes.clear();
      applying = true;
      try {
        for (const n of batch) {
          if (n.isConnected) walkAndApply(n, true);
        }
      } finally {
        applying = false;
      }
    };

    const observer = new MutationObserver((mutations) => {
      if (applying) return;
      for (const m of mutations) {
        if (m.type === 'childList') {
          m.addedNodes.forEach((n) => pendingNodes.add(n));
        } else if (m.type === 'characterData' && m.target.nodeType === Node.TEXT_NODE) {
          // React updated a text node directly — refresh its saved original before re-translating
          const textNode = m.target as Text;
          const nextVal = textNode.nodeValue ?? '';
          if (!/[\u0600-\u06FF]/.test(nextVal)) {
            origTextMap.set(textNode, nextVal);
            pendingNodes.add(textNode);
          }
        } else if (m.type === 'attributes' && m.target.nodeType === Node.ELEMENT_NODE) {
          const el = m.target as Element;
          const attr = m.attributeName as (typeof TRANSLATABLE_ATTRS)[number] | null;
          if (attr && TRANSLATABLE_ATTRS.includes(attr)) {
            const val = el.getAttribute(attr);
            if (val && !/[\u0600-\u06FF]/.test(val)) {
              const bucket = origAttrMap.get(el) ?? {};
              bucket[attr] = val;
              origAttrMap.set(el, bucket);
              pendingNodes.add(el);
            }
          }
        }
      }
      if (!rafId && pendingNodes.size > 0) {
        rafId = requestAnimationFrame(flush);
      }
    });

    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATABLE_ATTRS],
    });

    return () => {
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isFa, rootRef]);
}
