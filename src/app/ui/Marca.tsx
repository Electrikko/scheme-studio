// Logos de las apps de IA (de Brandfetch), en un solo color: toman el de la letra que los rodea,
// así van en blanco o en negro según el tema, igual que el resto de la interfaz.
import type { CSSProperties } from "react";
import { cx } from "./comunes";
import claude from "./logos/claude.svg";
import cursor from "./logos/cursor.svg";
import vscode from "./logos/vscode.svg";
import github from "./logos/github.svg";
import chatgpt from "./logos/chatgpt.svg";
import gemini from "./logos/gemini.png";
import lmstudio from "./logos/lmstudio.png";

const LOGOS: Record<string, string> = {
  claude, "claude-desktop": claude, "claude-code": claude,
  cursor, vscode, github, openai: chatgpt, codex: chatgpt, chatgpt, gemini, lmstudio,
};

/** El logo de una app por su id («cursor», «claude-code»…); si no hay logo, su inicial en un recuadro. */
export function Marca({ id, className }: { id: string; className?: string }) {
  const u = LOGOS[id];
  if (!u)
    return (
      <span aria-hidden className={cx("inline-grid size-[1em] shrink-0 place-items-center rounded-[4px] ring-[1.5px] ring-current text-[0.62em] leading-none font-bold", className)}>
        {id[0]?.toUpperCase()}
      </span>
    );
  const m = `url("${u}") center / contain no-repeat`;
  const s: CSSProperties = { WebkitMask: m, mask: m };
  return <span aria-hidden className={cx("inline-block size-[1em] shrink-0 bg-current", className)} style={s} />;
}
