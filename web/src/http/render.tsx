import type { ReactElement, ReactNode } from "react";

const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

function escapeText(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

const CAMEL_CASE_ATTRIBUTES = new Set([
  "viewBox",
  "preserveAspectRatio",
  "gradientUnits",
  "gradientTransform",
  "patternUnits",
  "markerWidth",
  "markerHeight",
  "refX",
  "refY",
  "clipPathUnits",
  "maskUnits",
  "filterUnits",
  "stdDeviation",
]);

function attributeName(name: string) {
  if (name === "className") return "class";
  if (name === "htmlFor") return "for";
  if (CAMEL_CASE_ATTRIBUTES.has(name)) return name;
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function renderAttributes(props: Record<string, unknown>) {
  const parts: string[] = [];
  for (const [name, value] of Object.entries(props)) {
    if (name === "children" || value === null || value === undefined) continue;
    if (value === false) continue;
    if (value === true) {
      parts.push(attributeName(name));
      continue;
    }
    const text = escapeText(String(value)).replace(/"/g, "&quot;");
    parts.push(`${attributeName(name)}="${text}"`);
  }
  return parts.length ? ` ${parts.join(" ")}` : "";
}

export function renderToHtml(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") {
    return escapeText(String(node));
  }
  if (Array.isArray(node)) return node.map(renderToHtml).join("");
  const element = node as ReactElement<Record<string, unknown>>;
  if (typeof element.type === "function") {
    return renderToHtml(
      (element.type as (props: Record<string, unknown>) => ReactNode)(
        element.props,
      ),
    );
  }
  if (typeof element.type !== "string") {
    throw new Error("Only host elements and function components are rendered");
  }
  const tag = element.type;
  const attributes = renderAttributes(element.props);
  if (VOID_ELEMENTS.has(tag)) return `<${tag}${attributes}/>`;
  const children = element.props.children as ReactNode;
  return `<${tag}${attributes}>${renderToHtml(children)}</${tag}>`;
}
