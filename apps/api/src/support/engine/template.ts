/**
 * Reply templates: `{{field}}`, `{{a.b}}`, `{{#if field}}...{{else}}...{{/if}}` and `{{#unless field}}...{{/unless}}`.
 * Strict, like Handlebars strict mode in the spec (16.4): a field that is missing, null or blank stops the render, so a
 * half-filled reply is never sent; the ticket goes to a person instead. Output is plain text (never HTML).
 */
type Node =
  | { t: 'text'; v: string }
  | { t: 'var'; path: string }
  | { t: 'if'; path: string; negate: boolean; yes: Node[]; no: Node[] };

export class TemplateError extends Error {}

const TAG = /\{\{\s*([#/]?)(if|unless|else)?\s*([\w.]*)\s*\}\}/g;

export function parseTemplate(src: string): Node[] {
  const root: Node[] = [];
  const stack: { node: Extract<Node, { t: 'if' }>; inElse: boolean }[] = [];
  const out = () => {
    const top = stack[stack.length - 1];
    return top ? (top.inElse ? top.node.no : top.node.yes) : root;
  };
  let last = 0;
  for (const m of src.matchAll(TAG)) {
    if (m.index > last) out().push({ t: 'text', v: src.slice(last, m.index) });
    last = m.index + m[0].length;
    const [, sigil, word, path] = m;
    if (sigil === '#') {
      if ((word !== 'if' && word !== 'unless') || !path) throw new TemplateError(`Bad block "${m[0]}"`);
      const node: Extract<Node, { t: 'if' }> = { t: 'if', path, negate: word === 'unless', yes: [], no: [] };
      out().push(node);
      stack.push({ node, inElse: false });
    } else if (sigil === '/') {
      const top = stack.pop();
      if (!top || (word ?? '') !== (top.node.negate ? 'unless' : 'if'))
        throw new TemplateError(`"${m[0]}" has no matching opening block`);
    } else if (word === 'else' && !path) {
      const top = stack[stack.length - 1];
      if (!top || top.inElse) throw new TemplateError('{{else}} outside an {{#if}} block');
      top.inElse = true;
    } else {
      const p = `${word ?? ''}${path}`;
      if (!p || word) throw new TemplateError(`Bad placeholder "${m[0]}"`);
      out().push({ t: 'var', path: p });
    }
  }
  if (stack.length)
    throw new TemplateError(
      `{{#${stack[0]!.node.negate ? 'unless' : 'if'} ${stack[0]!.node.path}}} is not closed`,
    );
  if (last < src.length) root.push({ t: 'text', v: src.slice(last) });
  // A stray "{{" that is not a tag is a typo.
  for (const n of flatten(root))
    if (n.t === 'text' && /\{\{|\}\}/.test(n.v)) throw new TemplateError('Unclosed or broken {{ }} tag');
  return root;
}

function flatten(nodes: Node[]): Node[] {
  return nodes.flatMap((n) => (n.t === 'if' ? [n, ...flatten(n.yes), ...flatten(n.no)] : [n]));
}

/** Every field a template uses (placeholders and conditions). */
export function placeholders(src: string): string[] {
  return [...new Set(flatten(parseTemplate(src)).flatMap((n) => (n.t === 'text' ? [] : [n.path])))];
}

const lookup = (ctx: Record<string, unknown>, path: string) =>
  path.split('.').reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), ctx);

const truthy = (v: unknown) =>
  !(v == null || v === false || v === '' || v === 0 || (Array.isArray(v) && !v.length));

function show(v: unknown, path: string): string {
  if (v === undefined) throw new TemplateError(`"${path}" is not a known field`);
  if (v === null || v === '' || (Array.isArray(v) && !v.length))
    throw new TemplateError(`"${path}" has no value`);
  if (Array.isArray(v)) return v.map(String).join(', ');
  if (typeof v === 'object') throw new TemplateError(`"${path}" is a group of fields, not one value`);
  return String(v);
}

function renderNodes(nodes: Node[], ctx: Record<string, unknown>): string {
  let s = '';
  for (const n of nodes) {
    if (n.t === 'text') s += n.v;
    else if (n.t === 'var') s += show(lookup(ctx, n.path), n.path);
    else {
      const v = lookup(ctx, n.path);
      if (v === undefined) throw new TemplateError(`"${n.path}" is not a known field`);
      s += renderNodes(truthy(v) !== n.negate ? n.yes : n.no, ctx);
    }
  }
  return s;
}

const cache = new Map<string, Node[]>();
function compiled(src: string): Node[] {
  let n = cache.get(src);
  if (!n) {
    n = parseTemplate(src);
    if (cache.size > 2000) cache.clear();
    cache.set(src, n);
  }
  return n;
}

export function renderText(src: string, ctx: Record<string, unknown>): string {
  return renderNodes(compiled(src), ctx);
}

export function renderTemplate(tpl: { subject: string; body: string }, ctx: Record<string, unknown>) {
  return {
    subject: renderText(tpl.subject, ctx).replace(/\s+/g, ' ').trim(),
    body: renderText(tpl.body, ctx)
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
  };
}
