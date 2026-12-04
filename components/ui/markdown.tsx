import { useId, type ComponentProps, type ReactNode } from "react";
import ReactMarkdown, {
  type Components,
  type ExtraProps,
} from "react-markdown";
import remarkGfm from "remark-gfm";
import { ExternalLink } from "./external-link";

// Markdown written by the user, or pasted from anywhere, as React elements: no HTML string is ever
// built (no dangerouslySetInnerHTML) and without rehype-raw the HTML in the text stays text.
// The addresses go through react-markdown's own filter, which empties every one that is not http,
// https, mailto and the like (no javascript:, no data:): what is left without an address is shown
// as plain text.
// A Server Component: the parser does not reach the browser.
export function Markdown({ children }: { children: string }) {
  // Two notes can be in the page together (Next keeps the visited ones hidden): their footnotes
  // must not share the ids.
  const id = useId();
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        remarkRehypeOptions={{
          clobberPrefix: `${id}-`,
          footnoteLabel: "Note a piè di pagina",
          footnoteBackLabel: (index) => `Torna al riferimento ${index + 1}`,
        }}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

const components: Components = {
  // The page already has its h1, the title: the headings of the text start below it.
  h1: "h2",
  h2: "h3",
  h3: "h4",
  h4: "h5",
  h5: "h6",
  a: MarkdownLink,
  img: MarkdownImage,
  table: MarkdownTable,
};

function MarkdownLink({
  node,
  href,
  children,
  ...props
}: ComponentProps<"a"> & ExtraProps) {
  // An image in a link would be a link in a link: its description is enough.
  const label: ReactNode = node && hasImage(node) ? textOf(node) : children;
  if (!href) return label;
  // Footnotes: there and back in the same note.
  if (href.startsWith("#")) {
    return (
      <a {...props} href={href}>
        {label}
      </a>
    );
  }
  return <ExternalLink href={href}>{label}</ExternalLink>;
}

// A link to the image, not the image: opening a note must not make the browser call a server
// chosen by whoever wrote the text (it would learn when the note is read, and from where).
function MarkdownImage({ src, alt }: ComponentProps<"img"> & ExtraProps) {
  if (typeof src !== "string" || src === "") return alt;
  return <ExternalLink href={src}>{alt || src}</ExternalLink>;
}

// A wide table scrolls by itself, with the keyboard too, instead of widening the page.
function MarkdownTable({ children }: ComponentProps<"table"> & ExtraProps) {
  return (
    <div
      role="region"
      aria-label="Tabella"
      tabIndex={0}
      className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-focus"
    >
      <table>{children}</table>
    </div>
  );
}

type Element = NonNullable<ExtraProps["node"]>;
type Content = Element["children"][number];

function hasImage(node: Content): boolean {
  return (
    node.type === "element" &&
    (node.tagName === "img" || node.children.some(hasImage))
  );
}

function textOf(node: Content): string {
  if (node.type === "text") return node.value;
  if (node.type !== "element") return "";
  if (node.tagName === "img")
    return String(node.properties.alt || node.properties.src || "");
  return node.children.map(textOf).join("");
}
