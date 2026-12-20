import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const REMARK_PLUGINS = [remarkGfm];

const MARKDOWN_COMPONENTS = {
  code: ({ className, children }: { className?: string; children?: React.ReactNode }) => {
    const language = className?.replace(/^language-/, "");
    const code = String(children).replace(/\n$/, "");
    if (!className) {
      return <code>{code}</code>;
    }
    return (
      <pre data-language={language}>
        <code className={className}>{code}</code>
      </pre>
    );
  },
  a: ({ href, children }: { href?: string; children?: React.ReactNode }) => (
    <a href={href} rel="noreferrer" target="_blank">
      {children}
    </a>
  ),
} as const;

export function MessageMarkdown({ text }: { readonly text: string }) {
  return (
    <div className="[&>p]:m-0 [&>ul]:m-0 [&>ol]:m-0 [&>pre]:m-0 [&>blockquote]:m-0 [&>ul]:pl-5 [&>ol]:pl-5 [&>li+li]:mt-1 [&_code]:font-mono [&_code]:text-[0.92em] [&:not(pre)>code]:rounded-md [&:not(pre)>code]:bg-[#eef2f8] [&:not(pre)>code]:px-[0.38em] [&:not(pre)>code]:py-[0.1em] [&:not(pre)>code]:text-[#2c3550] dark:[&:not(pre)>code]:bg-white/[0.08] dark:[&:not(pre)>code]:text-[#e4e4e7] [&>pre]:overflow-auto [&>pre]:rounded-[10px] [&>pre]:border [&>pre]:border-[#dfe3eb] [&>pre]:bg-[#f2f4f8] [&>pre]:p-3 [&>pre]:text-[#25304a] dark:[&>pre]:border-[var(--line)] dark:[&>pre]:bg-black/25 dark:[&>pre]:text-[#e4e4e7] [&>pre_code]:text-inherit [&>blockquote]:border-l-[3px] [&>blockquote]:border-[#d8deea] [&>blockquote]:pl-3 [&>blockquote]:text-[var(--muted-strong)] dark:[&>blockquote]:border-[var(--line)] [&>a]:text-[#3358d4] [&>a]:no-underline hover:[&>a]:underline dark:[&>a]:text-[#7c9dfa] grid gap-[9px] leading-[1.65] text-[var(--text-strong)] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} components={MARKDOWN_COMPONENTS}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
