import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { describe, expect, it, vi } from "vite-plus/test";

import { composerTargetKey, DraftId } from "../../composerDraftStore";
import { composerCommandKeyHandler } from "./composerCommandKey";

function setup(prompt: string, composerRichTextEnabled: boolean) {
  const applyPromptReplacement = vi.fn(() => true);
  const submitComposer = vi.fn();
  const input: Parameters<typeof composerCommandKeyHandler>[0] = {
    keybindings: DEFAULT_RESOLVED_KEYBINDINGS,
    getShortcutContext: () => ({
      terminalFocus: false,
      terminalOpen: false,
      previewFocus: false,
      previewOpen: false,
      isWeb: true,
      isDesktop: false,
    }),
    sendShortcut: "enter",
    composerRichTextEnabled,
    routeKind: "draft",
    phase: "ready",
    canSteer: true,
    followUpBehavior: "queue",
    isSoftwareKeyboardOpen: false,
    isLiteralPendingAnswer: false,
    readPromptHistory: () => ({ entries: [], earlier: null }),
    canRecallPromptHistory: () => false,
    onEditLatestQueuedMessage: () => false,
    pendingPromptHistoryRef: { current: null },
    promptHistoryPositionRef: { current: null },
    composerDraftTarget: DraftId.make("draft"),
    promptRef: { current: prompt },
    composerEditorRef: {
      current: {
        focus: vi.fn(),
        focusAt: vi.fn(),
        focusAtEnd: vi.fn(),
        pasteAtCodeBlockEnd: () => false,
        readSelectionRange: () => ({ start: prompt.length, end: prompt.length }),
        captureAttachmentInsertion: () => undefined,
        requestCitationComment: vi.fn(),
        readSnapshot: () => ({
          value: prompt,
          cursor: prompt.length,
          expandedCursor: prompt.length,
          contextIds: [],
        }),
        isCaretOnVisualEdge: () => false,
      },
    },
    composerMenuItemsRef: { current: [] },
    activeComposerMenuItemRef: { current: null },
    setComposerDraftPrompt: vi.fn(),
    setComposerDraftThreadContexts: vi.fn(),
    setComposerDraftEnvironmentContexts: vi.fn(),
    setComposerCursor: vi.fn(),
    setComposerTrigger: vi.fn(),
    setComposerHighlightedItemId: vi.fn(),
    dismissComposerTrigger: vi.fn(),
    nudgeComposerMenuHighlight: vi.fn(),
    onSelectComposerItem: vi.fn(),
    resolveActiveComposerTrigger: () => ({ trigger: null }),
    readComposerSnapshot: () => ({ value: prompt }),
    applyPromptReplacement,
    submitComposer,
    promptSuggestion: null,
    dismissPromptSuggestion: vi.fn(),
  };
  return {
    input,
    onKey: composerCommandKeyHandler(input),
    applyPromptReplacement,
    submitComposer,
  };
}

function keyEvent(key: string, shiftKey: boolean) {
  return {
    key,
    shiftKey,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
  } as KeyboardEvent;
}

describe.each([false, true])("prompt suggestion keys (rich text: %s)", (richText) => {
  it.each(["Tab", "ArrowRight"])("accepts the suggestion with plain %s", (key) => {
    const { input, applyPromptReplacement, submitComposer } = setup("", richText);
    const onKey = composerCommandKeyHandler({ ...input, promptSuggestion: "Run the checks" });

    expect(onKey(key, keyEvent(key, false))).toBe(true);
    expect(applyPromptReplacement).toHaveBeenCalledWith(0, 0, "Run the checks");
    expect(submitComposer).not.toHaveBeenCalled();
  });

  it("leaves right arrow navigation and composition to the editor", () => {
    const { input, applyPromptReplacement } = setup("", richText);
    const onKey = composerCommandKeyHandler({ ...input, promptSuggestion: "Run the checks" });
    for (const modifier of ["shiftKey", "ctrlKey", "altKey", "metaKey", "isComposing"]) {
      expect(onKey("ArrowRight", { ...keyEvent("ArrowRight", false), [modifier]: true })).toBe(
        false,
      );
    }
    expect(onKey("ArrowRight", { ...keyEvent("ArrowRight", false), keyCode: 229 })).toBe(false);
    expect(input.onSelectComposerItem).not.toHaveBeenCalled();
    expect(applyPromptReplacement).not.toHaveBeenCalled();

    for (const overrides of [
      { promptSuggestion: null },
      { promptRef: { current: "my draft" } },
      {
        resolveActiveComposerTrigger: () => ({
          trigger: { kind: "slash-command" as const, query: "", rangeStart: 0, rangeEnd: 1 },
        }),
      },
    ]) {
      const guarded = composerCommandKeyHandler({
        ...input,
        promptSuggestion: "Run the checks",
        ...overrides,
      });
      expect(guarded("ArrowRight", keyEvent("ArrowRight", false))).toBe(false);
    }
    expect(applyPromptReplacement).not.toHaveBeenCalled();
  });
});

describe.each([false, true])("composer list keys (rich text: %s)", (richText) => {
  it.each([{ prompt: "1. item", key: "Enter", shift: true }])(
    "edits lists only in rich text for $key on $prompt",
    ({ prompt, key, shift }) => {
      const { onKey, applyPromptReplacement, submitComposer } = setup(prompt, richText);
      onKey(key, keyEvent(key, shift));
      expect(applyPromptReplacement).toHaveBeenCalledTimes(richText ? 1 : 0);
      expect(submitComposer).not.toHaveBeenCalled();
    },
  );
});

describe("composer menu arrows", () => {
  function setupOpenMenu() {
    const { input } = setup("/\nSecond paragraph", true);
    const nudgeComposerMenuHighlight = vi.fn();
    const onKey = composerCommandKeyHandler({
      ...input,
      composerMenuItemsRef: {
        current: [
          {
            id: "model",
            type: "slash-command",
            command: "model",
            label: "/model",
            description: "",
          },
        ],
      },
      resolveActiveComposerTrigger: () => ({
        trigger: { kind: "slash-command", query: "", rangeStart: 0, rangeEnd: 1 },
      }),
      nudgeComposerMenuHighlight,
    });
    return { onKey, nudgeComposerMenuHighlight };
  }

  it("moves the highlight on a plain arrow", () => {
    const { onKey, nudgeComposerMenuHighlight } = setupOpenMenu();
    expect(onKey("ArrowDown", keyEvent("ArrowDown", false))).toBe(true);
    expect(nudgeComposerMenuHighlight).toHaveBeenCalledWith("ArrowDown");
  });

  it.each(["ctrlKey", "altKey", "metaKey"] as const)(
    "leaves a %s arrow to the editor",
    (modifier) => {
      const { onKey, nudgeComposerMenuHighlight } = setupOpenMenu();
      for (const key of ["ArrowDown", "ArrowUp"]) {
        expect(onKey(key, { ...keyEvent(key, false), [modifier]: true })).toBe(false);
      }
      expect(nudgeComposerMenuHighlight).not.toHaveBeenCalled();
    },
  );
});

describe("ArrowUp queued message editing", () => {
  const historyEntries = [
    {
      id: "m1",
      prompt: "previous sent message",
      mentions: { threadContexts: [], environmentContexts: [] },
    },
    {
      id: "m2",
      prompt: "latest sent message",
      mentions: { threadContexts: [], environmentContexts: [] },
    },
  ];

  it("edits the latest queued message before recalling sent prompt history", () => {
    const { input } = setup("", true);
    const onEditLatestQueuedMessage = vi.fn(() => true);
    const onKey = composerCommandKeyHandler({
      ...input,
      canRecallPromptHistory: () => true,
      readPromptHistory: () => ({ entries: historyEntries, earlier: null }),
      onEditLatestQueuedMessage,
    });

    expect(onKey("ArrowUp", keyEvent("ArrowUp", false))).toBe(true);
    expect(onEditLatestQueuedMessage).toHaveBeenCalledWith(false);
    expect(input.setComposerDraftPrompt).not.toHaveBeenCalled();
  });

  it("falls back to sent prompt history when no queued message can be edited", () => {
    const { input } = setup("", true);
    const onEditLatestQueuedMessage = vi.fn(() => false);
    const onKey = composerCommandKeyHandler({
      ...input,
      canRecallPromptHistory: () => true,
      readPromptHistory: () => ({ entries: historyEntries, earlier: null }),
      onEditLatestQueuedMessage,
    });

    expect(onKey("ArrowUp", keyEvent("ArrowUp", false))).toBe(true);
    expect(onEditLatestQueuedMessage).toHaveBeenCalledWith(false);
    expect(input.setComposerDraftPrompt).toHaveBeenCalledWith(
      input.composerDraftTarget,
      "latest sent message",
    );
  });

  it("does not edit a queued message when the composer has text or is already stepping history", () => {
    const nonEmpty = setup("draft", true);
    const editOnDraft = vi.fn(() => true);
    const onKeyDraft = composerCommandKeyHandler({
      ...nonEmpty.input,
      canRecallPromptHistory: () => true,
      readPromptHistory: () => ({ entries: historyEntries, earlier: null }),
      onEditLatestQueuedMessage: editOnDraft,
    });
    expect(onKeyDraft("ArrowUp", keyEvent("ArrowUp", false))).toBe(false);
    expect(editOnDraft).not.toHaveBeenCalled();

    const browsing = setup("latest sent message", true);
    const editWhileBrowsing = vi.fn(() => true);
    const onKeyBrowsing = composerCommandKeyHandler({
      ...browsing.input,
      canRecallPromptHistory: () => true,
      readPromptHistory: () => ({ entries: historyEntries, earlier: null }),
      promptHistoryPositionRef: {
        current: {
          targetKey: composerTargetKey(browsing.input.composerDraftTarget),
          position: { entryId: "m2", recalled: "latest sent message" },
        },
      },
      onEditLatestQueuedMessage: editWhileBrowsing,
    });
    expect(onKeyBrowsing("ArrowUp", keyEvent("ArrowUp", false))).toBe(true);
    expect(editWhileBrowsing).not.toHaveBeenCalled();
    expect(browsing.input.setComposerDraftPrompt).toHaveBeenCalledWith(
      browsing.input.composerDraftTarget,
      "previous sent message",
    );
  });
});
