# SiYuan Review · 审阅与修订

[中文说明](README_zh_CN.md) · Beta · SiYuan Desktop 3.9.1+ · Chinese interface

Open the review dock to suggest changes directly in your notes. Deletions appear in red with a strikethrough. Insertions appear in green with an underline.

## Screenshots

**Inline edits** · Red strikethrough marks deleted text. Green underlining marks additions.

![A greeting and a question edited inline](track-changes.png)

**Review panel** · Jump to the original passage, resolve comments, and accept or reject each change.

![The review panel with a comment and a suggested edit awaiting review](review-panel.png)

## Try it on a copy

1. Back up important notes. Install the release asset named **package.zip** via the local package option in the marketplace, then enable SiYuan Review.
2. Open the speech bubble with a check mark in the right dock. Click a paragraph and type. Switch between **修订** (markup), **改后** (proposed text) and **原文** (original).
3. Choose **接受** to write a suggestion to the note or **拒绝** to discard it. For comments, select unchanged text and choose **＋ 批注**. Close the dock to resume normal editing.

## Limits and privacy

Edit one paragraph or heading at a time. Avoid tables, embedded content, block references, line breaks, simultaneous edits and formatting commands. Replacing a range across styles can carry over the starting style. Accepted changes have no dedicated undo button. If the original changes, review stale suggestions manually. Testing has focused on Windows.

The plugin stores original paragraphs, edits and comments in the workspace at `data/storage/petal/siyuan-review/reviews.json`. Resolved items remain there. Workspace sync may copy this file. The plugin uses SiYuan APIs and does not send notes to AI services.

## Credits

Developed with AI assistance. The review workflow was inspired by [MDXG Redline](https://github.com/oubakiou/mdxg-redline). This independent plugin is distributed under the [MIT License](LICENSE).
