import { useEffect } from 'react';
import { translateLauncherTextToFa } from './launcherFaDict';

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'SVG', 'PATH', 'NOSCRIPT']);
const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'] as const;

// Preserve original English strings so switching back from FA -> EN restores cleanly with zero drift
const origTextMap = new WeakMap<Text, string>();
const lastAppliedFaText = new WeakMap<Text, string>();
const origAttrMap = new WeakMap<Element, Partial<Record<(typeof TRANSLATABLE_ATTRS)[number], string>>>();
const lastAppliedFaAttr = new WeakMap<Element, Partial<Record<(typeof TRANSLATABLE_ATTRS)[number], string>>>();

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

  const current = node.nodeValue ?? '';

  if (isFa) {
    if (!current.trim()) return;
    const lastFa = lastAppliedFaText.get(node);
    // If React replaced the text with a fresh value (different from the FA we applied), refresh base original
    if (lastFa !== undefined && current !== lastFa) {
      origTextMap.delete(node);
      lastAppliedFaText.delete(node);
    }
    // Skip nodes that are already natively Persian unless we previously translated them ourselves
    if (!origTextMap.has(node) && /[\u0600-\u06FF]/.test(current)) {
      return;
    }
    const base = origTextMap.get(node) ?? current;
    const translated = translateLauncherTextToFa(base);
    if (translated) {
      const lead = base.match(/^\s*/)?.[0] ?? '';
      const trail = base.match(/\s*$/)?.[0] ?? '';
      const nextVal = `${lead}${translated}${trail}`;
      if (!origTextMap.has(node)) {
        origTextMap.set(node, current);
      }
      if (node.nodeValue !== nextVal) {
        node.nodeValue = nextVal;
      }
      lastAppliedFaText.set(node, nextVal);
    }
  } else {
    const saved = origTextMap.get(node);
    const lastFa = lastAppliedFaText.get(node);
    // Only restore if this exact node is still showing the Persian string WE wrote;
    // if React already re-rendered a new English string, leave it untouched.
    if (saved !== undefined && lastFa !== undefined && current === lastFa && current !== saved) {
      node.nodeValue = saved;
    }
    origTextMap.delete(node);
    lastAppliedFaText.delete(node);
  }
}

function applyElementAttrs(el: Element, isFa: boolean) {
  if (shouldSkipElement(el)) return;
  for (const attr of TRANSLATABLE_ATTRS) {
    const curVal = el.getAttribute(attr);
    if (isFa) {
      if (!curVal) continue;
      const lastBucket = lastAppliedFaAttr.get(el);
      const origBucket = origAttrMap.get(el);
      if (lastBucket?.[attr] !== undefined && curVal !== lastBucket[attr]) {
        if (origBucket) delete origBucket[attr];
        delete lastBucket[attr];
      }
      if (origBucket?.[attr] === undefined && /[\u0600-\u06FF]/.test(curVal)) {
        continue;
      }
      const base = origBucket?.[attr] ?? curVal;
      const translated = translateLauncherTextToFa(base);
      if (translated) {
        let nextOrig = origAttrMap.get(el);
        if (!nextOrig) {
          nextOrig = {};
          origAttrMap.set(el, nextOrig);
        }
        if (nextOrig[attr] === undefined) {
          nextOrig[attr] = curVal;
        }
        let nextLast = lastAppliedFaAttr.get(el);
        if (!nextLast) {
          nextLast = {};
          lastAppliedFaAttr.set(el, nextLast);
        }
        if (curVal !== translated) {
          el.setAttribute(attr, translated);
        }
        nextLast[attr] = translated;
      }
    } else {
      const origBucket = origAttrMap.get(el);
      const lastBucket = lastAppliedFaAttr.get(el);
      const saved = origBucket?.[attr];
      const lastFa = lastBucket?.[attr];
      if (saved !== undefined && lastFa !== undefined && curVal === lastFa && curVal !== saved) {
        el.setAttribute(attr, saved);
      }
      if (origBucket) delete origBucket[attr];
      if (lastBucket) delete lastBucket[attr];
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
          const textNode = m.target as Text;
          const nextVal = textNode.nodeValue ?? '';
          if (nextVal !== lastAppliedFaText.get(textNode)) {
            origTextMap.delete(textNode);
            lastAppliedFaText.delete(textNode);
            if (!/[\u0600-\u06FF]/.test(nextVal)) {
              pendingNodes.add(textNode);
            }
          }
        } else if (m.type === 'attributes' && m.target.nodeType === Node.ELEMENT_NODE) {
          const el = m.target as Element;
          const attr = m.attributeName as (typeof TRANSLATABLE_ATTRS)[number] | null;
          if (attr && TRANSLATABLE_ATTRS.includes(attr)) {
            const val = el.getAttribute(attr);
            const lastBucket = lastAppliedFaAttr.get(el);
            if (val !== lastBucket?.[attr]) {
              const origBucket = origAttrMap.get(el);
              if (origBucket) delete origBucket[attr];
              if (lastBucket) delete lastBucket[attr];
              if (val && !/[\u0600-\u06FF]/.test(val)) {
                pendingNodes.add(el);
              }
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
