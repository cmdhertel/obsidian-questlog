// One small helper for the actions that act at once instead of asking first: a notice with an Undo button.
import { Notice } from "obsidian";
import { t } from "../i18n";

/** Show `message` with an Undo button for a few seconds; the button runs `undo` once and closes the notice. */
export function undoNotice(message: string, undo: () => unknown, ms = 8000): Notice {
  let done = false;
  let notice: Notice | null = null;
  const frag = createFragment((f) => {
    const box = f.createDiv({ cls: "ql-undo-notice" });
    box.createSpan({ cls: "ql-undo-text", text: message });
    const b = box.createEl("button", { cls: "ql-undo-btn", text: t("common.undo") });
    b.onclick = (e) => {
      e.stopPropagation();
      notice?.hide();
      if (done) return;
      done = true;
      void Promise.resolve(undo());
    };
  });
  notice = new Notice(frag, ms);
  return notice;
}
