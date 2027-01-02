/**
 * The info mark a xlarge `Field` with an `article` draws beside its label.
 *
 * The account is asked of the host, never fetched here: pressing the mark
 * sends `help.article` with `{ id }` through the node dispatcher, and the
 * host answer() supplies `{ title, blocks }`. The first `paragraph`
 * block spans, joined, is shown in a small panel with the article title as
 * its header; the host openArticle option adds a "more" button, and
 * without it the paragraph stands alone. A refusal, an unreadable answer, or
 * no non-empty paragraph shows nothing. Pressing the mark again, or the
 * panel close control, closes it.
 */

import { Text, View, computed, effect, signal, type JSX } from "nsh";
import { Button } from "nsh/base";
import type { A2uiComponentProps } from "../../renderer/A2uiSurface";
import { BUTTON_CLASS, BUTTON_TEXT_CLASS, sendXlargeAction } from "./ask";
import type { LocalInstant } from "./time_zone";
import type { ResolvedXlargeOptions } from "./context";

/** What the article panel shows: its title and first non-empty paragraph. */
export interface AnsweredArticle {
  readonly title: string;
  readonly paragraph: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads a `help.article` answer. A refusal, a malformed record, a missing
 * title, or a first `paragraph` whose spans join to blank answers `null`.
 */
export function articleFromAnswer(answer: unknown, localInstant?: LocalInstant): AnsweredArticle | null {
  if (!isRecord(answer) || answer["refused"] === true) {
    return null;
  }
  const title = answer["title"];
  if (typeof title !== "string" || title.trim().length === 0) {
    return null;
  }
  const blocks = answer["blocks"];
  if (!Array.isArray(blocks)) {
    return null;
  }
  for (const block of blocks) {
    if (!isRecord(block) || block["kind"] !== "paragraph") {
      continue;
    }
    const spans = block["spans"];
    if (!Array.isArray(spans)) {
      return null;
    }
    let paragraph = "";
    for (const span of spans) {
      if (isRecord(span) && typeof span["text"] === "string") {
        paragraph += localInstant?.(span["text"]) ?? span["text"];
      }
    }
    return paragraph.trim().length > 0 ? { title, paragraph } : null;
  }
  return null;
}

export interface FieldMarkProps {
  /** The field test id; the mark is `<testId>:info`. */
  readonly testId: string;
  /** The field non-empty `article` id. */
  readonly article: string;
  /** The node the `help.article` action goes out from. */
  readonly source: A2uiComponentProps;
  readonly options: ResolvedXlargeOptions;
}

/** The keyboard-reachable info mark and the article panel it opens. */
export function FieldMark(props: FieldMarkProps): JSX.Element {
  const open = signal(false);
  const shown = signal<AnsweredArticle | null>(null);
  const rawAnswer = computed(() => props.options.answer?.());
  let asking: { readonly before: unknown } | undefined;

  effect(() => {
    const answer = rawAnswer();
    const request = asking;
    if (request === undefined || answer == null || answer === request.before) {
      return;
    }
    asking = undefined;
    shown.set(articleFromAnswer(answer, props.options.localInstant));
  });

  const close = (): void => {
    asking = undefined;
    open.set(false);
    shown.set(null);
  };

  const toggle = (): void => {
    if (open()) {
      close();
      return;
    }
    open.set(true);
    shown.set(null);
    const request = { before: rawAnswer() };
    asking = request;
    void (async () => {
      const sent = await sendXlargeAction(props.source, "help.article", {
        id: props.article,
      });
      if (!sent && asking === request) {
        asking = undefined;
      }
    })();
  };

  const t = props.options.translate;
  const openArticle = props.options.openArticle;

  return (
    <View class="items-start gap-1">
      <Button
        testID={`${props.testId}:info`}
        accessibilityLabel={t("shell.info")}
        class="min-h-[24px] min-w-[24px] flex-row items-center justify-center rounded-full border border-border bg-background focus-visible:outline-2"
        onPress={toggle}
      >
        <Text class="text-xs font-medium text-primary">i</Text>
      </Button>
      <If when={open() && shown() !== null}>
        <View
          testID={`${props.testId}:info:panel`}
          role="group"
          accessibilityLabel={t("shell.info")}
          class="gap-1 rounded-(--radius) border border-border bg-card p-2"
        >
          <View class="flex-row items-center justify-between gap-2">
            <Text
              testID={`${props.testId}:info:title`}
              role="header"
              class="text-sm font-medium text-foreground"
            >
              {shown()?.title ?? ""}
            </Text>
            <Button
              testID={`${props.testId}:info:close`}
              accessibilityLabel={t("action.cancel")}
              class="min-h-[24px] min-w-[24px] flex-row items-center justify-center rounded-full border border-border bg-background focus-visible:outline-2"
              onPress={close}
            >
              <Text class="text-sm text-muted-foreground">×</Text>
            </Button>
          </View>
          <Text
            testID={`${props.testId}:info:paragraph`}
            class="text-xs text-foreground"
          >
            {shown()?.paragraph ?? ""}
          </Text>
          <If when={openArticle !== undefined}>
            <Button
              testID={`${props.testId}:info:more`}
              accessibilityLabel={t("shell.info.more")}
              class={BUTTON_CLASS.secondary}
              onPress={() => openArticle?.(props.article)}
            >
              <Text class={BUTTON_TEXT_CLASS.secondary}>{t("shell.info.more")}</Text>
            </Button>
          </If>
        </View>
      </If>
    </View>
  );
}
